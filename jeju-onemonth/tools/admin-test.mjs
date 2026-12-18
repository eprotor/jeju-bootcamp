// 관리자 메뉴 시험: node tools/admin-test.mjs  (jeju-onemonth 폴더에서)
// 테스트 서버를 빈 임시 기록 폴더로 127.0.0.1:8129에 띄우고, 크롬을 화면 없이 열어
// 관리자 로그인, 회원 현황(막기·지우기), 이용 통계(적음), 서비스 자료(고치기·숨기기·되돌리기), 관리 기록을 확인해요.
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const U = "http://127.0.0.1:8129/", STATIC = "http://127.0.0.1:8131/", CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const DATA = mkdtempSync(join(tmpdir(), "admin-data-"));
const env = { ...process.env, SALAM_DATA: DATA, PORT: "8129" };
const only = process.argv[2] || "";
const z = (ms) => new Promise((r) => setTimeout(r, ms));
const server = spawn(process.execPath, ["server/server.mjs"], { env, stdio: "ignore" });
const plain = spawn("python", ["-m", "http.server", "8131", "--bind", "127.0.0.1"], { stdio: "ignore" });
const chrome = spawn(CHROME, ["--headless=new", "--remote-debugging-port=9344", "--user-data-dir=" + mkdtempSync(join(tmpdir(), "admin-test-")), "--no-first-run", "--hide-scrollbars", "about:blank"], { stdio: "ignore" });
let pass = 0, fail = 0, errors = [];
const results = [];

