# 발표 슬라이드(slides-2min.html)의 대본(data-say)을 윈도우 한국어 목소리로 읽어 음성 파일을 만들어요.
# 장마다 video/voice/01.wav ~ 08.wav 를 만들어요. 새로 설치할 것은 없어요.
# 쓰는 법: PowerShell에서  .\tools\make-voice.ps1   (속도를 바꾸려면 -Rate 1 처럼, -10 ~ 10)
param([int]$Rate = 0)

$root = Split-Path -Parent $PSScriptRoot
$html = Get-Content -Raw -Encoding UTF8 (Join-Path $root "slides-2min.html")
$out = Join-Path $root "video\voice"
New-Item -ItemType Directory -Force $out | Out-Null

$pattern = 'aria-label="([^"]+)" data-sec="(\d+)" data-say="([^"]*)"'
$found = [regex]::Matches($html, $pattern)
if ($found.Count -eq 0) { throw "슬라이드에서 대본을 찾지 못했어요." }

Add-Type -AssemblyName System.Speech
$voice = New-Object System.Speech.Synthesis.SpeechSynthesizer
$voice.SelectVoice("Microsoft Heami Desktop")
$voice.Rate = $Rate

$i = 0
foreach ($m in $found) {
  $i++
  $file = Join-Path $out ("{0:D2}.wav" -f $i)
  $voice.SetOutputToWaveFile($file)
  $voice.Speak($m.Groups[3].Value)
  $voice.SetOutputToNull()
  "{0:D2}  {1}  (슬라이드 {2}초)" -f $i, $m.Groups[1].Value, $m.Groups[2].Value
}
$voice.Dispose()
