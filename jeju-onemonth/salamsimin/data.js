// 살암시민 프로토타입 데이터 (사이클 1)
// ⚠️ 동네 점수, 소개, 집 가격은 팀 조사 전 "임시 값"입니다. 조사 후 기획서 6-1 기준으로 교체하세요.

const TRAITS = {
  bus: { label: "버스 접근성", reason: "버스로 다니기 편해요" },
  quiet: { label: "조용함", reason: "조용하게 지내기 좋아요" },
  beach: { label: "바다 접근성", reason: "바다가 가까워요" },
  convenience: { label: "마트·병원 접근성", reason: "마트와 병원이 가까워 생활이 편해요" },
  work: { label: "일하기 좋은 카페", reason: "일하기 좋은 카페가 많아요" },
  afford: { label: "숙소 가격 부담", reason: "숙소 가격 부담이 비교적 적어요" },
};

// 점수: 1~5 (afford는 높을수록 저렴함)
const NEIGHBORHOODS = [
  {
    id: "old-jeju", name: "제주시 구도심", region: "제주시", view: "상관없음",
    summary: "오래된 골목과 시장이 있는, 생활이 편한 제주시 중심",
    tags: ["시장", "골목", "공항 근처"],
    scores: { bus: 5, quiet: 2, beach: 2, convenience: 5, work: 4, afford: 3 },
  },
  {
    id: "nohyeong", name: "노형·연동", region: "제주시", view: "상관없음",
    summary: "큰 마트와 병원이 모여 있는 제주의 신시가지",
    tags: ["번화가", "편의시설", "공항 근처"],
    scores: { bus: 5, quiet: 1, beach: 1, convenience: 5, work: 4, afford: 2 },
  },
  {
    id: "aewol", name: "애월", region: "서쪽", view: "노을",
    summary: "해안도로를 따라 카페가 이어지는 노을 맛집",
    tags: ["노을", "카페", "바다"],
    scores: { bus: 3, quiet: 3, beach: 5, convenience: 3, work: 4, afford: 2 },
  },
  {
    id: "hallim", name: "한림·협재", region: "서쪽", view: "노을",
    summary: "맑은 바다와 비양도가 보이는 서쪽 바닷가 마을",
    tags: ["노을", "해수욕장", "바다"],
    scores: { bus: 3, quiet: 3, beach: 5, convenience: 3, work: 3, afford: 3 },
  },
  {
    id: "hamdeok", name: "함덕", region: "동쪽", view: "일출",
    summary: "제주시와 가까우면서 바다를 바로 누리는 동쪽 마을",
    tags: ["일출", "해수욕장", "오름"],
    scores: { bus: 4, quiet: 3, beach: 5, convenience: 3, work: 4, afford: 3 },
  },
  {
    id: "sehwa", name: "세화·구좌", region: "동쪽", view: "일출",
    summary: "작은 바닷가 마을의 느긋함이 있는 동쪽 끝자락",
    tags: ["일출", "한적함", "바다"],
    scores: { bus: 2, quiet: 5, beach: 5, convenience: 2, work: 3, afford: 4 },
  },
  {
    id: "seongsan", name: "성산", region: "동쪽", view: "일출",
    summary: "성산일출봉 아래, 해 뜨는 풍경으로 하루를 시작하는 곳",
    tags: ["일출", "오름", "바다"],
    scores: { bus: 3, quiet: 4, beach: 4, convenience: 3, work: 2, afford: 4 },
  },
  {
    id: "seogwipo", name: "서귀포 시내", region: "남쪽", view: "상관없음",
    summary: "올레길과 시장이 가까운, 비교적 따뜻한 남쪽 도시",
    tags: ["올레길", "시장", "따뜻함"],
    scores: { bus: 4, quiet: 3, beach: 3, convenience: 4, work: 3, afford: 3 },
  },
  {
    id: "jungmun", name: "중문", region: "남쪽", view: "상관없음",
    summary: "넓은 해변과 산책로가 있는 남쪽 관광 단지 주변",
    tags: ["해변", "산책", "따뜻함"],
    scores: { bus: 3, quiet: 3, beach: 4, convenience: 3, work: 2, afford: 2 },
  },
  {
    id: "daejeong", name: "대정·모슬포", region: "서남쪽", view: "노을",
    summary: "넓은 밭과 바다 사이, 한적하게 쉬어 가는 서남쪽 마을",
    tags: ["한적함", "바다", "저렴함"],
    scores: { bus: 2, quiet: 5, beach: 4, convenience: 2, work: 2, afford: 5 },
  },
];

