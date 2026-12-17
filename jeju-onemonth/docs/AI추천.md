# AI 추천 자리

[추천 결과 화면](https://eprotor.github.io/jeju-bootcamp/jeju-onemonth/#/want/1)에 AI 추천을 받을 자리를 만들었어요. 만든 날은 2026년 12월 17일(4일차)이에요.

**지금 상태: 연결 안 함.** AI와 연결하지 않았고, 화면에는 [규칙 추천](추천규칙.md) 결과가 나와요. 아래 형식은 가짜 AI 서버로만 시험했어요. 실제 AI의 답은 아직 받아 보지 않았어요.

## 어떤 파일이 무슨 일을 하나요

```mermaid
flowchart LR
  U[사용자<br>질문 4개에 답해요] --> I[index.html<br>결과 화면]
  D[(data.json<br>오름 24곳)] --> I
  C[config.js<br>AI 연결 설정<br>지금은 연결 안 함] --> I
  I --> R{AI와<br>연결했나요?}
  R -- 아니요 --> K[규칙 추천<br>docs/추천규칙.md]
  R -- 네, 버튼을 누르면 --> Q[요청 만들기<br>취향 + 동네 + 오름]
  P[prompts/system-prompt.md<br>고정 지시] --> Q
  Q --> S[중간 서버<br>API 키는 여기에만<br>아직 없음]
  S --> A[AI]
  A --> V{답이 형식에<br>맞나요?}
  V -- 네 --> O[AI 추천 카드 3곳<br>까닭 + 다녀오는 방법]
  V -- 아니요, 늦음, 오류 --> K
```

| 파일 | 역할 |
| --- | --- |
| [config.js](../config.js) | AI 연결 설정을 모은 곳. 켜고 끄기, 중간 서버 주소, 모델 이름, 기다리는 시간 |
| [prompts/system-prompt.md](../prompts/system-prompt.md) | AI에게 매번 똑같이 보내는 고정 지시. 역할, 고르는 방법, 말투, 답의 형식 |
| [index.html](../index.html) | 요청을 만들고(`aiRequest`), 보내고(`aiAsk`), 답을 검사하고(`aiRead`), 화면에 보여 줘요(`aiBox`, `pickResult`) |
| [data.json](../data.json) | 오름 24곳의 자료. AI에게 보내는 오름 목록과 카드의 걷는 시간, 요금이 여기서 나와요 |
| [docs/추천규칙.md](추천규칙.md) | AI가 없을 때 쓰는 점수 규칙 |
| 중간 서버 | **아직 없어요.** API 키를 갖고 AI에게 대신 물어보는 곳이에요 |

## 연결 설정 (config.js)

| 이름 | 지금 값 | 뜻 |
| --- | --- | --- |
| `on` | `false` | AI 추천을 켤지. 지금은 "연결 안 함" |
| `endpoint` | 비어 있음 | 요청을 받을 중간 서버 주소. 비어 있으면 `on`이 `true`여도 연결하지 않아요 |
| `model` | `claude-opus-5-5` | 중간 서버에 알려 줄 모델 이름 |
| `systemPrompt` | `prompts/system-prompt.md` | 고정 지시 파일 |
| `timeoutMs` | `15000` | 15초 안에 답이 없으면 규칙 추천을 보여 줘요 |

**API 키는 config.js에 적지 않아요.** 이 저장소와 웹사이트는 누구나 볼 수 있어서, 키를 적으면 다른 사람이 쓸 수 있어요. 키는 중간 서버에만 둬요.

## AI에게 보내는 요청

중간 서버에 `POST`로 JSON을 보내요.

```json
{
  "model": "claude-opus-5-5",
  "system": "prompts/system-prompt.md의 내용",
  "request": {
    "version": 1,
    "taste": {
      "who": "가족",
      "walk": "30분까지", "walkMaxMinutes": 30,
      "time": "1시간쯤", "timeMaxMinutes": 60,
      "moods": ["바다 전망"]
    },
    "town": {
      "name": "함덕", "area": "east",
      "lastBus": { "route": 201, "time": "21:35", "from": "제주버스터미널" }
    },
    "oreums": [
      {
        "id": "yongnuni-oreum", "name": "용눈이오름", "region": "제주시 구좌읍", "area": "east",
        "level": "쉬움", "with": ["혼자", "커플", "가족", "친구"],
        "moods": ["일출", "억새", "바다 전망", "분화구"],
        "walkLabel": "정상까지 15~20분", "walkMinutes": 20, "roundTripMinutes": 40,
        "rainOk": false,
        "intro": "한 줄 소개", "good": "좋은 점", "but": "아쉬운 점",
        "unsure": ["걷는 시간", "분위기", "아쉬운 점"]
      }
    ],
    "ruleBased": ["sarabong", "dodubong", "yongnuni-oreum"]
  }
}
```

| 묶음 | 내용 |
| --- | --- |
| `taste` 취향 입력 | 질문 4개의 답. "오래 걸어도 좋아요"와 "반나절 넘게"는 분 값이 `null`이에요 |
| `town` 동네 데이터 | 내 동네의 이름, 지역, 집에 가는 막차. 동네를 안 정했으면 `null`, 막차를 모르면 `lastBus`가 `null` |
| `oreums` 오름 데이터 | 오름 24곳 모두. `roundTripMinutes`는 다녀오는 시간, `unsure`는 "확인 필요"가 붙은 값 |
| `ruleBased` | 규칙으로 먼저 고른 3곳. AI가 참고만 해요 |

위 숫자와 이름은 형식을 보여 주는 예시예요. 이름, 연락처, 위치 같은 개인정보는 보내지 않아요.

## AI에게 받는 답

중간 서버는 AI의 답에서 아래 JSON만 꺼내 돌려줘요.

```json
{
  "picks": [
    { "id": "yongnuni-oreum", "reason": "추천 이유 한 문장", "course": "코스 설명 두세 문장" },
    { "id": "sarabong", "reason": "…", "course": "…" },
    { "id": "dodubong", "reason": "…", "course": "…" }
  ]
}
```

| 이름 | 뜻 | 화면에서 |
| --- | --- | --- |
| `picks` | 추천 3곳 | 카드 3장 |
| `id` | 보낸 오름 목록에 있는 `id` | 카드의 이름, 걷는 시간, 요금은 data.json에서 가져와요 |
| `reason` | 추천 이유 | "AI가 추천한 까닭" |
| `course` | 코스 설명 | "이렇게 다녀와요" |

## 규칙 추천을 대신 보여 주는 때

| 상황 | 화면 |
| --- | --- |
| 연결 안 함 (`on`이 `false`이거나 `endpoint`가 비어 있음) | 규칙 추천 + "아직 AI와 연결하지 않았어요" |
| config.js를 못 읽음 | 규칙 추천 + "아직 AI와 연결하지 않았어요" |
| 서버가 없거나 오류를 돌려줌 | 규칙 추천 + "AI가 답하지 못했어요" |
| 정한 시간 안에 답이 없음 | 규칙 추천 + "AI가 답하지 못했어요" |
| 3곳이 아님, 같은 곳이 두 번, 목록에 없는 오름 | 규칙 추천 + "AI가 답하지 못했어요" |
| 이유나 설명이 없거나 너무 김 (이유 160자, 설명 400자 넘음) | 규칙 추천 + "AI가 답하지 못했어요" |

AI에게 묻기 전에도 규칙 추천이 먼저 보여요. AI는 사용자가 "AI에게도 물어볼래요"를 눌렀을 때만 불러요.

## 지키는 것

- **AI가 쓴 글이라고 밝혀요.** 틀릴 수 있다는 말도 함께 적어요.
- **사실은 우리 자료에서 가져와요.** 걷는 시간, 요금, "확인 필요"는 AI가 아니라 data.json의 값이에요. 고른 답과 맞지 않는 점도 규칙으로 따로 계산해 카드에 적어요.
- **AI의 글은 글자 그대로만 보여 줘요.** 답에 코드가 섞여 있어도 실행되지 않아요.
- **무엇을 보내는지 버튼 위에 적어요.**

## 연결하려면 남은 일

1. 중간 서버를 만들어요. 위 요청을 받아 AI에게 묻고, 위 답의 JSON을 돌려줘야 해요. API 키는 서버에만 둬요.
2. 서버가 아무 요청이나 받지 않게 해요. 고정 지시는 서버가 직접 갖고 있고, 살암시민 주소에서 온 요청만 받고, 횟수를 제한하는 것이 안전해요.
3. config.js의 `endpoint`에 서버 주소를 넣고 `on`을 `true`로 바꿔요.
4. 실제 AI의 답으로 다섯 가지 취향을 다시 시험해요. 지어낸 버스 시간이나 말투가 어긋난 답이 없는지 봐요.
