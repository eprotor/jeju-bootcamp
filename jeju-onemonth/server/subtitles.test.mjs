// 발표 자막(subtitles.js)이 넷플릭스 한국어 자막 규정을 지키는지 확인해요.
// 규정: 한 줄 16자(띄어쓰기·문장부호·영문·숫자는 0.5자), 최대 두 줄, 줄 끝에 마침표·쉼표 없음,
// 읽기 속도 초당 12자 이하, 한 자막 5/6초~7초, 자막 사이 2프레임(30fps) 또는 0.5초 이상.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const html = readFileSync(path.join(ROOT, "slides-2min.html"), "utf8");
const win = {};
vm.runInNewContext(readFileSync(path.join(ROOT, "subtitles.js"), "utf8"), { window: win });
const durs = [...html.matchAll(/data-durs="([^"]+)"/g)].map((m) => m[1].split(",").map(Number));
const says = [...html.matchAll(/data-say="([^"]+)"/g)].map((m) => m[1].trim().split(/(?<=[.?!])\s+/));
const width = (s) => [...s].reduce((t, c) => t + (/[가-힣]/.test(c) ? 1 : 0.5), 0);
const FRAME = 1 / 30;

test("대본의 문장마다 자막이 있어요", () => {
  const want = says.flatMap((l, i) => l.map((_, j) => `${String(i + 1).padStart(2, "0")}-${j + 1}`));
  assert.deepEqual(Object.keys(win.SUBS).sort(), want.sort());
});

test("한 줄 16자 이하, 최대 두 줄, 줄 끝에 마침표·쉼표가 없어요", () => {
  for (const [id, cues] of Object.entries(win.SUBS)) for (const c of cues) {
    assert.ok(c.l.length >= 1 && c.l.length <= 2, `${id} 줄 수`);
    for (const line of c.l) {
      assert.ok(width(line) <= 16, `${id} "${line}" ${width(line)}자`);
      assert.ok(!/[.,]$/.test(line), `${id} "${line}" 줄 끝 문장부호`);
      assert.ok(!/\.\.\./.test(line), `${id} 말줄임은 … 한 글자로`);
    }
  }
});

test("시간: 5/6초~7초, 초당 12자 이하, 자막 사이 2프레임 또는 0.5초 이상", () => {
  const cues = win.buildCues(durs);
  assert.ok(cues.length >= 27);
  cues.forEach((c, k) => {
    const len = c.end - c.start;
    assert.ok(len >= 5 / 6 - 1e-9 && len <= 7, `${c.id} 길이 ${len.toFixed(2)}초`);
    const cps = c.l.reduce((t, l) => t + width(l), 0) / len;
    assert.ok(cps <= 12, `${c.id} 초당 ${cps.toFixed(1)}자`);
    const next = cues[k + 1];
    if (next) {
      const gap = next.start - c.end;
      assert.ok(Math.abs(gap - 2 * FRAME) < 1e-6 || gap >= 0.5 - 1e-9, `${c.id} 다음 자막까지 ${gap.toFixed(3)}초`);
    }
  });
});
