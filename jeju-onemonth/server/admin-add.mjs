// 관리자 계정 만들기: node server/admin-add.mjs 아이디
// 관리자는 화면에서 가입하지 않아요. 내 컴퓨터에서 이 명령으로만 만들어요.
// 비밀번호는 명령을 실행한 뒤 직접 입력해요(화면에 보이지 않아요). 파일에는 해시만 남아요.
import { USERNAME, ADMINS, change, hashOf, newSalt, newId } from "./store.mjs";

const fail = (text) => { console.error(text); process.exit(1); };
const username = process.argv[2];
if (!username || !USERNAME.test(username)) fail("아이디는 영문 소문자, 숫자, _로 4~20자예요. 예: node server/admin-add.mjs admin_lee");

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
if (password.length < 10 || password.length > 64) fail("관리자 비밀번호는 10~64자예요.");
const salt = newSalt(), passwordHash = await hashOf(password, salt);
try {
  await change(...ADMINS, (db) => {
    if (db.admins.some((a) => a.username === username)) throw new Error("이미 있는 관리자 아이디예요.");
    db.admins.push({ id: newId("a_"), username, passwordHash, salt, createdAt: new Date().toISOString() });
  });
} catch (e) { fail(e.message); }
console.log(`관리자 ${username}를 만들었어요. 테스트 서버에서 #/admin 으로 들어가요.`);
