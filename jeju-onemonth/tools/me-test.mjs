// 로그인과 내 기록 시험: node tools/me-test.mjs  (jeju-onemonth 폴더에서)
// 테스트 서버(server/server.mjs)를 빈 임시 기록 폴더로 127.0.0.1:8129에 띄우고, 크롬을 화면 없이 열어
// 고르기, 가입·로그인, 기록 남기기, 찜, 내 기록(목록·자세히·지우기), 남의 기록 막기를 확인해요.
// 진짜 가입자 파일(server/data)은 건드리지 않아요.
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const U = "http://127.0.0.1:8129/", STATIC = "http://127.0.0.1:8131/", CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const DATA = mkdtempSync(join(tmpdir(), "me-data-"));
const only = process.argv[2] || "";
const z = (ms) => new Promise((r) => setTimeout(r, ms));
const server = spawn(process.execPath, ["server/server.mjs"], { env: { ...process.env, SALAM_DATA: DATA, PORT: "8129" }, stdio: "ignore" });
const plain = spawn("python", ["-m", "http.server", "8131", "--bind", "127.0.0.1"], { stdio: "ignore" }); // 로그인 서버가 없는 주소(GitHub Pages와 같아요)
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
  const go = async (hash, ms = 900, base = U) => { await s("Page.navigate", { url: base + hash }); await z(ms); };
  // 브라우저 저장소를 비우고(setup으로 채우고) 그 화면을 새로 열어요
  const fresh = async (setup = "", hash = "#/", base = U) => { await go(hash, 600, base); await ev(`localStorage.clear();sessionStorage.clear();${setup}`); await s("Page.reload"); await z(1800); };
  const tap = (text) => ev(`const e=[...document.querySelectorAll('#view a,#view button')].find(e=>e.offsetParent&&e.textContent.trim().includes(${JSON.stringify(text)}));if(!e)return 'NO '+${JSON.stringify(text)};e.click();return 'ok'`);
  // 대화창 답 버튼 줄은 일부러 옆으로 밀어 보게 만들어서 빼고 봐요
  const over = () => ev(`const W=innerWidth,bad=[];if(document.documentElement.scrollWidth>W)bad.push('page');document.querySelectorAll('#view *').forEach(e=>{if(e.closest('svg')||e.closest('#talk-chips')||e.classList.contains('hide'))return;const b=e.getBoundingClientRect();if(b.width&&(b.right>W+1||b.left<-1))bad.push(e.tagName+'.'+e.className)});document.querySelectorAll('#view button,#view .btn').forEach(e=>{const b=e.getBoundingClientRect();if(b.height&&b.height<40)bad.push('small:'+e.textContent.trim().slice(0,12))});return bad.join(';')||'0'`);
  const check = (name, ok, got) => { results.push(`${ok ? "PASS" : "FAIL"} ${name}${ok ? "" : "  → " + JSON.stringify(got)}`); ok ? pass++ : fail++; };
  const test = async (name, fn) => { if (only && !name.includes(only)) return; const before = errors.length; try { await fn(); } catch (e) { check(name, false, String(e)); } if (errors.length > before) check(name + " (화면 오류 없음)", false, errors.slice(before)); };
  const text = () => ev(`return document.querySelector('#view').innerText`);
  const srv = (path, token, opt = {}) => fetch(U + "api/" + path, { ...opt, headers: { "content-type": "application/json", authorization: "Bearer " + token } }).then((r) => r.json());
  const token = () => ev(`return sessionStorage.getItem('salam.token')||''`);
  const users = () => JSON.parse(readFileSync(join(DATA, "users.json"), "utf8")).users;
  const records = () => { try { return JSON.parse(readFileSync(join(DATA, "records.json"), "utf8")).records; } catch { return []; } };
  // 내 기록 화면에서 아이디·비밀번호를 쓰고 가입/로그인 버튼을 눌러요
  const sign = async (doing, user, pw) => {
    await ev(`document.getElementById('me-id').value=${JSON.stringify(user)};document.getElementById('me-pw').value=${JSON.stringify(pw)};const f=document.getElementById('me-login');f.requestSubmit(f.querySelector('[value="${doing}"]'))`);
    await z(900);
  };
  const taste = { area: "city", who: "alone", walk: "60", time: "120", mood: ["sunset"], rain: false };
  const T = JSON.stringify(taste);


  await s("Runtime.enable"); await s("Network.enable"); await s("Network.setBlockedURLs", { urls: ["*api.open-meteo.com*"] }); // 시험 결과가 오늘 날씨에 따라 바뀌지 않게 해요
  await s("Page.enable");
  await size(375, 812);
  await go("#/", 2000);

  // ---------- 고르기와 로그인 없이 쓰기 ----------
  await test("고르기", async () => {
    await fresh("", "#/");
    check("고르기: 처음 화면에 상자", (await ev(`return !!document.querySelector('.choose')`)) === true, "상자 없음");
    check("고르기: 두 버튼", (await text()).includes("로그인 없이 쓸래요") && (await text()).includes("로그인하고 쓸래요"), "버튼");
    await tap("로그인 없이 쓸래요"); await z(400);
    check("고르기: 고르면 상자가 사라짐", (await ev(`return !!document.querySelector('.choose')`)) === false && (await ev(`return load('mode')`)) === "local", await ev(`return load('mode')`));
  });
  await test("로그인 없이는 기록 없음", async () => {
    await fresh(`localStorage.setItem('story.mode','"local"');localStorage.setItem('story.oreum',${JSON.stringify(T)});localStorage.setItem('story.log','[{"day":"2026-12-1"}]');localStorage.setItem('story.saved','{"x":{}}')`, "#/oreum/found");
    await z(2500);
    check("로그인 없이: 예전 판 기기 기록을 지움", (await ev(`return localStorage.getItem('story.log')===null&&localStorage.getItem('story.saved')===null`)) === true, "남음");
    check("로그인 없이: 추천해도 기록 없음", (await ev(`return acct.records.length+acct.posted.size`)) === 0 && records().length === 0, records());
    check("로그인 없이: 찜 버튼 없음", (await ev(`return document.querySelectorAll('[data-act="wish"]').length`)) === 0, "찜 버튼");
    await go("#/me", 900);
    check("로그인 없이: 내 기록 안내", (await text()).includes("로그인하지 않고 쓰고 있어요"), await text());
  });

  // ---------- 가입과 로그인 ----------
  await test("가입", async () => {
    await fresh(`localStorage.setItem('story.mode','"account"')`, "#/me");
    check("가입: 아이디·비밀번호 칸", (await ev(`return !!document.getElementById('me-id')&&document.getElementById('me-pw').type`)) === "password", "칸 없음");
    await sign("signup", "jeju_kim", "short");
    check("가입: 짧은 비밀번호는 막음", (await text()).includes("비밀번호는 8~64자예요"), await text());
    await sign("signup", "jeju_kim", "orum-1234");
    check("가입: 로그인됨", (await text()).includes("jeju_kim로 로그인했어요") && (await token()).length === 64, await text());
    const u = users();
    check("가입: 서버 파일에 아이디와 해시만", u.length === 1 && u[0].username === "jeju_kim" && /^scrypt\$/.test(u[0].passwordHash) && !JSON.stringify(u).includes("orum-1234"), u);
    check("가입: 비밀번호가 브라우저에 안 남음", (await ev(`return JSON.stringify({...localStorage})+JSON.stringify({...sessionStorage})`)).includes("orum-1234") === false, "남음");
    await sign("signup", "jeju_kim", "orum-1234").catch(() => {});
  });
  await test("새로 열어도 로그인 유지", async () => {
    await s("Page.reload"); await z(2000);
    check("새로 열어도: 로그인 그대로", (await text()).includes("jeju_kim로 로그인했어요"), await text());
  });

  // ---------- 기록 남기기 ----------
  await test("오름 추천 기록", async () => {
    await ev(`save('oreum',${T})`); await go("#/oreum/found", 2500);
    await ev(`peakAgain();peakAgain();shown='';render()`); await z(600);
    await go("#/", 500); await go("#/oreum/found", 2500);
    const mine = records().filter((r) => r.type === "oreum");
    check("추천 기록: 서버에 1개", mine.length === 1 && mine[0].data.ids.length === 3 && mine[0].data.by === "rules", mine);
    check("추천 기록: 대화 원문·이름 없음", !JSON.stringify(mine).match(/jeju_kim|orum-1234/), mine);
  });
  await test("대화창 기록", async () => {
    await go("#/chat", 1500);
    await ev(`const i=document.getElementById('talk-in');i.value='혼자 제주시내, 1시간 걷기, 2시간, 노을, 비 안 와요';document.getElementById('talk-form').requestSubmit()`);
    await z(800);
    for (const c of ["2시간쯤", "아니요"]) { await ev(`[...document.querySelectorAll('#talk-chips .chip')].find(e=>e.textContent.includes(${JSON.stringify(c)}))?.click()`); await z(900); }
    check("대화창 기록: 대화로 고른 것도 남음", records().filter((r) => r.type === "oreum").length >= 1 && !JSON.stringify(records()).includes("비 안 와요"), records().length);
  });
  await test("찜", async () => {
    await go("#/place/saebyeol-oreum", 1200);
    check("찜: 장소 화면에 버튼", (await tap("가고 싶어요")) === "ok", "버튼 없음"); await z(600);
    check("찜: 가고 싶어요", (await ev(`return wishOf('saebyeol-oreum')`)) === "want", await ev(`return acct.records`));
    await tap("가고 싶어요"); await z(600);
    check("찜: 다시 누르면 지움", (await ev(`return wishOf('saebyeol-oreum')`)) === "" && !records().some((r) => r.type === "saved"), records());
    await tap("다녀왔어요"); await z(600);
    check("찜: 다녀왔어요는 서버에 1개", records().filter((r) => r.type === "saved").length === 1 && records().find((r) => r.type === "saved").data.state === "been", records());
    check("찜: 눌린 표시", (await ev(`return document.querySelector('[data-act="wish"][aria-pressed="true"]')?.textContent.trim()`)) === "다녀왔어요", "aria-pressed");
    await go("#/do/surf", 1200);
    await tap("가고 싶어요"); await z(600);
    check("찜: 배우기 화면", records().some((r) => r.type === "saved" && r.data.placeId === "surf" && r.data.kind === "learn"), records());
    await go("#/oreum/found", 2500);
    check("찜: 추천 카드에 버튼", (await ev(`return document.querySelectorAll('.picks [data-act="wish"]').length`)) === 6, "추천 카드");
  });

  // ---------- 내 기록: 목록, 자세히, 지우기 ----------
  await test("내 기록 목록", async () => {
    await ev(`save('town','hamdeok')`);
    await go("#/me", 1200);
    await tap("지금 한 달 계획 기록할래요"); await z(900);
    const n = records().length;
    check("목록: 서버 기록 수만큼", (await ev(`return document.querySelectorAll('.me-log > li, .me-wish > li a[href^="#/me/"]').length`)) === n && n >= 4, [n, await text()]);
    check("목록: 한 달 계획이 맨 위", (await ev(`return document.querySelector('.me-log > li').innerText`)).includes("한 달 계획 · 함덕"), await ev(`return document.querySelector('.me-log > li').innerText`));
    check("목록: 오름 이름", (await text()).includes("오름 추천 ·") && !(await text()).includes("이름 확인 중"), await text());
  });
  await test("자세히 보기", async () => {
    const r = records().find((x) => x.type === "oreum");
    await ev(`document.querySelector('a[href="#/me/${r.id}"]').click()`); await z(900);
    const t = await text();
    check("자세히: 주소", (await ev(`return location.hash`)) === "#/me/" + r.id, await ev(`return location.hash`));
    check("자세히: 조건과 오름", t.includes("기록 자세히") && t.includes("고른 조건") && t.includes("제주시내") && t.includes("살암시민 규칙"), t);
    const want = await ev(`return ${JSON.stringify(r.data.ids)}.filter(findOreum).length+'|'+${JSON.stringify(r.data.ids)}.map(peakName).every(n=>document.querySelector('#view').innerText.includes(n))`);
    check("자세히: 오름 이름 세 개, 이야기가 있는 곳은 링크", want === `${await ev(`return document.querySelectorAll('.me-one dd a[href^="#/place/"]').length`)}|true`, want);
    const p = records().find((x) => x.type === "plan");
    await go("#/me/" + p.id, 900);
    check("자세히: 한 달 계획", (await text()).includes("내 동네") && (await text()).includes("함덕"), await text());
  });
  await test("지우기", async () => {
    const r = records().find((x) => x.type === "oreum"), n = records().length;
    await go("#/me/" + r.id, 900);
    await tap("이 기록 지울래요"); await z(300);
    check("지우기: 한 번 더 물음", (await text()).includes("이 기록을 지울까요?"), await text());
    await tap("그만둘래요"); await z(300);
    check("지우기: 그만두면 그대로", records().length === n, records().length);
    await tap("이 기록 지울래요"); await z(300); await tap("네, 지울래요"); await z(1000);
    check("지우기: 서버에서 지움", records().length === n - 1 && !records().some((x) => x.id === r.id), records().length);
    check("지우기: 목록으로 돌아감", (await ev(`return location.hash`)) === "#/me" && (await text()).includes("기록을 지웠어요"), [await ev(`return location.hash`), await text()]);
  });

  // ---------- 사람마다 자기 기록만 ----------
  await test("다른 사람", async () => {
    const kimRec = records().find((x) => x.type === "saved");
    await go("#/me", 800); await tap("로그아웃할래요"); await z(800);
    check("다른 사람: 로그아웃", (await text()).includes("로그아웃했어요") && (await token()) === "", await text());
    check("다른 사람: 로그아웃하면 목록 없음", (await ev(`return document.querySelectorAll('.me-log > li, .me-wish > li a[href^="#/me/"]').length`)) === 0, "목록");
    await sign("signup", "jeju_lee", "halla-5678");
    check("다른 사람: 새 사람은 빈 기록", (await text()).includes("jeju_lee로 로그인했어요") && (await text()).includes("아직 남긴 기록이 없어요"), await text());
    await go("#/me/" + kimRec.id, 900);
    check("다른 사람: 남의 기록 주소를 열어도 안 보임", (await text()).includes("이 기록을 찾지 못했어요"), await text());
    const got = await srv("records/" + kimRec.id, await token());
    check("다른 사람: 서버도 막음", got.error === "기록을 찾지 못했어요.", got);
    const del = await srv("records/" + kimRec.id, await token(), { method: "DELETE" });
    check("다른 사람: 남의 기록 못 지움", del.error && records().some((x) => x.id === kimRec.id), del);
  });
  await test("다시 로그인", async () => {
    await go("#/me", 800); await tap("로그아웃할래요"); await z(800);
    await sign("login", "jeju_kim", "wrong-pass1");
    check("다시 로그인: 틀린 비밀번호", (await text()).includes("아이디나 비밀번호가 맞지 않아요"), await text());
    check("다시 로그인: 아이디는 남고 비밀번호는 비움", (await ev(`return document.getElementById('me-id').value+'|'+document.getElementById('me-pw').value`)) === "jeju_kim|", "칸");
    await sign("login", "jeju_kim", "orum-1234");
    const n = records().filter((x) => users().find((u) => u.username === "jeju_kim").id === x.userId).length;
    check("다시 로그인: 내 기록이 돌아옴", (await ev(`return document.querySelectorAll('.me-log > li, .me-wish > li a[href^="#/me/"]').length`)) === n && n > 0, n);
  });

  // ---------- 테스트 서버가 없는 주소 ----------
  await test("서버 없음", async () => {
    await fresh(`localStorage.setItem('story.mode','"account"')`, "#/me", STATIC);
    await z(800);
    check("서버 없음: 안내", (await text()).includes("지금 이 주소에서는 로그인할 수 없어요"), await text());
    await go("#/oreum/found", 1500, STATIC);
    check("서버 없음: 나머지는 그대로", (await text()).includes("오름") && (await ev(`return document.querySelectorAll('[data-act="wish"]').length`)) === 0, "화면");
  });

  // ---------- 맨 위 메뉴의 로그인과 내 기록 ----------
  await test("메뉴", async () => {
    const nav = () => ev(`const a=document.getElementById('nav-me'),b=document.getElementById('nav-admin');return JSON.stringify([a.textContent.trim(),a.getBoundingClientRect().height>=44&&a.getBoundingClientRect().right<=innerWidth,b.hidden])`);
    for (const [w, h] of [[375, 812], [1280, 800]]) {
      await size(w, h);
      await fresh("", "#/trip");
      check(`메뉴 ${w}: 로그인 전`, (await nav()) === '["로그인",true,true]', await nav());
      await ev(`document.getElementById('nav-me').click()`); await z(900);
      check(`메뉴 ${w}: 누르면 로그인 칸`, (await ev(`return !!document.getElementById('me-login')`)) === true, await text());
      await sign("login", "jeju_kim", "orum-1234");
      check(`메뉴 ${w}: 로그인하면 내 기록`, (await nav()) === '["내 기록",true,true]', await nav());
      await tap("로그아웃할래요"); await z(900);
      check(`메뉴 ${w}: 로그아웃하면 로그인`, (await nav()) === '["로그인",true,true]', await nav());
    }
    await size(375, 812);
  });

  // ---------- Enter는 언제나 로그인: 가입은 버튼을 눌러야만 돼요 ----------
  await test("Enter", async () => {
    const enter = async (user, pw) => {
      await ev(`document.getElementById('me-id').value=${JSON.stringify(user)};const p=document.getElementById('me-pw');p.value=${JSON.stringify(pw)};p.focus()`);
      for (const type of ["keyDown", "keyUp"]) await s("Input.dispatchKeyEvent", { type, key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, ...(type === "keyDown" && { text: "\r" }) });
      await ev(`for(let i=0;i<60&&!acct.note&&!signedIn();i++)await new Promise(r=>setTimeout(r,50))`);
    };
    await fresh(`localStorage.setItem('story.mode','"account"')`, "#/me");
    const n = users().length;
    await enter("enter_new", "orum-1234");
    check("Enter: 없는 아이디는 가입되지 않음", users().length === n && (await ev(`return signedIn()`)) === false && !!(await ev(`return acct.note`)), await text());
    await fresh(`localStorage.setItem('story.mode','"account"')`, "#/me");
    await enter("jeju_kim", "orum-1234");
    check("Enter: 로그인됨", (await ev(`return acct.user`)) === "jeju_kim", await text());
  });

  // ---------- 여정: 목적 고르기, 하루 여정, 오늘의 한 줄 ----------
  await test("여정", async () => {
    const bus = () => ev(`return document.getElementById('nav-bus').getClientRects().length`);
    await fresh("", "#/");
    check("여정: 첫 화면에 목적 네 가지", (await ev(`return document.querySelectorAll('[data-act="why"]').length`)) === 4, await text());
    check("여정: 처음에는 버스 메뉴 없음", (await bus()) === 0, await bus());
    await tap("일하며 틈틈이 쉴래요"); await z(500);
    check("여정: 고르면 네 가지를 물음", (await ev(`return location.hash+document.querySelectorAll('#view fieldset').length`)) === "#/ready4", await text());
    await tap("일주일 안쪽"); await tap("차로 다녀요"); await tap("나의 여정 볼래요"); await z(500);
    check("여정: 일주일 안쪽이면 주차가 없음", (await text()).includes("일 마친 저녁") && !(await text()).includes("1주차"), await text());
    await go("#/ready", 400); await tap("한 달"); await tap("차 없이 다녀요"); await go("#/journey", 500);
    check("여정: 나의 여정을 바로 열어도 쉬는 날 자료를 불러옴", (await ev(`for(let i=0;i<60&&!PEAKS;i++)await new Promise(r=>setTimeout(r,50));return !!PEAKS`)) === true, "안 불러옴");
    check("여정: 한 달이면 네 주", (await ev(`return document.querySelectorAll('.weeks li').length`)) === 4, await text());
    check("여정: 차 없이 다니면 버스 메뉴", (await bus()) === 1, await bus());
    check("여정: 목적마다 네 개 이상, 모두 열여덟", (await ev(`return Object.values(JOURNEYS).map((j)=>j.days.length).join()+'/'+Object.keys(DAYS).length`)) === "4,6,4,4/18", "개수가 다름");
    for (const k of await ev(`return Object.keys(DAYS)`)) {
      const n = await ev(`return DAYS[${JSON.stringify(k)}].steps.length`);
      await go("#/day/" + k, 900);
      check(`여정 ${k}: 들르는 곳과 자료`, (await ev(`return document.querySelectorAll('.stops > li').length+'/'+document.querySelectorAll('.stops details').length`)) === `${n}/${n}`, await text());
    }
    check("여정: 새로운 길은 수입을 약속하지 않음", (await text()).includes("수입을 약속하지 않아요"), await text());
    await go("#/day/rest", 600);
    await ev(`const t=document.getElementById('line-text');t.value='<b>바람</b> 좋음';t.dispatchEvent(new Event('input',{bubbles:true}));document.getElementById('line-form').requestSubmit()`); await z(300);
    check("한 줄: 남음", (await ev(`return lines().length+lines()[0].text`)) === "1<b>바람</b> 좋음" && (await text()).includes("남겼어요"), await text());
    await go("#/me", 900);
    check("한 줄: 내 기록에 글자 그대로 보임", (await text()).includes("<b>바람</b> 좋음") && (await ev(`return document.querySelectorAll('.lines b').length`)) === 0, await text());
    check("한 줄: 나의 여정에 남긴 표시", (await ev(`save('month',{...load('month'),why:'rest'});return [...new Set(lines().map((l)=>l.id))].join()+todayDay('rest').id`)) === "restrest", "오늘 남긴 여정이 아님");
    check("오늘의 여정: 쉬는 곳이 있는 날은 건너뜀", (await ev(`const x=ROOMS.find((r)=>r.id==='gidang-museum'),y=ROOMS.find((r)=>r.id==='citrus-museum'),z=PEAKS.find((r)=>r.id==='jimibong'),keep=[x,y,z].map((r)=>r.closed),all={weekly:[0,1,2,3,4,5,6],monthly:[],holidays:[]};[x,y,z].forEach((r)=>r.closed=all);const id=todayDay('path').id;[x,y,z].forEach((r,i)=>r.closed=keep[i]);return id`)) === "path-3", "쉬는 여정을 권함");
    check("오늘의 여정: 전날 예약할 곳은 권하지 않음", (await ev(`const D=dayKey,seen=new Set();for(let i=1;i<29;i++){dayKey=()=>'2026-2-'+i;seen.add(todayDay('play').id)}dayKey=D;return [...seen].sort().join()`)) === "play,play-2,play-3,play-5,play-6", "예약할 여정을 권함");
    check("한 줄: 서버로 보내지 않음", !JSON.stringify(records()).includes("바람"), records());
    await tap("지울래요"); await z(200); check("한 줄: 한 번 더 물음", (await ev(`return lines().length`)) === 1, "바로 지움");
    await tap("한 번 더 누르면 지워요"); await z(200); check("한 줄: 지워짐", (await ev(`return lines().length`)) === 0, "남음");
    await go("#/", 600);
    check("여정: 홈에 오늘의 여정", (await text()).includes("오늘은 이런 하루 어때요?"), await text());
    await go("#/day/none", 400); check("여정: 없는 주소", (await text()).includes("길을 잘못 들었어요"), await text());
    for (const [w, h] of [[320, 640], [375, 812], [1280, 800]]) {
      await size(w, h);
      for (const hash of ["#/start", "#/ready", "#/journey", "#/day/play", "#/day/play-3", "#/day/path-2", "#/day/rest-3", "#/", "#/compare", "#/about"]) { await go(hash, 900); check(`여정 넘침 ${w} ${hash}`, (await over()) === "0", await over()); }
    }
    await size(375, 812);
  });

  // ---------- 공유 주소 ----------
  await test("공유주소", async () => {
    for (const page of ["index.html", "landing.html", "slides.html", "../index.html"]) {
      const html = readFileSync(page, "utf8"), old = html.match(/(og:(url|image)" content="|const SITE = ")https:\/\/(?!salamsimin\.vercel\.app\/)[^"]*/g);
      check(`공유주소: ${page}는 지금 사이트 주소`, !old && html.includes('og:url" content="https://salamsimin.vercel.app/') && html.includes('og:image" content="https://salamsimin.vercel.app/icons/share.png'), old);
    }
  });

  // ---------- 오름 실제 사진: 위키미디어 15곳과 한국관광공사(공공누리 1유형) ----------
  await test("실제 사진", async () => {
    const CC = /^https:\/\/creativecommons\.org\/licenses\/by-sa\/(2|3|4)\.0\/?$/;
    await fresh(`localStorage.setItem('story.mode','"local"');localStorage.setItem('story.oreum',${JSON.stringify(T)})`, "#/oreum/found"); await ev(`for(let i=0;i<100&&!PEAKS;i++)await new Promise((r)=>setTimeout(r,50))`);
    const P = await ev(`return Object.entries(PHOTOS).map(([id,p])=>({id,...p,known:PEAKS.some((x)=>x.id===id)}))`);
    check("실제 사진: 위키미디어 열다섯 곳과 관광공사 여덟 곳", Array.isArray(P) && P.filter((p) => p.v).length === 15 && P.filter((p) => p.kogl).length === 8 && P.every((p) => p.known), P);
    check("실제 사진: 찍은 사람, 사용 조건, 원본, 설명이 모두 있음", Array.isArray(P) && P.every((p) => p.by && p.what && (p.kogl ? /^\w{6}$/.test(p.kogl) : p.file && /^[234]\.0$/.test(p.v))), P);
    check("실제 사진: 파일이 있고 너무 무겁지 않음", (await Promise.all((Array.isArray(P) ? P : [{ id: "none" }]).map(async (p) => { const r = await fetch(U + `images/photo/${p.id}.webp`); return r.ok && (await r.arrayBuffer()).byteLength < 330000; }))).every(Boolean), "없거나 무거움");
    const cards = () => ev(`return [...document.querySelectorAll('.cards .card')].map((a)=>({id:a.hash.split('/').pop(),src:a.querySelector('img').getAttribute('src'),say:a.querySelector('small').textContent}))`);
    const right = (l) => l.length > 0 && l.every((c) => { const p = P.find((x) => x.id === c.id); return p ? c.src === `images/photo/${c.id}.webp` && c.say.includes(p.kogl ? p.by.split(" ").pop() : p.by.split(" / ")[0]) && c.say.includes(p.kogl ? "공공누리 1유형" : "CC BY-SA " + p.v) : c.src === `images/oreum/${c.id}.webp` && c.say.includes("상상해서"); });
    await go("#/places", 800); const list = await cards(); check("실제 사진: 갈 곳 목록에서 사진과 그림을 가려 적음", list.length === 6 && right(list), list);
    await go("#/place/yongnuni-oreum", 900); await ev(`window.__y=PHOTOS["yongnuni-oreum"];delete PHOTOS["yongnuni-oreum"];render()`); await z(300);
    check("실제 사진: 사진이 없는 오름은 그림 그대로", (await ev(`return document.querySelector('.today img').getAttribute('src')`)) === "images/oreum/yongnuni-oreum.webp" && (await text()).includes("상상해서") && !(await text()).includes("CC BY-SA"), await text());
    await ev(`PHOTOS["yongnuni-oreum"]=window.__y;render()`); check("실제 사진: 사진 위 출처는 짧게", (await ev(`return photoText(PHOTOS["yongnuni-oreum"])`)) === "사진 ⓒ한국관광콘텐츠랩-이범수 · 공공누리 1유형", "김"); const four = P.filter((p) => list.some((c) => c.id === p.id)); check("실제 사진: 자세히 여섯 곳", four.length === 6, four);
    for (const p of four) { await go("#/place/" + p.id, 250);
      const got = await ev(`const i=document.querySelector('.today img');await i.decode().catch(()=>0);return{src:i.getAttribute('src'),w:i.naturalWidth,fake:document.querySelector('#view').innerText.includes('상상해서'),links:[...document.querySelectorAll('.credit a')].map((a)=>a.href),t:document.querySelector('.credit')?.innerText||''}`);
      check(`실제 사진: 자세히 ${p.id}`, got.src === `images/photo/${p.id}.webp` && got.w > 800 && !got.fake && (p.kogl ? got.links.some((h) => h.startsWith("https://conlab.visitkorea.or.kr/")) && got.links.some((h) => h.startsWith("https://www.kogl.or.kr/")) && got.t.includes("ⓒ한국관광콘텐츠랩-") : got.links.some((h) => h.startsWith("https://commons.wikimedia.org/wiki/File:")) && got.links.some((h) => CC.test(h))) && got.t.includes(p.by) && got.t.includes("줄였"), got); }
    await go("#/oreum/found", 2500);
    const found = await ev(`return [...document.querySelectorAll('.peak-pic')].map((f)=>({id:f.querySelector('img').getAttribute('src').split('/').pop().replace('.webp',''),src:f.querySelector('img').getAttribute('src'),say:f.querySelector('figcaption').textContent}))`);
    { const t = await text(); check("실제 사진: 추천 결과 안내가 사진에 맞음", t.includes("사진을 찾지 못한 곳은 상상해서 그린 그림") && !t.includes("Gemini로 만들"), t.slice(-400)); }
    check("실제 사진: 추천 결과", right(found), found);
    check("실제 사진: 대화 추천 카드", (await ev(`const x=PEAKS.find((x)=>x.id==='geum-oreum');const d=document.createElement('div');d.innerHTML=talkCard({x,why:'',miss:[]});return d.querySelector('img').getAttribute('src')+d.querySelector('.credit').textContent`)).includes("geum-oreum.webp금오름의 분화구. 사진 Yeon So Jeong"), "대화 카드");
    // 내 기록: 작은 칸에는 사진만 두고, 출처는 목록 아래에서 펼쳐 봐요
    const mine = () => ev(`const v=document.querySelector('#view'),d=v.querySelector('.me-credit');if(d)d.open=true;return{src:[...v.querySelectorAll('.me-pic img')].map((i)=>i.getAttribute('src')),rows:[...v.querySelectorAll('.me-credit li')].map((l)=>l.innerText),links:[...v.querySelectorAll('.me-credit a')].map((a)=>a.href),t:v.innerText}`);
    await go("#/me", 800); const sample = await mine();
    check("실제 사진: 내 기록의 보기 세 곳", sample.src.join() === ["saebyeol-oreum", "darangswi-oreum", "abu-oreum"].map((i) => `images/photo/${i}.webp`).join() && sample.rows.length === 3 && !sample.t.includes("상상해서"), sample);
    await ev(`acct.state='in';acct.user='test';acct.records=[{id:'r1',type:'saved',createdAt:'2026-12-20T01:00:00Z',data:{placeId:'yongnuni-oreum',kind:'oreum',state:'want'}},{id:'r2',type:'saved',createdAt:'2026-12-20T01:00:00Z',data:{placeId:'surf',kind:'learn',state:'want'}},{id:'r3',type:'oreum',createdAt:'2026-12-20T01:00:00Z',data:{ids:['yeongjusan','geum-oreum'],q:{mood:[]}}},{id:'r4',type:'oreum',createdAt:'2026-12-20T01:00:00Z',data:{ids:['yongnuni-oreum'],q:{mood:[]}}}];render()`); await z(300);
    const logged = await mine();
    check("실제 사진: 내 기록 목록은 사진, 사진이 없는 곳은 그림", logged.src.join() === "images/photo/yongnuni-oreum.webp,images/oreum/yeongjusan.webp,images/photo/yongnuni-oreum.webp", logged);
    check("실제 사진: 내 기록 출처는 오름마다 한 번", logged.rows.length === 2 && logged.rows[0].includes("한국관광공사 이범수") && logged.rows[0].includes("공공누리 1유형") && logged.rows[1].includes("영주산: 상상해서 그린 그림") && logged.links.some((h) => h.startsWith("https://www.kogl.or.kr/")), logged);
    for (const [w, h] of [[320, 640], [375, 812], [700, 900], [1280, 800]]) { await size(w, h); await z(150); await mine(); check(`실제 사진 넘침 ${w} 내 기록`, (await over()) === "0", await over()); }
    await size(375, 812);
    await ev(`const i=document.querySelector('.me-pic img');i.loading='eager';i.src='images/photo/none.webp'`); await z(700); const lost = await mine();
    check("실제 사진: 내 기록에서 사진을 못 받으면 그림과 그림 안내", lost.src[0] === "images/oreum/yongnuni-oreum.webp" && lost.rows[0]?.includes("상상해서 그린 그림") && !lost.rows[0].includes("이범수"), lost);
    await ev(`acct.state='none';acct.user='';acct.records=[]`);
    await go("#/trip/saebyeol-oreum", 600); check("실제 사진: 버스 화면은 그림 그대로", (await ev(`return document.querySelector('.today img')?.getAttribute('src')||''`)).includes("images/oreum/"), "바뀜");
    await go("#/oreum/found", 800); await ev(`document.querySelector('#view').innerHTML='<ul><li>'+'<figure>'+oreumImg(PEAKS.find((x)=>x.id==='geum-oreum')).replace('images/photo/geum','images/photo/none')+'<figcaption>사진</figcaption></figure></li></ul>';document.querySelector('#view img').loading='eager'`); await z(700);
    check("실제 사진: 사진을 못 받으면 그림과 그림 안내", (await ev(`return document.querySelector('#view img').getAttribute('src')+document.querySelector('#view figcaption').textContent`)) === "images/oreum/geum-oreum.webp상상해서 그린 그림이에요.", await ev(`return document.querySelector('#view').innerHTML`));
    for (const [w, h] of [[320, 640], [375, 812], [700, 900], [1280, 800]]) { await size(w, h);
      for (const hash of ["#/places", "#/place/geum-oreum", "#/place/akkeun-darangswi-oreum", "#/place/seongsan-ilchulbong", "#/oreum/found"]) { await go(hash, 500); check(`실제 사진 넘침 ${w} ${hash}`, (await over()) === "0", await over()); } }
    await size(375, 812);
  });

  // ---------- 홈과 여정의 실제 사진 ----------
  await test("홈과 여정 사진", async () => {
    const put = (o) => Object.entries({ mode: "local", ...o }).map(([k, v]) => `localStorage.setItem('story.${k}',${JSON.stringify(JSON.stringify(v))})`).join(";");
    const car = { why: "play", who: "pair", move: "car", length: "month" };
    const look = () => ev(`const v=document.querySelector('#view');v.querySelectorAll('.me-credit').forEach((d)=>d.open=true);const ids=[...new Set([...v.querySelectorAll('.scene > img')].map((i)=>i.getAttribute('src').replace('images/photo/','').replace('.webp','')))];return{ids,art:[...v.querySelectorAll('img')].filter((i)=>i.getAttribute('src').startsWith('images/oreum/')).length,miss:ids.filter((id)=>!PHOTOS[id]||![...v.querySelectorAll('.credit, .me-credit li')].some((e)=>e.innerHTML.includes(photoCredit(PHOTOS[id]).split('"')[0])&&e.innerText.includes(PHOTOS[id].by))),say:v.querySelector('.today > .scene > small')?.textContent||'',t:v.innerText}`);
    const HOMES = [["첫 화면", {}, "#/", "", "saebyeol-oreum", 5], ["목적 고르기", {}, "#/start", "", "", 3], ["오늘의 여정", { month: car }, "#/", "todayDay=()=>DAYS['play'];render()", "seongsan-ilchulbong", 1], ["나의 여정", { month: car }, "#/journey", "todayDay=()=>DAYS['play'];render()", "", 1],
      ["낮 홈", { town: "hamdeok", living: true }, "#/", "demo='day';render()", "", 4], ["저녁 홈", { town: "hamdeok", living: true }, "#/", "demo='evening';render()", "sarabong", 1], ["오기 전 홈", { town: "hamdeok", living: false }, "#/", "", "jimibong", 4]];
    for (const [name, store, hash, js, hero, n] of HOMES) { await size(375, 812); await fresh(put(store), hash); if (js) await ev(js); await z(300);
      const got = await look(); check(`홈과 여정 사진: ${name}`, got.ids.length >= Math.min(n, 3) && got.art === 0 && !got.miss.length && (!hero || (got.ids[0] === hero && got.say.includes("사진"))), got);
      for (const [w, h] of [[320, 640], [375, 812], [700, 900], [1280, 800]]) { await size(w, h); await z(100); check(`홈과 여정 사진 넘침 ${w} ${name}`, (await over()) === "0", await over());
        const hit = await ev(`const s=document.querySelector('.today > .scene > small');if(!s||!s.offsetParent)return '';const a=s.getBoundingClientRect();return [...document.querySelectorAll('.today a,.today button,.today h1,.today h2,.today p')].filter((e)=>{const b=e.getBoundingClientRect();return b.width&&a.left<b.right&&b.left<a.right&&a.top<b.bottom&&b.top<a.bottom}).map((e)=>e.textContent.slice(0,20)).join()`); check(`홈과 여정 사진: 사진 이름이 글을 안 가림 ${w} ${name}`, hit === "", hit); } }
    await size(375, 812); await fresh(put({ month: car }), "#/journey");
    const days = await ev(`return Object.values(DAYS).map((d)=>[d.id,d.pic,!THINGS[d.pic]])`); check("홈과 여정 사진: 여정 열여덟", days.length === 18, days);
    for (const [id, pic, real] of days) { await go("#/day/" + id, 150); const got = await look(); if (real) check(`홈과 여정 사진: 제목 뒤를 밝게 ${id}`, (await ev(`return getComputedStyle(document.querySelector(".today .head").lastElementChild,"::before").backgroundImage`)).includes("gradient"), "없음"); check(`홈과 여정 사진: 하루 ${id}`, real ? got.ids.join() === pic && !got.miss.length && got.art === 0 && got.say === (await ev(`return shotText(PHOTOS['${pic}'])`)) : got.ids.length === 0, got); }
    await ev(`document.querySelector('#view').innerHTML='<div class="a">'+shotOf('abu-oreum').replace('photo/abu','photo/none')+'</div>'+creditP('abu-oreum')+creditP('sarabong')+photoList(['abu-oreum','sarabong'])`); await z(700);
    check("홈과 여정 사진: 못 받은 사진의 출처만 바뀜", (await ev(`return [document.querySelector('#view img').getAttribute('src'),document.querySelectorAll('.credit').length,[...document.querySelectorAll('.me-credit li')].map((l)=>l.textContent.includes('상상해서')).join()].join()`)) === "images/oreum/abu-oreum.webp,1,true,false", await ev(`return document.querySelector('#view').innerHTML`));
  });

  // ---------- 제주라서: 묶음 5개, 경험 15개 ----------
  await test("제주라서", async () => {
    const count = () => ev(`return document.querySelectorAll('.cards .card').length`);
    const on = (d) => ev(`const D=window.realDate||=Date;window.Date=class extends D{constructor(...a){super(...(a.length?a:[2026,11,${d},10]))}};render();return 1`);
    check("제주라서: 묶음마다 세 개, 모두 열다섯", (await ev(`return Object.keys(ONLY_GROUPS).map((g)=>ONLY.filter((x)=>x.g===g).length).join()+'/'+new Set(ONLY.map((x)=>x.id)).size`)) === "3,3,3,3,3/15", "개수가 다름");
    check("제주라서: 까닭, 느껴 볼 것, 자료, 그림이 모두 있음", (await ev(`return ONLY.filter((x)=>!(x.name&&x.ask&&x.why.length&&x.feel&&x.best&&x.spots.length&&x.note&&THINGS[x.art||x.id]&&x.from.length&&x.from.every(([n,u])=>n&&/^https?:/.test(u)))).map((x)=>x.id).join()`)) === "", "빠진 것이 있음");
    check("제주라서: 이어진 여정이 진짜 있음", (await ev(`return ONLY.every((x)=>x.days.every((d)=>dayOf(d)))`)) === true, "없는 여정");
    await fresh("", "#/only"); check("제주라서: 목록에 열다섯 개", (await count()) === 15, await count());
    check("제주라서: 메뉴에서 켜짐", (await ev(`return document.querySelector('[data-tab="only"]').getAttribute('aria-current')`)) === "page", "안 켜짐");
    await go("#/only/food", 600); check("제주라서: 묶음으로 골라 봄", (await count()) === 3 && (await text()).includes("고기국수"), await text());
    await go("#/only/none", 600); check("제주라서: 없는 묶음이면 모두", (await count()) === 15, await count());
    await go("#/jeju/none", 600); check("제주라서: 없는 경험이면 안내", (await text()).includes("길을 잘못 들었어요"), await text());
    await go("#/jeju/sea", 600); check("제주라서: 자세히", (await text()).includes("제주라서") && (await text()).includes("이렇게 느껴 봐요") && (await text()).includes("확인할 것"), await text());
    await tap("해 봤어요"); check("제주라서: 해 봤어요를 남김", (await ev(`return Object.keys(load('only')).join()+document.querySelector('[data-act="only"]').getAttribute('aria-pressed')`)) === "seatrue", await text());
    await go("#/only", 600); check("제주라서: 몇 개 해 봤는지 셈", (await text()).includes("15개 가운데 1개"), await text());
    await go("#/jeju/sea", 600); await tap("해 봤어요"); check("제주라서: 다시 누르면 빠짐", (await ev(`return Object.keys(load('only')).length`)) === 0, "안 빠짐");
    await ev(`save('only',['sea']);return 1`); await go("#/only", 600); check("제주라서: 망가진 기록이어도 열림", (await count()) === 15, await text());
    await ev(`save('only',{});return 1`);
    await go("#/jeju/market", 600); await on(22); check("제주라서: 22일에는 제주시와 표선에 장이 섬", (await ev(`return document.querySelector('.market').innerText`)).includes("제주시민속오일시장") && !(await ev(`return document.querySelector('.market').innerText`)).includes("세화"), await text());
    await on(25); check("제주라서: 25일에는 세화에 장이 섬", (await ev(`return document.querySelector('.market').innerText`)).includes("세화"), await text());
    await on(31); check("제주라서: 31일에는 대정만 서고 다음 날은 쉼", (await ev(`return [marketOn(new Date(2026,11,31)),marketOn(new Date(2027,0,1)),marketOn(new Date(2026,11,1))].map((l)=>l.map((m)=>m[0].slice(0,2)).join('+')).join()`)) === "대정,함덕,함덕+대정", await text());
    await go("#/day/path-2", 900); check("제주라서: 여정에서 이어짐", (await ev(`return document.querySelectorAll('a[href="#/jeju/haenyeo"]').length`)) === 1, await text());
    const menu = () => ev(`const r=[...document.querySelectorAll('nav a')].filter((a)=>a.getClientRects().length).map((a)=>{const g=document.createRange();g.selectNodeContents(a);return [a,a.getBoundingClientRect(),g.getBoundingClientRect()]});return r.filter(([a,b,t])=>b.right>innerWidth+.5||b.left<-.5||b.height<44||t.right>innerWidth+.5).map(([a])=>a.textContent.trim()).concat(r.flatMap(([a,,t],i)=>r.slice(i+1).filter(([,,u])=>t.left<u.right-.5&&u.left<t.right-.5&&t.top<u.bottom-.5&&u.top<t.bottom-.5).map(([b])=>a.textContent+'×'+b.textContent))).join()`);
    for (const move of ["car", "bus"]) for (const [w, h] of [[320, 640], [375, 812], [900, 700], [1280, 800]]) {
      await size(w, h); await fresh(`localStorage.setItem('story.month','{"move":"${move}"}')`, "#/only");
      check(`제주라서 메뉴 ${w} ${move}`, (await menu()) === "", await menu());
      await ev(`document.documentElement.classList.remove('site');return 1`); check(`제주라서 앱 메뉴 ${w} ${move}`, (await menu()) === "", await menu());
    }
    for (const [w, h] of [[320, 568], [375, 667], [375, 812]]) { await size(w, h); for (const id of await ev(`return ONLY.map((x)=>x.id)`)) { await go("#/jeju/" + id, 250); const gap = await ev(`return document.querySelector('.only .motif').getBoundingClientRect().top-document.querySelector('.only h1').getBoundingClientRect().bottom`); check(`제주라서 제목과 그림이 안 겹침 ${w}x${h} ${id}`, gap >= -4, gap); } }
    for (const [w, h] of [[320, 640], [375, 812], [1280, 800]]) { await size(w, h); for (const hash of ["#/only", ...(await ev(`return ONLY.map((x)=>'#/jeju/'+x.id)`))]) { await go(hash, 250); check(`제주라서 넘침 ${w} ${hash}`, (await over()) === "0", await over()); } }
    await size(375, 812);
  });

  // ---------- 노트북 펼 곳 ----------
  await test("일할곳", async () => {
    const month = (m, town) => `localStorage.setItem('story.month',${JSON.stringify(JSON.stringify(m))});${town ? `localStorage.setItem('story.town','"${town}"');` : ""}`;
    const names = () => ev(`return [...document.querySelectorAll('.fits h2')].map((e)=>e.textContent).join()`);
    const on = (day) => ev(`const D=window.realDate||=Date;window.Date=class extends D{constructor(...a){super(...(a.length?a:[2026,11,${day},10]))}};render();return 1`); // 2026-12-21은 월요일
    check("일할곳: 열한 곳 모두 동네 10곳의 차 시간, 안내 주소가 있음", (await ev(`return DESKS.length===11&&DESKS.every((x)=>TOWNS.every((t)=>x.from[t.id]>0)&&/^https:/.test(x.site)&&x.hours&&x.checked)`)) === true, "자료가 빠짐");
    await fresh(month({ why: "work" }), "#/desk"); await on(22);
    check("일할곳: 동네를 안 골라도 모두 보임", (await names()).split(",").length === 11 && (await text()).includes("지내는 동네를 골라"), await names());
    check("일할곳: 도서관은 노트북 자리를 모른다고 말함", (await text()).includes("안내에 적혀 있지 않아요"), await text());
    await fresh(month({ why: "work" }, "seongsan"), "#/desk"); await on(22);
    check("일할곳: 성산에서는 성산일출도서관이 먼저", (await names()).startsWith("성산일출도서관,") && (await text()).includes("성산에서 차로 약 2분"), await names());
    await tap("돈 안 드는 곳"); check("일할곳: 돈 안 드는 곳만", !(await names()).includes("오피스제주") && (await names()).split(",").length === 9, await names());
    await tap("밤에도 여는 곳"); check("일할곳: 밤에도 여는 곳만", !(await names()).includes("워크랩") && (await names()).includes("오피스제주"), await names());
    check("일할곳: 표의 글이 겹치지 않음", (await ev(`const hit=(a,b)=>a.left<b.right-1&&b.left<a.right-1&&a.top<b.bottom-1&&b.top<a.bottom-1;const box=(e)=>{const r=document.createRange();r.selectNodeContents(e);return r.getBoundingClientRect()};return [...document.querySelectorAll('.desks dl')].filter((d)=>{const r=[...d.querySelectorAll('dt,dd')].map(box);return r.some((a,i)=>r.slice(i+1).some((b)=>hit(a,b)))}).length`)) === 0, "겹침");
    await on(25); check("일할곳: 금요일에는 도서관이 쉬는 날", (await ev(`return [...document.querySelectorAll('.fits li')].find((e)=>e.textContent.includes('우당도서관')).innerText`)).includes("오늘은 쉬는 날"), await text());
    await fresh(month({ why: "work" }), "#/day/work"); await on(22);
    check("일할곳: 일하는 여정에 가까운 곳이 이어짐", (await text()).includes("우당도서관") && (await text()).includes("차로 약 2분") && !(await text()).includes("오늘은 쉬는 날"), await text());
    await on(25); check("일할곳: 쉬는 날이면 여정에도 알림", (await ev(`return document.querySelector('.desk').innerText`)).includes("오늘은 쉬는 날"), await text());
    await go("#/day/work-3", 900); check("일할곳: 쉬는 날 여정에는 없음", (await ev(`return document.querySelectorAll('.desk').length`)) === 0, "나옴");
    for (const hash of ["#/", "#/journey"]) { await go(hash, 900); check(`일할곳: 일하며 쉬기 ${hash}에서 갈 수 있음`, (await ev(`return document.querySelectorAll('#view a[href="#/desk"]').length`)) > 0, await text()); }
    await fresh(month({ why: "play" }), "#/journey"); check("일할곳: 구경하러 온 사람에게는 권하지 않음", (await ev(`return document.querySelectorAll('#view a[href="#/desk"]').length`)) === 0, "나옴");
    for (const [w, h] of [[320, 640], [375, 812], [1280, 800]]) { await size(w, h); for (const hash of ["#/desk", "#/day/work"]) { await go(hash, 900); check(`일할곳 넘침 ${w} ${hash}`, (await over()) === "0", await over()); } }
    await size(375, 812);
  });

  // ---------- 아플 때 ----------
  await test("아플때", async () => {
    const town = (id) => `localStorage.setItem('story.town','"${id}"');`;
    const names = () => ev(`return [...document.querySelectorAll('#sick-er h3')].map((e)=>e.textContent).join()`);
    const has = (sel) => ev(`return document.querySelectorAll(${JSON.stringify(sel)}).length`);
    check("아플때: 응급실 여섯 곳과 아이 병원 네 곳에 동네 10곳의 차 시간과 전화가 있음", (await ev(`return ERS.length===6&&KID_CLINICS.length===4&&[...ERS,...KID_CLINICS].every((x)=>TOWNS.every((t)=>x.from[t.id]>0)&&/^064-\\d{3}-\\d{4}$/.test(x.tel)&&x.at)`)) === true, "자료가 빠짐");
    await fresh("", "#/sick");
    check("아플때: 119가 맨 앞 전화", (await ev(`return document.querySelector('#view a[href^="tel:"]')?.getAttribute('href')`)) === "tel:119", await text());
    check("아플때: 바로 119를 부를 때를 적음", (await text()).includes("숨쉬기") && (await text()).includes("가슴"), await text());
    check("아플때: 동네를 안 골라도 여섯 곳 모두", (await names()).split(",").length === 6, await names());
    check("아플때: 문 연 병원과 약국 공식 찾기", (await has('#view a[href="https://www.e-gen.or.kr/egen/search_hospital.do"]')) === 1 && (await has('#view a[href="https://www.e-gen.or.kr/egen/search_pharmacy.do"]')) === 1, await text());
    check("아플때: 확인한 날과 바뀔 수 있음을 적음", (await text()).includes("2026년 12월 20일") && (await text()).includes("전화"), await text());
    for (const w of [375, 1280]) { await size(w, 800); await z(300); check(`아플때 ${w}: 119가 먼저, 응급실이 그다음에 차례로 놓임`, (await ev(`const y=[...document.querySelectorAll('.sick > section')].map((e)=>e.getBoundingClientRect());return y.length===5&&y.every((r,i)=>!i||r.top>=y[i-1].bottom&&Math.abs(r.left-y[0].left)<2)&&[...document.querySelectorAll('.sick .btn')].every((e)=>e.getBoundingClientRect().height<90)`)) === true, "차례가 흐트러짐"); }
    await size(375, 812);
    await fresh(town("seogwipo"), "#/sick");
    check("아플때: 서귀포에서는 서귀포의료원이 먼저", (await names()).startsWith("서귀포의료원") && (await text()).includes("서귀포 시내에서 차로 약 1분"), await names());
    await fresh(town("sehwa"), "#/sick");
    check("아플때: 세화에서는 한마음병원이 먼저", (await names()).startsWith("한마음병원") && (await text()).includes("차로 약 39분"), await names());
    for (const [why, set] of [["처음 홈", town("aewol") + "localStorage.setItem('story.living','true');"], ["여정 홈", `localStorage.setItem('story.month','{"why":"rest"}');`], ["오기 전 홈", town("aewol") + "localStorage.setItem('story.living','false');"]]) { await fresh(set, "#/"); check(`아플때: ${why}에서 갈 수 있음`, (await has('#view a[href="#/sick"]')) === 1, await text()); }
    await go("#/chat", 1500); await ev(`const i=document.getElementById('talk-in');i.value='배가 아파요';document.getElementById('talk-form').requestSubmit()`); await z(2500);
    check("아플때: 살암이에게 물으면 119와 안내로 이어짐", (await text()).includes("119") && (await has('#view a[href="#/sick"]')) === 1, await text());
    for (const [w, h] of [[320, 640], [375, 812], [1280, 800]]) { await size(w, h); for (const hash of ["#/sick", "#/"]) { await go(hash, 900); check(`아플때 넘침 ${w} ${hash}`, (await over()) === "0", await over()); } }
    await size(375, 812);
  });

  // ---------- 나에게 맞추기: 동네, 함께 온 사람, 날씨 ----------
  await test("맞춤", async () => {
    const ready = () => ev(`for(let i=0;i<60&&!PEAKS;i++)await new Promise(r=>setTimeout(r,50));return !!PEAKS`);
    const seen = (why) => ev(`const D=dayKey,S=new Set();for(let i=1;i<29;i++){dayKey=()=>'2026-2-'+i;if(SKY)SKY.day=dayKey();S.add(todayDay('${why}').id)}dayKey=D;if(SKY)SKY.day=D();return [...S].sort().join()`);
    const weeks = () => ev(`return [...document.querySelectorAll('.weeks .go')].map((a)=>a.getAttribute('href').slice(6)).join()`);
    const month = (m, town) => `localStorage.setItem('story.month',${JSON.stringify(JSON.stringify(m))});${town ? `localStorage.setItem('story.town','"${town}"');` : ""}`;
    const rain = (...mm) => ev(`SKY={day:dayKey(),rain:${JSON.stringify(mm)}};render();return 1`);
    check("맞춤: 차 시간표가 동네 10곳, 여정 18개", (await ev(`return TOWNS.every((t)=>DRIVE[t.id]?.length===18&&DRIVE[t.id].every((n)=>n>0))&&Object.keys(DRIVE).length===10&&Object.keys(DAYS).length===18`)) === true, "표가 안 맞음");
    await fresh(month({ why: "play" }), "#/ready");
    await tap("애월"); check("맞춤: 동네를 고름", (await ev(`return load('town')+document.querySelectorAll('[data-act="stayAt"][aria-pressed="true"]').length`)) === "aewol1", await text());
    await tap("애월"); check("맞춤: 다시 누르면 빠짐", (await ev(`return load('town')`)) === null, "안 빠짐");
    await tap("성산"); await tap("나의 여정 볼래요"); await z(400); await ready();
    check("맞춤: 성산에서는 동쪽이 1주차", (await weeks()) === "play,play-5,play-4,play-3" && (await text()).includes("성산에서 차로 약 5분"), await weeks());
    check("맞춤: 성산에서는 먼 서쪽을 권하지 않음", (await seen("play")) === "play,play-5", await seen("play"));
    await fresh(month({ why: "play", who: "kids" }, "seongsan"), "#/journey"); await ready(); await z(200);
    check("맞춤: 성산에서 아이와 함께면 쉬운 동쪽부터", (await weeks()).startsWith("play-5,play-3,play-6,") && (await seen("play")) === "play-3,play-5", [await weeks(), await seen("play")]);
    await fresh(month({ why: "play", who: "parents" }, "hallim"), "#/journey"); await ready(); await z(200);
    check("맞춤: 한림에서 부모님과 함께면 쉬운 서쪽부터", (await weeks()).startsWith("play-6,"), await weeks());
    await rain(5, 5, 5, 5); check("맞춤: 비가 오면 구경하기도 실내나 비를 견디는 곳", (await seen("play")) === "play-3,play-6", await seen("play"));
    await fresh(month({ why: "path", who: "kids" }), "#/journey"); await ready(); await z(200);
    check("맞춤: 아이와 함께면 가파른 여정이 뒤로, 마무리는 맨 뒤", (await weeks()) === "path,path-3,path-2,path-4", await weeks());
    check("맞춤: 아이와 함께면 쉬운 여정을 권함", (await seen("path")) === "path,path-3,path-4", await seen("path"));
    check("맞춤: 쉬운 여정을 모두 다녀왔으면 남은 여정", (await ev(`save('lines',['path','path-3','path-4'].map((id)=>({day:'2020-1-1',id,text:'x'})));return todayDay('path').id`)) === "path-2", "다녀온 곳을 또 권함");
    await go("#/day/path-2", 900);
    check("맞춤: 들르는 곳마다 알아 둘 것", (await ev(`return document.querySelectorAll('.care').length`)) === 2 && (await text()).includes("가파른"), await text());
    await fresh(month({ why: "play", who: "kids" }), "#/day/play-5"); await ready(); await z(200);
    const care = () => ev(`return document.querySelector('.care').innerText`), byCar = await care();
    await fresh(month({ why: "play", who: "kids", move: "bus" }), "#/day/play-5"); await ready(); await z(200);
    check("맞춤: 버스 안내는 버스를 타는 사람에게만", byCar.includes("쉬움") && !byCar.includes("버스") && (await care()).includes("버스"), byCar);
    await fresh(month({ why: "path", who: "alone" }), "#/day/path-2"); await ready(); await z(200);
    check("맞춤: 혼자면 아이 안내가 없음", (await ev(`return document.querySelectorAll('.care').length`)) === 0, await text());
    check("맞춤: 예보를 못 받으면 그렇게 말함", (await ev(`for(let i=0;i<60&&!skyFail;i++)await new Promise(r=>setTimeout(r,50));return document.querySelector('.fit').innerText`)).includes("확인하지 못했어요"), await text());
    await fresh(month({ why: "rest" }), "#/"); await ready(); await rain(5, 5, 5, 5);
    check("맞춤: 비가 오면 실내 여정", (await seen("rest")) === "rest-3" && (await text()).includes("비나 눈 예보가 있지만"), await text());
    await rain(0, 0, 0, 0); check("맞춤: 맑으면 모두 돌아감", (await seen("rest")) === "rest,rest-2,rest-3,rest-4", await seen("rest"));
    await rain(5, 5, 5, 0); check("맞춤: 서쪽만 맑으면 서쪽", (await seen("play")).split(",").every((k) => ["play-2", "play-3", "play-6"].includes(k)), await seen("play"));
    await fresh(month({ why: "work" }), "#/"); await ready(); await rain(5, 5, 5, 5);
    check("맞춤: 실내 여정이 없으면 비 오는 날 갈 곳으로", (await text()).includes("실내로 바꿔도 좋아요") && (await text()).includes("비 오는 날 갈 곳 찾아볼래요"), await text());
    check("맞춤: 예보를 읽고, 동네는 보내지 않음", (await ev(`const F=window.fetch;let u='';window.fetch=async(x)=>{u=x;return{ok:true,json:async()=>SKY_AT.map(()=>({hourly:{precipitation:Array(24).fill(1)}}))}};skyTime=0;await loadSky();window.fetch=F;return SKY.rain.every((n)=>n>=1)&&!/town|aewol/.test(u)&&!skyFail`)) === true, "예보를 못 읽음");
    await ev(`const t=document.createElement('i');location.hash='#/day/work'`); await z(400);
    await ev(`document.getElementById('line-text').focus();document.getElementById('line-text').value='쓰는 중';journeyAgain()`);
    check("맞춤: 한 줄을 쓰는 동안 안 지워짐", (await ev(`return document.getElementById('line-text').value`)) === "쓰는 중", "지워짐");
    await fresh(month({ why: "play", who: "parents", length: "month", move: "car" }, "daejeong"), "#/"); await ready(); await rain(5, 5, 5, 5);
    for (const [w, h] of [[320, 640], [375, 812], [1280, 800]]) { await size(w, h); for (const hash of ["#/", "#/ready", "#/journey", "#/day/play-2"]) { await ev(`location.hash='${hash}'`); await z(300); check(`맞춤 넘침 ${w} ${hash}`, (await over()) === "0", await over()); } }
    await size(375, 812);
  });

  // ---------- 한 달 비용: 차와 난방비 ----------
  await test("비용", async () => {
    const row = (name) => ev(`return [...document.querySelectorAll('.items li')].find((l)=>l.firstElementChild.textContent===${JSON.stringify(name)})?.children[1].textContent||'없음'`);
    const total = () => ev(`return document.querySelector('.total').textContent`), type = async (k, v) => { await ev(`const e=document.getElementById('cost-${k}');e.value='${v}';e.dispatchEvent(new Event('input',{bubbles:true}))`); await z(400); };
    await fresh("", "#/cost");
    check("비용: 처음에는 렌터카와 기름값이 보이고 버스는 0원", (await row("렌터카")) === "아직 안 적었어요" && (await row("기름값")) === "16만 6천 원" && (await row("버스")) === "0원", await text());
    check("비용: 안 적은 세 가지를 알림", (await text()).includes("숙소비, 식비, 렌터카비를 빼고 더하면"), await text());
    for (const [k, v] of [["stay", "100"], ["food", "2"], ["rent", "60"], ["heat", "15"]]) await type(k, v);
    check("비용: 모두 더함", (await total()) === "252만 원쯤" && (await row("난방비")) === "15만 원", await total()); // 100+60+60+16.6+15
    await tap("내 차로 가요"); await z(100);
    check("비용: 내 차면 빌리는 값을 뺌", (await total()) === "192만 원쯤" && (await row("렌터카")) === "없음" && (await ev(`return document.getElementById('cost-rent').getClientRects().length`)) === 0, await total());
    await tap("차 없이 지내요"); await tap("4일"); await z(100);
    check("비용: 차 없이 지내면 기름값 대신 버스", (await total()) === "179만 원쯤" && (await row("기름값")) === "없음", await total()); // 100+60+15+3.9
    await tap("빌려요"); await tap("섬 곳곳"); await type("rent", "0");
    check("비용: 멀리 다니면 기름값이 늘고, 다시 빌리면 값을 물음", (await row("기름값")) === "33만 2천 원" && (await text()).includes("렌터카비를 빼고"), await text());
    await go("#/", 300); await go("#/cost", 400);
    check("비용: 다시 와도 남음", (await ev(`return plan().car+plan().km+plan().heat`)) === "rent50015", "안 남음");
    await fresh(`localStorage.setItem('story.month','{"move":"bus"}')`, "#/cost");
    check("비용: 차 없이 다니는 사람은 버스만", (await row("기름값")) === "없음" && (await row("버스")) !== "0원", await text());
    await ev(`localStorage.clear()`); await fresh("", "#/cost");
    for (const [w, h] of [[320, 640], [375, 812], [1280, 800]]) { await size(w, h); await z(100); check(`비용 넘침 ${w}`, (await over()) === "0", await over()); }
    await size(375, 812);
  });

  // ---------- 화면 넘침: 모바일 앱과 웹사이트 ----------
  await test("넘침", async () => {
    await fresh(`localStorage.setItem('story.mode','"account"')`, "#/me");
    await sign("login", "jeju_kim", "orum-1234");
    const one = records().find((x) => x.type === "saved");
    for (const [w, h] of [[375, 812], [1280, 800]]) {
      await size(w, h);
      for (const hash of ["#/me", "#/me/" + one.id, "#/place/saebyeol-oreum"]) { await go(hash, 1500); check(`넘침 ${w} ${hash.slice(0, 8)}`, (await over()) === "0", await over()); }
      await fresh("", "#/");
      check(`넘침 ${w} 고르기 상자`, (await over()) === "0", await over());
      await fresh(`localStorage.setItem('story.mode','"account"')`, "#/me");
      check(`넘침 ${w} 로그인 칸`, (await over()) === "0", await over());
      await sign("login", "jeju_kim", "orum-1234");
    }
    await size(375, 812);
  });
} finally {
  console.log(results.join("\n"));
  console.log(`\n${pass} passed, ${fail} failed`);
  chrome.kill(); server.kill(); plain.kill();
  process.exit(fail ? 1 : 0);
}
