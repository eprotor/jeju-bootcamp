// 관리자 메뉴 시험: node tools/admin-test.mjs  (jeju-onemonth 폴더에서)
// 테스트 서버를 빈 임시 기록 폴더로 127.0.0.1:8129에 띄우고, 크롬을 화면 없이 열어
// 일반/관리자 구분, 관리자에게만 보이는 메뉴, 회원 목록·회원별 이용 기록, 전체 통계(적음),
// 서비스 자료 추가·수정·삭제(바꾸기 전 확인), 관리 기록을 확인해요.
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

  const ACC = `localStorage.setItem('story.mode','"account"')`;
  const meIn = async (u, p) => { await ev(`document.getElementById('me-id').value=${JSON.stringify(u)};document.getElementById('me-pw').value=${JSON.stringify(p)};const f=document.getElementById('me-login');f.requestSubmit(f.querySelector('[value="login"]'))`); await z(1500); };
  const adminLink = () => ev(`return !![...document.querySelectorAll('#view a')].find(a=>a.getAttribute('href')==='#/admin'&&a.offsetParent)`);
  const adminNav = () => ev(`return !!document.getElementById('nav-admin').getClientRects().length`); // 맨 위 메뉴

  await test("서버 없는 주소", async () => {
    await fresh(ACC, "#/admin", STATIC);
    for (let i = 0; i < 40 && (await ev(`return document.querySelector('#view')?.innerText.includes("열 수 없어요")`)) !== true; i++) await z(250); // 화면이 다 뜰 때까지
    check("서버 없음: 안내", (await text()).includes("지금 이 주소에서는 관리자 메뉴를 열 수 없어요"), await text());
  });
  await test("일반 회원에게는 안 보임", async () => {
    await fresh(ACC, "#/me"); await z(600);
    check("로그인 전: 관리자 메뉴 링크 없음", !(await adminLink()), await text());
    await meIn("jeju_kim", "orum-1234");
    check("일반 회원: 로그인됨", (await text()).includes("jeju_kim"), await text());
    check("일반 회원: 내 기록에 관리자 메뉴 링크 없음", !(await adminLink()), await text());
    await go("#/", 1200);
    check("일반 회원: 홈에도 관리자 메뉴 링크 없음", !(await adminLink()) && !(await adminNav()), "보임");
    await go("#/admin", 1500);
    const t = await text();
    check("일반 회원: 주소로 들어가도 막힘", t.includes("관리자만 볼 수 있어요") && !t.includes("전체 가입자"), t);
    check("일반 회원: 서버도 막음(403)", (await api("admin/users", null, await token())).status === 403, "열림");
    await go("#/me", 900); await tap("로그아웃할래요"); await z(800);
  });
  await test("관리자 로그인", async () => {
    await fresh(ACC, "#/me"); await z(600);
    await meIn("admin_lee", "halla-admin-1");
    check("관리자: 같은 로그인 칸으로 들어감", (await text()).includes("관리자 계정이에요"), await text());
    check("관리자: 관리자 메뉴 링크 보임", await adminLink(), await text());
    await go("#/", 1200);
    check("관리자: 홈에도 관리자 메뉴 링크", await adminNav(), "없음");
    await go("#/admin", 1500);
    check("관리자: 관리자 메뉴 열림", (await text()).includes("admin_lee · 관리자") && (await text()).includes("전체 가입자"), await text());
    check("관리자: 비밀번호가 브라우저에 안 남음", !(await ev(`return JSON.stringify({...localStorage})+JSON.stringify({...sessionStorage})`)).includes("halla-admin-1"), "남음");
    await s("Page.reload"); await z(2200);
    check("관리자: 새로고침해도 유지", (await text()).includes("admin_lee · 관리자"), await text());
  });
  await test("회원", async () => {
    await go("#/admin/users", 1500);
    const t = await text();
    check("회원: 전체 4명(관리자 포함)", t.includes("전체 가입자") && t.includes("4명"), t);
    check("회원: 일반과 관리자 구분", t.includes("일반") && /admin_lee\s*관리자/.test(t), t);
    check("회원: 관리자는 막기·지우기 없음", t.includes("관리자 계정은 여기서 막거나 지울 수 없어요"), t);
    check("회원: 비밀번호 정보 없음", hidden(await ev(`return document.querySelector('#view').innerHTML`)), "보임");
    const kim = file("users.json").users.find((u) => u.username === "jeju_kim");
    await ev(`document.querySelector('[data-id="block:${kim.id}"]').click()`); await z(1200);
    check("회원: 로그인 막음 표시", (await text()).includes("로그인을 막았어요") && (await text()).includes("로그인 막음"), await text());
    check("회원: 막힌 회원은 로그인 403", (await api("login", { username: "jeju_kim", password: "orum-1234" })).status === 403, "로그인됨");
    await ev(`document.querySelector('[data-id="unblock:${kim.id}"]').click()`); await z(1200);
    check("회원: 막기 풂", (await api("login", { username: "jeju_kim", password: "orum-1234" })).status === 200, "안 풀림");
    const park = file("users.json").users.find((u) => u.username === "jeju_park");
    await ev(`document.querySelector('[data-id="del:${park.id}"]').click()`); await z(400);
    check("회원: 지우기 전에 물음", (await text()).includes("jeju_park 회원과 기록 1개를 지울까요?"), await text());
    await tap("그만둘래요"); await z(400);
    check("회원: 그만두면 그대로", file("users.json").users.length === 4, file("users.json").users.length);
    await ev(`document.querySelector('[data-id="del:${park.id}"]').click()`); await z(400); await tap("네, 지울래요"); await z(1200);
    check("회원: 지움", file("users.json").users.length === 3 && !file("records.json").records.some((r) => r.userId === park.id) && !(await text()).includes("jeju_park"), await text());
  });
  await test("회원별 이용 기록", async () => {
    const kim = file("users.json").users.find((u) => u.username === "jeju_kim");
    await go("#/admin/users/" + kim.id, 1800);
    const t = await text();
    check("이용 기록: 아이디와 개수", t.includes("jeju_kim") && t.includes("이용 기록 3개"), t);
    check("이용 기록: 오름 추천과 찜", t.includes("오름 추천") && t.includes("가고 싶어요") && t.includes("고른 조건"), t);
    check("이용 기록: 비밀번호 정보 없음", hidden(await ev(`return document.querySelector('#view').innerHTML`)), "보임");
    await go("#/admin/users/u_0000000000000000", 1500);
    check("이용 기록: 없는 회원", (await text()).includes("이 회원을 찾지 못했어요"), await text());
  });
  await test("전체 통계", async () => {
    await go("#/admin/stats", 2000);
    const t = await text();
    check("통계: 합계", t.includes("오름 추천 기록") && t.includes("3개"), t);
    check("통계: 오름 이름과 적음", t.includes("다랑쉬오름") && t.includes("적음") && !t.includes("이름 확인 중"), t);
    check("통계: 맞는 곳 없었던 조건", t.includes("맞는 곳이 없었던 조건") && t.includes("동쪽"), t);
    check("통계: 회원 아이디 없음", !t.includes("jeju_kim"), t);
    await ev(`document.querySelector('[data-act="adminDays"][data-id="7"]').click()`); await z(1200);
    check("통계: 기간 바꾸기", (await ev(`return document.querySelector('[data-act="adminDays"][aria-pressed="true"]').textContent`)) === "7일", await text());
  });
  await test("자료 수정", async () => {
    await go("#/admin/places", 1500);
    check("자료: 55곳", (await ev(`return document.querySelectorAll('.me-log > li').length`)) === 55, await ev(`return document.querySelectorAll('.me-log > li').length`));
    await go("#/admin/places/seongsan-ilchulbong", 1500);
    check("수정: 화면 값", (await ev(`return document.getElementById('ap-priceAdult').value`)) === "5000" && (await ev(`return document.getElementById('ap-name').value`)) === "성산일출봉", await text());
    await ev(`const f=document.getElementById('admin-place');f.elements.priceAdult.value='6000';f.elements.checked.value='2026-12-20';f.elements.note.value='공식 요금표로 고침';f.querySelector('[name="done"]').checked=true;f.requestSubmit()`); await z(800);
    const t = await text();
    check("수정: 저장 전에 바뀌는 내용을 보여 주고 물음", t.includes("이렇게 바꿀까요?") && t.includes("5000 → 6000"), t);
    const before = await (await fetch(U + "data.json")).json();
    check("수정: 묻는 동안은 안 바뀜", before.items.find((i) => i.id === "seongsan-ilchulbong").price.adult === 5000, "바뀜");
    await tap("그만둘래요"); await z(500);
    check("수정: 그만두면 안 바뀜", !(await text()).includes("이렇게 바꿀까요?") && (await (await fetch(U + "data.json")).json()).items.find((i) => i.id === "seongsan-ilchulbong").price.adult === 5000, await text());
    await ev(`const f=document.getElementById('admin-place');f.elements.priceAdult.value='6000';f.elements.checked.value='2026-12-20';f.elements.note.value='공식 요금표로 고침';f.querySelector('[name="done"]').checked=true;f.requestSubmit()`); await z(800);
    await tap("네, 저장할래요"); await z(1500);
    check("수정: 저장했어요", (await text()).includes("저장했어요"), await text());
    const x = (await (await fetch(U + "data.json")).json()).items.find((i) => i.id === "seongsan-ilchulbong");
    check("수정: 앱 자료에 반영", x.price.adult === 6000 && x.checked === "2026-12-20" && x.verify.length === 0, x.price);
    check("수정: 원본 data.json 그대로", JSON.parse(readFileSync("data.json", "utf8")).items.find((i) => i.id === "seongsan-ilchulbong").price.adult === 5000, "원본 바뀜");
    await ev(`const f=document.getElementById('admin-place');f.elements.source.value='javascript:alert(1)';f.requestSubmit()`); await z(800); await tap("네, 저장할래요"); await z(1200);
    check("수정: 틀린 링크는 서버가 막음", (await text()).includes("'source' 값을 다시 봐 주세요"), await text());
  });
  await test("자료 추가", async () => {
    await go("#/admin/places", 1200); await tap("새 자료 더할래요"); await z(800);
    check("추가: 화면", !!(await ev(`return document.getElementById('admin-add')`)), await text());
    await ev(`document.querySelector('[data-act="adminAddType"][data-id="oreum"]').click()`); await z(400);
    await ev(`const f=document.getElementById('admin-add'),v={pid:'test-oreum',name:'시험오름',address:'제주특별자치도 제주시 애월읍 시험리',lat:'33.42',lng:'126.35',good:'노을이 좋아요.',but:'그늘이 없어요.',source:'https://example.org/oreum',walkMin:'15',walkMax:'20',intro:'바다 노을을 보는 낮은 오름이에요.',rainWhy:'흙길이 미끄러워요.'};for(const k in v)f.elements[k].value=v[k];f.elements.area.value='west';f.querySelector('[name="with"][value="가족"]').checked=true;f.querySelector('[name="moods"][value="노을"]').checked=true;f.requestSubmit()`); await z(800);
    const t = await text();
    check("추가: 더하기 전에 물음", t.includes("이 자료를 더할까요?") && t.includes("시험오름") && t.includes("15~20분"), t);
    check("추가: 묻는 동안은 안 더해짐", !(await (await fetch(U + "data.json")).json()).items.some((i) => i.id === "test-oreum"), "더해짐");
    await tap("네, 더할래요"); await z(1800);
    const d = await (await fetch(U + "data.json")).json();
    check("추가: 앱 자료에 나옴", d.count === 56 && d.items.find((i) => i.id === "test-oreum")?.oreum.moods[0] === "노을", d.count);
    check("추가: 더한 곳 화면으로", (await ev(`return location.hash`)) === "#/admin/places/test-oreum" && (await text()).includes("관리자가 더한 곳"), await text());
  });
  await test("자료 삭제와 되돌리기", async () => {
    await go("#/admin/places/test-oreum", 1500);
    await tap("이 자료 지울래요"); await z(400);
    check("삭제: 지우기 전에 물음", (await text()).includes("시험오름을(를) 지울까요?"), await text());
    await tap("그만둘래요"); await z(400);
    check("삭제: 그만두면 그대로", (await (await fetch(U + "data.json")).json()).items.some((i) => i.id === "test-oreum"), "지워짐");
    await tap("이 자료 지울래요"); await z(400); await tap("네, 지울래요"); await z(1500);
    check("삭제: 앱에서 빠짐", !(await (await fetch(U + "data.json")).json()).items.some((i) => i.id === "test-oreum") && (await text()).includes("지움"), await text());
    await tap("한 번 되돌릴래요"); await z(400);
    check("되돌리기: 전에 물음", (await text()).includes("마지막 변경을 되돌릴까요?"), await text());
    await tap("네, 되돌릴래요"); await z(1500);
    check("되돌리기: 다시 나옴", (await (await fetch(U + "data.json")).json()).items.some((i) => i.id === "test-oreum"), "안 나옴");
    await tap("잠시 숨길래요"); await z(400);
    check("숨기기: 전에 물음", (await text()).includes("잠시 숨길까요?"), await text());
    await tap("네, 숨길래요"); await z(1500);
    check("숨기기: 앱에서 빠짐", !(await (await fetch(U + "data.json")).json()).items.some((i) => i.id === "test-oreum"), "남음");
    await go("#/admin/places/nowhere", 1500);
    check("자료: 없는 장소", (await text()).includes("이 장소를 찾지 못했어요"), await text());
  });
  await test("관리 기록", async () => {
    await go("#/admin/log", 1500);
    const t = await text();
    for (const w of ["로그인 막음", "막기 풂", "회원 지움", "자료 고침", "자료 더함", "자료 지움", "숨김", "되돌림", "공식 요금표로 고침", "성산일출봉"]) check("관리 기록: " + w, t.includes(w), t.slice(0, 300));
  });
  await test("넘침", async () => {
    const kim = file("users.json").users.find((u) => u.username === "jeju_kim");
    for (const [w, h] of [[375, 812], [1280, 800]]) {
      await size(w, h);
      for (const hash of ["#/admin/users", "#/admin/users/" + kim.id, "#/admin/stats", "#/admin/places", "#/admin/places/seongsan-ilchulbong", "#/admin/add", "#/admin/log"]) { await go(hash, 1600); check(`넘침 ${w} ${hash}`, (await over()) === "0", await over()); }
      await go("#/admin/places/seongsan-ilchulbong", 1500); await tap("이 자료 지울래요"); await z(400);
      check(`넘침 ${w} 확인 상자`, (await over()) === "0", await over()); await tap("그만둘래요"); await z(300);
      const navOk = await ev(`const n=document.querySelector('.a-nav'),cur=document.querySelector('.a-tabs a[aria-current]'),cs=getComputedStyle(cur),tabs=[...document.querySelectorAll('.a-tabs a')].map(a=>a.getBoundingClientRect());return [getComputedStyle(n).gridTemplateColumns.split(' ').length===1,cs.color!==cs.backgroundColor,tabs.every(b=>b.width>=80&&b.height>=44),n.getBoundingClientRect().right<=innerWidth].join(',')`);
      check(`메뉴 모양 ${w}: 한 줄 배치, 고른 탭 글자 보임, 탭 크기`, navOk === "true,true,true,true", navOk);
    }
    await size(375, 812);
  });
  await test("로그아웃", async () => {
    await go("#/admin/users", 1200);
    await tap("로그아웃할래요"); await z(1000);
    check("로그아웃: 관리자 메뉴 닫힘", (await text()).includes("관리자 계정으로 로그인하면 볼 수 있어요"), await text());
  });
} finally {
  console.log(results.join("\n"));
  console.log(`\n${pass} passed, ${fail} failed`);
  chrome.kill(); server.kill(); plain.kill();
  process.exit(fail ? 1 : 0);
}
