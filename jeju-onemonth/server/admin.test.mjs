// 관리자 기능 시험: node --test server/  (jeju-onemonth 폴더에서)
// 빈 임시 폴더를 data로 써서 진짜 가입자 파일은 건드리지 않아요.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { stored, put, closeDb } from "./peek.mjs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const DATA = mkdtempSync(join(tmpdir(), "salam-admin-")), PORT = 8142, U = `http://127.0.0.1:${PORT}/`;
const env = { ...process.env, SALAM_DATA: DATA, PORT: String(PORT) };
let server;
const call = async (path, { method = "GET", body, token } = {}) => {
  const r = await fetch(U + "api/" + path, { method, headers: { "content-type": "application/json", ...(token && { authorization: "Bearer " + token }) }, body: body && JSON.stringify(body) });
  return { status: r.status, json: await r.json().catch(() => null) };
};
const raw = async (path, token) => (await fetch(U + "api/" + path, { headers: { authorization: "Bearer " + token } })).text();
const file = (n) => stored(DATA, n);
const addAdmin = (name, pw) => spawnSync(process.execPath, ["server/admin-add.mjs", name], { env, input: pw + "\n", encoding: "utf8" });
const dataJson = async () => (await fetch(U + "data.json")).json();
const login = async (username, password) => (await call("login", { method: "POST", body: { username, password } })).json?.token;

before(async () => {
  server = spawn(process.execPath, ["server/server.mjs"], { env, stdio: "ignore" });
  for (let i = 0; i < 40; i++) { if (await fetch(U + "api/health").then((r) => r.ok).catch(() => false)) return; await new Promise((r) => setTimeout(r, 100)); }
  throw new Error("서버가 뜨지 않았어요");
});
after(async () => { server.kill(); await closeDb(); });

