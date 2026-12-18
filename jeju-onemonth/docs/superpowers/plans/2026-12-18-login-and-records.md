# 로그인과 내 기록 구현 계획

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**목표:** 살암시민에서 "로그인 없이 쓰기 / 로그인하고 쓰기"를 고르고, 로그인하면 오름 추천 기록·내 한 달 계획·찜을 Supabase에 저장해 어느 기기에서나 "내 기록"에서 다시 봐요.

**구조:** 기록은 지금처럼 먼저 기기(localStorage, `load`/`save`)에 남기고, 로그인했을 때만 `cloud` 한 곳을 거쳐 Supabase에도 써요. `cloud`는 Supabase JS v2를 로그인을 고른 사람에게만 동적으로 불러오고, 시험에서는 가짜(`window.SALAM_CLOUD_FAKE`)로 바꿔 끼워요. 서버 쪽 보안은 RLS("본인 줄만")가 맡아요.

**기술:** index.html 한 파일 앱(바닐라 JS), Supabase(Auth 이메일 링크 + Postgres + RLS), `@supabase/supabase-js@2`(jsdelivr ESM), 시험은 headless Chrome(CDP) 스크립트.

**설계:** [docs/로그인과기록.md](../../로그인과기록.md)

## 지켜야 할 것

- 로그인하지 않아도 지금 기능은 하나도 줄지 않아요. Supabase를 못 불러와도 앱은 그대로 동작해요.
- 화면 코드에 두는 값은 Supabase 주소와 공개용 키(anon/publishable)뿐이에요. service_role 키는 어디에도 두지 않아요.
- 기록 표에는 `user_id`만 붙이고 이메일, 실명, 주소, 위치, 동행 이름, 대화 원문, 추천 점수는 저장하지 않아요.
- 모든 표는 RLS를 켜고 `auth.uid() = user_id`인 줄만 읽기·쓰기·지우기를 허락해요.
- 오름 추천 기록은 한 사람 최근 100개까지예요.
- 말투는 살암이 해요체(느낌표, 이모지, 순위, 별점 없음). 색과 글꼴은 지금 앱 그대로.
- 모바일(<900px)과 웹(≥900px) 두 모양 모두 확인해요.
- 커밋 전 비밀 값 검사(MOLIT 키, `sk-ant-`, `service_role`)를 하고 main에 올려요.

## 놓치기 쉬운 곳

1. **Supabase 스크립트를 못 불러올 때**(인터넷 끊김, 차단): "지금은 로그인할 수 없어요"만 보이고 나머지 화면과 기기 기록은 그대로여야 해요. → Task 4 시험 `cloud 실패`.
2. **같은 결과가 여러 번 그려질 때**(`peakAgain`, 대화창 다시 그리기): 오름 추천 기록이 한 번만 남아야 해요. → Task 2 시험 `기록 중복 없음`.
3. **링크를 다른 브라우저나 설치한 앱에서 열 때**: 로그인이 안 됐다는 안내와 "같은 곳에서 다시 열어 주세요"가 보여야 해요. → Task 4 시험 `링크 오류`.
4. **처음 로그인했는데 기기와 계정 둘 다 기록이 있을 때**: 찜과 추천 기록은 합치고(겹치는 것은 하나로), 한 달 계획은 어느 쪽을 쓸지 묻고 고른 쪽을 써요. → Task 4 시험 `처음 로그인 합치기`.
5. **localStorage가 막힌 브라우저**: 내 기록 화면이 오류 없이 이번 방문의 기록을 보여 줘요. → Task 3 시험 `저장 막힘`.

---

## 파일

| 파일 | 맡는 일 |
|---|---|
| `supabase/schema.sql` (새로) | 표 3개, RLS, 100개 제한 트리거. 프로젝트에 적용한 그대로 남겨요 |
| `config.js` | `window.SALAM_CLOUD = { url, key }` 더함 (공개용 키만) |
| `index.html` | "12. 내 기록" 부분: 기록 남기기, 찜 버튼, `#/me` 화면, 고르기 상자, `cloud`와 동기화 |
| `tools/me-test.mjs` (새로) | headless Chrome 시험. 가짜 cloud로 로그인 흐름까지 확인 |
| `docs/로그인과기록.md`, `docs/화면목록.md`, `docs/기획서.md`, slides | 만든 결과 반영 |

