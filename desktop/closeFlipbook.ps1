$ErrorActionPreference = 'Stop'
$exe = $env:FLIPBOOK_EXE
function Get-Running { @(Get-CimInstance Win32_Process -Filter 'Name = ''Flipbook.exe''' | Where-Object { $_.ExecutablePath -eq $exe }) }
function Test-Connector($process) { $process.CommandLine -match 'flipbook-connector\.mjs' }
function Test-Window { @(Get-Running | Where-Object { -not (Test-Connector $_) }).Count -gt 0 }
function Stop-Each($processes) { foreach ($process in $processes) { Stop-Process -Id $process.ProcessId -Force -ErrorAction SilentlyContinue } }
Remove-Item Env:ELECTRON_RUN_AS_NODE -ErrorAction SilentlyContinue
Stop-Each (Get-Running | Where-Object { Test-Connector $_ })
if (Test-Window) { Start-Process -FilePath $exe -ArgumentList '--quit' }
for ($i = 0; $i -lt 24 -and (Test-Window); $i++) { Start-Sleep -Milliseconds 250 }
for ($i = 0; $i -lt 10 -and @(Get-Running).Count -gt 0; $i++) { Stop-Each (Get-Running); Start-Sleep -Milliseconds 300 }
exit [int](@(Get-Running).Count -gt 0)
