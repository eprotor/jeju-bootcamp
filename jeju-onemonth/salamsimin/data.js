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
