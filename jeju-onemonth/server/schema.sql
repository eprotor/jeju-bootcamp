-- 살암시민 저장 표 (Supabase Postgres). 인터넷 배포(Vercel)에서만 써요. 내 컴퓨터에서는 server/data/*.json 파일을 써요.
-- 서버(Vercel 함수)만 DATABASE_URL로 접속해요. 화면이나 Supabase 공개 키(anon)로는 읽을 수 없게 막아요.

-- 예전 JSON 파일 하나가 한 줄이에요: users.json, records.json, places-edits.json, admin-log.json
create table if not exists public.salam_store (
  name text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);

-- 로그인 표. 표 자체는 저장하지 않고 sha256 값만 저장해요.
create table if not exists public.salam_sessions (
  token_hash text primary key,
  user_id text not null,
  username text not null,
  until timestamptz not null
);
create index if not exists salam_sessions_user on public.salam_sessions (user_id);

-- 로그인·가입 시도 횟수 (한 주소에서 10분에 20번까지)
create table if not exists public.salam_tries (
  ip text not null,
  at timestamptz not null default now()
);
create index if not exists salam_tries_ip_at on public.salam_tries (ip, at);

alter table public.salam_store enable row level security;
alter table public.salam_sessions enable row level security;
alter table public.salam_tries enable row level security;
-- 정책을 만들지 않았으니 anon·authenticated는 아무것도 못 해요. 권한도 거둬요.
revoke all on public.salam_store, public.salam_sessions, public.salam_tries from anon, authenticated;