// 질문: 각 선택지가 어떤 특성에 얼마의 가중치를 주는지 (기획서 4-1)
// weights: 특성별 가중치 (꼭 필요 2, 있으면 좋음 1, 상관없음 0)
// view: 일출/노을 선호가 맞으면 보너스 점수
const QUESTIONS = [
  {
    id: "car", title: "제주에서 차를 운전하나요?",
    options: [
      { label: "네, 렌터카가 있어요", weights: {} },
      { label: "아니요, 버스로 다닐 거예요", weights: { bus: 2 } },
    ],
  },
  {
    id: "view", title: "일출과 노을 중 무엇이 더 좋나요?",
    options: [
      { label: "🌅 일출", view: "일출" },
      { label: "🌇 노을", view: "노을" },
      { label: "상관없어요" },
    ],
  },
  {
    id: "mood", title: "어떤 분위기에서 지내고 싶나요?",
    options: [
      { label: "조용한 시골 마을", weights: { quiet: 2 } },
      { label: "적당히 조용하고 적당히 편리한 곳", weights: { quiet: 1, convenience: 1 } },
      { label: "편리한 시내", weights: { convenience: 2 } },
    ],
  },
  {
    id: "with", title: "누구와 함께 오나요?",
    options: [
      { label: "혼자", weights: {} },
      { label: "연인이나 친구와", weights: {} },
      { label: "아이와 가족이", weights: { convenience: 2 } },
    ],
  },
  {
    id: "work", title: "제주에서 일도 하나요?",
    options: [
      { label: "네, 원격근무를 해요", weights: { work: 2 } },
      { label: "가끔 노트북을 열어요", weights: { work: 1 } },
      { label: "아니요, 푹 쉴 거예요", weights: {} },
    ],
  },
  {
    id: "beach", title: "바다가 가까워야 하나요?",
    options: [
      { label: "꼭 가까워야 해요", weights: { beach: 2 } },
      { label: "있으면 좋아요", weights: { beach: 1 } },
      { label: "상관없어요", weights: {} },
    ],
  },
  {
    id: "budget", title: "한 달 숙소 예산은 어느 정도인가요?",
    options: [
      { label: "아끼고 싶어요", weights: { afford: 2 } },
      { label: "보통이에요", weights: { afford: 1 } },
      { label: "여유 있어요", weights: {} },
    ],
  },
];

const VIEW_BONUS = 3; // 일출/노을 선호가 맞을 때 더하는 점수

// ---------- 집 유형과 한 달 가격 (기획서 4-1 ⑤, 6-1) ----------
// ⚠️ 가격은 팀 조사 전 "임시 예시 값"입니다. 단위: 만 원 / 한 달, 단기 임대 기준.
// supply: 구하기 쉬운 정도 (3 많음, 2 보통, 1 적음)
const HOUSING_TYPES = {
  oneroom: { label: "원룸·오피스텔", icon: "🏢", desc: "혼자 지내기 좋은 작은 집. 시내 쪽에 많아요.", fits: "혼자, 원격근무" },
  apt: { label: "아파트", icon: "🏬", desc: "방이 여러 개라 가족이 지내기 좋아요. 주로 시내에 있어요.", fits: "가족" },
  stone: { label: "제주 돌집·독채", icon: "🪨", desc: "돌담과 마당이 있는 제주 전통 가옥을 고친 독채. 제주다운 생활을 느낄 수 있어요.", fits: "연인·친구, 가족" },
  share: { label: "셰어하우스", icon: "🛏️", desc: "방은 따로, 부엌·거실은 함께 쓰는 집. 가격이 낮고 사람을 만나기 쉬워요.", fits: "혼자, 예산 절약" },
};