---

### Task 1: Supabase 프로젝트와 표

**Files:** Create `supabase/schema.sql`; Modify `config.js`

**Produces:** 표 `oreum_log`, `month_plan`, `saved_place`; `window.SALAM_CLOUD = { url: string, key: string }`

- [ ] **Step 1:** `get_cost`(type project)로 비용을 확인하고 0원이면 `confirm_cost` 뒤 `create_project`(이름 `salamsimin`, 지역 `ap-northeast-1`, 조직 `vtbcbfzhhjozqcaqrpah`). 0원이 아니면 멈추고 사용자에게 물어요.
- [ ] **Step 2:** `schema.sql` 작성 후 `apply_migration`(이름 `records`).

| 표 | 열 |
|---|---|
| `oreum_log` | `id uuid pk default gen_random_uuid()`, `user_id uuid not null default auth.uid() references auth.users on delete cascade`, `day date not null`, `q jsonb not null`, `ids text[] not null`, `by text check (by in ('ai','rules'))`, `none boolean not null default false`, `key text not null`, `created_at timestamptz default now()`, `unique(user_id, key)` |
| `month_plan` | `user_id uuid pk default auth.uid() references auth.users on delete cascade`, `data jsonb not null`, `updated_at timestamptz default now()`, `check (pg_column_size(data) < 20000)` |
| `saved_place` | `user_id uuid default auth.uid() references auth.users on delete cascade`, `place_id text`, `kind text check (kind in ('oreum','learn','taste'))`, `state text check (state in ('want','been'))`, `day date not null`, `primary key(user_id, place_id)` |

  각 표: `enable row level security`, select/insert/update/delete 정책 모두 `to authenticated using/with check ((select auth.uid()) = user_id)`. `oreum_log` insert 뒤 트리거로 그 사람의 101번째부터 오래된 줄을 지워요.
- [ ] **Step 3:** `get_advisors`(security) 결과에 경고가 없는지 확인. `execute_sql`로 익명 역할에서 `select` 0줄인지 확인.
- [ ] **Step 4:** `get_project_url`, `get_publishable_keys`로 받은 값을 `config.js`의 `SALAM_CLOUD`에 넣어요(공개용 키만).
- [ ] **Step 5:** 비밀 값 검사 후 커밋 "Supabase 기록 표와 RLS를 만듦".

### Task 2: 기기에 기록 남기기와 찜 버튼

**Files:** Modify `index.html`; Create `tools/me-test.mjs`

**Produces:**
- `logOreum(q: object, ids: string[], by: "ai"|"rules", none: boolean): void` — `load("log")` 배열 앞에 `{day, q, ids, by, none, key}` 추가, 최대 100개. `key = day + "|" + JSON.stringify(q) + "|" + ids.join(",")`이고 같은 key가 있으면 넣지 않아요.
- `wishOf(id: string): "want"|"been"|""`, `setWish(id: string, kind: string, state: "want"|"been"|""): void` — `load("saved")` 객체 `{[id]: {kind, state, day}}`. 같은 상태를 다시 누르면 지워요.
- `wishBar(id: string, kind: string): string` — 버튼 두 개 "가고 싶어요"/"다녀왔어요"(`data-act="wish"`, `data-id="kind:id:state"`, `aria-pressed`).
- 기록 변경 시 `onRecord(kind: "log"|"saved"|"plan")`을 불러요(Task 4가 채우는 빈 함수로 시작).

