// 내 컴퓨터에서 중간 서버를 띄워요: node local.mjs  →  http://127.0.0.1:8787/api/salam
// 키는 relay/.env 파일(올리지 않는 파일)에 ANTHROPIC_API_KEY=... 로 넣어요. 채팅이나 코드에 붙여넣지 않아요.
import { createServer } from "node:http";
import { readFileSync, existsSync } from "node:fs";

const here = new URL(".", import.meta.url);
if (existsSync(new URL(".env", here))) {
  for (const line of readFileSync(new URL(".env", here), "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*"?([^"]*)"?\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
  }
}
process.env.SALAM_ALLOW_LOCAL ??= "1";
const { handle } = await import("./lib/relay.js");
const port = Number(process.env.PORT || 8787);

createServer((req, res) => {
  if (!req.url.startsWith("/api/salam")) { res.writeHead(404).end(); return; }
  let raw = "";
  req.on("data", (c) => { raw += c; if (raw.length > 500_000) req.destroy(); });
  req.on("end", async () => {
    const r = await handle({ method: req.method, origin: req.headers.origin, ip: req.socket.remoteAddress, raw });
    res.writeHead(r.status, r.headers);
    res.end(r.json === null ? undefined : JSON.stringify(r.json));
  });
}).listen(port, "127.0.0.1", () => console.log(`살암시민 중간 서버: http://127.0.0.1:${port}/api/salam (키 ${process.env.ANTHROPIC_API_KEY ? "있음" : "없음"})`));
