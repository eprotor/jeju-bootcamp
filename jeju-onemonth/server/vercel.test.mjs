// Vercel 함수(api/index.mjs) 시험: vercel.json이 바꿔 준 주소(/api/index?__route=…)로 요청을 보내 봐요.
// 데이터베이스가 있어야 해서 node server/with-db.mjs 에서만 끝까지 돌아요. DATABASE_URL이 없으면 503만 확인해요.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { closeDb } from "./peek.mjs";

const hasDb = !!process.env.DATABASE_URL;
const fn = await import("../api/index.mjs");
// Vercel의 rewrite를 흉내 내요: /api/signup → /api/index?__route=signup, /data.json → __route=__data
const call = async (path, { method = "GET", body, token, ip = "203.0.113.7" } = {}) => {
  const [p, q = ""] = path.split("?");
  const route = p === "/data.json" ? "__data" : p.replace(/^\/api\//, "");
  const url = `https://salamsimin.example/api/index?__route=${encodeURIComponent(route)}${q ? "&" + q : ""}`;
  const req = new Request(url, { method, headers: { "content-type": "application/json", "x-forwarded-for": ip, ...(token && { authorization: "Bearer " + token }) }, body: body && JSON.stringify(body) });
  const res = await fn[method](req);
  return { status: res.status, json: await res.json() };
};
after(() => closeDb());

test("데이터베이스 설정이 없으면 503", { skip: hasDb }, async () => {
  assert.equal((await call("/api/health")).status, 503);
  const d = await call("/data.json");
  assert.equal(d.status, 200, "장소 자료는 데이터베이스 없이도 나와요");
  assert.ok(d.json.items.length > 0);
});

test("가입·로그인·기록·관리자·data.json이 함수로 돌아가요", { skip: !hasDb }, async () => {
  process.env.VERCEL = "1";
  assert.equal((await call("/api/health")).status, 200);
  const s = await call("/api/signup", { method: "POST", body: { username: "web_kim", password: "orum-1234", role: "admin" } });
  assert.equal(s.status, 201); assert.equal(s.json.role, "user");
  const kim = s.json.token;
  assert.equal((await call("/api/me", { token: kim })).json.username, "web_kim");
  const r = await call("/api/records", { method: "POST", token: kim, body: { type: "saved", data: { placeId: "sarabong", kind: "oreum", state: "want" } } });
  assert.equal(r.status, 201);
  assert.equal((await call(`/api/records/${r.json.id}`, { token: kim })).json.data.placeId, "sarabong");
  assert.equal((await call("/api/admin/users", { token: kim })).status, 403, "일반 계정은 관리자 요청 막힘");
  // 관리자: 데이터베이스에 명령으로 만들어요
  const add = spawnSync(process.execPath, ["server/admin-add.mjs", "web_admin"], { env: process.env, input: "halla-admin-1\n", encoding: "utf8" });
  assert.equal(add.status, 0, add.stderr);
  const admin = (await call("/api/login", { method: "POST", body: { username: "web_admin", password: "halla-admin-1" } })).json.token;
  const users = await call("/api/admin/users", { token: admin });
  assert.equal(users.status, 200); assert.equal(users.json.total, 2);
  assert.ok(!/passwordHash|salt|scrypt|orum-1234/.test(JSON.stringify(users.json)));
  const kimId = users.json.users.find((u) => u.username === "web_kim").id;
  assert.equal((await call(`/api/admin/users/${kimId}/records`, { token: admin })).json.records.length, 1, "슬래시가 여러 개인 주소");
  assert.equal((await call("/api/admin/stats?days=7", { token: admin })).json.days, "7", "물음표 뒤 값도 전해져요");
  // 자료 수정이 data.json에 덧씌워져요
  assert.equal((await call("/api/admin/places/seongsan-ilchulbong", { method: "PUT", token: admin, body: { fields: { priceAdult: 6000 }, confirm: true } })).status, 200);
  const d = await call("/data.json");
  assert.equal(d.status, 200);
  assert.equal(d.json.items.find((i) => i.id === "seongsan-ilchulbong").price.adult, 6000);
  assert.equal(JSON.parse(readFileSync("data.json", "utf8")).items.find((i) => i.id === "seongsan-ilchulbong").price.adult, 5000, "원본은 그대로");
  // 로그아웃하면 그 표는 못 써요 (표가 데이터베이스에 있어서 함수가 여러 개여도 같아요)
  await call("/api/logout", { method: "POST", token: kim });
  assert.equal((await call("/api/me", { token: kim })).status, 401);
  // 시도 횟수: 같은 주소에서 10분에 20번 넘게 로그인하면 429
  let last;
  for (let i = 0; i < 21; i++) last = await call("/api/login", { method: "POST", ip: "198.51.100.9", body: { username: "web_kim", password: "wrong-pass" } });
  assert.equal(last.status, 429);
  assert.equal((await call("/api/login", { method: "POST", ip: "198.51.100.10", body: { username: "web_kim", password: "orum-1234" } })).status, 200, "다른 주소는 괜찮아요");
  assert.equal((await call("/api/nowhere")).status, 404);
});