let admin, kim, lee, kimId, leeId, adminId;
test("관리자 계정: 가입자 정보 안에 '관리자'로, 명령으로만 만듦", async () => {
  assert.equal(addAdmin("admin_lee", "short").status, 1, "짧은 비밀번호는 막음");
  const r = addAdmin("admin_lee", "halla-admin-1");
  assert.equal(r.status, 0, r.stderr);
  const [a] = (await file("users.json")).users;
  adminId = a.id;
  assert.equal(a.role, "admin");
  assert.match(a.passwordHash, /^scrypt\$[0-9a-f]{128}$/);
  assert.ok(!JSON.stringify(await file("users.json")).includes("halla-admin-1"));
  assert.equal(addAdmin("admin_lee", "another-pass1").status, 1, "같은 아이디는 막음");
});
test("가입 화면으로는 관리자를 만들 수 없음", async () => {
  const r = await call("signup", { method: "POST", body: { username: "jeju_kim", password: "orum-1234", role: "admin" } });
  assert.equal(r.status, 201);
  assert.equal(r.json.role, "user");
  kim = r.json.token;
  const u = (await file("users.json")).users.find((x) => x.username === "jeju_kim");
  kimId = u.id;
  assert.equal(u.role, "user", "몸에 role을 넣어도 일반");
  lee = (await call("signup", { method: "POST", body: { username: "jeju_lee", password: "halla-5678" } })).json.token;
  leeId = (await file("users.json")).users.find((x) => x.username === "jeju_lee").id;
  assert.equal(addAdmin("jeju_kim", "halla-admin-2").status, 1, "있는 회원 아이디로는 못 만듦");
});
test("로그인: 같은 칸으로, 관리자는 role이 admin", async () => {
  const r = await call("login", { method: "POST", body: { username: "admin_lee", password: "halla-admin-1" } });
  assert.equal(r.status, 200);
  assert.equal(r.json.role, "admin");
  admin = r.json.token;
  assert.equal((await call("me", { token: admin })).json.role, "admin");
  assert.equal((await call("me", { token: kim })).json.role, "user");
});
test("관리자 요청은 매번 서버에서 관리자인지 확인", async () => {
  assert.equal((await call("admin/users")).status, 401, "로그인 없이");
  const no = await call("admin/users", { token: kim });
  assert.equal(no.status, 403, "일반 회원");
  assert.equal(no.json.error, "관리자만 쓸 수 있어요.");
  for (const [m, p] of [["GET", "stats"], ["GET", "places"], ["GET", `users/${leeId}/records`], ["POST", `users/${leeId}/block`], ["DELETE", `users/${leeId}`], ["POST", "places"], ["PUT", "places/sarabong"], ["DELETE", "places/sarabong"], ["GET", "log"]])
    assert.equal((await call("admin/" + p, { method: m, token: kim, body: m === "GET" ? undefined : { confirm: true, blocked: true } })).status, 403, `${m} ${p}`);
  assert.equal((await call("admin/users", { token: admin })).status, 200);
  // 로그인한 뒤 파일에서 일반으로 바뀌면 같은 표로도 바로 막혀요
  const db = await file("users.json"); db.users.find((u) => u.id === adminId).role = "user"; await put(DATA, "users.json", db);
  assert.equal((await call("admin/users", { token: admin })).status, 403, "다시 확인");
  db.users.find((u) => u.id === adminId).role = "admin"; await put(DATA, "users.json", db);
  assert.equal((await call("admin/users", { token: admin })).status, 200);
});
const oreum = (ids, q, key, by = "rules", none = false) => ({ type: "oreum", data: { day: "2026-12-18", q, ids, by, none, key } });
const q1 = { area: "city", who: "alone", walk: "60", time: "120", mood: ["sunset"], rain: false };
test("회원 목록: 구분이 보이고 비밀번호 정보는 없음", async () => {
  for (const [tok, k] of [[kim, "a"], [kim, "b"], [lee, "c"]]) await call("records", { method: "POST", token: tok, body: oreum(["sarabong", "geum-oreum", "gunsan-oreum"], q1, k) });
  await call("records", { method: "POST", token: kim, body: oreum(["darangswi-oreum", "yongnuni-oreum", "saebyeol-oreum"], { ...q1, area: "east", mood: ["sea"] }, "d", "ai", true) });
  await call("records", { method: "POST", token: kim, body: { type: "saved", data: { placeId: "saebyeol-oreum", kind: "oreum", state: "want" } } });
  const r = await call("admin/users", { token: admin });
  assert.equal(r.json.total, 3);
  const k = r.json.users.find((u) => u.username === "jeju_kim");
  assert.deepEqual(Object.keys(k).sort(), ["blocked", "createdAt", "id", "lastAt", "records", "role", "username"]);
  assert.equal(k.role, "user");
  assert.equal(r.json.users.find((u) => u.username === "admin_lee").role, "admin");
  assert.equal(k.records, 4);
  assert.ok(!/passwordHash|salt|scrypt|orum-1234|halla/.test(await raw("admin/users", admin)));
});
test("회원별 이용 기록", async () => {
  const r = await call(`admin/users/${kimId}/records`, { token: admin });
  assert.equal(r.status, 200);
  assert.equal(r.json.username, "jeju_kim");
  assert.equal(r.json.records.length, 4);
  assert.deepEqual(Object.keys(r.json.records[0]).sort(), ["createdAt", "data", "id", "type"]);
  assert.equal(r.json.records[0].type, "saved", "새것부터");
  assert.ok(!/passwordHash|salt|scrypt|userId/.test(await raw(`admin/users/${kimId}/records`, admin)));
  assert.equal((await call("admin/users/u_0000000000000000/records", { token: admin })).status, 404);
});
test("통계: 합계만, 3건보다 적으면 적음", async () => {
  const s = (await call("admin/stats?days=all", { token: admin })).json;
  assert.equal(s.oreumLogs, 4);
  assert.deepEqual(s.topOreum.find((x) => x.id === "sarabong"), { id: "sarabong", n: 3 });
  assert.deepEqual(s.topOreum.find((x) => x.id === "darangswi-oreum"), { id: "darangswi-oreum", n: null });
  assert.deepEqual(s.by, { ai: null, rules: 3 });
  assert.equal(s.noMatch[0].q.area, "east");
  assert.equal((await call("admin/stats?days=abc", { token: admin })).status, 400);
});
test("회원 막기·풀기, 관리자 계정은 못 막고 못 지움", async () => {
  assert.equal((await call(`admin/users/${adminId}/block`, { method: "POST", token: admin, body: { blocked: true } })).status, 400);
  assert.equal((await call(`admin/users/${adminId}`, { method: "DELETE", token: admin, body: { confirm: true } })).status, 400);
  assert.equal((await call(`admin/users/${kimId}/block`, { method: "POST", token: admin, body: { blocked: true } })).status, 200);
  assert.equal((await call("records", { token: kim })).status, 401, "쓰던 표도 끊김");
  assert.equal((await call("login", { method: "POST", body: { username: "jeju_kim", password: "orum-1234" } })).status, 403);
  await call(`admin/users/${kimId}/block`, { method: "POST", token: admin, body: { blocked: false } });
  kim = await login("jeju_kim", "orum-1234");
  assert.ok(kim);
});
test("회원 지우기: 확인 없이 안 됨, 기록도 지움", async () => {
  assert.equal((await call(`admin/users/${leeId}`, { method: "DELETE", token: admin })).status, 400, "확인 없이");
  assert.equal((await call(`admin/users/${leeId}`, { method: "DELETE", token: admin, body: { confirm: true } })).status, 200);
  assert.equal((await call("records", { token: lee })).status, 401);
  assert.ok((await file("records.json")).records.every((r) => r.userId === kimId));
});
test("자료 수정: 확인 없이 안 됨, data.json에 덧씌움", async () => {
  const before = readFileSync("data.json", "utf8");
  const one = await call("admin/places/seongsan-ilchulbong", { token: admin });
  assert.equal(one.json.fields.priceAdult, 5000);
  assert.equal(one.json.fields.name, "성산일출봉");
  assert.equal((await call("admin/places/seongsan-ilchulbong", { method: "PUT", token: admin, body: { fields: { priceAdult: 6000 } } })).status, 400, "확인 없이");
  const r = await call("admin/places/seongsan-ilchulbong", { method: "PUT", token: admin, body: { fields: { priceAdult: 6000, good: "해돋이 명소예요.", checked: "2026-12-20" }, note: "공식 요금표로 고침", confirm: true } });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const x = (await dataJson()).items.find((i) => i.id === "seongsan-ilchulbong");
  assert.equal(x.price.adult, 6000);
  assert.equal(x.price.youth, 2500);
  assert.equal(x.good, "해돋이 명소예요.");
  assert.equal(readFileSync("data.json", "utf8"), before, "원본 data.json은 그대로");
  for (const fields of [{ checked: "어제" }, { source: "javascript:alert(1)" }, { priceAdult: -1 }, { name: "" }, { lat: 33.1 }])
    assert.equal((await call("admin/places/seongsan-ilchulbong", { method: "PUT", token: admin, body: { fields, confirm: true } })).status, 400, JSON.stringify(fields));
});
const newPlace = { type: "place", id: "test-library", name: "시험 도서관", area: "city", region: "제주시내", address: "제주특별자치도 제주시 시험로 1", lat: 33.5, lng: 126.53, good: "비 오는 날 책을 읽기 좋아요.", but: "주말에는 붐벼요.", place: "indoor", weatherRain: "good", weatherWind: "good", source: "https://example.org/library", checked: "2026-12-20", fields: { hoursOpen: "09:00", hoursClose: "18:00", priceAdult: 0 } };
const newOreum = { type: "oreum", id: "test-oreum", name: "시험오름", area: "west", region: "애월", address: "제주특별자치도 제주시 애월읍 시험리", lat: 33.42, lng: 126.35, good: "노을이 좋아요.", but: "그늘이 없어요.", zone: "서", level: "쉬움", timeOf: "정상까지", walkMin: 15, walkMax: 20, with: ["혼자", "가족"], moods: ["노을", "바다 전망"], rainOk: false, rainWhy: "흙길이 미끄러워요.", intro: "바다 노을을 보는 낮은 오름이에요.", source: "https://example.org/oreum", checked: "2026-12-20" };
test("자료 추가: 확인 없이 안 됨, 앱이 읽는 모양으로", async () => {
  assert.equal((await call("admin/places", { method: "POST", token: admin, body: newPlace })).status, 400, "확인 없이");
  for (const bad of [{ id: "Bad Id" }, { name: "" }, { lat: 40 }, { area: "moon" }, { type: "experience" }, { source: "http://x" }, { weatherRain: "sunny" }])
    assert.equal((await call("admin/places", { method: "POST", token: admin, body: { ...newPlace, ...bad, confirm: true } })).status, 400, JSON.stringify(bad));
  for (const bad of [{ moods: ["파티"] }, { with: [] }, { walkMin: 30, walkMax: 10 }, { level: "아주 어려움" }])
    assert.equal((await call("admin/places", { method: "POST", token: admin, body: { ...newOreum, ...bad, confirm: true } })).status, 400, JSON.stringify(bad));
  assert.equal((await call("admin/places", { method: "POST", token: admin, body: { ...newPlace, confirm: true } })).status, 201);
  assert.equal((await call("admin/places", { method: "POST", token: admin, body: { ...newOreum, confirm: true } })).status, 201);
  assert.equal((await call("admin/places", { method: "POST", token: admin, body: { ...newPlace, confirm: true } })).status, 409, "같은 id");
  assert.equal((await call("admin/places", { method: "POST", token: admin, body: { ...newPlace, id: "sarabong", confirm: true } })).status, 409, "원래 있는 id");
  const d = await dataJson(), orig = d.items.find((i) => i.id === "national-museum");
  assert.equal(d.count, 57);
  const p = d.items.find((i) => i.id === "test-library"), o = d.items.find((i) => i.id === "test-oreum");
  assert.deepEqual(Object.keys(p).sort(), Object.keys(orig).sort(), "원래 자료와 같은 칸");
  assert.equal(p.hours.open, "09:00");
  assert.equal(p.price.adult, 0);
  assert.equal(p.weather.rain, "good");
  assert.deepEqual(o.walkMinutes, { min: 15, max: 20 });
  assert.deepEqual(o.oreum.moods, ["노을", "바다 전망"]);
  assert.equal(o.oreum.rainOk, false);
  assert.ok(o.tags.includes("오름") && o.tags.includes("노을"));
  assert.equal(o.price.adult, null, "모르는 값은 null(확인 중)");
  assert.equal(readFileSync("data.json", "utf8").includes("test-library"), false, "원본에는 안 씀");
});
test("자료 삭제: 확인 없이 안 됨, 되돌릴 수 있음", async () => {
  assert.equal((await call("admin/places/sarabong", { method: "DELETE", token: admin })).status, 400, "확인 없이");
  assert.equal((await call("admin/places/sarabong", { method: "DELETE", token: admin, body: { confirm: true } })).status, 200);
  assert.ok(!(await dataJson()).items.some((i) => i.id === "sarabong"));
  const list = (await call("admin/places", { token: admin })).json.places;
  assert.equal(list.find((p) => p.id === "sarabong").deleted, true, "관리자 목록에는 지움으로 남음");
  assert.equal((await call("admin/places/sarabong/undo", { method: "POST", token: admin, body: { confirm: true } })).status, 200);
  assert.ok((await dataJson()).items.some((i) => i.id === "sarabong"), "되돌림");
  assert.equal((await call("admin/places/test-library", { method: "DELETE", token: admin, body: { confirm: true } })).status, 200);
  assert.ok(!(await dataJson()).items.some((i) => i.id === "test-library"));
  assert.equal((await call("admin/places/nowhere", { method: "DELETE", token: admin, body: { confirm: true } })).status, 404);
});
test("관리 기록", async () => {
  const acts = (await call("admin/log", { token: admin })).json.log.map((l) => l.action);
  for (const a of ["user.block", "user.unblock", "user.delete", "place.edit", "place.add", "place.delete", "place.undo"]) assert.ok(acts.includes(a), a);
  assert.equal((await call("admin/log", { method: "DELETE", token: admin })).status, 404);
});
test("보안: 자료 글에 HTML 꺾쇠(<, >)는 거절, 전화번호는 숫자·기호만", async () => {
  const put = (fields) => call("admin/places/seongsan-ilchulbong", { method: "PUT", token: admin, body: { fields, confirm: true } });
  for (const fields of [{ name: "<img src=x onerror=alert(1)>" }, { good: "좋아요<script>alert(1)</script>" }, { but: "a>b" }, { hoursNote: "<b>" }, { priceNote: "<i>" },
    { phone: '064" onmouseover="alert(1)' }, { phone: "javascript:alert(1)" }, { verify: [{ field: "<b>x</b>", why: "확인" }] }, { verify: [{ field: "요금", why: "<img src=x>" }] }])
    assert.equal((await put(fields)).status, 400, JSON.stringify(fields));
  assert.equal((await put({ good: '"해돋이" 명소예요.', phone: "064-783-0959" })).status, 200, "따옴표 글과 보통 전화번호는 괜찮아요");
  for (const bad of [{ name: "<script>alert(1)</script>" }, { address: "제주시 <b>1</b>" }, { region: "<i>애월</i>" }])
    assert.equal((await call("admin/places", { method: "POST", token: admin, body: { ...newPlace, id: "test-xss", ...bad, confirm: true } })).status, 400, JSON.stringify(bad));
  assert.equal((await call("admin/places", { method: "POST", token: admin, body: { ...newOreum, id: "test-xss-oreum", intro: "<img src=x onerror=alert(1)>", confirm: true } })).status, 400, "오름 소개");
});
test("로그아웃하면 관리자 기능도 끊김", async () => {
  await call("logout", { method: "POST", token: admin });
  assert.equal((await call("admin/users", { token: admin })).status, 401);
  for (const p of ["server/data/users.json", "server/admin-add.mjs", "server/data/admin-log.json"]) assert.equal((await fetch(U + p)).status, 404, p);
});
