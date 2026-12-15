// 살암시민 프로토타입 (사이클 1: 동네 추천)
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
function rentSourceNote() {
  if (rentLoading) return "";
  if (!rentData || rentData.source === "error") {
    return `<p class="pending-note warn-note">※ 일반 월세 수준을 불러오지 못했어요. ${rentData?.message || ""}</p>`;
  }
  const period = rentData.months ? ` · ${rentData.months[0].slice(0, 4)}.${rentData.months[0].slice(4)}~${rentData.months[1].slice(0, 4)}.${rentData.months[1].slice(4)} 월세 계약` : "";
  const sampleWarn = rentData.source === "sample" ? " · <b>실제 값이 아닌 샘플이에요. API 키를 넣으면 실제 자료로 바뀌어요.</b>" : "";
  return `<p class="pending-note">※ 일반 월세: ${rentData.provider}${period} · 보통 1년 이상 계약이라 한 달 살기 가격과 달라요. 중간값 기준${sampleWarn}</p>`;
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
function toast(message) {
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
  el._timer = setTimeout(() => el.classList.remove("show"), 1600);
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

// ---------- 화면 ----------
function renderHome() {
  setActiveTab("home");
  const days = ["일", "월", "화", "수", "목", "금", "토"];
  const now = new Date();
  const today = `${now.getMonth() + 1}월 ${now.getDate()}일 ${days[now.getDay()]}요일`;
  const last = store.get("lastResult", null);

  view.innerHTML = `
    <section class="hero">
      <div class="jeju-word">혼저옵서예! (어서 오세요)</div>
      <h1>제주에서 한 달,<br/>어디서 살아볼까요?</h1>
      <p>질문 ${QUESTIONS.length}개에 답하면 나에게 맞는 동네 3곳과 집값을 알려 드려요.</p>
      <a class="btn btn-light btn-block" href="#/test">동네 추천 테스트 시작하기 →</a>
    </section>

    ${last ? `
      <a class="card town-link" href="#/result">
        <div class="muted">지난번 추천 결과</div>
        <strong>🌼 ${last.map((id) => findTown(id)?.name).filter(Boolean).join(" · ")}</strong>
      </a>` : ""}

    <h2>오늘의 생활 정보 <span class="muted">${today}</span></h2>
    <div class="today-grid">
      <div class="today-item"><div class="icon">🗑️</div><div class="label">오늘 버리는 쓰레기</div><div class="value">준비 중</div></div>
      <div class="today-item"><div class="icon">🧺</div><div class="label">오늘 열리는 오일장</div><div class="value">준비 중</div></div>
      <div class="today-item"><div class="icon">🌬️</div><div class="label">날씨와 바람</div><div class="value">준비 중</div></div>
    </div>
    <p class="pending-note">※ 사이클 2에서 공식 자료와 기상청 API를 연결할 예정이에요.</p>

    <h2>동네 둘러보기</h2>
    <div class="card-grid preview-grid">
    ${NEIGHBORHOODS.slice(0, 3).map((t) => `
      <a class="card town-link" href="#/town/${t.id}">
        <strong>${t.name}</strong> <span class="muted">· ${t.region}</span>
        <div class="muted">${t.summary}</div>
      </a>`).join("")}
    </div>
    <a class="btn btn-ghost btn-block more-btn" href="#/towns">동네 ${NEIGHBORHOODS.length}곳 모두 보기</a>
  `;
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
    ${rentSourceNote()}

    <h2>주변 생활 지도</h2>
    <div class="card empty map-placeholder">
      <div class="icon">🗺️</div>
      <p class="muted">마트, 병원·약국, 세탁소, 버스 정류장, 카페를<br/>지도로 보여줄 예정이에요 (사이클 2)</p>
    </div>
    </div>
    </div>
  `;
}

function renderCompare() {
  setActiveTab("compare");
  const towns = getCompare().map(findTown).filter(Boolean);

  if (towns.length === 0) {
    view.innerHTML = `
      <h1>동네 비교</h1>
      <div class="empty">
        <div class="icon">⚖️</div>
        <p>아직 담은 동네가 없어요.<br/>동네 카드에서 <b>+ 비교</b>를 눌러 최대 ${MAX_COMPARE}곳까지 담아 보세요.</p>
        <a class="btn btn-primary" href="#/towns">동네 둘러보기</a>
      </div>`;
    return;
  }

  const rows = Object.entries(TRAITS).map(([key, t]) => {
    const values = towns.map((town) => town.scores[key]);
    const max = Math.max(...values);
    const showBest = towns.length > 1 && values.some((v) => v !== max);
    return `<tr><td>${t.label}</td>${values.map((v) => `<td class="${showBest && v === max ? "best" : ""}">${v}</td>`).join("")}</tr>`;
  }).join("");

  view.innerHTML = `
    <h1>동네 비교</h1>
    <p class="muted">${towns.length}곳을 나란히 비교해요. ★는 그 항목에서 가장 좋은 동네예요.</p>
    <table class="compare-table">
      <thead><tr><th>항목</th>${towns.map((t) => `<th><a href="#/town/${t.id}">${t.name}</a></th>`).join("")}</tr></thead>
      <tbody>
        <tr><td>권역</td>${towns.map((t) => `<td>${t.region}</td>`).join("")}</tr>
        <tr><td>일출/노을</td>${towns.map((t) => `<td>${t.view}</td>`).join("")}</tr>
        <tr><td>일반 월세 (실거래가 중간값)</td>${towns.map((t) => `<td>${rentLoading ? "…" : (rentText(rentOf(t.id)) || "—")}</td>`).join("")}</tr>
        <tr><td>매물 많은 집</td>${towns.map((t) => `<td>${housingOf(t).filter((h) => h.supply === 3).map((h) => HOUSING_TYPES[h.type].label).join(", ") || "—"}</td>`).join("")}</tr>
        ${(() => {
          const mins = towns.map(minPrice);
          const low = Math.min(...mins);
          const showBest = towns.length > 1 && mins.some((v) => v !== low);
          return `<tr><td>한 달 집값 (최저)</td>${mins.map((v) => `<td class="${showBest && v === low ? "best" : ""}">월 ${v}만 원~</td>`).join("")}</tr>`;
        })()}
        ${Object.keys(HOUSING_TYPES).map((type) => {
          const cells = towns.map((t) => housingOf(t).find((h) => h.type === type));
          if (cells.every((c) => !c)) return "";
          return `<tr><td>${HOUSING_TYPES[type].icon} ${HOUSING_TYPES[type].label}</td>${cells.map((c) => `<td>${c ? `${c.price[0]}~${c.price[1]}만` : "—"}</td>`).join("")}</tr>`;
        }).join("")}
        ${rows}
      </tbody>
    </table>
    <p class="pending-note">※ 5점 만점 · 동네 점수와 한 달 살기 가격은 조사 전 임시 값</p>
    ${rentSourceNote()}
    <div class="btn-row">
      ${towns.length < MAX_COMPARE ? `<a class="btn btn-primary" href="#/towns">+ 동네 더 담기</a>` : ""}
      <button class="btn btn-ghost" data-clear>비교 목록 비우기</button>
    </div>
  `;
  view.querySelector("[data-clear]").addEventListener("click", () => {
    setCompare([]);
    renderCompare();
  });
}

function renderSoon(name) {
  setActiveTab(name === "지도" ? "map" : "guide");
  view.innerHTML = `
    <div class="empty">
      <div class="icon">${name === "지도" ? "🗺️" : "📖"}</div>
      <h1>${name}는 준비 중이에요</h1>
      <p class="muted">${name === "지도" ? "생활 지도는 사이클 2에서 만들어요." : "가이드 콘텐츠는 사이클 3에서 채워요."}</p>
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

  switch (page) {
    case "": renderHome(); break;
    case "test": answers = []; renderTest(0); break;
    case "result": renderResult(); break;
    case "towns": renderTowns(); break;
    case "town": renderTown(param); break;
    case "compare": renderCompare(); break;
    case "soon": renderSoon(param); break;
    default: renderNotFound();
  }
}

// 비교 버튼은 화면이 바뀌어도 동작하도록 위임 처리
view.addEventListener("click", (e) => {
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
