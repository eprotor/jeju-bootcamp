/**
 * 살암시민 설문 응답을 이 구글 시트에 한 줄씩 저장합니다.
 * 구글 시트 > 확장 프로그램 > Apps Script 에 붙여 넣고 "웹 앱"으로 배포하세요.
 *
 * @OnlyCurrentDoc  (이 시트 하나에만 접근 권한을 받습니다)
 */
const SHEET_NAME = "응답";
const HEADERS = [
  "제출 시각", "응답 ID",
  "1. 한 달 살기 경험", "2. 동행", "3. 어려운 점", "4. 고르는 기준", "5. 정보 찾는 곳", "6. 배출 요일 인지", "7. 숙소 예산",
  "8-1. 동네 추천 테스트", "8-2. 동네 비교", "8-3. 집 유형·가격대", "8-4. 오늘의 생활 정보", "8-5. 생활 지도", "8-6. 이웃 모임",
  "9. 추천을 믿을 조건", "10. 필요한 도움",
];

function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    const raw = (e && e.postData && e.postData.contents) || "";
    if (!raw || raw.length > 10000) return reply({ ok: false, error: "bad request" });
    const data = JSON.parse(raw);
    const a = data.answers;
    if (!/^[\w-]{8,64}$/.test(String(data.id)) || !a || typeof a !== "object" || !a[1]) return reply({ ok: false, error: "bad request" });

    lock.waitLock(20000); // 여러 명이 동시에 제출해도 줄이 섞이지 않게
    const sheet = getSheet();
    // 인터넷이 끊겨 같은 응답을 다시 보낸 경우에는 한 번만 저장
    const last = sheet.getLastRow();
    const ids = last > 1 ? sheet.getRange(2, 2, last - 1, 1).getValues() : [];
    if (ids.some((r) => r[0] === data.id)) return reply({ ok: true });

    const rates = Array.isArray(a[8]) ? a[8] : [];
    const row = [new Date(), data.id, ...[1, 2, 3, 4, 5, 6, 7].map((n) => cell(a[n]))];
    for (let i = 0; i < 6; i++) row.push([1, 2, 3, 4, 5].includes(rates[i]) ? rates[i] : "");
    row.push(cell(a[9]), cell(a[10]));
    sheet.appendRow(row);
    return reply({ ok: true });
  } catch (err) {
    console.error(err);
    return reply({ ok: false, error: "server error" });
  } finally {
    lock.releaseLock();
  }
}

// 배포 주소를 브라우저로 열었을 때 잘 켜졌는지 확인하는 용도 (응답 내용은 보여 주지 않음)
function doGet() {
  return reply({ ok: true, service: "salamsimin-survey" });
}

function getSheet() {
  const book = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = book.getSheetByName(SHEET_NAME) || book.insertSheet(SHEET_NAME);
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(HEADERS);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function cell(value) {
  const text = (Array.isArray(value) ? value.join(" | ") : value == null ? "" : String(value)).slice(0, 2000);
  return /^[=+\-@]/.test(text) ? "'" + text : text; // 답변이 수식으로 실행되지 않게
}

function reply(body) {
  return ContentService.createTextOutput(JSON.stringify(body)).setMimeType(ContentService.MimeType.JSON);
}
