// 살암시민 서버의 몸통: 가입·로그인·"내 기록" API와, 관리자가 고친 자료를 덧씌운 data.json
// 내 컴퓨터(server/server.mjs)와 인터넷(api/index.mjs, Vercel)이 같은 코드를 써요.
// - 비밀번호는 저장하지 않고, 사람마다 다른 salt를 섞은 scrypt 해시만 저장해요. 해시는 원래 비밀번호로 되돌릴 수 없어요.
// - 기록은 로그인한 사람 것만 읽고 지울 수 있어요.
// - 가입자는 '일반(user)'과 '관리자(admin)'로 나뉘어요. 가입 화면은 언제나 일반이고, 관리자는 node server/admin-add.mjs 로만 만들어요.
// - 관리자 기능은 server/admin.mjs에 있어요. 요청마다 서버가 관리자인지 다시 확인해요.
import { randomBytes } from "node:crypto";
import { USERNAME, ROLES, readJson, change, USERS, RECORDS, hashOf, same, DUMMY, newSalt, newId, issueToken, who, dropToken, dropUserTokens, tooMany, findLogin, isDuplicate, withToken } from "./store.mjs";
import { makeAdmin, dataJson } from "./admin.mjs";

const TYPES = ["oreum", "saved", "plan"];
const MAX_RECORDS = 500; // 보안: 한 회원이 기록을 끝없이 만들어 저장 공간을 채우지 못하게 해요
const roleOf = (user) => (ROLES.includes(user.role) ? user.role : "user"); // 구분이 없으면 일반이에요

// ---------- 기록 내용 확인 ----------
const str = (v, max = 100) => typeof v === "string" && v.length > 0 && v.length <= max;
const CHECK = {
  oreum: (d) => str(d.day, 20) && d.q && typeof d.q === "object" && !Array.isArray(d.q) && Array.isArray(d.ids) && d.ids.length <= 3 && d.ids.every((x) => str(x)) && ["ai", "rules"].includes(d.by) && typeof d.none === "boolean" && str(d.key, 1000),
  saved: (d) => str(d.placeId) && ["oreum", "learn", "taste"].includes(d.kind) && ["want", "been"].includes(d.state),
  plan: (d) => !Array.isArray(d),
};
const mine = ({ userId, ...r }) => r; // 화면에는 누구 기록인지 번호를 보내지 않아요

// ---------- 요청 처리 ----------
export class Say extends Error { constructor(status, text) { super(text); this.status = status; } }
async function bodyOf(req, limit = 8 * 1024) {
  let size = 0; const parts = [];
  for await (const c of req) { size += c.length; if (size > limit) throw new Say(413, "보낸 내용이 너무 커요."); parts.push(c); }
  try { const v = JSON.parse(Buffer.concat(parts).toString("utf8") || "{}"); if (v && typeof v === "object") return v; } catch {}
  throw new Say(400, "보낸 내용을 읽을 수 없어요.");
}
const admin = makeAdmin({ Say, bodyOf, who, dropUserTokens });
async function need(req) { const u = await who(req); if (!u) throw new Say(401, "로그인이 필요해요."); return u; }
// 시도 횟수를 셀 주소: Vercel에서는 앞단이 알려 준 주소, 내 컴퓨터에서는 접속한 주소
const ipOf = (req) => (process.env.VERCEL ? String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() : req.socket?.remoteAddress) || "?";

