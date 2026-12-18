// 관리자 기능 시험: node --test server/  (jeju-onemonth 폴더에서)
// 빈 임시 폴더를 data로 써서 진짜 가입자·관리자 파일은 건드리지 않아요.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const DATA = mkdtempSync(join(tmpdir(), "salam-admin-")), PORT = 8142, U = `http://127.0.0.1:${PORT}/`;
const env = { ...process.env, SALAM_DATA: DATA, PORT: String(PORT) };
let server;
const call = async (path, { method = "GET", body, token } = {}) => {
  const r = await fetch(U + "api/" + path, { method, headers: { "content-type": "application/json", ...(token && { authorization: "Bearer " + token }) }, body: body && JSON.stringify(body) });
  return { status: r.status, json: await r.json().catch(() => null), text: "" };
};
const raw = async (path, token) => (await fetch(U + "api/" + path, { headers: { authorization: "Bearer " + token } })).text();
const file = (n) => JSON.parse(readFileSync(join(DATA, n), "utf8"));
const addAdmin = (name, pw) => spawnSync(process.execPath, ["server/admin-add.mjs", name], { env, input: pw + "\n", encoding: "utf8" });
const dataJson = async () => (await fetch(U + "data.json")).json();

before(async () => {
  server = spawn(process.execPath, ["server/server.mjs"], { env, stdio: "ignore" });
  for (let i = 0; i < 40; i++) { if (await fetch(U + "api/health").then((r) => r.ok).catch(() => false)) return; await new Promise((r) => setTimeout(r, 100)); }
  throw new Error("서버가 뜨지 않았어요");
});
after(() => server.kill());

