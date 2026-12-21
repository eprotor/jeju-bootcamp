// 발표 슬라이드를 "음성과 함께 재생"과 같은 순서와 시간으로 영상(mp4, 1920×1080)으로 만들어요.
// 자막은 subtitles.js의 시간표(넷플릭스 한국어 자막 규정)대로 바꾸고, 문장 음성을 각자 시작 시각에 놓아 섞어요. 자막 파일(SRT)도 함께 만들어요.
// 먼저 문장 음성이 있어야 해요:  .\tools\make-voice.ps1 -BySentence   (video/sentences/*.wav)
// 쓰는 법:  node tools/make-video.mjs   → video/살암시민-발표.mp4, video/살암시민-발표.srt
import { spawn, execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFile, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "video", "살암시민-발표.mp4");
const WAV = path.join(ROOT, "video", "sentences");
const FPS = 30; // 쉬는 시간과 자막 시간은 subtitles.js가 정해요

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
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css", ".webp": "image/webp", ".png": "image/png", ".svg": "image/svg+xml", ".mp3": "audio/mpeg" };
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
  for (let i = 0; i < 100 && !(document.readyState === "complete" && typeof lines !== "undefined" && window.buildCues); i++) await new Promise(r => setTimeout(r, 50));
  await document.fonts.ready;
  await Promise.all([...document.images].map(i => i.decode().catch(() => {})));
  const st = document.createElement("style"); st.textContent = "*{transition:none!important;animation:none!important}"; document.head.append(st);
  return lines.map(l => l.length);`);

// 문장 음성 길이를 재서, 슬라이드 재생과 같은 자막 시간표(subtitles.js의 buildCues, 넷플릭스 한국어 자막 규정)를 만들어요.
const pad2 = (n) => String(n).padStart(2, "0");
const wavs = plan.map((n, i) => Array.from({ length: n }, (_, j) => {
  const f = path.join(WAV, `${pad2(i + 1)}-${j + 1}.wav`);
  if (!existsSync(f)) throw new Error(`음성이 없어요: ${path.basename(f)}`);
  return f;
}));
const durs = wavs.map((row) => row.map(seconds));
const cues = await js(`const c = buildCues(${JSON.stringify(durs)}, ${FPS}); return { list: [...c], total: c.total };`);

// 자막마다 화면을 두 장 찍어요: 자막이 있는 화면, 자막이 사라진 2프레임 동안의 화면
const work = mkdtempSync(path.join(tmpdir(), "slides-frames-"));
const shots = []; // [시작 시각(초), png]
const snap = async (name) => {
  await js(`await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));`);
  const png = path.join(work, name + ".png");
  writeFileSync(png, Buffer.from((await cdp("Page.captureScreenshot", { format: "png" })).data, "base64"));
  return png;
};
for (const [k, c] of cues.list.entries()) {
  await js(`stage.classList.add("playing"); show(${c.i}); focusPhone(${c.i}, ${c.j}); setSub(${JSON.stringify(c.l)});`);
  shots.push([c.start, await snap(`${k}-a`)]);
  await js(`setSub(null);`);
  shots.push([c.end, await snap(`${k}-b`)]);
  console.log(`${c.id}  ${c.start.toFixed(2)}~${c.end.toFixed(2)}초  ${c.l.join(" / ")}`);
}
quit();

// 화면: 장면마다 보여 줄 프레임 수를 시각에서 바로 계산해서 소리와 1프레임 안으로 맞춰요
const fr = (t) => Math.round(t * FPS), totalFr = fr(cues.total);
const list = path.join(work, "list.txt");
writeFileSync(list, shots.map(([t, png], k) => {
  const end = k + 1 < shots.length ? fr(shots[k + 1][0]) : totalFr;
  return `file '${png.replace(/\\/g, "/")}'\nduration ${((end - fr(t)) / FPS).toFixed(6)}`;
}).join("\n") + `\nfile '${shots.at(-1)[1].replace(/\\/g, "/")}'\n`);

// 소리: 문장 음성을 각자 시작 시각에 놓고 섞어요
const starts = [...new Map(cues.list.map((c) => [`${c.i}-${c.j}`, c.slot])).values()];
const flat = wavs.flat();
const mix = flat.map((_, k) => `[${k + 1}:a]aresample=44100,adelay=${Math.round(starts[k] * 1000)}:all=1[a${k}]`).join(";")
  + ";" + flat.map((_, k) => `[a${k}]`).join("") + `amix=inputs=${flat.length}:normalize=0,apad[aout]`;
mkdirSync(path.dirname(OUT), { recursive: true });
ff(["-f", "concat", "-safe", "0", "-i", list, ...flat.flatMap((f) => ["-i", f]), "-filter_complex", mix,
  "-map", "0:v", "-map", "[aout]", "-r", String(FPS), "-fps_mode", "cfr", "-c:v", "libx264", "-preset", "medium", "-tune", "stillimage",
  "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "128k", "-ac", "2", "-t", (totalFr / FPS).toFixed(3), "-movflags", "+faststart", OUT]);

// 자막 파일(SRT)도 함께 만들어요. 영상 플레이어나 유튜브에 따로 올릴 수 있어요.
const ts = (t) => { const ms = Math.round(t * 1000); return `${pad2(Math.floor(ms / 3600000))}:${pad2(Math.floor(ms / 60000) % 60)}:${pad2(Math.floor(ms / 1000) % 60)},${String(ms % 1000).padStart(3, "0")}`; };
const SRT = OUT.replace(/\.mp4$/, ".srt");
writeFileSync(SRT, cues.list.map((c, k) => `${k + 1}\n${ts(c.start)} --> ${ts(c.end)}\n${c.l.join("\n")}\n`).join("\n"), "utf8");

rmSync(work, { recursive: true, force: true });
try { rmSync(prof, { recursive: true, force: true }); } catch {}
console.log(`영상: ${OUT}  (${seconds(OUT).toFixed(1)}초, 자막 ${cues.list.length}개)`);
console.log(`자막 파일: ${SRT}`);
// 사이트에서 볼 수 있게 media 폴더에도 복사해요 (배포 주소: /media/salamsimin-talk.mp4)
mkdirSync(path.join(ROOT, "media"), { recursive: true });
copyFileSync(OUT, path.join(ROOT, "media", "salamsimin-talk.mp4"));
console.log("사이트용 복사: media/salamsimin-talk.mp4");
process.exit(0);
