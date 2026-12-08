param([switch]$Smoke)
$ErrorActionPreference = 'Continue'
function Tool($name) {
  $found = Get-Command $name -ErrorAction SilentlyContinue
  if (-not $found -and $name -in @('ffmpeg', 'ffprobe')) {
    $root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
    $portable = Join-Path $root "local-data\tools\ffmpeg\ffmpeg-9.1-essentials_build\bin\$name.exe"
    if (Test-Path -LiteralPath $portable) {
      Write-Output "OK $name $portable (portable development copy)"
      return
    }
  }
  if (-not $found -and $name -eq 'ollama') {
    $defaultOllama = Join-Path $env:LOCALAPPDATA 'Programs\Ollama\ollama.exe'
    if (Test-Path -LiteralPath $defaultOllama) {
      Write-Output "OK ollama $defaultOllama (open a new terminal to refresh PATH)"
      return
    }
  }
  if ($found) { Write-Output "OK $name $($found.Source)" } else { Write-Output "MISSING $name" }
}
function Probe($label, $uri) {
  try {
    $r = Invoke-WebRequest -Uri $uri -TimeoutSec 8 -UseBasicParsing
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
    $tags = Invoke-RestMethod -Uri 'http://127.0.0.1:11434/api/tags' -TimeoutSec 8
    $tags.models | ForEach-Object { Write-Output "MODEL $($_.name) $($_.digest)" }
  } catch { Write-Output 'Ollama model listing failed' }
}
if ($speech) {
  try {
    $voices = Invoke-RestMethod -Uri 'http://127.0.0.1:3900/v1/audio/voices' -TimeoutSec 8
    $engine = $voices.engines | Where-Object id -eq 'kittentts' | Select-Object -First 1
    Write-Output "VoiceStudio KittenTTS available: $($engine.available); preset voices: $($engine.preset_voices -join ', ')"
  } catch { Write-Output 'VoiceStudio voice discovery failed' }
}
if ($Smoke -and $ollama) {
  Write-Output 'Run the opt-in structured dialogue spike: python experiments/local_podcast.py'
}
Write-Output 'For missing tools and model/license gates, see README.md. Doctor never installs software or accepts terms.'
