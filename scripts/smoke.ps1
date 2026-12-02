$ErrorActionPreference = 'Stop'
try {
  $live = Invoke-RestMethod 'http://127.0.0.1:8000/api/v1/health/live' -TimeoutSec 3
  $ready = Invoke-RestMethod 'http://127.0.0.1:8000/api/v1/health/ready' -TimeoutSec 8
  Write-Output "API: $($live.status); readiness: $($ready.status); Ollama: $($ready.ollama); speech: $($ready.speech); FFmpeg: $($ready.ffmpeg); model: $($ready.model_ready)"
  if ($live.status -ne 'ok' -or $ready.status -ne 'ready') { exit 1 }
} catch {
  Write-Error "Local API smoke failed: $($_.Exception.Message)"
  exit 1
}
