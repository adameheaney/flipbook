$exe = $env:FLIPBOOK_EXE
function Get-Running { @(Get-CimInstance Win32_Process -Filter 'Name = ''Flipbook.exe''' | Where-Object { $_.ExecutablePath -eq $exe }) }
function Test-Window { @(Get-Running | Where-Object { $_.CommandLine -notmatch 'flipbook-connector\.mjs' }).Count -gt 0 }
Remove-Item Env:ELECTRON_RUN_AS_NODE -ErrorAction SilentlyContinue
if (Test-Window) { Start-Process -FilePath $exe -ArgumentList '--quit' }
for ($i = 0; $i -lt 24 -and (Test-Window); $i++) { Start-Sleep -Milliseconds 250 }
for ($i = 0; $i -lt 10 -and @(Get-Running).Count -gt 0; $i++) { Get-Running | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }; Start-Sleep -Milliseconds 300 }
exit [int](@(Get-Running).Count -gt 0)
