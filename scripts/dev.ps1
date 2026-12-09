param([string]$DataDir = "")
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$python = Join-Path $root '.venv\Scripts\python.exe'
if (-not (Test-Path $python)) { throw 'Create .venv and install backend/requirements.lock plus the backend package first. See README.' }
if (-not (Test-Path (Join-Path $root 'node_modules'))) { throw 'Run npm.cmd ci first.' }
$portableFfmpeg = Join-Path $root 'local-data\tools\ffmpeg\ffmpeg-9.1-essentials_build\bin'
if ((Test-Path (Join-Path $portableFfmpeg 'ffmpeg.exe')) -and (Test-Path (Join-Path $portableFfmpeg 'ffprobe.exe'))) {
  $env:PATH = "$portableFfmpeg;$env:PATH"
}
if ($DataDir) { $env:VOXGEN_DATA_DIR = [IO.Path]::GetFullPath($DataDir) }
$logs = Join-Path $root 'local-data\dev-logs'
New-Item -ItemType Directory -Force $logs | Out-Null
$api = $null; $worker = $null
try {
  $api = Start-Process -FilePath $python -ArgumentList '-m','uvicorn','voxgen.main:app','--host','127.0.0.1','--port','8000' -WorkingDirectory $root -WindowStyle Hidden -RedirectStandardOutput (Join-Path $logs 'api.out.log') -RedirectStandardError (Join-Path $logs 'api.err.log') -PassThru
  $worker = Start-Process -FilePath $python -ArgumentList '-m','voxgen.worker' -WorkingDirectory $root -WindowStyle Hidden -RedirectStandardOutput (Join-Path $logs 'worker.out.log') -RedirectStandardError (Join-Path $logs 'worker.err.log') -PassThru
  Write-Output "Local API PID $($api.Id); worker PID $($worker.Id). Open http://127.0.0.1:5173/local.html. Press Ctrl+C to stop."
  & npm.cmd run dev -- --host 127.0.0.1
} finally {
  if ($worker -and -not $worker.HasExited) { Stop-Process -Id $worker.Id -ErrorAction SilentlyContinue }
  if ($api -and -not $api.HasExited) { Stop-Process -Id $api.Id -ErrorAction SilentlyContinue }
}
