// 데이터베이스 접근 규칙(RLS) 시험: 서버 코드를 거치지 않고 표에 바로 요청해도 남의 데이터를 읽거나 고칠 수 없는지 봐요.
// node server/with-db.mjs 에서만 돌아요(DATABASE_URL과 SALAM_DB_ROLE이 있어야 해요).
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";

const on = !!process.env.DATABASE_URL && !!process.env.SALAM_DB_ROLE;
const { default: postgres } = await import("postgres");
const sql = on ? postgres(process.env.DATABASE_URL, { prepare: false, max: 1, onnotice: () => {} }) : null;
after(() => sql?.end({ timeout: 5 }));

const h = (t) => createHash("sha256").update(t).digest("hex");
const ROLLBACK = Symbol("rollback");
// role 계정으로, token을 가진 사람처럼 fn을 실행하고 결과를 돌려줘요. 바꾼 것은 모두 되돌려요
async function as(role, token, fn) {
  let out;
  try {
    await sql.begin(async (t) => {
      await t.unsafe(`set local role ${role}`);
      await t`select set_config('salam.token', ${token ? h(token) : ""}, true)`;
      out = await fn(t);
      throw ROLLBACK;
    });
  } catch (e) { if (e !== ROLLBACK) throw e; }
  return out;
}
const app = (token, fn) => as("salam_app", token, fn);
const u = (n) => "u_" + String(n).repeat(16), r = (n) => "r_" + String(n).repeat(16);

test("접근 규칙: 남의 데이터는 읽을 수도 고칠 수도 없어요", { skip: !on }, async () => {
  // 준비(주인 계정): 일반 회원 1·2, 관리자 3, 막힌 회원 4
  const hash = "scrypt$" + "a".repeat(128), until = new Date(Date.now() + 3600e3);
  for (const [n, role, blocked] of [[1, "user", false], [2, "user", false], [3, "admin", false], [4, "user", true]])
    await sql`insert into salam_users (id, username, password_hash, salt, role, blocked) values (${u(n)}, ${"rls_user" + n}, ${hash}, 'aa', ${role}, ${blocked})`;
  for (const n of [1, 2, 4]) await sql`insert into salam_records (id, user_id, type, data) values (${r(n)}, ${u(n)}, 'saved', '{"placeId":"x"}')`;
  for (const n of [1, 2, 3, 4]) await sql`insert into salam_sessions (token_hash, user_id, username, until) values (${h("t" + n)}, ${u(n)}, ${"rls_user" + n}, ${until})`;
  await sql`insert into salam_place_edits (place_id, fields) values ('sarabong', '{"priceAdult":1}')`;

  // 일반 회원 1
  assert.deepEqual((await app("t1", (t) => t`select id from salam_records`)).map((x) => x.id), [r(1)], "내 기록만 보여요");
  assert.deepEqual((await app("t1", (t) => t`select id from salam_users`)).map((x) => x.id), [u(1)], "회원 표에서는 내 줄만");
  await assert.rejects(app("t1", (t) => t`insert into salam_records (id, user_id, type, data) values (${r(5)}, ${u(2)}, 'saved', '{}')`), "남의 이름으로 기록을 못 남겨요");
  assert.equal((await app("t1", (t) => t`delete from salam_records where id = ${r(2)}`)).count, 0, "남의 기록을 못 지워요");
  assert.equal((await app("t1", (t) => t`update salam_users set blocked = true where id = ${u(2)}`)).count, 0, "일반 회원은 회원을 못 막아요");
  assert.equal((await app("t1", (t) => t`update salam_users set role = 'admin' where id = ${u(1)}`)).count, 0, "스스로 관리자가 될 수 없어요");
  await assert.rejects(app("t1", (t) => t`update salam_records set user_id = ${u(1)} where id = ${r(2)}`), "기록은 고칠 수 없어요(권한 없음)");
  await assert.rejects(app("t1", (t) => t`insert into salam_place_edits (place_id) values ('x')`), "장소 수정은 관리자만");
  assert.equal((await app("t1", (t) => t`select * from salam_admin_log`)).length, 0, "관리 기록은 못 봐요");
  await assert.rejects(app("t1", (t) => t`insert into salam_admin_log (admin, action) values ('rls_user1', 'user.block')`), "관리 기록을 못 남겨요");

  // 로그인 안 한 사람
  assert.equal((await app(null, (t) => t`select * from salam_users`)).length, 0);
  assert.equal((await app(null, (t) => t`select * from salam_records`)).length, 0);
  assert.equal((await app(null, (t) => t`select * from salam_place_edits`)).length, 1, "고친 장소는 앱 화면에 필요해서 보여요");
  await assert.rejects(app(null, (t) => t`insert into salam_users (id, username, password_hash, salt, role) values (${u(6)}, 'rls_sneak', ${hash}, 'aa', 'admin')`), "가입으로 관리자를 만들 수 없어요");
  assert.equal((await app(null, (t) => t`insert into salam_users (id, username, password_hash, salt) values (${u(6)}, 'rls_new', ${hash}, 'aa')`)).count, 1, "일반 가입은 돼요");
  assert.equal((await app(null, (t) => t`select * from salam_find_login('rls_user2')`))[0].id, u(2), "로그인은 아이디 하나로만 찾아요");

  // 막힌 회원 4: 표가 있어도 아무도 아니에요
  assert.equal((await app("t4", (t) => t`select * from salam_records`)).length, 0);

  // 관리자 3
  assert.equal((await app("t3", (t) => t`select * from salam_users`)).length, 4, "관리자는 모든 회원을 봐요");
  assert.equal((await app("t3", (t) => t`select * from salam_records`)).length, 3);
  assert.equal((await app("t3", (t) => t`update salam_users set blocked = true where id = ${u(1)}`)).count, 1, "일반 회원은 막을 수 있어요");
  assert.equal((await app("t3", (t) => t`update salam_users set blocked = true where id = ${u(3)}`)).count, 0, "관리자 계정은 못 막아요");
  await assert.rejects(app("t3", (t) => t`update salam_users set role = 'admin' where id = ${u(1)}`), "관리자가 다른 사람을 관리자로 못 바꿔요");
  assert.equal((await app("t3", (t) => t`insert into salam_place_edits (place_id) values ('x')`)).count, 1, "관리자는 장소를 고쳐요");
  await assert.rejects(app("t3", (t) => t`insert into salam_admin_log (admin, action) values ('someone_else', 'user.block')`), "관리 기록에 남의 이름은 못 써요");
  assert.equal((await app("t3", (t) => t`insert into salam_admin_log (admin, action) values ('rls_user3', 'user.block')`)).count, 1);
  await assert.rejects(app("t3", (t) => t`delete from salam_admin_log`), "관리 기록은 지울 수 없어요");
  const gone = await app("t3", async (t) => { await t`delete from salam_users where id = ${u(2)}`; return t`select id from salam_records where user_id = ${u(2)}`; });
  assert.equal(gone.length, 0, "회원을 지우면 그 회원의 기록도 지워져요");

  // 화면용 공개 키(anon) 계정은 어떤 표도 못 봐요
  for (const tbl of ["salam_users", "salam_records", "salam_place_edits", "salam_places_added", "salam_admin_log", "salam_sessions", "salam_tries"])
    await assert.rejects(as("anon", null, (t) => t`select 1 from ${t(tbl)}`), `anon: ${tbl}`);
  await assert.rejects(as("anon", null, (t) => t`select * from salam_find_login('rls_user1')`), "anon은 로그인 함수도 못 써요");
});
