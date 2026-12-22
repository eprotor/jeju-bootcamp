// 살암시민 테스트 서버: 내 컴퓨터에서만 써요.  node server/server.mjs  →  http://127.0.0.1:8140/
// - 화면 파일(index.html 등)을 보여 주고, API는 server/app.mjs에 맡겨요(인터넷의 Vercel 함수도 같은 app.mjs를 써요).
// - DATABASE_URL이 없으면 가입자는 data/users.json, 기록은 data/records.json에 저장해요. data 폴더는 GitHub에 올리지 않아요(.gitignore).
// - DATABASE_URL이 있으면 Supabase(Postgres)에 저장해요. 인터넷 배포와 똑같이 시험할 때 써요.
// - 파일로 저장할 때 로그인 표는 서버 메모리에만 있어요. 서버를 다시 켜면 다시 로그인해요.
import http from "node:http";
import { readFile } from "node:fs/promises";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { ROOT, DATA, usesDb } from "./store.mjs";
import { handle, Say } from "./app.mjs";

const PORT = Number(process.env.PORT || 8140);
const HOST = "127.0.0.1";                                       // 내 컴퓨터에서만 열려요
const TYPE_MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".json": "application/json; charset=utf-8", ".css": "text/css; charset=utf-8", ".md": "text/markdown; charset=utf-8", ".webmanifest": "application/manifest+json", ".png": "image/png", ".webp": "image/webp", ".jpg": "image/jpeg", ".svg": "image/svg+xml", ".ico": "image/x-icon", ".mp3": "audio/mpeg", ".mp4": "video/mp4" };

// 보안 헤더: 배포(vercel.json)와 같은 값을 모든 응답에 붙여요. 내 컴퓨터에서도 같은 규칙으로 시험할 수 있어요.
const SAFE = Object.fromEntries(JSON.parse(readFileSync(path.join(ROOT, "vercel.json"), "utf8")).headers.find((h) => h.source === "/(.*)").headers.map((h) => [h.key.toLowerCase(), h.value]));

// 화면 파일: 정해진 종류만, 점(.)으로 시작하는 폴더·파일과 server 폴더는 주지 않아요
async function file(res, urlPath) {
  let rel;
  try { rel = decodeURIComponent(urlPath).replace(/^\/+/, "") || "index.html"; } catch { return false; }
  if (rel.endsWith("/")) rel += "index.html";
  const parts = rel.split(/[\\/]/);
  if (parts.some((p) => p === "" || p.startsWith(".")) || parts[0] === "server") return false;
  const full = path.resolve(ROOT, rel), mime = TYPE_MIME[path.extname(full).toLowerCase()];
  if (!mime || !full.startsWith(ROOT + path.sep) || !existsSync(full)) return false;
  res.writeHead(200, { ...SAFE, "content-type": mime, "cache-control": "no-store" });
  res.end(await readFile(full));
  return true;
}

const send = (res, status, obj) => { res.writeHead(status, { ...SAFE, "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }); res.end(JSON.stringify(obj)); };
http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${HOST}`);
  try {
    const out = await handle(req, url.pathname, url.searchParams);
    if (out) return send(res, ...out);
    if (req.method === "GET" && (await file(res, url.pathname))) return;
    send(res, 404, { error: "없는 주소예요." });
  } catch (e) {
    if (e instanceof Say) return send(res, e.status, { error: e.message });
    console.error(e);
    send(res, 500, { error: "서버에서 문제가 생겼어요." });
  }
}).listen(PORT, HOST, () => console.log(`살암시민 테스트 서버: http://${HOST}:${PORT}/  (저장: ${usesDb() ? "데이터베이스(DATABASE_URL)" : DATA})`));
