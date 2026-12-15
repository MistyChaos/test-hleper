param([string]$InFile, [string]$OutDir)
$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Speech
$s = New-Object System.Speech.Synthesis.SpeechSynthesizer
$s.SelectVoice("Microsoft Zira Desktop")
$s.Rate = 0
$lines = Get-Content -LiteralPath $InFile -Encoding UTF8
$n = 0; $skip = 0
foreach ($line in $lines) {
  if ([string]::IsNullOrWhiteSpace($line)) { continue }
  $p = $line -split "`t"
  if ($p.Length -lt 3) { continue }
  $id = $p[0].Trim(); $list = $p[1].Trim(); $word = $p[2].Trim()
  $dir = Join-Path $OutDir $list
  if (-not (Test-Path -LiteralPath $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
  $out = Join-Path $dir ($id + ".wav")
  if ((Test-Path -LiteralPath $out) -and ((Get-Item -LiteralPath $out).Length -gt 2000)) { $skip++; continue }
  $s.SetOutputToWaveFile($out)
  $s.Speak($word)
  $s.SetOutputToNull()
  $n++
}
Write-Output ("generated=" + $n + " skipped=" + $skip)