let admin, kim, lee, kimId, leeId;
test("관리자 만들기: 명령으로만, 비밀번호는 해시", () => {
  assert.equal(addAdmin("admin_lee", "short").status, 1, "짧은 비밀번호는 막음");
  const r = addAdmin("admin_lee", "halla-admin-1");
  assert.equal(r.status, 0, r.stderr);
  const [a] = file("admins.json").admins;
  assert.deepEqual(Object.keys(a).sort(), ["createdAt", "id", "passwordHash", "salt", "username"]);
  assert.match(a.passwordHash, /^scrypt\$[0-9a-f]{128}$/);
  assert.ok(!readFileSync(join(DATA, "admins.json"), "utf8").includes("halla-admin-1"));
  assert.equal(addAdmin("admin_lee", "another-pass").status, 1, "같은 아이디는 막음");
});
test("관리자 로그인: 회원과 따로", async () => {
  assert.equal((await call("admin/login", { method: "POST", body: { username: "admin_lee", password: "wrong-pass" } })).status, 401);
  const r = await call("admin/login", { method: "POST", body: { username: "admin_lee", password: "halla-admin-1" } });
  assert.equal(r.status, 200);
  admin = r.json.token;
  assert.equal((await call("admin/me", { token: admin })).json.username, "admin_lee");
  assert.equal((await call("login", { method: "POST", body: { username: "admin_lee", password: "halla-admin-1" } })).status, 401, "관리자 계정으로 회원 로그인 안 됨");
  kim = (await call("signup", { method: "POST", body: { username: "jeju_kim", password: "orum-1234" } })).json.token;
  lee = (await call("signup", { method: "POST", body: { username: "jeju_lee", password: "halla-5678" } })).json.token;
  assert.equal((await call("admin/users", { token: kim })).status, 401, "회원 표로는 관리자 기능 안 됨");
  assert.equal((await call("admin/users")).status, 401);
  assert.equal((await call("records", { token: admin })).status, 401, "관리자 표로 회원 기록 안 봄");
});
const oreum = (ids, q, key, by = "rules", none = false) => ({ type: "oreum", data: { day: "2026-12-18", q, ids, by, none, key } });
test("회원 현황: 비밀번호 정보는 안 보냄", async () => {
  const q1 = { area: "city", who: "alone", walk: "60", time: "120", mood: ["sunset"], rain: false };
  for (const [tok, k] of [[kim, "a"], [kim, "b"], [lee, "c"]]) await call("records", { method: "POST", token: tok, body: oreum(["sarabong", "geum-oreum", "gunsan-oreum"], q1, k) });
  await call("records", { method: "POST", token: kim, body: oreum(["darangswi-oreum", "yongnuni-oreum", "saebyeol-oreum"], { ...q1, area: "east", mood: ["sea"] }, "d", "ai", true) });
  await call("records", { method: "POST", token: kim, body: { type: "saved", data: { placeId: "saebyeol-oreum", kind: "oreum", state: "want" } } });
  const r = await call("admin/users", { token: admin });
  assert.equal(r.status, 200);
  assert.equal(r.json.total, 2);
  assert.equal(r.json.last7, 2);
  const k = r.json.users.find((u) => u.username === "jeju_kim");
  kimId = k.id; leeId = r.json.users.find((u) => u.username === "jeju_lee").id;
  assert.deepEqual(Object.keys(k).sort(), ["blocked", "createdAt", "id", "lastAt", "records", "username"]);
  assert.equal(k.records, 4);
  assert.equal(k.blocked, false);
  const text = await raw("admin/users", admin);
  assert.ok(!/passwordHash|salt|scrypt|orum-1234/.test(text), "해시·salt가 응답에 없음");
});
test("통계: 합계만, 3건보다 적으면 적음", async () => {
  const r = await call("admin/stats?days=all", { token: admin });
  assert.equal(r.status, 200);
  const s = r.json;
  assert.equal(s.oreumLogs, 4);
  assert.deepEqual(s.topOreum.find((x) => x.id === "sarabong"), { id: "sarabong", n: 3 });
  assert.deepEqual(s.topOreum.find((x) => x.id === "darangswi-oreum"), { id: "darangswi-oreum", n: null }, "1건은 적음(null)");
  assert.deepEqual(s.by, { ai: null, rules: 3 });
  assert.deepEqual(s.area.find((x) => x.key === "city"), { key: "city", n: 3 });
  assert.equal(s.noMatch.length, 1);
  assert.equal(s.noMatch[0].n, null);
  assert.equal(s.noMatch[0].q.area, "east");
  assert.deepEqual(s.topSaved.find((x) => x.id === "saebyeol-oreum"), { id: "saebyeol-oreum", want: null, been: null });
  assert.ok(!JSON.stringify(s).includes(kimId), "회원 번호가 통계에 없음");
  assert.equal((await call("admin/stats?days=7", { token: admin })).json.oreumLogs, 4);
  assert.equal((await call("admin/stats?days=abc", { token: admin })).status, 400);
});
test("회원 로그인 막기와 풀기", async () => {
  assert.equal((await call(`admin/users/${kimId}/block`, { method: "POST", token: admin, body: { blocked: true } })).status, 200);
  assert.equal((await call("records", { token: kim })).status, 401, "쓰던 표도 끊김");
  const no = await call("login", { method: "POST", body: { username: "jeju_kim", password: "orum-1234" } });
  assert.equal(no.status, 403);
  assert.equal(no.json.error, "이 계정은 지금 쓸 수 없어요.");
  await call(`admin/users/${kimId}/block`, { method: "POST", token: admin, body: { blocked: false } });
  const ok = await call("login", { method: "POST", body: { username: "jeju_kim", password: "orum-1234" } });
  assert.equal(ok.status, 200);
  kim = ok.json.token;
  assert.equal((await call("records", { token: kim })).json.records.length, 4, "막아도 기록은 그대로");
  assert.equal((await call(`admin/users/u_0000000000000000/block`, { method: "POST", token: admin, body: { blocked: true } })).status, 404);
});
test("회원 삭제: 그 회원 기록도 지움", async () => {
  assert.equal((await call(`admin/users/${leeId}`, { method: "DELETE", token: admin })).status, 200);
  assert.equal((await call("records", { token: lee })).status, 401);
  assert.equal(file("users.json").users.length, 1);
  assert.ok(file("records.json").records.every((r) => r.userId === kimId));
  assert.equal(file("records.json").records.length, 4);
});
test("자료 목록", async () => {
  const r = await call("admin/places", { token: admin });
  assert.equal(r.status, 200);
  assert.equal(r.json.places.length, 55);
  const s = r.json.places.find((p) => p.id === "seongsan-ilchulbong");
  assert.deepEqual(Object.keys(s).sort(), ["checked", "edited", "hidden", "id", "name", "type", "verify"]);
  assert.equal(s.verify, 1);
});
test("자료 고치기: data.json에 덧씌움, 원본 파일은 그대로", async () => {
  const before = readFileSync("data.json", "utf8");
  const one = await call("admin/places/seongsan-ilchulbong", { token: admin });
  assert.equal(one.json.fields.priceAdult, 5000);
  assert.equal(one.json.fields.hoursOpen, "06:00");
  const r = await call("admin/places/seongsan-ilchulbong", { method: "PUT", token: admin, body: { fields: { priceAdult: 6000, checked: "2026-12-20", verify: [] }, note: "공식 요금표로 고침" } });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const d = await dataJson();
  const x = d.items.find((i) => i.id === "seongsan-ilchulbong");
  assert.equal(x.price.adult, 6000);
  assert.equal(x.price.youth, 2500, "고치지 않은 값은 그대로");
  assert.equal(x.checked, "2026-12-20");
  assert.deepEqual(x.verify, []);
  assert.equal(readFileSync("data.json", "utf8"), before, "원본 data.json은 그대로");
  const e = file("places-edits.json").edits["seongsan-ilchulbong"];
  assert.equal(e.editedBy, "admin_lee");
  assert.equal(e.before.length, 1);
});
test("자료 고치기: 틀린 값과 못 고치는 항목은 막음", async () => {
  const bad = [{ checked: "어제" }, { source: "javascript:alert(1)" }, { priceAdult: -1 }, { hoursOpen: "25시" }, { lat: 33.1 }, { phone: "x".repeat(50) }, { verify: [{ field: "price" }] }];
  for (const fields of bad) assert.equal((await call("admin/places/seongsan-ilchulbong", { method: "PUT", token: admin, body: { fields } })).status, 400, JSON.stringify(fields));
  assert.equal((await call("admin/places/nowhere", { method: "PUT", token: admin, body: { fields: { phone: "064" } } })).status, 404);
  assert.equal((await call("admin/places/seongsan-ilchulbong", { method: "PUT", token: kim, body: { fields: { phone: "064" } } })).status, 401);
});
test("자료 숨기기와 되돌리기", async () => {
  await call("admin/places/seongsan-ilchulbong/hide", { method: "POST", token: admin, body: { hidden: true } });
  let d = await dataJson();
  assert.equal(d.items.length, 54);
  assert.equal(d.count, 54);
  assert.ok(!d.items.some((i) => i.id === "seongsan-ilchulbong"));
  assert.equal((await call("admin/places/seongsan-ilchulbong/undo", { method: "POST", token: admin })).status, 200);
  d = await dataJson();
  assert.equal(d.items.find((i) => i.id === "seongsan-ilchulbong").price.adult, 6000, "숨기기만 되돌림");
  await call("admin/places/seongsan-ilchulbong/undo", { method: "POST", token: admin });
  d = await dataJson();
  assert.equal(d.items.find((i) => i.id === "seongsan-ilchulbong").price.adult, 5000, "처음 값으로");
  assert.equal((await call("admin/places/seongsan-ilchulbong/undo", { method: "POST", token: admin })).status, 409, "더 되돌릴 것 없음");
});
test("관리 기록: 누가 무엇을 했는지, 화면에서 못 지움", async () => {
  const r = await call("admin/log", { token: admin });
  const acts = r.json.log.map((l) => l.action);
  for (const a of ["user.block", "user.unblock", "user.delete", "place.edit", "place.hide", "place.undo"]) assert.ok(acts.includes(a), a);
  assert.ok(r.json.log.every((l) => l.admin === "admin_lee"));
  assert.equal(r.json.log[0].action, "place.undo", "새것부터");
  assert.ok(r.json.log.some((l) => l.note === "공식 요금표로 고침"));
  assert.equal((await call("admin/log", { method: "DELETE", token: admin })).status, 404);
  assert.ok(!/passwordHash|salt/.test(readFileSync(join(DATA, "admin-log.json"), "utf8")));
});
test("관리자 로그아웃", async () => {
  assert.equal((await call("admin/logout", { method: "POST", token: admin })).status, 200);
  assert.equal((await call("admin/users", { token: admin })).status, 401);
});
test("관리자 파일들은 화면 파일로 안 줌", async () => {
  for (const p of ["server/data/admins.json", "server/admin-add.mjs", "server/data/admin-log.json"]) assert.equal((await fetch(U + p)).status, 404, p);
  writeFileSync(join(DATA, "probe.txt"), "x");
});
