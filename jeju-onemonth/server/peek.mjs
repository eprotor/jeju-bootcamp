// 시험이 저장된 내용을 직접 보거나 바꿀 때 써요. 파일(내 컴퓨터)과 데이터베이스(DATABASE_URL) 둘 다 돼요.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { readJson, change, usesDb, closeDb, asOwner } from "./store.mjs";
// 데이터베이스일 때는 주인 계정으로 봐요(접근 규칙을 건너뛰어 전체를 봐야 해서). 시험에서만 써요

export const stored = async (dir, name) => (usesDb() ? asOwner(() => readJson(name, {})) : JSON.parse(readFileSync(join(dir, name), "utf8")));
export const put = async (dir, name, value) => {
  if (!usesDb()) return writeFileSync(join(dir, name), JSON.stringify(value));
  await asOwner(() => change(name, {}, (v) => { for (const k of Object.keys(v)) delete v[k]; Object.assign(v, value); }));
};
export { usesDb, closeDb };
