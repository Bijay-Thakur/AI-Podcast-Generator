param([switch]$Smoke)
$ErrorActionPreference = 'Continue'
function Tool($name) {
  $found = Get-Command $name -ErrorAction SilentlyContinue
  if ($found) { Write-Output "OK $name $($found.Source)" } else { Write-Output "MISSING $name" }
}
function Probe($label, $uri) {
  try {
    $r = Invoke-WebRequest -Uri $uri -TimeoutSec 2 -UseBasicParsing
    Write-Host "OK $label HTTP $($r.StatusCode)"
    return $true
  } catch {
    Write-Host "MISSING ${label}: $($_.Exception.Message)"
    return $false
  }
}
Write-Output 'VoxGen Local doctor (no downloads or license acceptance)'
Tool python; Tool node; Tool npm.cmd; Tool ollama; Tool ffmpeg; Tool ffprobe; Tool nvidia-smi
python --version
node --version
$drive = [IO.DriveInfo]::new((Get-Location).Path.Substring(0, 3))
Write-Output "Workspace disk free bytes: $($drive.AvailableFreeSpace)"
if ($drive.AvailableFreeSpace -lt 1000000000) { Write-Output 'LOW DISK: at least 1 GB free is recommended for local artifacts' }
if (Get-Command nvidia-smi -ErrorAction SilentlyContinue) {
  nvidia-smi --query-gpu=name,memory.total,driver_version --format=csv,noheader
}
$ollama = Probe 'Ollama' 'http://127.0.0.1:11434/api/tags'
$speech = Probe 'VoiceStudio' 'http://127.0.0.1:3900/v1/models'
if ($ollama) {
  try {
    $tags = Invoke-RestMethod -Uri 'http://127.0.0.1:11434/api/tags' -TimeoutSec 2
    $tags.models | ForEach-Object { Write-Output "MODEL $($_.name) $($_.digest)" }
  } catch { Write-Output 'Ollama model listing failed' }
}
if ($speech) {
  try {
    $voices = Invoke-RestMethod -Uri 'http://127.0.0.1:3900/v1/audio/voices' -TimeoutSec 2
    Write-Output "VoiceStudio voice response received: $($voices | ConvertTo-Json -Compress -Depth 3)"
  } catch { Write-Output 'VoiceStudio voice discovery failed' }
}
if ($Smoke -and $ollama) {
  Write-Output 'Run the opt-in structured dialogue spike: python experiments/local_podcast.py'
}
Write-Output 'Setup: install Python 3.12, FFmpeg, Ollama, and a reviewed VoiceStudio release manually; pull qwen3.5:4b in Ollama and install KittenTTS Mini 0.8 in VoiceStudio after reviewing terms.'
