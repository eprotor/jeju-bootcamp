// 살암시민 프로토타입 (사이클 1: 동네 추천 · 사이클 2: 오늘의 생활 정보 · 가이드)
// 로그인 없이 브라우저(localStorage)에만 저장합니다. (기획서 6-4)

const view = document.getElementById("view");
const MAX_COMPARE = 3;
const store = {
  get(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
  },
  set(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* 저장 불가 환경 무시 */ }
  },
};

let answers = [];

// ---------- 일반 월세 수준 (국토교통부 전월세 실거래가, server.py가 대신 호출) ----------
let rentData = null;      // { source: "live" | "sample" | "error", towns: {...} }
let rentLoading = true;
function loadRent() {
  fetch("/api/rent")
    .then((r) => r.json())
    .catch(() => ({ source: "error", message: "서버에 연결할 수 없어요 (python server.py 로 실행했는지 확인)" }))
    .then((data) => {
      rentData = data;
      rentLoading = false;
      if (/^#\/(town|compare)/.test(location.hash)) router(); // 보고 있는 화면 다시 그리기
    });
}
function rentOf(townId, type) {
  const t = rentData?.towns?.[townId];
  if (!t) return null;
  return type ? t.types?.[type] : t.all;
}
function rentText(stat) {
  if (!stat) return null;
  const range = stat.rentRange ? ` (대부분 ${stat.rentRange[0]}~${stat.rentRange[1]}만)` : "";
  return `월 ${stat.medianRent}만 원${range}`;
}
function rentLine(townId, type) {
  if (rentLoading) return `<div class="rent-line muted">일반 월세 수준 불러오는 중…</div>`;
  if (!rentData || rentData.source === "error") return "";
  if (type === "share") return `<div class="rent-line muted">일반 월세 수준: 공공 자료 없음</div>`;
  const stat = rentOf(townId, type);
  if (!stat) return `<div class="rent-line muted">일반 월세 수준: 최근 거래 자료가 없어요</div>`;
  const deposit = stat.medianDeposit != null ? ` · 보증금 ${stat.medianDeposit.toLocaleString()}만 원` : "";
  return `<div class="rent-line"><span class="rent-label">일반 월세</span> ${rentText(stat)}${deposit} · ${stat.count}건</div>`;
}
function rentSourceNote(towns = []) {
  if (rentLoading) return "";
  if (!rentData || rentData.source === "error") {
    return `<p class="pending-note warn-note">※ 일반 월세 수준을 불러오지 못했어요. ${rentData?.message || ""}</p>`;
  }
  const period = rentData.months ? ` · ${rentData.months[0].slice(0, 4)}.${rentData.months[0].slice(4)}~${rentData.months[1].slice(0, 4)}.${rentData.months[1].slice(4)} 월세 계약` : "";
  const townNotes = towns.map((t) => rentData.towns?.[t.id]?.note).filter(Boolean).map((n) => ` · ${n}`).join("");
  const sampleWarn = rentData.source === "sample" ? " · <b>실제 값이 아닌 샘플이에요. API 키를 넣으면 실제 자료로 바뀌어요.</b>" : "";
  return `<p class="pending-note">※ 일반 월세: ${rentData.provider}${period} · 보통 1년 이상 계약이라 한 달 살기 가격과 달라요. 중간값 기준${townNotes}${sampleWarn}</p>`;
}

// ---------- 추천 로직 (기획서 4-1 점수 계산) ----------
function recommend(answerList) {
  const weights = {};
  let preferredView = null;
  let preferredHousing = null;

  answerList.forEach((optIndex, qIndex) => {
    const option = QUESTIONS[qIndex].options[optIndex];
    if (!option) return;
    Object.entries(option.weights || {}).forEach(([trait, w]) => {
      weights[trait] = (weights[trait] || 0) + w;
    });
    if (option.view) preferredView = option.view;
    if (option.housing) preferredHousing = option.housing;
  });

  const results = NEIGHBORHOODS.map((town) => {
    const contributions = Object.entries(weights)
      .filter(([, w]) => w > 0)
      .map(([trait, w]) => ({ trait, points: town.scores[trait] * w, score: town.scores[trait] }));
    let total = contributions.reduce((sum, c) => sum + c.points, 0);
    const viewMatch = preferredView && town.view === preferredView;
    if (viewMatch) total += VIEW_BONUS;

    // 집 유형: 원하는 유형이 구하기 쉬우면(supply 2 이상) 보너스
    const wanted = preferredHousing && housingOf(town).find((h) => h.type === preferredHousing);
    const housingMatch = wanted && wanted.supply >= 2;
    if (housingMatch) total += HOUSING_BONUS;
    const housingPick = wanted || mainHousing(town);

    // 추천 이유: 점수를 가장 많이 얻은 특성 2개 (해당 특성 점수 4점 이상만)
    const reasons = contributions
      .filter((c) => c.score >= 4)
      .sort((a, b) => b.points - a.points)
      .slice(0, 2)
      .map((c) => TRAITS[c.trait].reason);
    if (viewMatch) reasons.unshift(preferredView === "일출" ? "아침에 일출을 보기 좋은 동쪽이에요" : "저녁 노을이 예쁜 서쪽 바다와 가까워요");
    if (housingMatch) reasons.splice(viewMatch ? 1 : 0, 0, `원하는 집(${HOUSING_TYPES[preferredHousing].label})을 구하기 쉬워요`);
    if (reasons.length === 0) reasons.push("고른 조건들을 두루 갖춘 동네예요");

    return { town, total, reasons: reasons.slice(0, 3), housingPick, housingWanted: preferredHousing, housingMissing: preferredHousing && !wanted };
  });

  return results.sort((a, b) => b.total - a.total).slice(0, 3);
}

// ---------- 집 정보 ----------
function housingOf(town) { return HOUSING[town.id] || []; }
function mainHousing(town) {
  return [...housingOf(town)].sort((a, b) => b.supply - a.supply || a.price[0] - b.price[0])[0];
}
function minPrice(town) { return Math.min(...housingOf(town).map((h) => h.price[0])); }
function formatPrice([low, high]) { return `월 ${low}~${high}만 원`; }
const SUPPLY_LABEL = { 3: "많음", 2: "보통", 1: "적음" };

function housingLine(pick, { missing, wantedType } = {}) {
  if (missing) {
    return `<div class="housing-line warn">🏠 원하는 집(${HOUSING_TYPES[wantedType].label})은 드물어요 · 대신 ${HOUSING_TYPES[pick.type].label} ${formatPrice(pick.price)}</div>`;
  }
  if (!pick) return "";
  return `<div class="housing-line">${HOUSING_TYPES[pick.type].icon} ${HOUSING_TYPES[pick.type].label} · <b>${formatPrice(pick.price)}</b></div>`;
}

// ---------- 오늘의 생활 정보 (기획서 4-1 ③) ----------
const DAY_NAMES = ["일", "월", "화", "수", "목", "금", "토"];
function trashOn(day) {
  return TRASH_RULES.byDay.filter((r) => r.days.includes(day)).map((r) => r.name);
}
function marketsOn(date) {
  const digit = date.getDate() % 10;
  return Object.entries(MARKETS).filter(([, m]) => m.digits.includes(digit)).map(([id, m]) => ({ id, ...m }));
}
function nextMarketDate(marketId, from = new Date()) {
  const d = new Date(from);
  for (let i = 0; i < 12; i++) {
    if (MARKETS[marketId].digits.includes(d.getDate() % 10)) return new Date(d);
    d.setDate(d.getDate() + 1);
  }
  return null;
}
function dateLabel(d, today = new Date()) {
  const diff = Math.round((new Date(d.toDateString()) - new Date(today.toDateString())) / 86400000);
  const base = `${d.getMonth() + 1}/${d.getDate()}(${DAY_NAMES[d.getDay()]})`;
  return diff === 0 ? `오늘 ${base}` : diff === 1 ? `내일 ${base}` : base;
}
function marketDigitsText(m) {
  return `${m.digits.map((x) => (x === 0 ? 10 : x)).sort((a, b) => a - b).join("·")}일장`;
}
function getMyTown() { return findTown(store.get("myTown", "")); }
function jejuWordOfDay(date = new Date()) {
  const n = Math.floor(new Date(date.toDateString()).getTime() / 86400000);
  return JEJU_WORDS[n % JEJU_WORDS.length];
}
function trashTable() {
  return `
    <table class="compare-table trash-table">
      <thead><tr><th>종류</th><th>버리는 요일</th></tr></thead>
      <tbody>
        ${TRASH_RULES.byDay.map((r) => `<tr><td>${r.name}</td><td>${[1, 2, 3, 4, 5, 6, 0].filter((d) => r.days.includes(d)).map((d) => DAY_NAMES[d]).join("·")}</td></tr>`).join("")}
        <tr><td>${TRASH_RULES.everyday.join(", ")}</td><td>매일</td></tr>
      </tbody>
    </table>
    <p class="pending-note">※ ${TRASH_RULES.time} · ${TRASH_RULES.checkedAt} · 일부 동 지역은 상시 배출 시범 중일 수 있어요. 시청·제주도 공지로 꼭 확인하세요.</p>`;
}

// ---------- 공통 ----------
function getCompare() { return store.get("compare", []); }
function setCompare(list) {
  store.set("compare", list);
  updateBadge();
}
function toggleCompare(id) {
  const list = getCompare();
  if (list.includes(id)) {
    setCompare(list.filter((x) => x !== id));
    toast("비교 목록에서 뺐어요");
  } else if (list.length >= MAX_COMPARE) {
    toast(`최대 ${MAX_COMPARE}곳까지 비교할 수 있어요`);
  } else {
    setCompare([...list, id]);
    toast("비교 목록에 담았어요");
  }
}
function updateBadge() {
  const badge = document.getElementById("compare-count");
  const n = getCompare().length;
  badge.hidden = n === 0;
  badge.textContent = n;
}
function toast(message, ms = 1600) {
  let el = document.querySelector(".toast");
  if (!el) {
    el = document.createElement("div");
    el.className = "toast";
    el.setAttribute("role", "status");
    document.body.appendChild(el);
  }
  el.textContent = message;
  el.classList.add("show");
  clearTimeout(el._timer);
  el._timer = setTimeout(() => el.classList.remove("show"), ms);
}
function findTown(id) { return NEIGHBORHOODS.find((t) => t.id === id); }
function setActiveTab(tab) {
  document.querySelectorAll(".tabbar a").forEach((a) => a.classList.toggle("active", a.dataset.tab === tab));
}

function townCard(town, { rank, reasons, total, housing } = {}) {
  const housingHtml = housing
    ? housingLine(housing.pick, { missing: housing.missing, wantedType: housing.wanted })
    : `<div class="housing-line">🏠 한 달 집값 <b>월 ${minPrice(town)}만 원부터</b> · ${housingOf(town).map((h) => HOUSING_TYPES[h.type].label).join(", ")}</div>`;
  return `
    <article class="card town-card">
      ${rank ? `<span class="rank ${rank === 1 ? "first" : ""}">${rank === 1 ? "🌼 추천 1위" : `추천 ${rank}위`}</span>` : ""}
      <h3>${town.name}</h3>
      <div class="town-meta">${town.region} · ${town.view === "상관없음" ? "어디서든 바다 산책" : town.view + " 명소"}</div>
      <div class="tags">${town.tags.map((t) => `<span class="tag">#${t}</span>`).join("")}</div>
      <p>${town.summary}</p>
      ${housingHtml}
      ${reasons ? `<ul class="reasons">${reasons.map((r) => `<li>${r}</li>`).join("")}</ul>` : ""}
      ${total !== undefined ? `<div class="score-total" style="margin-top:8px">맞춤 점수 ${total}점</div>` : ""}
      <div class="btn-row">
        <a class="btn btn-primary" href="#/town/${town.id}">자세히 보기</a>
        <button class="btn btn-ghost ${getCompare().includes(town.id) ? "on" : ""}" data-compare="${town.id}">
          ${getCompare().includes(town.id) ? "✓ 비교 중" : "+ 비교"}
        </button>
      </div>
    </article>`;
}

// ---------- 홈: 낮에는 갈 곳, 저녁에는 막차 (docs/콘셉트.md, 문구는 docs/스토리.md) ----------
// 안내는 살암이의 말, 버튼은 쓰는 사람의 말, 장소 추천은 주민의 말로 써요.
const EVENING_MINUTES = 120; // 막차 2시간 전부터 저녁 화면
let demoMode = "";           // 시연용: "" | "day" | "evening" | "gone"

const toMinutes = (hhmm) => { const [h, m] = hhmm.split(":").map(Number); return h * 60 + m; };
// 기기 시간대와 상관없이 제주 시간으로 계산
function jejuNow() { return new Date(new Date().toLocaleString("en-US", { timeZone: "Asia/Seoul" })); }

// 지금 어떤 홈을 보여 줄지: day(낮) / evening(저녁) / gone(막차 떠남) / early(첫차 전)
function homeState(bus, minutes) {
  if (!bus) return { mode: "day" };
  const last = toMinutes(bus.last);
  const first = toMinutes(BUS_ROUTES[bus.route].first);
  if (demoMode === "day") return { mode: "day" };
  if (demoMode === "evening") return { mode: "evening", left: 42 };
  if (demoMode === "gone") return { mode: "gone" };
  if (minutes < first) return { mode: "early" };
  if (minutes > last) return { mode: "gone" };
  const left = last - minutes;
  return left <= EVENING_MINUTES ? { mode: "evening", left } : { mode: "day" };
}
function leftText(left) {
  if (left <= 0) return "지금 출발해요";
  const h = Math.floor(left / 60), m = left % 60;
  return `${[h && `${h}시간`, m && `${m}분`].filter(Boolean).join(" ")} 남았어요`;
}
function eveningText(left) {
  return left <= 0 ? "막차가 지금 출발해요." : `슬슬 돌아갈 시간이에요. 막차까지 ${leftText(left)}.`;
}
// 내 동네에 추천이 있으면 그중에서, 없으면 전체에서 하루에 한 곳
function placeOfDay(date, plus = 0) {
  const mine = PLACES.filter((p) => p.town === getMyTown()?.id);
  const list = mine.length ? mine : PLACES;
  const n = Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000) + plus;
  return list[n % list.length];
}

const ART_PARTS = {
  house: `<path fill="#fff" d="M112 54h96v46h-96z"/><path fill="#0b7476" d="m102 56 14-22h88l14 22z"/><path fill="#0a3f42" d="M124 68h18v32h-18z"/><path fill="#f7dfb9" d="M154 66h42v20h-42z"/>`,
  sea: `<path fill="#0b7476" d="M0 80q20-6 40 0t40 0 40 0 40 0 40 0 40 0 40 0 40 0v20H0z"/><path fill="none" stroke="#faf6ef" stroke-width="2" d="M30 90q10-4 20 0t20 0M150 89q10-4 20 0t20 0M250 92q10-4 20 0t20 0"/>`,
};
function placeArt(kind) {
  return `<svg class="place-art" viewBox="0 0 320 112" preserveAspectRatio="xMidYMax slice" aria-hidden="true"><path fill="#d9ebe7" d="M0 0h320v112H0z"/><path fill="#b5d6cf" d="M0 78q70-50 130-14 50-48 190-4v52H0z"/>${ART_PARTS[kind] || ""}<path fill="#5c6367" d="M0 100h320v12H0z"/><path stroke="#faf6ef" stroke-width="2" d="M0 100h320M34 100v12M82 100v12M141 100v12M190 100v12M238 100v12M287 100v12"/></svg>`;
}
const SALAMI = `<p class="salami"><svg viewBox="0 0 40 34" aria-hidden="true"><path fill="#5c6367" d="M4 20C3 9 11 3 21 3s17 7 16 17-8 12-17 12S5 30 4 20z"/><g fill="#faf6ef"><circle cx="15" cy="17" r="2.2"/><circle cx="26" cy="17" r="2.2"/></g><path fill="none" stroke="#faf6ef" stroke-width="2" stroke-linecap="round" d="M17 23q3.5 3 7 0"/></svg>살암이</p>`;

function homeTop(town, bus, state, now) {
  const say = (text) => `<div class="say">${SALAMI}<p class="bubble" id="salami-text">${text}</p></div>`;

  if (state.mode === "day") {
    const place = placeOfDay(now);
    const back = !town ? `어느 동네에 살고 있어요? 알려 주면 막차를 챙겨 둘게요. <button type="button" class="text-btn" data-pick-town>내 동네 정할래요</button>`
      : bus ? `${BUS_STOP}에서 돌아올 막차는 <b>${bus.last}</b>이에요.`
      : `${town.name} 막차는 아직 확인하고 있어요.`;
    return `
      <h1 class="home-title">오늘은 여기 어때요?</h1>
      ${say("혼저옵서예. 동네 주민이 추천해 준 곳이에요.")}
      <article class="home-card">
        ${placeArt(place.art)}
        <div class="home-card-body">
          <h2>${place.name} <span class="example">예시</span></h2>
          <p class="muted">"${place.why}"</p>
          <p class="home-sub">${back}</p>
        </div>
      </article>
      <div class="btn-row home-btns">
        <a class="btn btn-primary" href="#/place/${place.id}">어떤 곳인지 볼래요</a>
        <a class="btn btn-ghost" href="#/places">다른 곳도 볼래요</a>
      </div>`;
  }

  const route = BUS_ROUTES[bus.route];
  const evening = state.mode === "evening";
  const text = { evening: eveningText(state.left), gone: `오늘 버스는 끝났어요. 내일 첫차는 ${route.first}이에요.`, early: `아직 버스가 없는 시간이에요. 첫차는 ${route.first}이에요.` }[state.mode];
  const title = { evening: "막차", gone: "내일 첫차", early: "오늘 첫차" }[state.mode];
  return `
    ${say(text)}
    <article class="home-card bus-card">
      <div class="home-card-body">
        <h1>${town.name} 가는 ${title}</h1>
        <p class="bus-time">${evening ? bus.last : route.first}</p>
        ${evening ? `<p class="bus-left" id="bus-left">${leftText(state.left)}</p>` : ""}
        <p class="home-sub">${bus.route}번, ${BUS_STOP}에서 타요.${evening ? `<br/>${bus.arrive}쯤 도착해요.` : ""}</p>
      </div>
    </article>
    <div class="btn-row home-btns"><a class="btn btn-primary" href="#/soon/왕복 버스">타는 곳 볼래요</a></div>
    <p class="tomorrow">${state.mode === "early" ? "오늘은" : "내일은"} <b>${placeOfDay(now, state.mode === "early" ? 0 : 1).name}</b>에 가 볼까요? <span class="example">예시</span></p>`;
}

// 홈을 켜 둔 동안 남은 시간을 고치고, 낮과 저녁이 바뀌면 다시 그려요
let homeMode = "";
setInterval(() => {
  if (location.hash.replace(/^#\/?/, "") !== "" || document.activeElement?.id === "my-town-select") return;
  const town = getMyTown();
  const now = jejuNow();
  const state = homeState(town && LAST_BUS[town.id], now.getHours() * 60 + now.getMinutes());
  if (state.mode !== homeMode) { renderHome(); return; }
  const el = document.getElementById("bus-left");
  if (el) {
    el.textContent = leftText(state.left);
    document.getElementById("salami-text").textContent = eveningText(state.left);
  }
}, 15000);

// ---------- 화면 ----------
function renderHome() {
  setActiveTab("home");
  const now = jejuNow();
  const today = `${now.getMonth() + 1}월 ${now.getDate()}일 ${DAY_NAMES[now.getDay()]}요일`;
  const last = store.get("lastResult", null);
  const myTown = getMyTown();
  const word = jejuWordOfDay(now);
  const bus = myTown ? LAST_BUS[myTown.id] : null;
  const state = homeState(bus, now.getHours() * 60 + now.getMinutes());
  homeMode = state.mode;
  document.body.classList.toggle("night", state.mode !== "day");

  // 오늘 버리는 쓰레기
  const trashToday = trashOn(now.getDay());
  const trashValue = trashToday.length ? trashToday.join(", ") : "요일 품목 없음";

  // 오일장: 내 동네가 있으면 가까운 장 기준, 없으면 오늘 열리는 장 전체
  let marketValue;
  if (myTown) {
    const near = (TOWN_MARKETS[myTown.id] || []).map((id) => ({ id, ...MARKETS[id], next: nextMarketDate(id, now) }))
      .sort((a, b) => a.next - b.next)[0];
    marketValue = near ? `${near.name.replace(/(민속|향토)?오일시장$/, "")} ${dateLabel(near.next, now)}` : "—";
  } else {
    const open = marketsOn(now);
    marketValue = open.length ? open.map((m) => m.name.replace(/(민속|향토)?오일시장$/, "")).join(", ") : "오늘은 없어요";
  }

  view.innerHTML = `
    <div class="my-town">
      <label for="my-town-select">내 동네</label>
      <select id="my-town-select">
        <option value="">선택 안 함</option>
        ${NEIGHBORHOODS.map((t) => `<option value="${t.id}" ${myTown?.id === t.id ? "selected" : ""}>${t.name}</option>`).join("")}
      </select>
      <a href="#/compare">동네 비교하기</a>
    </div>
    <section class="home-top">${homeTop(myTown, bus, state, now)}</section>
    ${bus ? `<p class="pending-note">※ 막차는 ${bus.route}번 시간표(${BUS_ROUTES[bus.route].checked} 시행)만 본 값이에요. 더 늦은 다른 버스가 있거나 시간이 바뀌었을 수 있어요. 타기 전에 <a href="https://bus.jeju.go.kr/" target="_blank" rel="noopener">제주버스정보시스템</a>에서 확인하세요.</p>` : ""}

    ${!myTown ? `
      <a class="card town-link" href="#/test">
        <strong>아직 동네를 못 정했나요?</strong>
        <div class="muted">질문 ${QUESTIONS.length}개에 답하면 나에게 맞는 동네 3곳과 집값을 알려 줘요 →</div>
      </a>` : ""}

    ${last ? `
      <a class="card town-link" href="#/result">
        <div class="muted">지난번 추천 결과</div>
        <strong>🌼 ${last.map((id) => findTown(id)?.name).filter(Boolean).join(" · ")}</strong>
      </a>` : ""}

    <h2>오늘의 생활 정보 <span class="muted">${today}</span></h2>
    <div class="today-grid">
      <a class="today-item" href="#/guide/rules"><div class="icon">🗑️</div><div class="label">오늘 버리는 쓰레기</div><div class="value">${trashValue}</div><div class="sub">+ 매일: 종량제·음식물·캔·병</div></a>
      <a class="today-item" href="#/guide/daily"><div class="icon">🧺</div><div class="label">${myTown ? "가까운 오일장" : "오늘 열리는 오일장"}</div><div class="value">${marketValue}</div></a>
      <div class="today-item"><div class="icon">🌬️</div><div class="label">날씨와 바람</div><div class="value">준비 중</div><div class="sub">기상청 API 연결 예정</div></div>
    </div>
    <p class="pending-note">※ 쓰레기 요일과 오일장 날짜는 공식 자료 확인 전 값이에요. 내 동네는 이 기기에만 저장돼요.</p>

    <div class="card jeju-word-card">
      <div class="muted">오늘의 제주어 한마디</div>
      <strong>"${word.word}"</strong> <span class="muted">= ${word.mean}</span>
    </div>

    <h2>한 달 살기 가이드</h2>
    <div class="guide-grid">
      ${GUIDE.map((g) => `<a class="guide-chip" href="#/guide/${g.id}"><span aria-hidden="true">${g.icon}</span>${g.title.split(":")[0]}${g.star ? " ★" : ""}</a>`).join("")}
    </div>

    <h2>동네 둘러보기</h2>
    <div class="card-grid preview-grid">
    ${NEIGHBORHOODS.slice(0, 3).map((t) => `
      <a class="card town-link" href="#/town/${t.id}">
        <strong>${t.name}</strong> <span class="muted">· ${t.region}</span>
        <div class="muted">${t.summary}</div>
      </a>`).join("")}
    </div>
    <a class="btn btn-ghost btn-block more-btn" href="#/towns">동네 ${NEIGHBORHOODS.length}곳 모두 보기</a>

    ${bus ? `
    <div class="demo" role="group" aria-label="시연용 시간 바꾸기">
      <span>시연용: 다른 시간의 홈 보기</span>
      ${[["", "지금"], ["day", "낮"], ["evening", "저녁"], ["gone", "막차 뒤"]].map(([id, label]) => `<button class="chip ${demoMode === id ? "active" : ""}" data-demo="${id}" aria-pressed="${demoMode === id}">${label}</button>`).join("")}
    </div>` : ""}
  `;
  view.querySelectorAll("[data-demo]").forEach((b) => b.addEventListener("click", () => {
    demoMode = b.dataset.demo;
    renderHome();
    window.scrollTo(0, 0);
  }));
  view.querySelector("[data-pick-town]")?.addEventListener("click", () => {
    const select = view.querySelector("#my-town-select");
    select.focus();
    try { select.showPicker(); } catch { /* 목록을 바로 열 수 없는 브라우저 */ }
  });
  view.querySelector("#my-town-select").addEventListener("change", (e) => {
    store.set("myTown", e.target.value);
    renderHome();
  });
}

// 갈 곳 목록: 주소에 동네가 없으면 내 동네, 내 동네도 없으면 전체
function renderPlaces(townId) {
  setActiveTab("home");
  const id = townId || getMyTown()?.id || "all";
  const town = findTown(id);
  if (id !== "all" && !town) { renderNotFound(); return; }
  const list = town ? PLACES.filter((p) => p.town === id) : PLACES;
  view.innerHTML = `
    <button class="back-link" style="margin-top:0" onclick="history.back()">← 뒤로</button>
    <h1 class="home-title">${town ? "이 동네 사람들은 여기 가요" : "동네 사람들은 여기 가요"}</h1>
    <div class="my-town places-town">
      <label for="places-town-select">동네</label>
      <select id="places-town-select">
        <option value="all">모든 동네</option>
        ${NEIGHBORHOODS.map((t) => `<option value="${t.id}" ${t.id === id ? "selected" : ""}>${t.name}</option>`).join("")}
      </select>
    </div>
    ${list.length ? `
      <div class="say">${SALAMI}<p class="bubble">주민이 평소에 가는 곳만 모았어요.</p></div>
      <div class="card-grid places">
        ${list.map((p) => `
          <a class="home-card place-link" href="#/place/${p.id}">
            ${placeArt(p.art)}
            <div class="home-card-body">
              <h2>${p.name} <span class="example">예시</span></h2>
              <p class="muted">${town ? "" : `${findTown(p.town).name} · `}${p.kind}</p>
              <p>"${p.why}"</p>
              <p class="muted">가까운 정류장에서 걸어서 ${p.walk}분</p>
              <span class="place-go">어떤 곳인지 볼래요</span>
            </div>
          </a>`).join("")}
      </div>
      <p class="pending-note">※ 화면을 보여 주려고 지어낸 장소와 추천이에요. 제주 주민에게 추천받은 곳으로 바꿀 거예요.</p>`
    : `<div class="say">${SALAMI}<p class="bubble">이 동네는 아직 추천을 모으고 있어요. 옆 동네부터 가 볼까요?</p></div>`}
    ${town ? `<a class="btn ${list.length ? "btn-ghost" : "btn-primary"} places-all" href="#/places/all">다른 동네도 볼래요</a>` : ""}`;
  view.querySelector("#places-town-select").addEventListener("change", (e) => { location.hash = `#/places/${e.target.value}`; });
}

function renderPlace(id) {
  setActiveTab("home");
  const place = PLACES.find((p) => p.id === id);
  if (!place) { renderNotFound(); return; }
  view.innerHTML = `
    <div class="narrow">
      <button class="back-link" style="margin-top:0" onclick="history.back()">← 뒤로</button>
      <article class="home-card place-detail">
        ${placeArt(place.art)}
        <div class="home-card-body">
          <h1>${place.name} <span class="example">예시</span></h1>
          <p class="muted">${findTown(place.town).name} · ${place.kind}</p>
          <blockquote>"${place.why} ${place.more}"</blockquote>
          <p class="muted">추천한 사람: ${place.who}</p>
          <dl>
            <div><dt>가기 좋은 때</dt><dd>${place.when}</dd></div>
          </dl>
          <p class="home-sub">가까운 정류장에서 걸어서 ${place.walk}분이면 닿아요.</p>
        </div>
      </article>
      <a class="btn btn-ghost btn-block" href="#/places/${place.town}">다른 곳도 볼래요</a>
      <p class="pending-note">※ 화면을 보여 주려고 지어낸 장소와 추천이에요. 제주 주민에게 추천받은 곳으로 바꿀 거예요.</p>
    </div>`;
}

function renderTest(step = 0) {
  setActiveTab("home");
  if (step === 0 && answers.length === 0) answers = [];
  const q = QUESTIONS[step];
  const pct = Math.round((step / QUESTIONS.length) * 100);

  view.innerHTML = `
    <div class="narrow">
    <div class="step-label">${step + 1} / ${QUESTIONS.length}</div>
    <div class="progress" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"><span style="width:${pct}%"></span></div>
    <h1>${q.title}</h1>
    <div class="options">
      ${q.options.map((o, i) => `
        <button class="option ${answers[step] === i ? "selected" : ""}" data-option="${i}">${o.label}</button>`).join("")}
    </div>
    <button class="back-link" data-back>${step === 0 ? "← 홈으로" : "← 이전 질문"}</button>
    </div>
  `;

  view.querySelectorAll("[data-option]").forEach((btn) => {
    btn.addEventListener("click", () => {
      answers[step] = Number(btn.dataset.option);
      btn.classList.add("selected");
      setTimeout(() => {
        if (step + 1 < QUESTIONS.length) {
          renderTest(step + 1);
        } else {
          const result = recommend(answers);
          store.set("lastAnswers", answers);
          store.set("lastResult", result.map((r) => r.town.id));
          answers = [];
          location.hash = "#/result";
        }
      }, 180);
    });
  });
  view.querySelector("[data-back]").addEventListener("click", () => {
    if (step === 0) { answers = []; location.hash = "#/"; }
    else renderTest(step - 1);
  });
}

function renderResult() {
  setActiveTab("home");
  const saved = store.get("lastAnswers", null);
  if (!saved) { location.hash = "#/test"; return; }
  const result = recommend(saved);

  view.innerHTML = `
    <h1>나에게 맞는 동네<br/>Top 3예요 🍊</h1>
    <p class="muted">고른 조건과 동네 특성을 점수로 계산했어요. 추천 이유도 함께 확인해 보세요.</p>
    <div style="height:8px"></div>
    <div class="card-grid">
    ${result.map((r, i) => townCard(r.town, {
      rank: i + 1, reasons: r.reasons, total: r.total,
      housing: { pick: r.housingPick, missing: r.housingMissing, wanted: r.housingWanted },
    })).join("")}
    </div>
    <div class="btn-row">
      <a class="btn btn-accent" href="#/compare">담은 동네 비교하기</a>
      <a class="btn btn-ghost" href="#/test">다시 하기</a>
    </div>
    <p class="pending-note">※ 동네 점수는 팀 조사 전 임시 값이라 결과가 실제와 다를 수 있어요.</p>
  `;
}

function renderTowns(region = "전체") {
  setActiveTab("towns");
  const regions = ["전체", ...new Set(NEIGHBORHOODS.map((t) => t.region))];
  const list = region === "전체" ? NEIGHBORHOODS : NEIGHBORHOODS.filter((t) => t.region === region);

  view.innerHTML = `
    <h1>동네 둘러보기</h1>
    <div class="list-filter">
      ${regions.map((r) => `<button class="chip ${r === region ? "active" : ""}" data-region="${r}">${r}</button>`).join("")}
    </div>
    <div class="card-grid">${list.map((t) => townCard(t)).join("")}</div>
  `;
  view.querySelectorAll("[data-region]").forEach((b) =>
    b.addEventListener("click", () => renderTowns(b.dataset.region)));
}

function renderTown(id) {
  setActiveTab("towns");
  const town = findTown(id);
  if (!town) { renderNotFound(); return; }
  const inCompare = getCompare().includes(town.id);
  const isMine = store.get("myTown", "") === town.id;

  view.innerHTML = `
    <button class="back-link" style="margin-top:0" onclick="history.back()">← 뒤로</button>
    <div class="detail-layout">
    <div class="detail-main">
    <h1>${town.name}</h1>
    <div class="town-meta">${town.region} · ${town.view === "상관없음" ? "어디서든 바다 산책" : town.view + " 명소"}</div>
    <div class="tags">${town.tags.map((t) => `<span class="tag">#${t}</span>`).join("")}</div>
    <p>${town.summary}</p>

    <h2>동네 특성</h2>
    <div class="card bars">
      ${Object.entries(TRAITS).map(([key, t]) => `
        <div class="bar-row">
          <span>${t.label}</span>
          <div class="bar"><span style="width:${town.scores[key] * 20}%"></span></div>
          <span class="bar-num">${town.scores[key]}</span>
        </div>`).join("")}
      <div class="pending-note">※ 5점 만점 · 조사 전 임시 값 · "숙소 가격 부담"은 점수가 높을수록 저렴해요</div>
    </div>

    <div class="btn-row">
      <button class="btn ${inCompare ? "btn-ghost on" : "btn-primary"}" data-compare="${town.id}">
        ${inCompare ? "✓ 비교 목록에 있어요" : "+ 비교 목록에 담기"}
      </button>
      <a class="btn btn-ghost" href="#/compare">비교 보기</a>
    </div>
    <button class="btn btn-ghost btn-block ${isMine ? "on" : ""}" data-my-town="${town.id}" style="margin-top:8px">
      ${isMine ? "✓ 내 동네예요" : "📍 내 동네로 설정"}
    </button>

    <h2>가까운 오일장</h2>
    <div class="card">
      ${(TOWN_MARKETS[town.id] || []).map((id) => {
        const m = MARKETS[id];
        return `<div class="market-row"><strong>${m.name}</strong> <span class="muted">${marketDigitsText(m)}</span><div class="muted">다음 장날: ${dateLabel(nextMarketDate(id))}</div></div>`;
      }).join("")}
      <div class="pending-note">※ 날짜 끝자리로 열려요 · 공식 안내 확인 전 값</div>
    </div>
    </div>

    <div class="detail-side">
    <h2>집 유형과 한 달 가격</h2>
    <div class="housing-list">
      ${[...housingOf(town)].sort((a, b) => b.supply - a.supply).map((h) => {
        const t = HOUSING_TYPES[h.type];
        return `
        <div class="card housing-item">
          <div class="housing-head">
            <span class="housing-icon" aria-hidden="true">${t.icon}</span>
            <strong>${t.label}</strong>
            <span class="supply supply-${h.supply}">매물 ${SUPPLY_LABEL[h.supply]}</span>
          </div>
          <div class="housing-price"><span class="rent-label">한 달 살기</span> ${formatPrice(h.price)}</div>
          ${rentLine(town.id, h.type)}
          <div class="muted">${t.desc}</div>
          <div class="housing-fits">이런 분께: ${t.fits}</div>
        </div>`;
      }).join("")}
    </div>
    <p class="pending-note">※ 한 달 살기: 단기 임대 기준 · 팀 조사 전 임시 예시 값 · 공과금·청소비는 따로일 수 있어요. 실제 계약 전 꼭 확인하세요.</p>
    ${rentSourceNote([town])}

    <h2>주변 생활 지도</h2>
    <div class="card empty map-placeholder">
      <div class="icon">🗺️</div>
      <p class="muted">마트, 병원·약국, 세탁소, 버스 정류장, 카페를<br/>지도로 보여줄 예정이에요 (사이클 2)</p>
    </div>
    </div>
    </div>
  `;
}

// 동네 비교: 막차와 집값을 먼저 보여 주고, 나머지는 접어 둬요 (문구는 docs/스토리.md)
let compareOpen = false;
function pickTown(id) {
  const town = findTown(id);
  store.set("myTown", id);
  location.hash = "#/";
  toast(LAST_BUS[id]
    ? `${town.name}에 온 걸 환영해요. 이제 막차는 제가 챙길게요.`
    : `${town.name}에 온 걸 환영해요. 막차는 아직 확인하고 있어요.`, 4000);
}
function renderCompare() {
  setActiveTab("compare");
  const towns = getCompare().map(findTown).filter(Boolean);
  const title = `<h1 class="home-title">차 없이 살기에는 어디가 편할까요?</h1>`;

  if (towns.length === 0) {
    view.innerHTML = `
      ${title}
      <div class="say compare-say">${SALAMI}<p class="bubble">마음에 둔 동네를 두세 곳 골라 주세요. 동네 카드에서 <b>+ 비교</b>를 누르면 여기에 담겨요.</p></div>
      <a class="btn btn-primary" href="#/towns">동네 둘러볼래요</a>`;
    return;
  }

  // 값이 서로 다를 때만 가장 좋은 칸에 ★. values의 null은 아직 모르는 값
  const row = (label, values, show, better = Math.max) => {
    const known = values.filter((v) => v !== null);
    const best = better(...known);
    const showBest = known.some((v) => v !== best);
    return `<tr><td>${label}</td>${values.map((v, i) => `<td class="${showBest && v === best ? "best" : ""}">${show(v, i)}</td>`).join("")}</tr>`;
  };
  const plain = (label, show) => `<tr><td>${label}</td>${towns.map((t) => `<td>${show(t)}</td>`).join("")}</tr>`;
  const head = `<thead><tr><th>동네</th>${towns.map((t) => `<th><a href="#/town/${t.id}">${t.name}</a></th>`).join("")}</tr></thead>`;

  const buses = towns.map((t) => LAST_BUS[t.id] || null);
  const routes = [...new Set(buses.filter(Boolean).map((b) => b.route))];
  const myId = getMyTown()?.id;

  view.innerHTML = `
    ${title}
    <div class="say compare-say">${SALAMI}<p class="bubble">${towns.length > 1
      ? "막차 시간과 집값을 나란히 놓아 봤어요. 천천히 골라도 괜찮아요."
      : "한 곳을 더 담으면 나란히 볼 수 있어요. 천천히 골라도 괜찮아요."}</p></div>
    <table class="compare-table">
      ${head}
      <tbody>
        ${row("집에 오는 막차", buses.map((b) => b && toMinutes(b.last)), (v, i) => buses[i] ? `<b class="last-time">${buses[i].last}</b>` : "확인 중")}
        ${plain("타는 버스", (t) => LAST_BUS[t.id] ? `${LAST_BUS[t.id].route}번` : "확인 중")}
        ${plain("동네 도착", (t) => LAST_BUS[t.id] ? `${LAST_BUS[t.id].arrive}쯤` : "확인 중")}
        ${row("한 달 집값", towns.map(minPrice), (v) => `월 ${v}만 원부터`, Math.min)}
        ${plain("일반 월세", (t) => rentLoading ? "…" : (rentText(rentOf(t.id)) || "—"))}
      </tbody>
    </table>
    <p class="pending-note">${towns.length > 1 ? "★는 그 줄에서 막차가 가장 늦거나 집값이 가장 낮은 동네예요.<br/>" : ""}${routes.length
      ? `※ 막차는 ${BUS_STOP}에서 떠나는 시간이에요. ${routes.map((r) => `${r}번 시간표(${BUS_ROUTES[r].checked} 시행)`).join(", ")}만 본 값이라 더 늦은 다른 버스가 있을 수 있어요. <a href="https://bus.jeju.go.kr/" target="_blank" rel="noopener">제주버스정보시스템</a>에서 확인하세요.<br/>` : ""}※ 한 달 집값은 조사 전 임시 값이에요.</p>
    ${rentSourceNote(towns)}

    <h2>마음이 가는 동네가 있나요?</h2>
    <div class="pick-list">
      ${towns.map((t) => t.id === myId
        ? `<p class="pick-mine">지금은 <b>${t.name}</b>에 살고 있어요.</p>`
        : `<button class="btn btn-primary btn-block" data-pick="${t.id}">${t.name}에서 살래요</button>`).join("")}
    </div>

    <details class="compare-more" ${compareOpen ? "open" : ""}>
      <summary>집 종류와 동네 분위기도 볼래요</summary>
      <table class="compare-table">
        ${head}
        <tbody>
          ${plain("권역", (t) => t.region)}
          ${plain("일출/노을", (t) => t.view)}
          ${plain("매물 많은 집", (t) => housingOf(t).filter((h) => h.supply === 3).map((h) => HOUSING_TYPES[h.type].label).join(", ") || "—")}
          ${Object.keys(HOUSING_TYPES).map((type) => {
            const cells = towns.map((t) => housingOf(t).find((h) => h.type === type));
            return cells.every((h) => !h) ? "" : `<tr><td>${HOUSING_TYPES[type].label}</td>${cells.map((h) => `<td>${h ? `${h.price[0]}~${h.price[1]}만` : "—"}</td>`).join("")}</tr>`;
          }).join("")}
          ${Object.entries(TRAITS).map(([key, trait]) => row(trait.label, towns.map((t) => t.scores[key]), (v) => v)).join("")}
        </tbody>
      </table>
      <p class="pending-note">★는 그 줄에서 점수가 가장 높은 동네예요.<br/>※ 5점 만점 · 동네 점수와 한 달 살기 가격은 조사 전 임시 값이에요.</p>
    </details>

    <div class="btn-row">
      ${towns.length < MAX_COMPARE ? `<a class="btn btn-ghost" href="#/towns">다른 동네도 담을래요</a>` : ""}
      <button class="btn btn-ghost" data-clear>목록 비울래요</button>
    </div>
  `;
  view.querySelectorAll("[data-pick]").forEach((b) => b.addEventListener("click", () => pickTown(b.dataset.pick)));
  view.querySelector(".compare-more").addEventListener("toggle", (e) => { compareOpen = e.target.open; });
  view.querySelector("[data-clear]").addEventListener("click", () => {
    setCompare([]);
    renderCompare();
  });
}

function checklistHtml(key) {
  const list = CHECKLISTS[key];
  const done = store.get(`check-${key}`, []);
  return `
    <div class="card checklist">
      <strong>✅ ${list.title} 체크리스트</strong> <span class="muted">${done.length}/${list.items.length}</span>
      ${list.items.map((item, i) => `
        <label class="check-row"><input type="checkbox" data-check="${key}" data-index="${i}" ${done.includes(i) ? "checked" : ""}/> ${item}</label>`).join("")}
      <div class="pending-note">※ 체크한 내용은 이 기기에만 저장돼요</div>
    </div>`;
}

function guideBody(id) {
  switch (id) {
    case "choose": return `
      <p>제주는 한라산을 사이에 두고 동네마다 날씨와 바람이 달라요. 사진만 보고 고르기 전에 아래 순서로 살펴보세요.</p>
      <ol class="guide-list">
        <li><b>추천 테스트</b>로 나에게 맞는 동네 3곳을 받아요.</li>
        <li><b>동네 상세</b>에서 특성 점수와 집 유형별 한 달 가격을 확인해요.</li>
        <li>마음에 드는 동네를 <b>비교 목록</b>에 담아 나란히 비교해요.</li>
      </ol>
      <h3>권역별 특징</h3>
      <ul class="guide-list">
        <li><b>제주시</b> 병원·마트가 가깝고 공항과 가까워요.</li>
        <li><b>서쪽</b> 노을, 카페, 바다.</li>
        <li><b>동쪽</b> 일출, 에메랄드 바다, 조용함.</li>
        <li><b>남쪽</b> 겨울이 비교적 따뜻하고 올레길이 가까워요.</li>
        <li><b>서남쪽</b> 한적하고 집값이 비교적 낮아요.</li>
      </ul>
      <h3>숙소 고르는 팁</h3>
      <ul class="guide-list">
        <li>차가 없다면 가까운 버스 정류장과 배차 간격부터 확인해요.</li>
        <li>공과금·청소비가 한 달 가격에 포함되는지 물어봐요.</li>
        <li>겨울에는 난방 방식과 바람 막는 창을 확인해요.</li>
      </ul>
      <div class="btn-row"><a class="btn btn-primary" href="#/test">추천 테스트 하기</a><a class="btn btn-ghost" href="#/towns">동네 둘러보기</a></div>`;
    case "rules": return `
      <h3>요일별 쓰레기 배출</h3>
      <p>제주는 재활용품을 <b>요일마다 정해진 종류만</b> 클린하우스에 버려요. 요일을 놓쳤다면 동네 <b>재활용도움센터</b>에서 요일과 관계없이 버릴 수 있어요 (운영 시간 확인).</p>
      ${trashTable()}
      <h3>바람과 습기 대처법</h3>
      <ul class="guide-list">
        <li>빨래는 바람에 날아가지 않게 집게를 넉넉히 써요.</li>
        <li>습한 계절에는 제습기나 환기로 곰팡이를 막아요.</li>
        <li>바람이 센 날은 운전과 해안 산책을 조심해요.</li>
      </ul>
      <h3>생활 제주어</h3>
      <ul class="guide-list">${JEJU_WORDS.map((w) => `<li><b>${w.word}</b> = ${w.mean}</li>`).join("")}</ul>`;
    case "daily": return `
      <h3>오일장</h3>
      <p>날짜 끝자리에 맞춰 닷새마다 열려요. 예: 2·7일장은 2, 7, 12, 17, 22, 27일.</p>
      <table class="compare-table">
        <thead><tr><th>오일장</th><th>장날</th><th>다음 장날</th></tr></thead>
        <tbody>${Object.entries(MARKETS).map(([mid, m]) => `<tr><td>${m.name}</td><td>${marketDigitsText(m)}</td><td>${dateLabel(nextMarketDate(mid))}</td></tr>`).join("")}</tbody>
      </table>
      <p class="pending-note">※ 자료마다 날짜가 조금씩 달라요. 가기 전에 시청 공지로 확인하세요.</p>
      <h3>일하기 좋은 곳</h3>
      <p>동네 상세의 <b>"일하기 좋은 카페"</b> 점수를 참고하세요. 카페·코워킹 공간 목록은 생활 지도와 함께 준비 중이에요.</p>
      <h3>병원과 안전</h3>
      <ul class="guide-list">
        <li>응급 상황은 <b>119</b>, 범죄 신고는 <b>112</b>.</li>
        <li>도착하면 숙소 근처 약국과 병원(아이가 있다면 소아과)을 먼저 알아둬요.</li>
      </ul>
      <div class="btn-row"><a class="btn btn-primary" href="#/">오늘의 생활 정보 보기</a></div>`;
    default: return `<p class="muted">이 목차는 확장 단계에서 내용을 채울 예정이에요.</p>`;
  }
}

function renderGuide(id) {
  setActiveTab("guide");
  const g = GUIDE.find((x) => x.id === id);
  if (!id || !g) {
    view.innerHTML = `
      <h1>한 달 살기 가이드</h1>
      <p class="muted">오기 전 → 도착 → 생활 → 떠나기 순서예요. ★는 지금 내용이 채워진 핵심 목차예요.</p>
      <div class="guide-index">
        ${GUIDE.map((x, i) => `
          <a class="card town-link guide-item" href="#/guide/${x.id}">
            <span class="guide-icon" aria-hidden="true">${x.icon}</span>
            <div><strong>${i + 1}. ${x.title}${x.star ? " ★" : ""}</strong><div class="muted">${x.intro}</div></div>
          </a>`).join("")}
      </div>`;
    return;
  }
  const idx = GUIDE.indexOf(g);
  view.innerHTML = `
    <a class="back-link" style="margin-top:0" href="#/guide">← 가이드 목차</a>
    <h1>${g.icon} ${g.title}</h1>
    <p class="muted">${g.intro}</p>
    ${g.checklist ? checklistHtml(g.checklist) : ""}
    <div class="guide-body">${guideBody(g.id)}</div>
    <div class="btn-row">
      ${idx > 0 ? `<a class="btn btn-ghost" href="#/guide/${GUIDE[idx - 1].id}">← ${GUIDE[idx - 1].title.split(":")[0]}</a>` : ""}
      ${idx < GUIDE.length - 1 ? `<a class="btn btn-ghost" href="#/guide/${GUIDE[idx + 1].id}">${GUIDE[idx + 1].title.split(":")[0]} →</a>` : ""}
    </div>`;
}

function renderSoon(name) {
  const notes = {
    "지도": ["map", "🗺️", "생활 지도는 사이클 2에서 만들어요."],
    "왕복 버스": ["home", "🚌", "타는 곳, 가는 버스, 돌아올 막차를 보여 줄 거예요."],
  };
  const [tab, icon, note] = notes[name] || ["guide", "📖", "가이드 콘텐츠는 사이클 3에서 채워요."];
  setActiveTab(tab);
  view.innerHTML = `
    <div class="empty">
      <div class="icon">${icon}</div>
      <h1>${notes[name] ? name : "가이드"} 화면은 준비 중이에요</h1>
      <p class="muted">${note}</p>
      <p>살암시민 살아진다 🍊</p>
      <a class="btn btn-primary" href="#/">홈으로</a>
    </div>`;
}

function renderNotFound() {
  view.innerHTML = `<div class="empty"><div class="icon">🪨</div><h1>페이지를 찾을 수 없어요</h1><a class="btn btn-primary" href="#/">홈으로</a></div>`;
}

// ---------- 라우터 ----------
function router() {
  const parts = decodeURIComponent(location.hash.replace(/^#\/?/, "")).split("/");
  const [page, param] = parts;
  window.scrollTo(0, 0);
  document.body.classList.remove("night"); // 저녁 바탕은 홈에서만

  switch (page) {
    case "": renderHome(); break;
    case "test": answers = []; renderTest(0); break;
    case "result": renderResult(); break;
    case "places": renderPlaces(param); break;
    case "place": renderPlace(param); break;
    case "towns": renderTowns(); break;
    case "town": renderTown(param); break;
    case "compare": renderCompare(); break;
    case "guide": renderGuide(param); break;
    case "soon": renderSoon(param); break;
    default: renderNotFound();
  }
}

// 비교 버튼은 화면이 바뀌어도 동작하도록 위임 처리
// 체크리스트 저장
view.addEventListener("change", (e) => {
  const box = e.target.closest("[data-check]");
  if (!box) return;
  const key = box.dataset.check;
  const i = Number(box.dataset.index);
  const done = new Set(store.get(`check-${key}`, []));
  if (box.checked) done.add(i); else done.delete(i);
  store.set(`check-${key}`, [...done]);
  const count = box.closest(".checklist").querySelector(".muted");
  if (count) count.textContent = `${done.size}/${CHECKLISTS[key].items.length}`;
});

view.addEventListener("click", (e) => {
  const mine = e.target.closest("[data-my-town]");
  if (mine) {
    const id = mine.dataset.myTown;
    const isMine = store.get("myTown", "") === id;
    store.set("myTown", isMine ? "" : id);
    toast(isMine ? "내 동네 설정을 지웠어요" : "내 동네로 설정했어요. 홈에서 막차와 오일장을 확인해 보세요");
    renderTown(id);
    return;
  }
  const btn = e.target.closest("[data-compare]");
  if (!btn) return;
  toggleCompare(btn.dataset.compare);
  const on = getCompare().includes(btn.dataset.compare);
  btn.classList.toggle("on", on);
  if (location.hash.startsWith("#/town/")) {
    renderTown(btn.dataset.compare);
  } else {
    btn.textContent = on ? "✓ 비교 중" : "+ 비교";
  }
});

window.addEventListener("hashchange", router);
updateBadge();
loadRent();
router();
