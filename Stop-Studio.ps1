$ErrorActionPreference = 'Stop'
$studioPidPath = Join-Path $PSScriptRoot '.local\server.pid'
if (!(Test-Path -LiteralPath $studioPidPath)) { Write-Output 'No app-owned process recorded.'; exit 0 }
$studioPid = [int](Get-Content -LiteralPath $studioPidPath)
$studioEntry = Join-Path $PSScriptRoot 'src\server.mjs'
$studioProcess = Get-CimInstance Win32_Process -Filter "ProcessId=$studioPid"
if ($studioProcess -and $studioProcess.Name -eq 'node.exe' -and $studioProcess.CommandLine.Contains($studioEntry)) {
  Stop-Process -Id $studioPid
  Write-Output 'Stopped the recorded Studio process. Interrupted external attempts remain marked for reconciliation on restart.'
} elseif ($studioProcess) { throw 'The recorded process belongs to a different command. It was left untouched.' }
Remove-Item -LiteralPath $studioPidPath
