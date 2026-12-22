// 테스트 서버 시험: node --test server/  (jeju-onemonth 폴더에서)
// 빈 임시 폴더를 data로 써서 진짜 가입자 파일은 건드리지 않아요.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, existsSync } from "node:fs";
import { stored, usesDb, closeDb } from "./peek.mjs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const DATA = mkdtempSync(join(tmpdir(), "salam-data-")), PORT = 8141, U = `http://127.0.0.1:${PORT}/`;
let server;
const call = async (path, { method = "GET", body, token } = {}) => {
  const r = await fetch(U + "api/" + path, { method, headers: { "content-type": "application/json", ...(token && { authorization: "Bearer " + token }) }, body: body && JSON.stringify(body) });
  return { status: r.status, json: await r.json().catch(() => null) };
};
const users = async () => (await stored(DATA, "users.json")).users;
const records = async () => (await stored(DATA, "records.json")).records;

before(async () => {
  server = spawn(process.execPath, ["server/server.mjs"], { env: { ...process.env, SALAM_DATA: DATA, PORT: String(PORT) }, stdio: "ignore" });
  for (let i = 0; i < 40; i++) { if (await fetch(U + "api/health").then((r) => r.ok).catch(() => false)) return; await new Promise((r) => setTimeout(r, 100)); }
  throw new Error("서버가 뜨지 않았어요");
});
after(async () => { server.kill(); await closeDb(); });