const HOUSING = {
  "old-jeju": [
    { type: "oneroom", supply: 3, price: [60, 100] },
    { type: "apt", supply: 2, price: [120, 180] },
    { type: "share", supply: 2, price: [40, 70] },
    { type: "stone", supply: 1, price: [150, 220] },
  ],
  nohyeong: [
    { type: "oneroom", supply: 3, price: [70, 120] },
    { type: "apt", supply: 3, price: [150, 250] },
    { type: "share", supply: 1, price: [45, 75] },
  ],
  aewol: [
    { type: "stone", supply: 3, price: [180, 300] },
    { type: "oneroom", supply: 2, price: [80, 130] },
    { type: "share", supply: 2, price: [50, 80] },
    { type: "apt", supply: 1, price: [140, 200] },
  ],
  hallim: [
    { type: "stone", supply: 3, price: [150, 250] },
    { type: "oneroom", supply: 2, price: [70, 110] },
    { type: "share", supply: 1, price: [45, 70] },
  ],
  hamdeok: [
    { type: "stone", supply: 2, price: [160, 260] },
    { type: "oneroom", supply: 2, price: [80, 120] },
    { type: "share", supply: 2, price: [50, 80] },
    { type: "apt", supply: 1, price: [130, 190] },
  ],
  sehwa: [
    { type: "stone", supply: 3, price: [130, 220] },
    { type: "share", supply: 2, price: [40, 65] },
    { type: "oneroom", supply: 1, price: [60, 90] },
  ],
  seongsan: [
    { type: "stone", supply: 2, price: [130, 210] },
    { type: "oneroom", supply: 2, price: [60, 100] },
    { type: "share", supply: 1, price: [40, 65] },
  ],
  seogwipo: [
    { type: "oneroom", supply: 3, price: [60, 100] },
    { type: "apt", supply: 2, price: [120, 180] },
    { type: "stone", supply: 2, price: [140, 220] },
    { type: "share", supply: 1, price: [40, 70] },
  ],
  jungmun: [
    { type: "stone", supply: 2, price: [170, 280] },
    { type: "oneroom", supply: 2, price: [80, 130] },
    { type: "apt", supply: 1, price: [150, 230] },
  ],
  daejeong: [
    { type: "stone", supply: 3, price: [110, 190] },
    { type: "oneroom", supply: 1, price: [50, 80] },
    { type: "share", supply: 1, price: [35, 60] },
  ],
};

const HOUSING_BONUS = 3; // 원하는 집 유형을 구하기 쉬울 때(supply 2 이상) 더하는 점수

// 질문 8: 원하는 집 유형
QUESTIONS.push({
  id: "housing", title: "어떤 집에서 지내고 싶나요?",
  options: [
    { label: "🏢 원룸·오피스텔", housing: "oneroom" },
    { label: "🏬 아파트", housing: "apt" },
    { label: "🪨 제주 돌집·독채", housing: "stone" },
    { label: "🛏️ 셰어하우스", housing: "share" },
    { label: "상관없어요" },
  ],
});

// ---------- 오늘의 생활 정보 (기획서 4-1 ③, 6-2) ----------
// ⚠️ 2026-09 언론 보도 기준. 제도 개편(상시 배출 시범)이 진행 중이라 공식 자료로 다시 확인해야 해요.
// day: 0 일 ~ 6 토
const TRASH_RULES = {
  checkedAt: "2026-09 보도 기준",
  time: "클린하우스 배출 시간: 오후 3시 ~ 다음 날 오전 4시",
  everyday: ["종량제봉투(가연성)", "음식물", "캔·고철", "병류", "스티로폼"],
  byDay: [
    { name: "플라스틱·투명 페트병", days: [1, 3, 5, 0] },
    { name: "종이류", days: [2, 4, 6] },
    { name: "비닐류", days: [4, 0] },
    { name: "불연성(깨진 그릇 등)", days: [2, 6] },
  ],
};