try {
  let t;
  for (let i = 0; i < 40 && !t; i++) { await z(250); t = await fetch("http://127.0.0.1:9344/json").then((r) => r.json()).catch(() => 0); }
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
  const api = async (path, body, token, method = body ? "POST" : "GET") => { const r = await fetch(U + "api/" + path, { method, headers: { "content-type": "application/json", ...(token && { authorization: "Bearer " + token }) }, body: body && JSON.stringify(body) }); return { status: r.status, json: await r.json().catch(() => null) }; };
  const file = (n) => existsSync(join(DATA, n)) ? JSON.parse(readFileSync(join(DATA, n), "utf8")) : null;
  const adminIn = async (u = "admin_lee", p = "halla-admin-1") => { await ev(`document.getElementById('admin-id').value=${JSON.stringify(u)};document.getElementById('admin-pw').value=${JSON.stringify(p)};document.getElementById('admin-login').requestSubmit()`); await z(1200); };
  const hidden = (t) => !/scrypt|passwordHash|salt|orum-1234|halla-admin-1/.test(t);

  await s("Runtime.enable"); await s("Page.enable");
  await size(375, 812);
  for (let i = 0; i < 40; i++) { if (await fetch(U + "api/health").then((r) => r.ok).catch(() => 0)) break; await z(100); }
  spawnSync(process.execPath, ["server/admin-add.mjs", "admin_lee"], { env, input: "halla-admin-1\n" });
  // 연습용 회원 셋과 기록: 사라봉 세 곳은 3번(숫자로), 다랑쉬 세 곳은 1번(적음)
  const q = { area: "city", who: "alone", walk: "60", time: "120", mood: ["sunset"], rain: false };
  const toks = [];
  for (const [i, n] of ["jeju_kim", "jeju_lee", "jeju_park"].entries()) {
    const t = (await api("signup", { username: n, password: "orum-1234" })).json.token; toks.push(t);
    await api("records", { type: "oreum", data: { day: "2026-12-18", q, ids: ["sarabong", "geum-oreum", "gunsan-oreum"], by: "rules", none: false, key: "k" + i } }, t);
  }
  await api("records", { type: "oreum", data: { day: "2026-12-18", q: { ...q, area: "east", mood: ["sea"] }, ids: ["darangswi-oreum", "yongnuni-oreum", "saebyeol-oreum"], by: "rules", none: true, key: "n" } }, toks[0]);
  await api("records", { type: "saved", data: { placeId: "saebyeol-oreum", kind: "oreum", state: "want" } }, toks[0]);
  await go("#/", 1500);

  await test("서버 없는 주소", async () => {
    await fresh("", "#/admin", STATIC); await z(800);
    check("서버 없음: 안내", (await text()).includes("관리자 메뉴는 내 컴퓨터의 테스트 서버에서만 열려요"), await text());
  });
  await test("관리자 로그인", async () => {
    await fresh("", "#/admin"); await z(600);
    check("로그인: 칸", (await ev(`return document.getElementById('admin-pw')?.type`)) === "password", await text());
    await adminIn("jeju_kim", "orum-1234");
    check("로그인: 회원 계정은 안 됨", (await text()).includes("관리자 아이디나 비밀번호가 맞지 않아요"), await text());
    await adminIn();
    check("로그인: 관리자로 들어감", (await text()).includes("admin_lee 관리자") && (await ev(`return location.hash`)) === "#/admin", await text());
    check("로그인: 비밀번호가 브라우저에 안 남음", !(await ev(`return JSON.stringify({...localStorage})+JSON.stringify({...sessionStorage})`)).includes("halla-admin-1"), "남음");
    await s("Page.reload"); await z(2000);
    check("로그인: 새로고침해도 유지", (await text()).includes("admin_lee 관리자"), await text());
  });
  await test("회원 현황", async () => {
    await go("#/admin/users", 1500);
    const t = await text();
    check("회원: 전체 3명", t.includes("전체 회원") && t.includes("3명"), t);
    check("회원: 목록에 아이디와 기록 수", t.includes("jeju_kim") && t.includes("3개") && t.includes("jeju_park"), t);
    check("회원: 비밀번호 정보 없음", hidden(await ev(`return document.querySelector('#view').innerHTML`)), "보임");
    const kim = file("users.json").users.find((u) => u.username === "jeju_kim");
    await ev(`document.querySelector('[data-id="block:${kim.id}"]').click()`); await z(1200);
    check("회원: 로그인 막음 표시", (await text()).includes("로그인을 막았어요") && (await text()).includes("로그인 막음"), await text());
    check("회원: 막힌 회원은 로그인 403", (await api("login", { username: "jeju_kim", password: "orum-1234" })).status === 403, "로그인됨");
    check("회원: 쓰던 로그인도 끊김", (await api("records", null, toks[0])).status === 401, "안 끊김");
    await ev(`document.querySelector('[data-id="unblock:${kim.id}"]').click()`); await z(1200);
    check("회원: 막기 풂", (await api("login", { username: "jeju_kim", password: "orum-1234" })).status === 200, "안 풀림");
    const park = file("users.json").users.find((u) => u.username === "jeju_park");
    await ev(`document.querySelector('[data-id="del:${park.id}"]').click()`); await z(400);
    check("회원: 지우기 전에 물음", (await text()).includes("jeju_park 회원과 기록 1개를 지울까요?"), await text());
    await tap("그만둘래요"); await z(400);
    check("회원: 그만두면 그대로", file("users.json").users.length === 3, file("users.json").users.length);
    await ev(`document.querySelector('[data-id="del:${park.id}"]').click()`); await z(400); await tap("네, 지울래요"); await z(1200);
    check("회원: 지움", file("users.json").users.length === 2 && !file("records.json").records.some((r) => r.userId === park.id) && (await text()).includes("전체 회원") && !(await text()).includes("jeju_park"), await text());
  });
  await test("이용 통계", async () => {
    await go("#/admin/stats", 2000);
    const t = await text();
    check("통계: 합계", t.includes("오름 추천 기록") && t.includes("3개"), t);
    check("통계: 오름 이름과 적음", t.includes("다랑쉬오름") && t.includes("적음") && !t.includes("이름 확인 중"), t);
    check("통계: 맞는 곳 없었던 조건", t.includes("맞는 곳이 없었던 조건") && t.includes("동쪽"), t);
    check("통계: 회원 아이디 없음", !t.includes("jeju_kim") && hidden(await ev(`return document.querySelector('#view').innerHTML`)), t);
    await ev(`document.querySelector('[data-act="adminDays"][data-id="7"]').click()`); await z(1200);
    check("통계: 기간 바꾸기", (await ev(`return document.querySelector('[data-act="adminDays"][aria-pressed="true"]').textContent`)) === "7일" && (await text()).includes("오름 추천 기록"), await text());
  });
  await test("서비스 자료", async () => {
    await go("#/admin/places", 1500);
    check("자료: 55곳", (await ev(`return document.querySelectorAll('.me-log > li').length`)) === 55, await ev(`return document.querySelectorAll('.me-log > li').length`));
    await ev(`document.querySelector('[data-act="adminFilter"][data-id="verify"]').click()`); await z(400);
    const n = await ev(`return document.querySelectorAll('.me-log > li').length`);
    check("자료: 확인 필요만 거르기", n > 0 && n < 55, n);
    await go("#/admin/places/seongsan-ilchulbong", 1500);
    check("자료: 고치기 화면", (await ev(`return document.getElementById('ap-priceAdult').value`)) === "5000" && (await ev(`return document.getElementById('ap-hoursOpen').value`)) === "06:00", await text());
    await ev(`const f=document.getElementById('admin-place');f.elements.priceAdult.value='6000';f.elements.checked.value='2026-12-20';f.elements.note.value='공식 요금표로 고침';f.querySelector('[name="done"]').checked=true;f.requestSubmit()`); await z(1500);
    check("자료: 저장했어요", (await text()).includes("저장했어요"), await text());
    const d = await (await fetch(U + "data.json")).json(), x = d.items.find((i) => i.id === "seongsan-ilchulbong");
    check("자료: 앱 자료에 반영", x.price.adult === 6000 && x.checked === "2026-12-20" && x.verify.length === 0, x.price);
    check("자료: 원본 data.json 그대로", JSON.parse(readFileSync("data.json", "utf8")).items.find((i) => i.id === "seongsan-ilchulbong").price.adult === 5000, "원본 바뀜");
    await ev(`const f=document.getElementById('admin-place');f.elements.source.value='javascript:alert(1)';f.requestSubmit()`); await z(1200);
    check("자료: 틀린 링크는 막음", (await text()).includes("'source' 값을 다시 봐 주세요"), await text());
    await go("#/admin/places/seongsan-ilchulbong", 300); await ev(`adm.key='';adminLoad()`); await z(1000);
    await tap("잠시 숨길래요"); await z(300);
    check("자료: 숨기기 전에 물음", (await text()).includes("잠시 뺄까요?"), await text());
    await tap("네, 숨길래요"); await z(1500);
    const d2 = await (await fetch(U + "data.json")).json();
    check("자료: 숨기면 앱에서 빠짐", !d2.items.some((i) => i.id === "seongsan-ilchulbong") && (await text()).includes("숨김"), d2.count);
    await tap("한 번 되돌릴래요"); await z(1500);
    await tap("한 번 되돌릴래요"); await z(1500);
    const d3 = await (await fetch(U + "data.json")).json();
    check("자료: 두 번 되돌리면 처음 값", d3.items.find((i) => i.id === "seongsan-ilchulbong")?.price.adult === 5000 && (await text()).includes("되돌릴 것 없음"), await text());
    await go("#/admin/places/nowhere", 1500);
    check("자료: 없는 장소", (await text()).includes("이 장소를 찾지 못했어요"), await text());
  });
  await test("관리 기록", async () => {
    await go("#/admin/log", 1500);
    const t = await text();
    for (const w of ["로그인 막음", "막기 풂", "회원 지움", "자료 고침", "숨김", "되돌림", "공식 요금표로 고침", "성산일출봉"]) check("관리 기록: " + w, t.includes(w), t.slice(0, 300));
  });
  await test("넘침", async () => {
    for (const [w, h] of [[375, 812], [1280, 800]]) {
      await size(w, h);
      for (const hash of ["#/admin/users", "#/admin/stats", "#/admin/places", "#/admin/places/seongsan-ilchulbong", "#/admin/log"]) { await go(hash, 1600); check(`넘침 ${w} ${hash}`, (await over()) === "0", await over()); }
      const navOk = await ev(`const n=document.querySelector('.a-nav'),cur=document.querySelector('.a-tabs a[aria-current]'),cs=getComputedStyle(cur),tabs=[...document.querySelectorAll('.a-tabs a')].map(a=>a.getBoundingClientRect());return [getComputedStyle(n).gridTemplateColumns.split(' ').length===1,cs.color!==cs.backgroundColor,tabs.every(b=>b.width>=80&&b.height>=44),n.getBoundingClientRect().right<=innerWidth].join(',')`);
      check(`메뉴 모양 ${w}: 한 줄 배치, 고른 탭 글자 보임, 탭 크기`, navOk === "true,true,true,true", navOk);
    }
    await size(375, 812);
  });
  await test("로그아웃과 회원 표", async () => {
    await go("#/admin/users", 1200);
    await tap("로그아웃할래요"); await z(800);
    check("로그아웃: 로그인 칸으로", (await text()).includes("로그아웃했어요") && !!(await ev(`return document.getElementById('admin-login')`)), await text());
    const tok = (await api("login", { username: "jeju_kim", password: "orum-1234" })).json.token;
    check("회원 표로 관리자 기능 안 됨", (await api("admin/users", null, tok)).status === 401, "열림");
  });
} finally {
  console.log(results.join("\n"));
  console.log(`\n${pass} passed, ${fail} failed`);
  chrome.kill(); server.kill(); plain.kill();
  process.exit(fail ? 1 : 0);
}