export async function api(req, route, query) {
  const method = req.method;
  if (route.startsWith("admin/")) return admin(req, route.slice(6), query);
  if (route === "health" && method === "GET") return [200, { ok: true }];
  if ((route === "signup" || route === "login") && method === "POST") {
    if (await tooMany(ipOf(req))) throw new Say(429, "잠시 뒤에 다시 해 주세요.");
    const { username, password } = await bodyOf(req);
    if (route === "signup") {
      if (typeof username !== "string" || !USERNAME.test(username)) throw new Say(400, "아이디는 영문 소문자, 숫자, _로 4~20자예요.");
      if (typeof password !== "string" || password.length < 8 || password.length > 64) throw new Say(400, "비밀번호는 8~64자예요.");
      const salt = newSalt(), passwordHash = await hashOf(password, salt);
      const taken = () => new Say(409, "이미 있는 아이디예요. 다른 아이디를 써 주세요.");
      if (await findLogin(username)) throw taken();
      const user = await change(...USERS, (db) => {
        if (db.users.some((u) => u.username === username)) throw taken();
        const u = { id: newId("u_"), username, role: "user", passwordHash, salt, createdAt: new Date().toISOString() };
        db.users.push(u); return u;
      }).catch((e) => { throw isDuplicate(e) ? taken() : e; }); // 동시에 같은 아이디로 가입하면 데이터베이스가 막아요
      return [201, { token: await issueToken(user), username, role: "user" }];
    }
    const user = await findLogin(username);
    const ok = await same(password, user || DUMMY);
    if (!user || !ok) throw new Say(401, "아이디나 비밀번호가 맞지 않아요.");
    if (user.blocked) throw new Say(403, "이 계정은 지금 쓸 수 없어요.");
    return [200, { token: await issueToken(user), username, role: roleOf(user) }];
  }
  if (route === "logout" && method === "POST") { const u = await need(req); await dropToken(u.token); return [200, { ok: true }]; }
  if (route === "me" && method === "GET") {
    const u = await need(req), user = (await readJson(...USERS)).users.find((x) => x.id === u.userId);
    if (!user || user.blocked) { await dropToken(u.token); throw new Say(401, "로그인이 필요해요."); }
    return [200, { username: user.username, role: roleOf(user) }];
  }
  if (route === "records" && method === "GET") {
    const u = await need(req), db = await readJson(...RECORDS);
    return [200, { records: db.records.filter((r) => r.userId === u.userId).reverse().map(mine) }];
  }
  if (route === "records" && method === "POST") {
    const u = await need(req), { type, data } = await bodyOf(req);
    if (!TYPES.includes(type) || !data || typeof data !== "object" || !CHECK[type](data)) throw new Say(400, "기록 내용이 맞지 않아요.");
    if (JSON.stringify(data).length > 4000) throw new Say(413, "기록이 너무 커요.");
    const [status, rec] = await change(...RECORDS, (db) => {
      const old = type === "oreum" && db.records.find((r) => r.userId === u.userId && r.type === "oreum" && r.data.key === data.key);
      if (old) return [200, old]; // 같은 추천은 한 번만 남겨요
      if (db.records.filter((r) => r.userId === u.userId).length >= MAX_RECORDS) throw new Say(409, `기록은 ${MAX_RECORDS}개까지 남길 수 있어요. 오래된 기록을 지워 주세요.`);
      const r = { id: "r_" + randomBytes(8).toString("hex"), userId: u.userId, type, createdAt: new Date().toISOString(), data };
      db.records.push(r); return [201, r];
    });
    return [status, mine(rec)];
  }
  const one = /^records\/(r_[0-9a-f]{16})$/.exec(route);
  if (one && method === "GET") {
    const u = await need(req), r = (await readJson(...RECORDS)).records.find((x) => x.id === one[1] && x.userId === u.userId);
    if (!r) throw new Say(404, "기록을 찾지 못했어요.");
    return [200, mine(r)];
  }
  if (one && method === "DELETE") {
    const u = await need(req);
    await change(...RECORDS, (db) => {
      const i = db.records.findIndex((x) => x.id === one[1] && x.userId === u.userId);
      if (i < 0) throw new Say(404, "기록을 찾지 못했어요.");
      db.records.splice(i, 1);
    });
    return [200, { ok: true }];
  }
  throw new Say(404, "없는 주소예요.");
}

// API와 data.json을 맡아요. 맡지 않는 주소면 null이에요. 결과는 [상태, 내용]
export async function handle(req, pathname, query) {
  const token = /^Bearer ([0-9a-f]{64})$/.exec(req.headers.authorization || "")?.[1];
  return withToken(token, () => route(req, pathname, query)); // 데이터베이스가 "지금 누구인지" 알 수 있게 해요
}
async function route(req, pathname, query) {
  if (pathname.startsWith("/api/")) return api(req, pathname.slice(5), query);
  if (req.method === "GET" && pathname === "/data.json") return [200, await dataJson()]; // 관리자가 고친 자료를 덧씌워요
  return null;
}