// 오일장: 날짜 끝자리로 열림 (예: 2·7일장 → 2, 7, 12, 17, 22, 27일)
// ⚠️ 자료마다 차이가 있어 공식 안내로 다시 확인해야 해요.
const MARKETS = {
  jeju:     { name: "제주시민속오일시장", digits: [2, 7] },
  seogwipo: { name: "서귀포향토오일시장", digits: [4, 9] },
  hallim:   { name: "한림민속오일시장", digits: [4, 9] },
  sehwa:    { name: "세화민속오일시장", digits: [5, 0] },
  jungmun:  { name: "중문향토오일시장", digits: [3, 8] },
  daejeong: { name: "대정오일시장", digits: [1, 6] },
  seongsan: { name: "성산오일시장", digits: [1, 6] },
  hamdeok:  { name: "함덕오일시장", digits: [1, 6] },
  pyoseon:  { name: "표선오일시장", digits: [2, 7] },
};
// 동네별로 가까운 오일장 (가까운 순)
const TOWN_MARKETS = {
  "old-jeju": ["jeju"], nohyeong: ["jeju"], aewol: ["hallim", "jeju"], hallim: ["hallim"],
  hamdeok: ["hamdeok", "jeju"], sehwa: ["sehwa"], seongsan: ["seongsan", "pyoseon"],
  seogwipo: ["seogwipo"], jungmun: ["jungmun", "seogwipo"], daejeong: ["daejeong"],
};

// ---------- 제주어 한마디 (기획서 4-2 확장 2) ----------
const JEJU_WORDS = [
  { word: "혼저옵서예", mean: "어서 오세요" },
  { word: "살암시민 살아진다", mean: "살다 보면 다 살아진다" },
  { word: "고맙수다", mean: "고맙습니다" },
  { word: "맨도롱 또똣", mean: "알맞게 따뜻한" },
  { word: "하영 먹읍서", mean: "많이 드세요" },
  { word: "놀멍 쉬멍 걸으멍", mean: "놀면서 쉬면서 걸으면서" },
  { word: "수눌음", mean: "이웃끼리 서로 일을 거들어 주는 것" },
];

// ---------- 한 달 체크리스트 (기획서 4-2 확장 1) ----------
const CHECKLISTS = {
  before: { title: "도착 전", items: ["동네 고르기 (추천 테스트)", "렌터카와 버스 중 정하기", "숙소 공과금·청소비 포함인지 확인", "바람막이·우산 챙기기", "상비약 챙기기"] },
  arrive: { title: "도착 첫 주", items: ["가까운 클린하우스 위치 찾기", "종량제봉투 사기 (동네 마트·편의점)", "가까운 약국·병원 알아두기", "교통카드 준비하기", "가까운 오일장 날짜 확인하기"] },
  leave: { title: "떠나기 전", items: ["쓰레기를 배출 요일에 맞춰 정리하기", "냉장고 비우기", "보낼 짐 택배 예약하기", "숙소 보증금·정산 확인하기"] },
};

// ---------- 가이드 목차 (기획서 4-3) ----------
// star: MVP 핵심 목차 (내용을 먼저 채움). 나머지는 제목과 짧은 소개만.
const GUIDE = [
  { id: "prepare", icon: "🧳", title: "오기 전에: 준비하기", intro: "비용, 계절, 교통수단을 정하고 짐을 싸요.", checklist: "before" },
  { id: "choose", icon: "🏘️", title: "어디서 살까: 동네 고르기", star: true, intro: "동네마다 날씨, 바람, 교통, 분위기가 달라요." },
  { id: "arrive", icon: "📍", title: "도착 첫 주: 자리 잡기", intro: "장보기, 쓰레기봉투, 버스까지 첫 주에 할 일이에요.", checklist: "arrive" },
  { id: "rules", icon: "🗑️", title: "제주 생활 규칙", star: true, intro: "요일별 쓰레기 배출, 바람과 습기, 생활 제주어." },
  { id: "daily", icon: "🧺", title: "주민처럼 살기: 일상", star: true, intro: "오일장, 일하기 좋은 곳, 병원과 안전 정보." },
  { id: "enjoy", icon: "🌼", title: "제주를 누리기", intro: "계절별로 해볼 것, 날씨별 추천 코스." },
  { id: "together", icon: "🤝", title: "함께 살기: 이웃과 연결", intro: "동네 모임 게시판과 선배들의 후기 (확장 기능)." },
  { id: "leave", icon: "📦", title: "떠나기 전에: 마무리", intro: "쓰레기 정리, 짐 보내기, 한 달 기록 남기기.", checklist: "leave" },
];

