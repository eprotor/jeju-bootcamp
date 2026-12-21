// 배포(vercel-build)가 발표 음성 파일을 public 폴더에 복사하는지 확인해요.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("배포 폴더에 발표 음성(mp3)과 슬라이드가 들어가요", () => {
  execFileSync(process.execPath, [path.join(ROOT, "tools", "vercel-build.mjs")], { cwd: ROOT });
  try {
    assert.ok(existsSync(path.join(ROOT, "public", "slides-2min.html")), "슬라이드가 없어요");
    assert.ok(existsSync(path.join(ROOT, "public", "audio", "voice", "01-1.mp3")), "발표 음성이 없어요");
    assert.ok(existsSync(path.join(ROOT, "public", "media", "salamsimin-talk.mp4")), "발표 영상이 없어요");
    assert.ok(!existsSync(path.join(ROOT, "public", "video")), "녹음 원본(wav)은 올리지 않아요");
  } finally {
    rmSync(path.join(ROOT, "public"), { recursive: true, force: true }); // 시험이 만든 배포 폴더는 지워요
  }
});
