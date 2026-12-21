// Vercel이 올리기 전에 돌려요: 화면 파일만 public 폴더로 복사해요. (vercel.json의 buildCommand)
// 내 컴퓨터 서버(server/server.mjs)가 보여 주는 파일과 같은 규칙이에요: 정해진 종류만, 점으로 시작하는 것과 서버 코드는 빼요.
// data.json은 복사하지 않아요. 관리자가 고친 내용을 덧씌워야 해서 api/index.mjs가 보내요.
import { cpSync, mkdirSync, readdirSync, rmSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."), OUT = path.join(ROOT, "public");
const KINDS = new Set([".html", ".js", ".mjs", ".json", ".css", ".md", ".webmanifest", ".png", ".webp", ".jpg", ".svg", ".ico", ".mp3", ".mp4"]);
const SKIP = new Set(["node_modules", "public", "video", "api", "server", "tools", "relay", "supabase", "android", "package.json", "package-lock.json", "vercel.json", "data.json"]);
rmSync(OUT, { recursive: true, force: true });
let n = 0;
function copy(rel) {
  for (const name of readdirSync(path.join(ROOT, rel))) {
    const r = path.join(rel, name);
    if (name.startsWith(".") || (rel === "" && SKIP.has(name))) continue;
    if (statSync(path.join(ROOT, r)).isDirectory()) { copy(r); continue; }
    if (!KINDS.has(path.extname(name).toLowerCase())) continue;
    mkdirSync(path.join(OUT, rel), { recursive: true });
    cpSync(path.join(ROOT, r), path.join(OUT, r)); n++;
  }
}
copy("");
console.log(`public 폴더에 화면 파일 ${n}개를 복사했어요.`);
