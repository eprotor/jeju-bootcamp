// 관리자 계정 만들기: node server/admin-add.mjs 아이디
// 관리자는 가입 화면으로 만들 수 없어요. 내 컴퓨터에서 이 명령으로만 만들어요.
// 가입자 정보에 구분 role: "admin"으로 들어가요. 로그인은 일반 회원과 같은 칸으로 해요.
// DATABASE_URL(Supabase의 postgres 주소)을 함께 주면 인터넷의 가입자에, 없으면 내 컴퓨터의 server/data/users.json에 만들어요.
// 비밀번호는 명령을 실행한 뒤 직접 입력해요(화면에 보이지 않아요). 파일에는 해시만 남아요.
import { USERNAME, USERS, change, hashOf, newSalt, newId, closeDb, usesDb, asOwner, isDuplicate } from "./store.mjs";

const fail = async (text) => { console.error(text); await closeDb(); process.exit(1); };
const username = process.argv[2];
if (!username || !USERNAME.test(username)) await fail("아이디는 영문 소문자, 숫자, _로 4~20자예요. 예: node server/admin-add.mjs admin_lee");

function readPassword() {
  return new Promise((resolve) => {
    const input = process.stdin;
    if (!input.isTTY) { // 시험처럼 파이프로 줄 때
      let all = ""; input.setEncoding("utf8");
      input.on("data", (c) => (all += c)); input.on("end", () => resolve(all.split(/\r?\n/)[0]));
      return;
    }
    process.stdout.write("관리자 비밀번호(10자 이상): ");
    let pw = ""; input.setRawMode(true); input.resume(); input.setEncoding("utf8");
    input.on("data", (ch) => {
      if (ch === "\r" || ch === "\n") { input.setRawMode(false); input.pause(); process.stdout.write("\n"); resolve(pw); }
      else if (ch === "\u0003") process.exit(1);
      else if (ch === "\u007f" || ch === "\b") pw = pw.slice(0, -1);
      else pw += ch;
    });
  });
}

const password = await readPassword();
if (password.length < 10 || password.length > 64) await fail("관리자 비밀번호는 10~64자예요.");
const salt = newSalt(), passwordHash = await hashOf(password, salt);
try {
  await asOwner(() => change(...USERS, (db) => {
    if (db.users.some((u) => u.username === username)) throw new Error("이미 있는 아이디예요. 다른 아이디를 써 주세요.");
    db.users.push({ id: newId("u_"), username, role: "admin", passwordHash, salt, createdAt: new Date().toISOString() });
  }));
} catch (e) {
  if (isDuplicate(e)) await fail("이미 있는 아이디예요. 다른 아이디를 써 주세요.");
  // salam_app 주소로는 관리자를 만들 수 없어요(접근 규칙). Supabase의 postgres 주소로 실행해요
  if (e?.code === "42501") await fail("이 연결로는 관리자를 만들 수 없어요. docs/배포.md의 '관리자 계정 만들기'처럼 postgres 주소로 실행해 주세요.");
  await fail(e.message);
}
await closeDb();
console.log(`관리자 ${username}를 만들었어요(${usesDb() ? "데이터베이스" : "내 컴퓨터 파일"}). 테스트 서버의 "내 기록"에서 로그인하면 관리자 메뉴가 보여요.`);
