// 발표 슬라이드를 "음성과 함께 재생"과 같은 순서와 시간으로 영상(mp4, 1920×1080)으로 만들어요.
// 문장마다 그 순간의 화면(장, 자막, 강조된 휴대폰 화면)을 찍고, 그 문장의 음성 길이 + 쉬는 시간만큼 이어 붙여요.
// 먼저 문장 음성이 있어야 해요:  .\tools\make-voice.ps1 -BySentence   (video/sentences/*.wav)
// 쓰는 법:  node tools/make-video.mjs   → video/살암시민-발표.mp4
import { spawn, execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFile, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "video", "살암시민-발표.mp4");
const WAV = path.join(ROOT, "video", "sentences");
const GAP = 0.35, LAST_GAP = 0.7, FPS = 30; // 슬라이드의 재생과 같은 쉬는 시간이에요

// ffmpeg와 크롬 찾기
const findExe = (name, guesses) => {
  try { return execFileSync("where.exe", [name], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).split(/\r?\n/)[0].trim(); } catch {}
  return guesses.find((g) => g && existsSync(g));
};
const pkgs = path.join(process.env.LOCALAPPDATA || "", "Microsoft", "WinGet", "Packages");
const ffDir = existsSync(pkgs) ? readdirSync(pkgs).filter((d) => d.startsWith("Gyan.FFmpeg")).map((d) => path.join(pkgs, d)) : [];
const ffBin = (n) => findExe(n, ffDir.flatMap((d) => readdirSync(d).map((v) => path.join(d, v, "bin", n + ".exe"))));
const FFMPEG = ffBin("ffmpeg"), FFPROBE = ffBin("ffprobe");
const CHROME = findExe("chrome", ["C:/Program Files/Google/Chrome/Application/chrome.exe", "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"]);
if (!FFMPEG || !FFPROBE) throw new Error("ffmpeg를 찾지 못했어요.");
if (!CHROME) throw new Error("크롬을 찾지 못했어요.");
if (!existsSync(WAV)) throw new Error("문장 음성이 없어요. 먼저 make-voice.ps1 -BySentence 를 실행해 주세요.");

const seconds = (f) => Number(execFileSync(FFPROBE, ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f], { encoding: "utf8" }));
const ff = (args) => execFileSync(FFMPEG, ["-hide_banner", "-loglevel", "error", "-y", ...args]);

// 슬라이드를 내 컴퓨터에서만 열리는 작은 서버로 보여 줘요
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".webp": "image/webp", ".png": "image/png", ".svg": "image/svg+xml", ".mp3": "audio/mpeg" };
const srv = http.createServer((q, r) => {
  const p = path.join(ROOT, decodeURIComponent(q.url.split("?")[0]));
  if (!p.startsWith(ROOT)) { r.writeHead(403); return r.end(); }
  readFile(p, (e, d) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { "content-type": MIME[path.extname(p)] || "application/octet-stream" }); r.end(d); });
});
await new Promise((r) => srv.listen(0, "127.0.0.1", r));
const URL_ = `http://127.0.0.1:${srv.address().port}/slides-2min.html`;

// 화면 없는 크롬을 따로 띄워요 (사용자 크롬과 섞이지 않게 새 프로필)
const prof = mkdtempSync(path.join(tmpdir(), "slides-video-"));
const chrome = spawn(CHROME, ["--headless=new", "--remote-debugging-port=0", "--hide-scrollbars", "--no-first-run", "--mute-audio", "--user-data-dir=" + prof, "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
const quit = () => { try { chrome.kill(); } catch {} srv.close(); };
process.on("exit", quit);
const ws = new WebSocket(await new Promise((r) => { let s = ""; chrome.stderr.on("data", (d) => { s += d; const m = s.match(/ws:\/\/\S+/); if (m) r(m[0]); }); }));
await new Promise((r) => (ws.onopen = r));
let n = 0, sid; const wait = {};
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && wait[m.id]) wait[m.id](m.result || m); };
const cdp = (method, params = {}) => new Promise((r) => { wait[++n] = r; ws.send(JSON.stringify({ id: n, method, params, ...(sid ? { sessionId: sid } : {}) })); });
const { targetId } = await cdp("Target.createTarget", { url: "about:blank" });
sid = (await cdp("Target.attachToTarget", { targetId, flatten: true })).sessionId;
const js = async (x) => { const r = await cdp("Runtime.evaluate", { expression: `(async()=>{${x}})()`, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description); return r.result?.value; };

await cdp("Emulation.setDeviceMetricsOverride", { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
await cdp("Page.enable");
await cdp("Page.navigate", { url: URL_ });
const plan = await js(`
  for (let i = 0; i < 100 && !(document.readyState === "complete" && typeof lines !== "undefined"); i++) await new Promise(r => setTimeout(r, 50));
  await document.fonts.ready;
  await Promise.all([...document.images].map(i => i.decode().catch(() => {})));
  const st = document.createElement("style"); st.textContent = "*{transition:none!important;animation:none!important}"; document.head.append(st);
  return lines.map(l => l.length);`);

// 문장마다 화면 찍기
const work = mkdtempSync(path.join(tmpdir(), "slides-frames-"));
const parts = [];
for (let i = 0; i < plan.length; i++) {
  for (let j = 0; j < plan[i]; j++) {
    const name = `${String(i + 1).padStart(2, "0")}-${j + 1}`, wav = path.join(WAV, name + ".wav");
    if (!existsSync(wav)) throw new Error(`음성이 없어요: ${name}.wav`);
    await js(`show(${i}); stage.classList.add("playing"); focusPhone(${i}, ${j}); document.getElementById("sub").textContent = lines[${i}][${j}];
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));`);
    const shot = await cdp("Page.captureScreenshot", { format: "png" });
    const png = path.join(work, name + ".png");
    writeFileSync(png, Buffer.from(shot.data, "base64"));
    const len = seconds(wav) + (j === plan[i] - 1 ? LAST_GAP : GAP);
    const seg = path.join(work, name + ".mp4");
    // 화면 한 장 + 그 문장 음성(뒤에 쉬는 시간만큼 조용히)
    ff(["-loop", "1", "-framerate", String(FPS), "-i", png, "-i", wav, "-af", "apad", "-t", len.toFixed(3),
      "-c:v", "libx264", "-preset", "medium", "-tune", "stillimage", "-pix_fmt", "yuv420p", "-r", String(FPS),
      "-c:a", "aac", "-b:a", "128k", "-ar", "44100", "-ac", "2", seg]);
    parts.push(seg);
    console.log(`${name}  ${len.toFixed(2)}초`);
  }
}
quit();

// 이어 붙이기
mkdirSync(path.dirname(OUT), { recursive: true });
const list = path.join(work, "list.txt");
writeFileSync(list, parts.map((p) => `file '${p.replace(/\\/g, "/")}'`).join("\n"));
ff(["-f", "concat", "-safe", "0", "-i", list, "-c", "copy", "-movflags", "+faststart", OUT]);
rmSync(work, { recursive: true, force: true });
try { rmSync(prof, { recursive: true, force: true }); } catch {}
console.log(`영상: ${OUT}  (${seconds(OUT).toFixed(1)}초)`);
process.exit(0);
