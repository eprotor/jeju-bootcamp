// 로그인과 내 기록 시험: node tools/me-test.mjs  (jeju-onemonth 폴더에서)
// 이 폴더를 127.0.0.1:8129로 열고, 크롬을 화면 없이 띄워 기록·찜·내 기록·로그인 흐름을 확인해요.
// 로그인은 진짜 Supabase 대신 가짜(window.SALAM_CLOUD_FAKE)를 넣어 시험해요. 이메일은 쓰지 않아요.
import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const U = "http://127.0.0.1:8129/", CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const only = process.argv[2] || "";
const z = (ms) => new Promise((r) => setTimeout(r, ms));
const server = spawn("python", ["-m", "http.server", "8129", "--bind", "127.0.0.1"], { stdio: "ignore" });
const chrome = spawn(CHROME, ["--headless=new", "--remote-debugging-port=9343", "--user-data-dir=" + mkdtempSync(join(tmpdir(), "me-test-")), "--no-first-run", "--hide-scrollbars", "about:blank"], { stdio: "ignore" });
let pass = 0, fail = 0, errors = [];
const results = [];

try {
  let t;
  for (let i = 0; i < 40 && !t; i++) { await z(250); t = await fetch("http://127.0.0.1:9343/json").then((r) => r.json()).catch(() => 0); }
  const ws = new WebSocket(t.find((x) => x.type === "page").webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  let id = 0; const wait = {};
  ws.onmessage = (e) => { const d = JSON.parse(e.data); if (d.id) wait[d.id](d.result); else if (d.method === "Runtime.exceptionThrown") errors.push(d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text); };
  const s = (method, params = {}) => new Promise((r) => { wait[++id] = r; ws.send(JSON.stringify({ id, method, params })); });
  const ev = async (e) => { const r = await s("Runtime.evaluate", { expression: `(async()=>{${e}})()`, awaitPromise: true, returnByValue: true, userGesture: true }); return r.exceptionDetails ? "EXC " + (r.exceptionDetails.exception?.description || "") : r.result.value; };
  const size = (w, h) => s("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: w < 900 });
  const go = async (hash, ms = 900) => { await s("Page.navigate", { url: U + hash }); await z(ms); };
  // 기기 기록을 비우고(setup으로 채우고) 그 화면을 새로 열어요
  const fresh = async (setup = "", hash = "#/") => { await go(hash, 600); await ev(`localStorage.clear();${setup}`); await s("Page.reload"); await z(1800); };
  const tap = (text) => ev(`const e=[...document.querySelectorAll('#view a,#view button')].find(e=>e.offsetParent&&e.textContent.trim().includes(${JSON.stringify(text)}));if(!e)return 'NO '+${JSON.stringify(text)};e.click();return 'ok'`);
  // 대화창 답 버튼 줄은 일부러 옆으로 밀어 보게 만들어서 빼고 봐요
  const over = () => ev(`const W=innerWidth,bad=[];if(document.documentElement.scrollWidth>W)bad.push('page');document.querySelectorAll('#view *').forEach(e=>{if(e.closest('svg')||e.closest('#talk-chips')||e.classList.contains('hide'))return;const b=e.getBoundingClientRect();if(b.width&&(b.right>W+1||b.left<-1))bad.push(e.tagName+'.'+e.className)});document.querySelectorAll('#view button,#view .btn').forEach(e=>{const b=e.getBoundingClientRect();if(b.height&&b.height<40)bad.push('small:'+e.textContent.trim().slice(0,12))});return bad.join(';')||'0'`);
  const check = (name, ok, got) => { results.push(`${ok ? "PASS" : "FAIL"} ${name}${ok ? "" : "  → " + JSON.stringify(got)}`); ok ? pass++ : fail++; };
  const test = async (name, fn) => { if (only && !name.includes(only)) return; const before = errors.length; try { await fn(); } catch (e) { check(name, false, String(e)); } if (errors.length > before) check(name + " (화면 오류 없음)", false, errors.slice(before)); };
  const taste = { area: "city", who: "alone", walk: "60", time: "120", mood: ["sunset"], rain: false };
  const T = JSON.stringify(taste);

  await s("Runtime.enable");
  await size(375, 812);
  await go("#/", 2000);
  const fake = await import("./me-fake.mjs").catch(() => null);
  await s("Page.enable");
  if (fake) await s("Page.addScriptToEvaluateOnNewDocument", { source: fake.script });

  // ---------- Task 2: 기기에 기록 남기기와 찜 ----------
  await test("기록 남김", async () => {
    await fresh(`localStorage.setItem('story.oreum',${JSON.stringify(T)})`, "#/oreum/found");
    await z(2500);
    const log = await ev(`return load('log')`);
    check("기록 남김: 1개", Array.isArray(log) && log.length === 1, log);
    check("기록 남김: 오름 3곳, 규칙", log?.[0]?.ids?.length === 3 && log[0].by === "rules" && log[0].none === false, log?.[0]);
  });
  await test("기록 중복 없음", async () => {
    await ev(`peakAgain();peakAgain();shown='';render()`);
    await go("#/", 500); await go("#/oreum/found", 2500);
    check("기록 중복 없음", (await ev(`return load('log').length`)) === 1, await ev(`return load('log').length`));
  });
  await test("대화창 기록", async () => {
    await fresh("", "#/chat");
    await z(1500);
    await ev(`const i=document.getElementById('talk-in');i.value='혼자 제주시내, 1시간 걷기, 2시간, 노을, 비 안 와요';document.getElementById('talk-form').requestSubmit()`);
    await z(800);
    for (const c of ["2시간쯤", "아니요"]) { await ev(`[...document.querySelectorAll('#talk-chips .chip')].find(e=>e.textContent.includes(${JSON.stringify(c)}))?.click()`); await z(800); }
    const log = await ev(`return load('log')`);
    if (!log) console.log(await ev(`return [...document.querySelectorAll('#talk-log > li')].map(l=>l.innerText.slice(0,120)).join(' / ')+' | '+[...document.querySelectorAll('#talk-chips .chip')].map(c=>c.textContent).join(',')`));
    check("대화창 기록: 1개, 3곳", log?.length === 1 && log[0].ids.length === 3, log);
  });
  await test("찜", async () => {
    await fresh("", "#/place/saebyeol-oreum");
    check("찜: 장소 화면에 버튼", (await tap("가고 싶어요")) === "ok", "버튼 없음");
    check("찜: 가고 싶어요", (await ev(`return wishOf('saebyeol-oreum')`)) === "want", await ev(`return load('saved')`));
    await tap("가고 싶어요");
    check("찜: 다시 누르면 지움", (await ev(`return wishOf('saebyeol-oreum')`)) === "", await ev(`return load('saved')`));
    await tap("다녀왔어요");
    check("찜: 다녀왔어요", (await ev(`return wishOf('saebyeol-oreum')`)) === "been", await ev(`return load('saved')`));
    check("찜: 눌린 표시", (await ev(`return document.querySelector('[data-act="wish"][aria-pressed="true"]')?.textContent.trim()`)) === "다녀왔어요", "aria-pressed");
    await go("#/do/surf", 1200);
    check("찜: 배우기 화면에 버튼", (await tap("가고 싶어요")) === "ok" && (await ev(`return load('saved').surf?.kind`)) === "learn", await ev(`return load('saved')`));
    await ev(`save('oreum',${T})`); await go("#/oreum/found", 2500);
    check("찜: 추천 카드에 버튼", (await ev(`return document.querySelectorAll('.picks [data-act="wish"]').length`)) === 6, "추천 카드");
  });
  await test("넘침 2", async () => {
    for (const [w, h] of [[375, 812], [1280, 800]]) {
      await size(w, h);
      await ev(`save('oreum',${T})`);
      for (const hash of ["#/place/saebyeol-oreum", "#/do/surf", "#/oreum/found", "#/chat"]) { await go(hash, 2200); check(`넘침 ${w} ${hash}`, (await over()) === "0", await over()); }
    }
    await size(375, 812);
  });

  // ---------- Task 3: 내 기록 화면과 고르기 상자 ----------
  const day = "2026-12-18";
  const two = JSON.stringify([
    { day, q: taste, ids: ["sarabong", "gunsan-oreum", "geum-oreum"], by: "rules", none: false, key: "a" },
    { day, q: { ...taste, area: "east" }, ids: ["darangswi-oreum", "yongnuni-oreum", "saebyeol-oreum"], by: "ai", none: true, key: "b" },
  ]);
  const saved2 = JSON.stringify({ "saebyeol-oreum": { kind: "oreum", state: "want", day }, surf: { kind: "learn", state: "been", day } });
  await test("고르기 한 번", async () => {
    await fresh();
    check("고르기: 상자 있음", (await ev(`return !!document.querySelector('#view .choose')`)), "상자 없음");
    await tap("로그인 없이 쓸래요"); await z(300);
    check("고르기: local 저장", (await ev(`return load('mode')`)) === "local", await ev(`return load('mode')`));
    await ev(`shown='';render()`);
    check("고르기: 다시 안 보임", !(await ev(`return !!document.querySelector('#view .choose')`)), "보임");
    await ev(`save('mode',null);shown='';render()`);
    await tap("로그인하고 쓸래요"); await z(500);
    check("고르기: 내 기록으로", (await ev(`return location.hash`)) === "#/me", await ev(`return location.hash`));
  });
  await test("내 기록 보기", async () => {
    await fresh(`localStorage.setItem('story.log',${JSON.stringify(two)});localStorage.setItem('story.saved',${JSON.stringify(saved2)});localStorage.setItem('story.town','"hamdeok"')`, "#/me");
    const text = await ev(`return document.querySelector('#view').innerText`);
    check("내 기록: 제목", text.includes("내 기록"), text.slice(0, 80));
    check("내 기록: 추천 2줄", (await ev(`return document.querySelectorAll('#view .me-log > li').length`)) === 2, await ev(`return document.querySelectorAll('#view .me-log > li').length`));
    check("내 기록: 오름 이름", text.includes("사라봉") && text.includes("다랑쉬오름"), text);
    check("내 기록: 찜 나뉨", text.includes("가고 싶어요") && text.includes("다녀왔어요") && text.includes("새별오름") && text.includes("서핑"), text);
    check("내 기록: 한 달 계획", text.includes("함덕"), text);
  });
  await test("자료를 늦게 받아도 이름", async () => {
    await fresh(`localStorage.setItem('story.log',${JSON.stringify(two)})`, "#/me");
    const text = await ev(`PEAKS=null;shown='';render();await loadRooms();return document.querySelector('#view').innerText`);
    check("자료를 늦게 받아도 이름", text.includes("사라봉") && !text.includes("이름 확인 중"), text.slice(0, 300));
  });
  await test("비어 있을 때", async () => {
    await fresh("", "#/me");
    const text = await ev(`return document.querySelector('#view').innerText`);
    check("비어 있을 때", text.includes("아직 남긴 기록이 없어요") && (await ev(`return !!document.querySelector('#view a[href="#/want/1"]')`)), text);
  });
  await test("모두 지우기", async () => {
    await fresh(`localStorage.setItem('story.log',${JSON.stringify(two)});localStorage.setItem('story.saved',${JSON.stringify(saved2)});localStorage.setItem('story.town','"hamdeok"');localStorage.setItem('story.mode','"local"')`, "#/me");
    await tap("기록 모두 지울래요"); await z(200);
    check("모두 지우기: 아직 안 지움", (await ev(`return load('log').length`)) === 2, "바로 지움");
    await tap("네, 모두 지울래요"); await z(300);
    const left = await ev(`return [load('log'),load('saved'),load('town'),load('mode')]`);
    check("모두 지우기: 기록 비움, 쓰는 방법은 남음", !left[0]?.length && !Object.keys(left[1] || {}).length && !left[2] && left[3] === "local", left);
  });
  await test("저장 막힘", async () => {
    await fresh("", "#/");
    await ev(`Storage.prototype.setItem=function(){throw new Error('blocked')};logOreum(${T},['sarabong','gunsan-oreum','geum-oreum'],'rules',false);location.hash='#/me'`);
    await z(800);
    check("저장 막힘: 1줄", (await ev(`return document.querySelectorAll('#view .me-log > li').length`)) === 1, await ev(`return document.querySelector('#view').innerText.slice(0,200)`));
  });
  await test("넘침 3", async () => {
    for (const [w, h] of [[375, 812], [1280, 800]]) {
      await size(w, h);
      await fresh(`localStorage.setItem('story.log',${JSON.stringify(two)});localStorage.setItem('story.saved',${JSON.stringify(saved2)});localStorage.setItem('story.town','"hamdeok"')`, "#/me");
      check(`넘침 ${w} #/me`, (await over()) === "0", await over());
      await fresh("", "#/");
      check(`넘침 ${w} 고르기 상자`, (await over()) === "0", await over());
    }
    await size(375, 812);
  });

  // ---------- Task 4: 로그인과 동기화 (가짜 cloud) ----------
  if (fake) await fake.tests({ test, check, ev, go, fresh, tap, z, T, taste, two, saved2, U, s });
} finally {
  console.log(results.join("\n"));
  console.log(`\n${pass} passed, ${fail} failed`);
  chrome.kill(); server.kill();
  process.exit(fail ? 1 : 0);
}
