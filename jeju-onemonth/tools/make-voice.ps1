# 발표 슬라이드(slides-2min.html)의 대본(data-say)을 윈도우 한국어 목소리로 읽어 음성 파일을 만들어요.
# 장마다 video/voice/01.wav ~ 08.wav 를 만들어요. 새로 설치할 것은 없어요.
# 쓰는 법: PowerShell에서  .\tools\make-voice.ps1   (속도를 바꾸려면 -Rate 1 처럼, -10 ~ 10)
# 문장마다 따로 만들려면 -BySentence 를 붙여요. video/sentences/01-1.wav 처럼 "장-문장" 번호로 만들어요.
param([int]$Rate = 0, [switch]$BySentence)

$root = Split-Path -Parent $PSScriptRoot
$html = Get-Content -Raw -Encoding UTF8 (Join-Path $root "slides-2min.html")
$out = Join-Path $root ($(if ($BySentence) { "video\sentences" } else { "video\voice" }))
New-Item -ItemType Directory -Force $out | Out-Null

$pattern = 'aria-label="([^"]+)" data-sec="(\d+)" data-say="([^"]*)"'
$found = [regex]::Matches($html, $pattern)
if ($found.Count -eq 0) { throw "슬라이드에서 대본을 찾지 못했어요." }

Add-Type -AssemblyName System.Speech
$voice = New-Object System.Speech.Synthesis.SpeechSynthesizer
# 고른 목소리는 Heami예요. 없으면 윈도우 기본 목소리로 읽어요.
try { $voice.SelectVoice("Microsoft Heami Desktop") } catch { "Heami 목소리가 없어서 기본 목소리($($voice.Voice.Name))로 읽어요." }
$voice.Rate = $Rate
"목소리: " + $voice.Voice.Name

function Save-Wave($file, $text) {
  $voice.SetOutputToWaveFile($file)
  $voice.Speak($text)
  $voice.SetOutputToNull()
}

$i = 0
foreach ($m in $found) {
  $i++
  if ($BySentence) {
    # 마침표, 물음표, 느낌표 뒤에서 문장을 나눠요.
    $lines = [regex]::Split($m.Groups[3].Value.Trim(), '(?<=[.?!])\s+') | Where-Object { $_ }
    $j = 0
    foreach ($line in $lines) {
      $j++
      Save-Wave (Join-Path $out ("{0:D2}-{1}.wav" -f $i, $j)) $line
      "{0:D2}-{1}`t{2}" -f $i, $j, $line
    }
  } else {
    Save-Wave (Join-Path $out ("{0:D2}.wav" -f $i)) $m.Groups[3].Value
    "{0:D2}  {1}  (슬라이드 {2}초)" -f $i, $m.Groups[1].Value, $m.Groups[2].Value
  }
}
$voice.Dispose()

# 문장별로 만들었으면, 슬라이드의 "음성과 함께 재생"이 쓰는 웹용 파일(audio/voice/*.mp3)도 만들어요.
if ($BySentence) {
  $ff = (Get-Command ffmpeg -ErrorAction SilentlyContinue).Source
  if (-not $ff) { $ff = Get-ChildItem "$env:LOCALAPPDATA\Microsoft\WinGet\Packages\Gyan.FFmpeg*\*\bin\ffmpeg.exe" -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty FullName }
  if (-not $ff) { "ffmpeg가 없어서 웹용 mp3는 만들지 않았어요."; return }
  $web = Join-Path $root "audio\voice"
  New-Item -ItemType Directory -Force $web | Out-Null
  Get-ChildItem $web -Filter *.mp3 | Remove-Item
  foreach ($w in Get-ChildItem $out -Filter *.wav) {
    & $ff -hide_banner -loglevel error -y -i $w.FullName -ac 1 -ar 22050 -c:a libmp3lame -b:a 48k (Join-Path $web ($w.BaseName + ".mp3"))
  }
  "웹용 mp3를 audio\voice 에 만들었어요."
}