- [ ] **Step 1: 실패하는 시험 작성** (`tools/me-test.mjs`: `python -m http.server 8129`를 띄우고 talk8128.mjs와 같은 CDP 도우미를 씀)
  - `기록 남김`: `#/want/1`에서 조건을 고르고 결과 화면이 나오면 `load("log").length === 1`, `ids.length === 3`, `by === "rules"`.
  - `기록 중복 없음`: 같은 결과 화면에서 `peakAgain()` 두 번, 다시 들어오기 한 번 → 여전히 1.
  - `대화창 기록`: `#/chat`에서 조건 6개를 끝내면 기록 1개 추가.
  - `찜`: `#/place/geomun-oreum`(있는 id로)에서 "가고 싶어요" 클릭 → `wishOf` = `"want"`, 다시 클릭 → `""`, "다녀왔어요" → `"been"`. 배우기 화면(`#/do/<첫 id>`)에도 버튼이 있음.
  - 375×812와 1280×800에서 넘침 0, 버튼 높이 ≥ 40.
- [ ] **Step 2:** `node tools/me-test.mjs` → 실패 확인.
- [ ] **Step 3:** 위 함수를 만들고 `pickResult`(결과가 있을 때와 none일 때), `talkResult`, `talkFromAi`(result/none)에서 `logOreum` 호출. `wishBar`를 `place`, `peakCard`, `talkCard`, `doOne`에 붙이고 `ACTS.wish` 추가.
- [ ] **Step 4:** 시험 통과 확인. 기존 `talk8128.mjs` 흐름도 오류 0.
- [ ] **Step 5:** 커밋 "오름 추천 기록과 찜을 기기에 남김".

### Task 3: 내 기록 화면과 고르기 상자

**Files:** Modify `index.html`, `tools/me-test.mjs`

**Consumes:** `load("log")`, `load("saved")`, `month()`, `myTown()`, `wishBar`
**Produces:** `SCREENS.me`; `mode(): "local"|"cloud"|null` (`load("mode")`); `chooseBox(): string`

- [ ] **Step 1: 실패하는 시험**
  - `고르기 한 번`: 처음 `#/`에 "어떻게 쓸까요?" 상자가 있고 "로그인 없이 쓸래요" 클릭 → `load("mode") === "local"`, 다시 그려도 상자 없음. "로그인하고 쓸래요" → `location.hash === "#/me"`.
  - `내 기록 보기`: 기록 2개, 찜 2개(want 1, been 1), 동네 함덕을 넣고 `#/me` → 추천 기록 2줄(날짜, 조건 요약, 오름 이름 3개), 찜이 "가고 싶어요"/"다녀왔어요"로 나뉨, 한 달 계획에 "함덕".
  - `비어 있을 때`: 아무 기록 없이 `#/me` → "아직 남긴 기록이 없어요" 문구와 오름 찾기 링크.
  - `모두 지우기`: 확인 단계를 거쳐 log, saved, plan 관련 키가 비워짐(다른 설정은 남음).
  - `저장 막힘`: `localStorage.setItem`을 throw하게 바꾼 뒤 기록 1개 남기고 `#/me` → 오류 없이 1줄.
  - 375/1280 넘침 0.
- [ ] **Step 2:** 실패 확인.
- [ ] **Step 3:** `#/me` 화면(제목 "내 기록", 웹은 `cols`로 왼쪽 로그인 상태·오른쪽 기록), `chooseBox`를 `intro`와 `home`에 붙이고, 홈·소개에 `go("#/me", "내 기록 볼래요")`. 로그인 칸은 Task 4가 채우므로 지금은 "로그인 준비 중" 자리만.
- [ ] **Step 4:** 통과 확인.
- [ ] **Step 5:** 커밋 "내 기록 화면과 쓰는 방법 고르기를 더함".

### Task 4: 로그인과 서버 동기화

**Files:** Modify `index.html`, `tools/me-test.mjs`

**Produces:** `cloud` 객체
```
cloud.start(): Promise<boolean>        // 불러오기·세션 확인. 실패하면 false
cloud.user(): {id: string} | null
cloud.sendLink(email: string): Promise<{ok: boolean, why?: string}>
cloud.signOut(): Promise<void>
cloud.pull(): Promise<{log: object[], saved: object, plan: object|null}>
cloud.push(kind: "log"|"saved"|"plan", value): Promise<void>
cloud.wipe(): Promise<void>
```
`window.SALAM_CLOUD_FAKE`가 있으면 그 객체를 그대로 `cloud`로 써요. 이메일은 `sendLink`에만 쓰고 어디에도 저장하지 않아요.

