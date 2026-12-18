// 서버와 관리자 명령이 함께 쓰는 것: 저장(가입자·기록·자료 수정·관리 기록), 로그인 표, 시도 횟수, 비밀번호 해시
// 저장하는 곳은 두 가지예요.
// - 내 컴퓨터: server/data/*.json 파일 (DATABASE_URL이 없을 때). 로그인 표와 시도 횟수는 서버 메모리.
// - 인터넷(Vercel): Supabase Postgres (DATABASE_URL이 있을 때). 표 모양과 접근 규칙은 server/schema.sql에 있어요.
//   회원·기록·고친 장소·더한 장소·관리 기록이 각각 표예요. 앱 코드는 파일 때와 같은 모양으로 읽고 쓰고,
//   여기서 바뀐 줄만 골라 표에 써요. 데이터베이스가 줄마다 접근 규칙(RLS)으로 다시 확인해요.
import { readFile, writeFile, rename, mkdir } from "node:fs/promises";
import { randomBytes, createHash, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { AsyncLocalStorage } from "node:async_hooks";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scrypt = promisify(scryptCb);
export const HERE = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(HERE, "..");                         // jeju-onemonth 폴더
export const DATA = path.resolve(process.env.SALAM_DATA || path.join(HERE, "data"));
export const USERNAME = /^[a-z0-9_]{4,20}$/;
export const ROLES = ["user", "admin"]; // 가입자 구분: 일반(user), 관리자(admin). 가입 화면은 언제나 user예요.
export const USERS = ["users.json", { users: [] }], RECORDS = ["records.json", { records: [] }];
export const EDITS = ["places-edits.json", { edits: {}, added: {} }], LOG = ["admin-log.json", { log: [] }];

// ---------- Postgres 연결 (DATABASE_URL이 있을 때만) ----------
export const usesDb = () => !!process.env.DATABASE_URL;
let pg = null;
async function db() {
  if (!pg) {
    const { default: postgres } = await import("postgres");
    const url = process.env.DATABASE_URL, local = /@(localhost|127\.0\.0\.1)[:/]/.test(url);
    // Supabase의 transaction pooler(포트 6543)는 prepared statement를 못 써서 prepare: false예요.
    pg = postgres(url, { prepare: false, max: Number(process.env.PG_MAX || 1), idle_timeout: 20, connect_timeout: 10, ssl: local ? false : "require", onnotice: () => {} });
  }
  return pg;
}
export async function closeDb() { if (pg) { const p = pg; pg = null; await p.end({ timeout: 5 }); } }

// ---------- 데이터베이스: 요청마다 "누구인지"를 알려 줘요 ----------
// handle()이 요청의 로그인 표를 여기에 넣어 두면, 같은 요청 안의 모든 데이터베이스 일에 쓰여요.
const ctx = new AsyncLocalStorage();
export const withToken = (token, fn) => ctx.run({ token }, fn);
export const asOwner = (fn) => ctx.run({ owner: true }, fn); // 시험과 관리자 만들기 명령만 (접근 규칙을 건너뛰는 주인 계정)
async function tx(fn) {
  const sql = await db();
  return sql.begin(async (t) => {
    const c = ctx.getStore() || {}, role = process.env.SALAM_DB_ROLE; // 시험: 주인 계정으로 접속해서 salam_app으로 바꿔요
    if (role && !c.owner) { if (!/^[a-z_]+$/.test(role)) throw new Error("SALAM_DB_ROLE"); await t.unsafe(`set local role ${role}`); }
    await t`select set_config('salam.token', ${c.token ? hashToken(c.token) : ""}, true)`;
    return fn(t);
  });
}
const iso = (v) => (v == null ? null : new Date(v).toISOString());
// JSON 파일 하나 ↔ 표 여러 개. 파일 때와 같은 모양으로 읽고, 바뀐 줄만 표에 써요(접근 규칙이 줄마다 확인해요)
const DOCS = {
  "users.json": [{ prop: "users", kind: "list", table: "salam_users", key: "id",
    load: (t) => t`select id, username, password_hash, salt, role, blocked, created_at from public.salam_users order by seq`,
    from: (r) => ({ id: r.id, username: r.username, role: r.role, passwordHash: r.password_hash, salt: r.salt, createdAt: iso(r.created_at), ...(r.blocked && { blocked: true }) }), // 파일 때처럼 막힌 회원만 blocked가 있어요
    to: (o) => ({ id: o.id, username: o.username, password_hash: o.passwordHash, salt: o.salt, role: o.role || "user", blocked: !!o.blocked, created_at: o.createdAt || new Date().toISOString() }) }],
  "records.json": [{ prop: "records", kind: "list", table: "salam_records", key: "id",
    load: (t) => t`select id, user_id, type, data, created_at from public.salam_records order by seq`,
    from: (r) => ({ id: r.id, userId: r.user_id, type: r.type, createdAt: iso(r.created_at), data: r.data }),
    to: (o) => ({ id: o.id, user_id: o.userId, type: o.type, data: pg.json(o.data), created_at: o.createdAt || new Date().toISOString() }) }],
  "places-edits.json": [
    { prop: "edits", kind: "map", table: "salam_place_edits", key: "place_id",
      load: (t) => t`select * from public.salam_place_edits order by place_id`,
      from: (r) => [r.place_id, { fields: r.fields, hidden: r.hidden, deleted: r.deleted, before: r.history, editedBy: r.edited_by, editedAt: iso(r.edited_at) }],
      to: (k, o) => ({ place_id: k, fields: pg.json(o.fields || {}), hidden: !!o.hidden, deleted: !!o.deleted, history: pg.json(o.before || []), edited_by: o.editedBy || null, edited_at: o.editedAt || null }) },
    { prop: "added", kind: "map", table: "salam_places_added", key: "id",
      load: (t) => t`select id, item from public.salam_places_added order by seq`,
      from: (r) => [r.id, r.item],
      to: (k, o) => ({ id: k, item: pg.json(o) }) }],
  "admin-log.json": [{ prop: "log", kind: "append", table: "salam_admin_log",
    load: (t) => t`select at, admin, action, target, note from public.salam_admin_log order by id`,
    from: (r) => ({ at: iso(r.at), admin: r.admin, action: r.action, target: r.target, note: r.note }),
    to: (o) => ({ at: o.at || new Date().toISOString(), admin: o.admin, action: o.action, target: o.target ?? null, note: o.note ?? null }) }],
};
async function loadDoc(t, name) {
  const parts = DOCS[name]; if (!parts) throw new Error(`모르는 저장 이름: ${name}`);
  const value = {};
  for (const p of parts) {
    const rows = await p.load(t);
    value[p.prop] = p.kind === "map" ? Object.fromEntries(rows.map(p.from)) : rows.map(p.from);
  }
  return value;
}
async function saveDoc(t, name, before, after) {
  for (const p of DOCS[name]) {
    const tbl = t(p.table), was = before[p.prop] || (p.kind === "map" ? {} : []), now = after[p.prop] || (p.kind === "map" ? {} : []);
    if (p.kind === "append") { for (const o of now.slice(was.length)) await t`insert into public.${tbl} ${t(p.to(o))}`; continue; }
    const pairs = (v) => new Map(p.kind === "map" ? Object.entries(v) : v.map((o) => [o.id, o]));
    const a = pairs(was), b = pairs(now);
    for (const k of a.keys()) if (!b.has(k)) await t`delete from public.${tbl} where ${t(p.key)} = ${k}`;
    for (const [k, o] of b) {
      const row = p.kind === "map" ? p.to(k, o) : p.to(o);
      if (!a.has(k)) await t`insert into public.${tbl} ${t(row)}`;
      else if (JSON.stringify(a.get(k)) !== JSON.stringify(o)) { const { [p.key]: _, ...rest } = row; await t`update public.${tbl} set ${t(rest)} where ${t(p.key)} = ${k}`; }
    }
  }
}

// ---------- 저장 ----------
let queue = Promise.resolve(); // 파일: 한 번에 하나씩 써서 섞이지 않게 해요
export async function readJson(name, empty) {
  if (usesDb()) return tx((t) => loadDoc(t, name)); // 접근 규칙 때문에 보이는 줄만 와요
  try { return JSON.parse(await readFile(path.join(DATA, name), "utf8")); } catch (e) { if (e.code === "ENOENT") return structuredClone(empty); throw e; }
}
// fn이 값을 고치면 저장해요. fn이 오류를 내면 아무것도 바뀌지 않아요.
export function change(name, empty, fn) {
  if (usesDb()) return tx(async (t) => {
    const before = await loadDoc(t, name), value = structuredClone(before), out = await fn(value);
    await saveDoc(t, name, before, value);
    return out;
  });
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
// 로그인할 때 아이디로 가입자 한 명을 찾아요. 데이터베이스에서는 전용 함수로만 찾아요(회원 표를 통째로 보지 않아요)
export async function findLogin(username) {
  if (typeof username !== "string") return null;
  if (!usesDb()) return (await readJson(...USERS)).users.find((u) => u.username === username) || null;
  const [r] = await tx((t) => t`select * from public.salam_find_login(${username})`);
  return r ? DOCS["users.json"][0].from(r) : null;
}
// 같은 아이디가 이미 있을 때 데이터베이스가 내는 오류인지
export const isDuplicate = (e) => e?.code === "23505";

// ---------- 로그인 표 ----------
// 표는 화면(sessionStorage)에만 있고, 서버에는 sha256 값만 둬요.
const TOKEN_LIFE = 7 * 24 * 60 * 60 * 1000;
const memTokens = new Map(); // 내 컴퓨터: sha256 → { userId, username, until }
const hashToken = (t) => createHash("sha256").update(t).digest("hex");
export async function issueToken(user) {
  const token = randomBytes(32).toString("hex"), h = hashToken(token), until = Date.now() + TOKEN_LIFE;
  if (usesDb()) {
    await tx(async (t) => {
      await t`delete from public.salam_sessions where until < now()`;
      await t`insert into public.salam_sessions (token_hash, user_id, username, until) values (${h}, ${user.id}, ${user.username}, ${new Date(until).toISOString()}::timestamptz)`;
    });
  } else memTokens.set(h, { userId: user.id, username: user.username, until });
  return token;
}
// 요청의 "Bearer 표"를 보고 누구인지 알려 줘요. 없거나 끝났으면 null
export async function who(req) {
  const m = /^Bearer ([0-9a-f]{64})$/.exec(req.headers.authorization || "");
  if (!m) return null;
  const h = hashToken(m[1]);
  if (usesDb()) {
    const [r] = await tx((t) => t`select user_id, username from public.salam_sessions where token_hash = ${h} and until > now()`);
    return r ? { userId: r.user_id, username: r.username, token: m[1] } : null;
  }
  const t = memTokens.get(h);
  if (!t) return null;
  if (t.until < Date.now()) { memTokens.delete(h); return null; }
  return { userId: t.userId, username: t.username, token: m[1] };
}
export async function dropToken(token) {
  const h = hashToken(token);
  if (usesDb()) await tx((t) => t`delete from public.salam_sessions where token_hash = ${h}`); else memTokens.delete(h);
}
export async function dropUserTokens(userId) {
  if (usesDb()) { await tx((t) => t`delete from public.salam_sessions where user_id = ${userId}`); return; }
  for (const [h, v] of memTokens) if (v.userId === userId) memTokens.delete(h);
}

// ---------- 시도 횟수: 한 주소에서 10분에 20번까지 ----------
const memTries = new Map();
export async function tooMany(ip) {
  if (usesDb()) {
    return tx(async (t) => {
      await t`delete from public.salam_tries where at < now() - interval '10 minutes'`;
      await t`insert into public.salam_tries (ip) values (${ip})`;
      const [{ n }] = await t`select count(*)::int as n from public.salam_tries where ip = ${ip}`;
      return n > 20;
    });
  }
  const now = Date.now(), list = (memTries.get(ip) || []).filter((t) => now - t < 10 * 60 * 1000);
  list.push(now); memTries.set(ip, list);
  return list.length > 20;
}

// ---------- 비밀번호 ----------
// 비밀번호는 저장하지 않고, 사람마다 다른 salt를 섞은 scrypt 해시만 저장해요. 되돌릴 수 없어요.
export const newSalt = () => randomBytes(16).toString("hex");
export const hashOf = async (password, salt) => "scrypt$" + (await scrypt(password, Buffer.from(salt, "hex"), 64)).toString("hex");
export async function same(password, user) {
  const a = Buffer.from(await hashOf(typeof password === "string" ? password : "", user.salt)), b = Buffer.from(user.passwordHash);
  return a.length === b.length && timingSafeEqual(a, b);
}
export const DUMMY = { salt: "00".repeat(16), passwordHash: "scrypt$" + "0".repeat(128) }; // 없는 아이디도 같은 시간이 걸리게
export const newId = (p) => p + randomBytes(8).toString("hex");