// ---------- 집에 가는 막차 (제주버스터미널 출발) ----------
// ⚠️ 201번, 202번 시간표만 본 값이에요. 더 늦은 다른 노선이 있을 수 있어요.
// last: 이 동네까지 가는 마지막 버스의 출발 시간 (202번은 늦은 버스가 고산에서 끝나서 동네마다 달라요)
const BUS_STOP = "제주버스터미널";
const BUS_ROUTES = {
  201: { first: "05:40", checked: "2024년 8월 1일" },
  202: { first: "05:35", checked: "2026년 7월 15일" },
};
const LAST_BUS = {
  hamdeok: { route: 201, last: "21:35", arrive: "22:15" },
  sehwa: { route: 201, last: "21:35", arrive: "22:46" },
  seongsan: { route: 201, last: "21:35", arrive: "23:02" },
  aewol: { route: 202, last: "21:30", arrive: "22:12" },
  hallim: { route: 202, last: "21:30", arrive: "22:30" },
  daejeong: { route: 202, last: "19:50", arrive: "21:50" },
  jungmun: { route: 202, last: "19:50", arrive: "22:23" },
  seogwipo: { route: 202, last: "19:50", arrive: "22:36" },
  // 제주시 구도심, 노형·연동은 시내버스 시간표를 아직 확인하지 않았어요.
};

// ---------- 오늘의 추천 장소 ----------
// town: 장소가 있는 동네. 추천이 없는 동네는 갈 곳 목록에서 안내 문구가 나와요.
// ⚠️ 모두 지어낸 예시예요. 제주 주민에게 추천받은 곳으로 바꿔야 해요.
const PLACES = [
  { id: "bookshop", town: "daejeong", kind: "책방", art: "house", name: "동네 책방", why: "혼자 앉아 있기 좋아요.",
    who: "10년째 사는 주민", more: "창가 자리에 앉으면 아무도 재촉하지 않아요. 비 오는 날에 자주 가요.", when: "비 오는 날 오후", walk: 5 },
  { id: "seaside", town: "daejeong", kind: "산책길", art: "sea", name: "바닷가 산책길", why: "바람이 잔잔한 아침에 걷기 좋아요.",
    who: "아침마다 걷는 주민", more: "길이 평평해서 천천히 걷기 편해요. 중간에 쉬어 갈 의자도 있어요.", when: "바람이 잔잔한 아침", walk: 8 },
  { id: "noodle", town: "daejeong", kind: "식당", art: "house", name: "국수 파는 작은 식당", why: "혼자 가도 편하게 먹을 수 있어요.",
    who: "근처에서 일하는 주민", more: "혼자 앉는 자리가 따로 있어요. 점심때가 지나면 한가해요.", when: "점심때가 지난 오후", walk: 3 },
  { id: "teahouse", town: "hamdeok", kind: "찻집", art: "house", name: "창이 넓은 찻집", why: "말없이 바다만 봐도 괜찮은 곳이에요.",
    who: "옆 골목에 사는 주민", more: "차 한 잔을 시켜 놓고 오래 앉아 있어도 눈치 주지 않아요.", when: "해가 기우는 오후", walk: 6 },
  { id: "eastwalk", town: "hamdeok", kind: "산책길", art: "sea", name: "모래밭 옆 오솔길", why: "저녁 먹고 한 바퀴 돌기 좋아요.",
    who: "강아지와 걷는 주민", more: "짧은 길이라 처음 온 날에도 부담이 없어요.", when: "저녁 먹기 전", walk: 4 },
  { id: "bakery", town: "sehwa", kind: "빵집", art: "house", name: "아침에 여는 빵집", why: "갓 구운 빵 냄새에 하루가 시작돼요.",
    who: "매주 들르는 주민", more: "작은 가게라 늦게 가면 남은 빵이 없을 때도 있어요.", when: "이른 아침", walk: 5 },
];
