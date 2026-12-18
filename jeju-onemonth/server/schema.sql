-- 살암시민 데이터베이스 표 (기획서 v64). Supabase 프로젝트 salamsimin에 한 번 적용해요.
-- 인터넷(Vercel) 서버는 전용 계정 salam_app으로 접속해요. 이 계정은 접근 규칙(RLS)을 건너뛸 수 없어요.
-- 서버는 요청마다 로그인 표의 sha256 값을 salam.token에 알려 주고, 데이터베이스가 그 값으로 "지금 누구인지"를 스스로 찾아요.
-- 화면(공개 키, anon·authenticated)은 어느 표도 읽거나 쓸 수 없어요.

-- ---------- 서버 전용 계정 ----------
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'salam_app') then
    create role salam_app login noinherit nobypassrls; -- 비밀번호는 사용자가 직접 정해요(docs/배포.md)
  end if;
end $$;
grant usage on schema public to salam_app;

-- ---------- 표 ----------
drop table if exists public.salam_store; -- v63의 통째 저장 표. 새 구조에서는 쓰지 않아요

create table if not exists public.salam_users (            -- 회원
  id            text primary key check (id ~ '^u_[0-9a-f]{16}$'),
  username      text not null unique check (username ~ '^[a-z0-9_]{4,20}$'),
  password_hash text not null check (password_hash like 'scrypt$%'), -- 되돌릴 수 없는 해시만
  salt          text not null,
  role          text not null default 'user' check (role in ('user', 'admin')),
  blocked       boolean not null default false,
  created_at    timestamptz not null default now(),
  seq           bigint generated always as identity
);

create table if not exists public.salam_records (          -- 내 기록
  id         text primary key check (id ~ '^r_[0-9a-f]{16}$'),
  user_id    text not null references public.salam_users (id) on delete cascade,
  type       text not null check (type in ('oreum', 'saved', 'plan')),
  data       jsonb not null,
  created_at timestamptz not null default now(),
  seq        bigint generated always as identity
);
create index if not exists salam_records_user on public.salam_records (user_id, seq);

create table if not exists public.salam_place_edits (      -- 관리자가 고친 장소
  place_id  text primary key,
  fields    jsonb not null default '{}',
  hidden    boolean not null default false,
  deleted   boolean not null default false,
  history   jsonb not null default '[]',                   -- 되돌리기용 예전 상태
  edited_by text,
  edited_at timestamptz
);

create table if not exists public.salam_sessions (         -- 로그인 상태 (표 원문이 아니라 sha256 값)
  token_hash text primary key,
  user_id    text not null,
  username   text not null,
  until      timestamptz not null
);
create index if not exists salam_sessions_user on public.salam_sessions (user_id);

create table if not exists public.salam_tries (            -- 로그인·가입 시도 횟수
  ip text not null,
  at timestamptz not null default now()
);
create index if not exists salam_tries_ip_at on public.salam_tries (ip, at);

-- ---------- 지금 누구인지 (데이터베이스가 스스로 찾아요) ----------
create or replace function public.salam_uid() returns text
language sql stable security definer set search_path = '' as $$
  select s.user_id from public.salam_sessions s join public.salam_users u on u.id = s.user_id
  where s.token_hash = nullif(current_setting('salam.token', true), '') and s.until > now() and not u.blocked
$$;
create or replace function public.salam_is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.salam_users u where u.id = public.salam_uid() and u.role = 'admin')
$$;
create or replace function public.salam_username() returns text
language sql stable security definer set search_path = '' as $$
  select u.username from public.salam_users u where u.id = public.salam_uid()
