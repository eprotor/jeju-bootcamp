// 서버와 관리자 명령이 함께 쓰는 것: 저장(가입자·기록·자료 수정·관리 기록), 로그인 표, 시도 횟수, 비밀번호 해시
// 저장하는 곳은 두 가지예요.
// - 내 컴퓨터: server/data/*.json 파일 (DATABASE_URL이 없을 때). 로그인 표와 시도 횟수는 서버 메모리.
// - 인터넷(Vercel): Supabase Postgres (DATABASE_URL이 있을 때). 표 모양은 server/schema.sql에 있어요.
//   JSON 파일 하나가 salam_store 표의 한 줄이라서, 저장하는 내용과 모양은 파일 때와 똑같아요.
import { readFile, writeFile, rename, mkdir } from "node:fs/promises";
import { randomBytes, createHash, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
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
const parsed = (v) => (typeof v === "string" ? JSON.parse(v) : v);

// ---------- 저장 ----------
let queue = Promise.resolve(); // 파일: 한 번에 하나씩 써서 섞이지 않게 해요
export async function readJson(name, empty) {
  if (usesDb()) {
    const sql = await db(), [row] = await sql`select value from salam_store where name = ${name}`;
    return row ? parsed(row.value) : structuredClone(empty);
  }
  try { return JSON.parse(await readFile(path.join(DATA, name), "utf8")); } catch (e) { if (e.code === "ENOENT") return structuredClone(empty); throw e; }
}
// fn이 값을 고치면 저장해요. fn이 오류를 내면 아무것도 바뀌지 않아요.
export function change(name, empty, fn) {
  if (usesDb()) return db().then((sql) => sql.begin(async (t) => {
    await t`insert into salam_store (name, value) values (${name}, ${JSON.stringify(empty)}::jsonb) on conflict (name) do nothing`;
    const [row] = await t`select value from salam_store where name = ${name} for update`; // 다른 요청은 끝날 때까지 기다려요
    const value = parsed(row.value), out = await fn(value);
    await t`update salam_store set value = ${JSON.stringify(value)}::jsonb, updated_at = now() where name = ${name}`;
    return out;
  }));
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

// ---------- 로그인 표 ----------
// 표는 화면(sessionStorage)에만 있고, 서버에는 sha256 값만 둬요.
const TOKEN_LIFE = 7 * 24 * 60 * 60 * 1000;
const memTokens = new Map(); // 내 컴퓨터: sha256 → { userId, username, until }
const hashToken = (t) => createHash("sha256").update(t).digest("hex");
export async function issueToken(user) {
  const token = randomBytes(32).toString("hex"), h = hashToken(token), until = Date.now() + TOKEN_LIFE;
  if (usesDb()) {
    const sql = await db();
    await sql`delete from salam_sessions where until < now()`;
    await sql`insert into salam_sessions (token_hash, user_id, username, until) values (${h}, ${user.id}, ${user.username}, ${new Date(until).toISOString()}::timestamptz)`;
  } else memTokens.set(h, { userId: user.id, username: user.username, until });
  return token;
}
// 요청의 "Bearer 표"를 보고 누구인지 알려 줘요. 없거나 끝났으면 null
export async function who(req) {
  const m = /^Bearer ([0-9a-f]{64})$/.exec(req.headers.authorization || "");
  if (!m) return null;
  const h = hashToken(m[1]);
  if (usesDb()) {
    const sql = await db(), [r] = await sql`select user_id, username from salam_sessions where token_hash = ${h} and until > now()`;
    return r ? { userId: r.user_id, username: r.username, token: m[1] } : null;
  }
  const t = memTokens.get(h);
  if (!t) return null;
  if (t.until < Date.now()) { memTokens.delete(h); return null; }
  return { userId: t.userId, username: t.username, token: m[1] };
}
export async function dropToken(token) {
  const h = hashToken(token);
  if (usesDb()) { const sql = await db(); await sql`delete from salam_sessions where token_hash = ${h}`; } else memTokens.delete(h);
}
export async function dropUserTokens(userId) {
  if (usesDb()) { const sql = await db(); await sql`delete from salam_sessions where user_id = ${userId}`; return; }
  for (const [h, v] of memTokens) if (v.userId === userId) memTokens.delete(h);
}

// ---------- 시도 횟수: 한 주소에서 10분에 20번까지 ----------
const memTries = new Map();
export async function tooMany(ip) {
  if (usesDb()) {
    const sql = await db();
    await sql`delete from salam_tries where at < now() - interval '10 minutes'`;
    await sql`insert into salam_tries (ip) values (${ip})`;
    const [{ n }] = await sql`select count(*)::int as n from salam_tries where ip = ${ip}`;
    return n > 20;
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