- [ ] **Step 1: 실패하는 시험** (가짜 cloud는 시험 안에서 메모리 객체로 만들어 `addScriptToEvaluateOnNewDocument`로 넣음)
  - `링크 보내기`: `#/me`에서 이메일 입력 → 가짜 `sendLink`가 그 값으로 한 번 불림, "메일을 보냈어요. 이 브라우저에서 링크를 열어 주세요." 표시. 잘못된 이메일 형식이면 부르지 않음.
  - `처음 로그인 합치기`: 기기에 찜 A, 계정에 찜 B와 한 달 계획(동네 애월), 기기 동네 함덕인 상태로 로그인 → "이 기기에 있는 기록을 계정에 옮길까요?" → "옮길래요" → 찜 A·B 둘 다, 계획은 묻는 칸에서 고른 쪽(함덕)이 계정과 기기 모두에.
  - `쓸 때마다 올림`: 로그인 상태에서 찜 클릭 → 가짜 `push("saved", …)` 1번. 오름 결과 → `push("log", …)` 1번. 동네 바꿈 → `push("plan", …)`.
  - `앱 열 때 가져옴`: 계정에만 있는 기록이 새로고침 뒤 `#/me`에 보임.
  - `로그아웃`: 로그아웃 뒤 기기 기록은 남고 push가 불리지 않음.
  - `cloud 실패`: `SALAM_CLOUD.url`을 닿지 않는 주소로 두고 "로그인하고 쓸래요" → "지금은 로그인할 수 없어요. 이 기기에는 그대로 남아요." 표시, 홈·오름 찾기 정상.
  - `링크 오류`: 주소에 `#error_description=...`가 붙어 열리면 "로그인 링크가 열리지 않았어요. 링크를 요청한 같은 브라우저에서 다시 열어 주세요." 표시.
  - `모두 지우기`(로그인 상태): `wipe` 1번, 기기 기록도 비움.
- [ ] **Step 2:** 실패 확인.
- [ ] **Step 3:** `cloud`를 만들어요. 진짜 쪽은 `import("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm")`, `createClient(url, key, { auth: { flowType: "pkce", detectSessionInUrl: true } })`, `signInWithOtp({ email, options: { emailRedirectTo: location.origin + location.pathname + "#/me" } })`. `push`는 `upsert`(log는 `onConflict: "user_id,key"`, saved는 state가 ""이면 delete). `onRecord`가 로그인 상태면 `cloud.push`를 부르고 실패는 조용히 넘겨 다음 `pull` 때 다시 맞춰요. 한 달 계획은 `month`, `town`, `compare`, `cost`, `living`, `plan` 키를 묶은 하나의 `data`.
- [ ] **Step 4:** 통과 확인. Task 2·3 시험과 `talk8128.mjs`도 다시 통과.
- [ ] **Step 5:** 커밋 "로그인하면 기록을 Supabase에 저장하고 다시 불러옴".

### Task 5: 실제 확인과 문서

**Files:** Modify `docs/로그인과기록.md`, `docs/화면목록.md`, `docs/기획서.md`, `$S/slides.py` → `slides.html`

- [ ] **Step 1:** 사용자에게 Supabase 대시보드 Authentication → URL Configuration에 Site URL `https://eprotor.github.io/jeju-bootcamp/jeju-onemonth/`와 Redirect URL(같은 주소, `http://127.0.0.1:8129/**`)을 넣어 달라고 요청해요(이 도구로는 바꿀 수 없음).
- [ ] **Step 2:** 실제 프로젝트로 `execute_sql` 확인: 익명 select 0줄, 정책 12개.
- [ ] **Step 3:** 이메일 로그인 실제 시험은 사용자가 자기 이메일로 해요(제가 이메일이나 링크를 다루지 않음). 결과를 받아 기록해요.
- [ ] **Step 4:** 문서 반영(화면목록 "13. 내 기록", 기획서 v59 행과 4-3 표, 설계 문서의 "지금 상태"), 발표자료 버전 올리기.
- [ ] **Step 5:** 비밀 값 검사, 커밋, push.
