// 살암시민 AI 연결 설정: AI와 관련된 설정은 이 파일 한 곳에만 있어요.
// 이 파일은 누구나 볼 수 있어요. API 키는 여기에 절대 적지 않아요.
// 키는 중간 서버(endpoint)에만 두고, 화면은 그 서버에만 요청을 보내요.
window.SALAM_AI = {
  on: false,                                 // 지금은 "연결 안 함". true로 바꾸고 endpoint를 채우면 AI 추천 버튼이 나와요.
  endpoint: "",                              // 요청을 받을 중간 서버 주소 (예: https://.../recommend). 비어 있으면 연결 안 함이에요.
  model: "claude-opus-5-5",                  // 중간 서버에 알려 줄 모델 이름
  systemPrompt: "prompts/system-prompt.md",  // AI에게 매번 똑같이 보내는 고정 지시
  timeoutMs: 15000,                          // 이 시간 안에 답이 없으면 규칙 추천을 보여 줘요.
};

// 로그인과 내 기록 설정 (Supabase). 여기 있는 key는 공개해도 되는 "publishable" 키예요.
// 누가 무엇을 읽고 쓸 수 있는지는 서버의 RLS 규칙(supabase/schema.sql)이 막아요. 관리자 키는 절대 적지 않아요.
window.SALAM_CLOUD = {
  url: "https://ymolpyujcwjajtdujcek.supabase.co",
  key: "sb_publishable_LiCgK9iJHCcMLXQIR_ZUzg_rvxVIfBA",
};
