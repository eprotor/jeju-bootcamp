// 데이터베이스(Postgres) 방식으로 서버 시험을 돌려요: node server/with-db.mjs  (npm run test:db)
// 진짜 Supabase 대신 내 컴퓨터 안의 작은 Postgres(PGlite)를 띄우고, server/schema.sql로 표를 만든 뒤
// 서버 시험 파일마다 표를 비우고 DATABASE_URL을 붙여 실행해요. 인터넷(Vercel)과 같은 저장 코드를 시험해요.
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";

const PORT = 54329;
const db = await PGlite.create();
await db.exec("create role anon; create role authenticated;"); // Supabase에 있는 역할을 흉내 내요
await db.exec(readFileSync(new URL("./schema.sql", import.meta.url), "utf8"));
const server = new PGLiteSocketServer({ db, port: PORT, host: "127.0.0.1", maxConnections: 20 });
await server.start();
const env = { ...process.env, DATABASE_URL: `postgres://postgres:postgres@127.0.0.1:${PORT}/postgres`, PG_MAX: "1", SALAM_DB_ROLE: "salam_app" }; // 서버는 접근 규칙을 건너뛸 수 없는 salam_app으로 일해요
let failed = 0;
// spawnSync는 이 프로세스를 멈춰서 PGlite가 답을 못 해요. 그래서 비동기로 실행해요.
const { spawn } = await import("node:child_process");
for (const file of ["server/server.test.mjs", "server/admin.test.mjs", "server/vercel.test.mjs", "server/rls.test.mjs"]) {
  await db.exec("truncate salam_users, salam_records, salam_place_edits, salam_places_added, salam_admin_log, salam_sessions, salam_tries cascade;");
  console.log(`\n=== ${file} (데이터베이스) ===`);
  const code = await new Promise((resolve) => spawn(process.execPath, ["--test", file], { env, stdio: "inherit" }).on("exit", resolve));
  if (code) failed++;
}
const [{ n }] = (await db.query("select count(*)::int as n from salam_users")).rows;
console.log(`\n데이터베이스 시험 끝: 실패한 파일 ${failed}개 (마지막 시험의 회원 ${n}명)`);
await server.stop(); await db.close();
process.exit(failed ? 1 : 0);
