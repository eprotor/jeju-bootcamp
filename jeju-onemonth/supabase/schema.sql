-- v60부터 앱은 이 표를 쓰지 않아요. 로그인과 기록은 server/server.mjs(내 컴퓨터 테스트 서버)가 맡아요. 예전 판 기록으로 남겨 둬요.
-- 살암시민 "내 기록" 표 (Supabase 프로젝트 salamsimin에 migration "records"로 적용)
-- 이메일, 이름, 주소, 위치, 대화 원문은 저장하지 않아요. 사람은 user_id로만 구분해요.
-- 모든 표는 RLS로 "로그인한 본인 줄만" 읽고 쓰고 지울 수 있어요.

-- 오름 추천 기록: 한 사람 최근 100개까지
create table public.oreum_log (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  day date not null,
  q jsonb not null check (pg_column_size(q) < 2000),
  ids text[] not null check (cardinality(ids) <= 3),
  answered_by text not null check (answered_by in ('ai', 'rules')),
  no_match boolean not null default false,
  key text not null check (length(key) < 1000),
  created_at timestamptz not null default now(),
  unique (user_id, key)
);
create index oreum_log_user_created on public.oreum_log (user_id, created_at desc);

-- 내 한 달 계획: 사람마다 한 줄
create table public.month_plan (
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  data jsonb not null check (pg_column_size(data) < 20000),
  updated_at timestamptz not null default now()
);

-- 찜: 장소마다 한 줄
create table public.saved_place (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  place_id text not null check (length(place_id) < 100),
  kind text not null check (kind in ('oreum', 'learn', 'taste')),
  state text not null check (state in ('want', 'been')),
  day date not null,
  primary key (user_id, place_id)
);

alter table public.oreum_log enable row level security;
alter table public.month_plan enable row level security;
alter table public.saved_place enable row level security;

do $$
declare t text;
begin
  foreach t in array array['oreum_log', 'month_plan', 'saved_place'] loop
    execute format('create policy "본인 읽기" on public.%I for select to authenticated using ((select auth.uid()) = user_id)', t);
    execute format('create policy "본인 쓰기" on public.%I for insert to authenticated with check ((select auth.uid()) = user_id)', t);
    execute format('create policy "본인 고치기" on public.%I for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)', t);
    execute format('create policy "본인 지우기" on public.%I for delete to authenticated using ((select auth.uid()) = user_id)', t);
  end loop;
end $$;

-- 100개를 넘으면 오래된 기록부터 지워요
create function public.oreum_log_keep_100() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  delete from public.oreum_log
  where user_id = new.user_id
    and id in (select id from public.oreum_log where user_id = new.user_id order by created_at desc offset 100);
  return null;
end $$;
create trigger oreum_log_keep_100 after insert on public.oreum_log
  for each row execute function public.oreum_log_keep_100();

revoke all on public.oreum_log, public.month_plan, public.saved_place from anon;
