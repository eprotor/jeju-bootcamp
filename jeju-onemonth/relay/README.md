# 살암시민 중간 서버 (relay)

살암시민 화면(GitHub Pages)과 Claude 사이에서 말을 전해 주는 작은 서버예요.

- 화면은 `{request}`만 보내요. 서버가 고정 지시(`prompts/system-prompt.md`)와 모델(`claude-opus-5-5`)을 붙여 Claude에게 묻고, 답의 JSON만 돌려줘요.
- **API 키는 이 서버의 환경 변수 `ANTHROPIC_API_KEY`에만 둬요.** 화면, `config.js`, 저장소, 채팅에는 두지 않아요.
- `https://eprotor.github.io`에서 온 요청만 받아요. 한 사람은 10분에 20번, 서버 전체는 하루 300번까지 받아요(`SALAM_PER_IP`, `SALAM_PER_DAY`로 바꿀 수 있어요).
- Claude가 안전 문제로 답을 거절하면 API가 알맞은 모델로 한 번 더 답해요(`fallbacks: "default"`).
- 답을 못 받으면 오류만 돌려줘요. 그러면 화면이 규칙 대화로 이어서 답해요.

## 내 컴퓨터에서 써 보기

1. `relay/.env.example`을 `relay/.env`로 복사하고 `ANTHROPIC_API_KEY=` 뒤에 키를 넣어요. `.env`는 GitHub에 올라가지 않아요.
2. `cd relay` → `npm install` → `npm run local`
3. 화면의 `config.js`에서 `endpoint`를 `http://127.0.0.1:8787/api/salam`, `on`을 `true`로 바꿔 시험해요. (시험이 끝나면 되돌려요.)

## 인터넷에 올리기 (Vercel)

- `relay` 폴더를 Vercel 프로젝트 `salamsimin-relay`로 올렸어요. 주소는 `https://salamsimin-relay.vercel.app/api/salam`이에요.
- 키는 Vercel 대시보드의 Environment Variables에 `ANTHROPIC_API_KEY`로 직접 넣어요.
- 비용이 걱정되면 Anthropic 콘솔에서 월 사용 한도도 함께 정해 두세요. 서버의 횟수 제한은 서버가 켜져 있는 동안만 세는 간단한 장치예요.
