// 살암시민 테스트 서버: 내 컴퓨터에서만 써요.  node server/server.mjs  →  http://127.0.0.1:8140/
// - 화면 파일(index.html 등)을 보여 주고, 아이디·비밀번호 가입과 로그인, "내 기록"을 맡아요.
// - 가입자는 data/users.json, 기록은 data/records.json에 저장해요. data 폴더는 GitHub에 올리지 않아요(.gitignore).
// - 비밀번호는 저장하지 않고, 사람마다 다른 salt를 섞은 scrypt 해시만 저장해요. 해시는 원래 비밀번호로 되돌릴 수 없어요.
// - 로그인 표(토큰)는 서버 메모리에만 있어요. 서버를 다시 켜면 다시 로그인해요.
// - 기록은 로그인한 사람 것만 읽고 지울 수 있어요.
import http from "node:http";
import { readFile, writeFile, rename, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { randomBytes, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scrypt = promisify(scryptCb);
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..");                         // jeju-onemonth 폴더
const DATA = path.resolve(process.env.SALAM_DATA || path.join(HERE, "data"));
const PORT = Number(process.env.PORT || 8140);
const HOST = "127.0.0.1";                                       // 내 컴퓨터에서만 열려요
const DAY = 24 * 60 * 60 * 1000, TOKEN_LIFE = 7 * DAY;
const USERNAME = /^[a-z0-9_]{4,20}$/;
const TYPES = ["oreum", "saved", "plan"];
const TYPE_MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".json": "application/json; charset=utf-8", ".css": "text/css; charset=utf-8", ".md": "text/markdown; charset=utf-8", ".webmanifest": "application/manifest+json", ".png": "image/png", ".webp": "image/webp", ".jpg": "image/jpeg", ".svg": "image/svg+xml", ".ico": "image/x-icon" };

// ---------- JSON 파일 ----------
let queue = Promise.resolve(); // 한 번에 하나씩 써서 파일이 섞이지 않게 해요
async function readJson(name, empty) {
  try { return JSON.parse(await readFile(path.join(DATA, name), "utf8")); } catch (e) { if (e.code === "ENOENT") return empty; throw e; }
}
function change(name, empty, fn) {
  const run = queue.then(async () => {
    const value = await readJson(name, empty), out = await fn(value);
    await mkdir(DATA, { recursive: true });
    const file = path.join(DATA, name), tmp = `${file}.${process.pid}.tmp`;
    await writeFile(tmp, JSON.stringify(value, null, 2));
    await rename(tmp, file); // 쓰다가 꺼져도 예전 파일이 남아요
    return out;
  });
  queue = run.catch(() => {});
  return run;
}
const USERS = ["users.json", { users: [] }], RECORDS = ["records.json", { records: [] }];

// ---------- 비밀번호 ----------
const hashOf = async (password, salt) => "scrypt$" + (await scrypt(password, Buffer.from(salt, "hex"), 64)).toString("hex");
async function same(password, user) {
  const a = Buffer.from(await hashOf(password, user.salt)), b = Buffer.from(user.passwordHash);
  return a.length === b.length && timingSafeEqual(a, b);
}
const DUMMY = { salt: "00".repeat(16), passwordHash: "scrypt$" + "0".repeat(128) }; // 없는 아이디도 같은 시간이 걸리게

// ---------- 로그인 표 ----------
const tokens = new Map(); // 토큰 → { userId, username, until }
function issue(user) {
  const token = randomBytes(32).toString("hex");
  tokens.set(token, { userId: user.id, username: user.username, until: Date.now() + TOKEN_LIFE });
  return token;
}
function who(req) {
  const m = /^Bearer ([0-9a-f]{64})$/.exec(req.headers.authorization || ""), t = m && tokens.get(m[1]);
  if (!t) return null;
  if (t.until < Date.now()) { tokens.delete(m[1]); return null; }
  return { ...t, token: m[1] };
}
// 비밀번호를 마구 넣어 보지 못하게: 한 주소에서 10분에 20번까지
const tries = new Map();
function tooMany(ip) {
  const now = Date.now(), list = (tries.get(ip) || []).filter((t) => now - t < 10 * 60 * 1000);
  list.push(now); tries.set(ip, list);
  return list.length > 20;
}

// ---------- 기록 내용 확인 ----------
const str = (v, max = 100) => typeof v === "string" && v.length > 0 && v.length <= max;
const CHECK = {
  oreum: (d) => str(d.day, 20) && d.q && typeof d.q === "object" && !Array.isArray(d.q) && Array.isArray(d.ids) && d.ids.length <= 3 && d.ids.every((x) => str(x)) && ["ai", "rules"].includes(d.by) && typeof d.none === "boolean" && str(d.key, 1000),
  saved: (d) => str(d.placeId) && ["oreum", "learn", "taste"].includes(d.kind) && ["want", "been"].includes(d.state),
  plan: (d) => !Array.isArray(d),
};
const mine = ({ userId, ...r }) => r; // 화면에는 누구 기록인지 번호를 보내지 않아요

// ---------- 요청 처리 ----------
class Say extends Error { constructor(status, text) { super(text); this.status = status; } }
async function bodyOf(req, limit = 8 * 1024) {
  let size = 0; const parts = [];
  for await (const c of req) { size += c.length; if (size > limit) throw new Say(413, "보낸 내용이 너무 커요."); parts.push(c); }
  try { const v = JSON.parse(Buffer.concat(parts).toString("utf8") || "{}"); if (v && typeof v === "object") return v; } catch {}
  throw new Say(400, "보낸 내용을 읽을 수 없어요.");
}
function need(req) { const u = who(req); if (!u) throw new Say(401, "로그인이 필요해요."); return u; }

async function api(req, route) {
  const method = req.method;
  if (route === "health" && method === "GET") return [200, { ok: true }];
  if ((route === "signup" || route === "login") && method === "POST") {
    if (tooMany(req.socket.remoteAddress)) throw new Say(429, "잠시 뒤에 다시 해 주세요.");
    const { username, password } = await bodyOf(req);
    if (route === "signup") {
      if (typeof username !== "string" || !USERNAME.test(username)) throw new Say(400, "아이디는 영문 소문자, 숫자, _로 4~20자예요.");
      if (typeof password !== "string" || password.length < 8 || password.length > 64) throw new Say(400, "비밀번호는 8~64자예요.");
      const salt = randomBytes(16).toString("hex"), passwordHash = await hashOf(password, salt);
      const user = await change(...USERS, (db) => {
        if (db.users.some((u) => u.username === username)) throw new Say(409, "이미 있는 아이디예요. 다른 아이디를 써 주세요.");
        const u = { id: "u_" + randomBytes(8).toString("hex"), username, passwordHash, salt, createdAt: new Date().toISOString() };
        db.users.push(u); return u;
      });
      return [201, { token: issue(user), username }];
    }
    const db = await readJson(...USERS), user = typeof username === "string" && db.users.find((u) => u.username === username);
    const ok = await same(typeof password === "string" ? password : "", user || DUMMY);
    if (!user || !ok) throw new Say(401, "아이디나 비밀번호가 맞지 않아요.");
    return [200, { token: issue(user), username }];
  }
  if (route === "logout" && method === "POST") { const u = need(req); tokens.delete(u.token); return [200, { ok: true }]; }
  if (route === "me" && method === "GET") return [200, { username: need(req).username }];
  if (route === "records" && method === "GET") {
    const u = need(req), db = await readJson(...RECORDS);
    return [200, { records: db.records.filter((r) => r.userId === u.userId).reverse().map(mine) }];
  }
  if (route === "records" && method === "POST") {
    const u = need(req), { type, data } = await bodyOf(req);
    if (!TYPES.includes(type) || !data || typeof data !== "object" || !CHECK[type](data)) throw new Say(400, "기록 내용이 맞지 않아요.");
    if (JSON.stringify(data).length > 4000) throw new Say(413, "기록이 너무 커요.");
    const [status, rec] = await change(...RECORDS, (db) => {
      const old = type === "oreum" && db.records.find((r) => r.userId === u.userId && r.type === "oreum" && r.data.key === data.key);
      if (old) return [200, old]; // 같은 추천은 한 번만 남겨요
      const r = { id: "r_" + randomBytes(8).toString("hex"), userId: u.userId, type, createdAt: new Date().toISOString(), data };
      db.records.push(r); return [201, r];
    });
    return [status, mine(rec)];
  }
  const one = /^records\/(r_[0-9a-f]{16})$/.exec(route);
  if (one && method === "GET") {
    const u = need(req), r = (await readJson(...RECORDS)).records.find((x) => x.id === one[1] && x.userId === u.userId);
    if (!r) throw new Say(404, "기록을 찾지 못했어요.");
    return [200, mine(r)];
  }
  if (one && method === "DELETE") {
    const u = need(req);
    await change(...RECORDS, (db) => {
      const i = db.records.findIndex((x) => x.id === one[1] && x.userId === u.userId);
      if (i < 0) throw new Say(404, "기록을 찾지 못했어요.");
      db.records.splice(i, 1);
    });
    return [200, { ok: true }];
  }
  throw new Say(404, "없는 주소예요.");
}

// 화면 파일: 정해진 종류만, 점(.)으로 시작하는 폴더·파일과 server 폴더는 주지 않아요
async function file(res, urlPath) {
  let rel;
  try { rel = decodeURIComponent(urlPath).replace(/^\/+/, "") || "index.html"; } catch { return false; }
  if (rel.endsWith("/")) rel += "index.html";
  const parts = rel.split(/[\\/]/);
  if (parts.some((p) => p === "" || p.startsWith(".")) || parts[0] === "server") return false;
  const full = path.resolve(ROOT, rel), mime = TYPE_MIME[path.extname(full).toLowerCase()];
  if (!mime || !full.startsWith(ROOT + path.sep) || !existsSync(full)) return false;
  res.writeHead(200, { "content-type": mime, "cache-control": "no-store" });
  res.end(await readFile(full));
  return true;
}

const send = (res, status, obj) => { res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }); res.end(JSON.stringify(obj)); };
http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${HOST}`);
  try {
    if (url.pathname.startsWith("/api/")) { const [status, obj] = await api(req, url.pathname.slice(5)); return send(res, status, obj); }
    if (req.method === "GET" && (await file(res, url.pathname))) return;
    send(res, 404, { error: "없는 주소예요." });
  } catch (e) {
    if (e instanceof Say) return send(res, e.status, { error: e.message });
    console.error(e);
    send(res, 500, { error: "서버에서 문제가 생겼어요." });
  }
}).listen(PORT, HOST, () => console.log(`살암시민 테스트 서버: http://${HOST}:${PORT}/  (기록 폴더: ${DATA})`));
