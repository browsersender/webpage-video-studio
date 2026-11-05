$ErrorActionPreference = 'Stop'
$studioRoot = $PSScriptRoot
$studioState = Join-Path $studioRoot '.local'
$studioEntry = Join-Path $studioRoot 'src\server.mjs'
New-Item -ItemType Directory -Path $studioState -Force | Out-Null
$studioPort = if ($env:PORT) { $env:PORT } else { '3720' }
try {
  $existing = Invoke-RestMethod -Uri "http://127.0.0.1:$studioPort/api/health" -TimeoutSec 5
  if ($existing.product -eq 'webpage-video-studio') { Write-Output "Already running: http://127.0.0.1:$studioPort"; exit 0 }
  throw 'The selected port belongs to another application.'
} catch {
  if ($_.Exception.Message -eq 'The selected port belongs to another application.') { throw }
}
if (Get-NetTCPConnection -LocalPort $studioPort -State Listen -ErrorAction SilentlyContinue) { throw 'The selected port is occupied but did not identify this app. Its process was left untouched.' }
$studioProcess = Start-Process -FilePath (Get-Command node.exe).Source -ArgumentList @('"' + $studioEntry + '"') -WorkingDirectory $studioRoot -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $studioState 'server.log') -RedirectStandardError (Join-Path $studioState 'server-error.log')
$studioProcess.Id | Set-Content -LiteralPath (Join-Path $studioState 'server.pid')
for ($studioAttempt = 0; $studioAttempt -lt 20; $studioAttempt++) {
  Start-Sleep -Milliseconds 500
  $studioProcess.Refresh()
  if ($studioProcess.HasExited) { throw "Studio exited before startup. Read .local\server-error.log." }
  try { $studioHealth = Invoke-RestMethod -Uri "http://127.0.0.1:$studioPort/api/health" -TimeoutSec 2 } catch { continue }
  if ($studioHealth.product -eq 'webpage-video-studio' -and $studioHealth.pid -eq $studioProcess.Id) {
    Write-Output "Running: http://127.0.0.1:$studioPort"
    exit 0
  }
}
throw 'Startup could not be verified. The recorded process and logs were preserved.'
