// 테스트 서버와 관리자 명령이 함께 쓰는 것: JSON 파일 읽고 쓰기, 비밀번호 해시
import { readFile, writeFile, rename, mkdir } from "node:fs/promises";
import { randomBytes, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scrypt = promisify(scryptCb);
export const HERE = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(HERE, "..");                         // jeju-onemonth 폴더
export const DATA = path.resolve(process.env.SALAM_DATA || path.join(HERE, "data"));
export const USERNAME = /^[a-z0-9_]{4,20}$/;
export const ROLES = ["user", "admin"]; // 가입자 구분: 일반(user), 관리자(admin). 가입 화면은 언제나 user예요.

let queue = Promise.resolve(); // 한 번에 하나씩 써서 파일이 섞이지 않게 해요
export async function readJson(name, empty) {
  try { return JSON.parse(await readFile(path.join(DATA, name), "utf8")); } catch (e) { if (e.code === "ENOENT") return structuredClone(empty); throw e; }
}
export function change(name, empty, fn) {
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
export const USERS = ["users.json", { users: [] }], RECORDS = ["records.json", { records: [] }];
export const EDITS = ["places-edits.json", { edits: {}, added: {} }], LOG = ["admin-log.json", { log: [] }];

// 비밀번호는 저장하지 않고, 사람마다 다른 salt를 섞은 scrypt 해시만 저장해요. 되돌릴 수 없어요.
export const newSalt = () => randomBytes(16).toString("hex");
export const hashOf = async (password, salt) => "scrypt$" + (await scrypt(password, Buffer.from(salt, "hex"), 64)).toString("hex");
export async function same(password, user) {
  const a = Buffer.from(await hashOf(typeof password === "string" ? password : "", user.salt)), b = Buffer.from(user.passwordHash);
  return a.length === b.length && timingSafeEqual(a, b);
}
export const DUMMY = { salt: "00".repeat(16), passwordHash: "scrypt$" + "0".repeat(128) }; // 없는 아이디도 같은 시간이 걸리게
export const newId = (p) => p + randomBytes(8).toString("hex");