$$;
-- 로그인할 때만: 아이디 하나로 해시를 찾아 서버가 맞춰 봐요. 회원 표를 통째로 볼 수는 없어요
create or replace function public.salam_find_login(p_username text)
returns table (id text, username text, password_hash text, salt text, role text, blocked boolean, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select u.id, u.username, u.password_hash, u.salt, u.role, u.blocked, u.created_at from public.salam_users u where u.username = p_username
$$;

create table if not exists public.salam_places_added (     -- 관리자가 더한 장소
  id       text primary key check (id ~ '^[a-z0-9-]{1,60}$'),
  item     jsonb not null,
  added_by text default public.salam_username(),
  added_at timestamptz not null default now(),
  seq      bigint generated always as identity
);

create table if not exists public.salam_admin_log (        -- 관리 기록 (남기기만, 고치거나 지울 수 없어요)
  id     bigint generated always as identity primary key,
  at     timestamptz not null default now(),
  admin  text not null,
  action text not null check (action in ('user.block', 'user.unblock', 'user.delete', 'place.add', 'place.edit', 'place.delete', 'place.hide', 'place.show', 'place.undo')),
  target text,
  note   text check (char_length(note) <= 200)
);

-- ---------- 권한: 화면(공개 키)은 아무것도 못 해요 ----------
revoke all on public.salam_users, public.salam_records, public.salam_place_edits, public.salam_places_added,
  public.salam_admin_log, public.salam_sessions, public.salam_tries from anon, authenticated, public;
revoke all on function public.salam_uid(), public.salam_is_admin(), public.salam_username(), public.salam_find_login(text) from anon, authenticated, public;
grant execute on function public.salam_uid(), public.salam_is_admin(), public.salam_username(), public.salam_find_login(text) to salam_app;

grant select, insert, update, delete on public.salam_users, public.salam_place_edits, public.salam_places_added to salam_app;
grant select, insert, delete on public.salam_records, public.salam_sessions, public.salam_tries to salam_app;
grant select, insert on public.salam_admin_log to salam_app;

-- ---------- 접근 규칙 (RLS) ----------
alter table public.salam_users        enable row level security;
alter table public.salam_records      enable row level security;
alter table public.salam_place_edits  enable row level security;
alter table public.salam_places_added enable row level security;
alter table public.salam_admin_log    enable row level security;
alter table public.salam_sessions     enable row level security;
alter table public.salam_tries        enable row level security;

drop policy if exists users_read on public.salam_users;
drop policy if exists users_signup on public.salam_users;
drop policy if exists users_admin_change on public.salam_users;
drop policy if exists users_admin_delete on public.salam_users;
create policy users_read on public.salam_users for select to salam_app using (id = public.salam_uid() or public.salam_is_admin());
create policy users_signup on public.salam_users for insert to salam_app with check (role = 'user' and not blocked); -- 가입은 언제나 일반
create policy users_admin_change on public.salam_users for update to salam_app using (public.salam_is_admin() and role = 'user') with check (role = 'user');
create policy users_admin_delete on public.salam_users for delete to salam_app using (public.salam_is_admin() and role = 'user');

drop policy if exists records_read on public.salam_records;
drop policy if exists records_add on public.salam_records;
drop policy if exists records_delete on public.salam_records;
create policy records_read on public.salam_records for select to salam_app using (user_id = public.salam_uid() or public.salam_is_admin());
create policy records_add on public.salam_records for insert to salam_app with check (user_id = public.salam_uid());
create policy records_delete on public.salam_records for delete to salam_app using (user_id = public.salam_uid());

drop policy if exists edits_read on public.salam_place_edits;
drop policy if exists edits_admin on public.salam_place_edits;
create policy edits_read on public.salam_place_edits for select to salam_app using (true); -- 앱 화면(data.json)에 필요해요
create policy edits_admin on public.salam_place_edits for all to salam_app using (public.salam_is_admin()) with check (public.salam_is_admin());

drop policy if exists added_read on public.salam_places_added;
drop policy if exists added_admin on public.salam_places_added;
create policy added_read on public.salam_places_added for select to salam_app using (true);
create policy added_admin on public.salam_places_added for all to salam_app using (public.salam_is_admin()) with check (public.salam_is_admin());

drop policy if exists log_read on public.salam_admin_log;
drop policy if exists log_add on public.salam_admin_log;
create policy log_read on public.salam_admin_log for select to salam_app using (public.salam_is_admin());
create policy log_add on public.salam_admin_log for insert to salam_app with check (public.salam_is_admin() and admin = public.salam_username());

drop policy if exists sessions_server on public.salam_sessions;
drop policy if exists tries_server on public.salam_tries;
create policy sessions_server on public.salam_sessions for all to salam_app using (true) with check (true);
create policy tries_server on public.salam_tries for all to salam_app using (true) with check (true);