let kim, lee, rec;
test("가입: 아이디와 비밀번호만 받고 비밀번호는 해시로 저장", async () => {
  const r = await call("signup", { method: "POST", body: { username: "jeju_kim", password: "orum-1234" } });
  assert.equal(r.status, 201);
  assert.equal(r.json.username, "jeju_kim");
  kim = r.json.token;
  const [u] = (await users());
  assert.deepEqual(Object.keys(u).sort(), ["createdAt", "id", "passwordHash", "role", "salt", "username"]);
  assert.equal(u.role, "user");
  assert.match(u.passwordHash, /^scrypt\$[0-9a-f]{128}$/);
  assert.ok(!JSON.stringify((await users())).includes("orum-1234"));
});
test("가입: 같은 아이디, 짧은 비밀번호, 이상한 아이디는 막음", async () => {
  assert.equal((await call("signup", { method: "POST", body: { username: "jeju_kim", password: "another-pass" } })).status, 409);
  assert.equal((await call("signup", { method: "POST", body: { username: "jeju_lee", password: "short" } })).status, 400);
  assert.equal((await call("signup", { method: "POST", body: { username: "Kim Jeju!", password: "orum-1234" } })).status, 400);
  assert.equal((await users()).length, 1);
});
test("로그인: 맞으면 토큰, 틀리면 401", async () => {
  assert.equal((await call("login", { method: "POST", body: { username: "jeju_kim", password: "wrong-pass" } })).status, 401);
  assert.equal((await call("login", { method: "POST", body: { username: "nobody", password: "orum-1234" } })).status, 401);
  const r = await call("login", { method: "POST", body: { username: "jeju_kim", password: "orum-1234" } });
  assert.equal(r.status, 200);
  assert.equal((await call("me", { token: r.json.token })).json.username, "jeju_kim");
  assert.equal((await call("me")).status, 401);
});
test("기록: 쓰고, 목록, 자세히", async () => {
  const data = { day: "2026-12-18", q: { area: "city", mood: ["sunset"] }, ids: ["sarabong", "gunsan-oreum", "geum-oreum"], by: "rules", none: false, key: "k1" };
  const r = await call("records", { method: "POST", token: kim, body: { type: "oreum", data } });
  assert.equal(r.status, 201);
  rec = r.json;
  assert.equal(rec.type, "oreum");
  assert.deepEqual(rec.data, data);
  const again = await call("records", { method: "POST", token: kim, body: { type: "oreum", data } });
  assert.equal(again.json.id, rec.id, "같은 추천은 한 번만");
  await call("records", { method: "POST", token: kim, body: { type: "saved", data: { placeId: "saebyeol-oreum", kind: "oreum", state: "want" } } });
  const list = await call("records", { token: kim });
  assert.equal(list.json.records.length, 2);
  assert.equal(list.json.records[0].type, "saved", "새것부터");
  assert.equal((await call("records/" + rec.id, { token: kim })).json.id, rec.id);
  assert.equal((await records())[0].userId.startsWith("u_"), true);
});
test("기록: 이상한 종류와 내용은 막음", async () => {
  assert.equal((await call("records", { method: "POST", token: kim, body: { type: "diary", data: {} } })).status, 400);
  assert.equal((await call("records", { method: "POST", token: kim, body: { type: "saved", data: { placeId: "x", kind: "oreum", state: "maybe" } } })).status, 400);
  assert.equal((await call("records", { method: "POST", token: kim, body: { type: "plan", data: { note: "x".repeat(9000) } } })).status, 413);
  assert.equal((await call("records", { method: "POST", body: { type: "plan", data: {} } })).status, 401);
});
test("기록: 남의 기록은 안 보이고 못 지움", async () => {
  lee = (await call("signup", { method: "POST", body: { username: "jeju_lee", password: "halla-5678" } })).json.token;
  assert.equal((await call("records", { token: lee })).json.records.length, 0);
  assert.equal((await call("records/" + rec.id, { token: lee })).status, 404);
  assert.equal((await call("records/" + rec.id, { method: "DELETE", token: lee })).status, 404);
  assert.equal((await call("records", { token: kim })).json.records.length, 2);
});
test("기록: 지우기", async () => {
  assert.equal((await call("records/" + rec.id, { method: "DELETE", token: kim })).status, 200);
  assert.equal((await call("records/" + rec.id, { token: kim })).status, 404);
  assert.equal((await records()).length, 1);
});
test("로그아웃하면 토큰을 못 씀", async () => {
  assert.equal((await call("logout", { method: "POST", token: lee })).status, 200);
  assert.equal((await call("records", { token: lee })).status, 401);
});
test("화면 파일은 주고, 비밀 파일과 data는 주지 않음", async () => {
  assert.equal((await fetch(U)).status, 200);
  assert.equal((await fetch(U + "index.html")).status, 200);
  for (const p of ["salamsimin/.env", "server/server.mjs", "../.gitignore", "%2e%2e/.gitignore", "server/data/users.json", ".git/config"]) assert.equal((await fetch(U + p)).status, 404, p);
  assert.ok(usesDb() ? (await users()).length > 0 : existsSync(join(DATA, "users.json")));
});

test("보안: 한 회원의 기록은 500개까지", async () => {
  const t = (await call("signup", { method: "POST", body: { username: "many_rec", password: "many-rec-1" } })).json.token;
  let ok = 0;
  for (let i = 0; i < 500; i++) if ((await call("records", { method: "POST", token: t, body: { type: "plan", data: { n: i } } })).status === 201) ok++;
  assert.equal(ok, 500);
  const over = await call("records", { method: "POST", token: t, body: { type: "plan", data: { n: 500 } } });
  assert.equal(over.status, 409);
  assert.equal((await call("records", { token: t })).json.records.length, 500);
});

test("보안: 화면을 다른 사이트에 끼워 넣지 못하게 하는 헤더와 CSP", async () => {
  const h = (await fetch(U)).headers, csp = h.get("content-security-policy") || "";
  assert.match(csp, /frame-ancestors 'none'/);
  assert.match(csp, /object-src 'none'/);
  assert.match(csp, /base-uri 'self'/);
  assert.equal(h.get("x-frame-options"), "DENY");
  assert.equal(h.get("x-content-type-options"), "nosniff");
  const v = JSON.parse(readFileSync("vercel.json", "utf8")).headers.find((x) => x.source === "/(.*)").headers;
  assert.equal(v.find((x) => x.key === "Content-Security-Policy")?.value, csp, "배포(vercel.json)와 같은 값");
});
