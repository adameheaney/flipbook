param([string]$Setup)
$ErrorActionPreference = 'Stop'
$desktop = Join-Path ([Environment]::GetFolderPath('Desktop')) 'Flipbook.lnk'
$start = Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs\Flipbook.lnk'
$usual = Join-Path $env:LOCALAPPDATA 'Programs\Flipbook'
$other = Join-Path $env:LOCALAPPDATA 'Other apps\Flipbook'
$shared = Join-Path $env:LOCALAPPDATA 'Shared apps'
$taken = Join-Path $env:LOCALAPPDATA 'Taken\Flipbook'
function Install-Flipbook([string[]]$Options = @()) { (Start-Process -Wait -PassThru -FilePath $Setup -ArgumentList (@('/S') + $Options)).ExitCode }
function Get-Listed { Get-ItemProperty HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\* | Where-Object DisplayName -eq 'Flipbook' }
function Assert-That($Is, $What) { if (-not $Is) { throw "Not so: $What" }; "OK: $What" }

Assert-That ((Get-Listed).InstallLocation -eq $usual) 'an agent finds the usual folder'
Assert-That ((Test-Path $desktop) -and (Test-Path $start)) 'both shortcuts are there by default'
Remove-Item $desktop
Assert-That ((Install-Flipbook) -eq 0) 'an update installs'
Assert-That (-not (Test-Path $desktop) -and (Test-Path $start)) 'an update keeps the shortcuts as they were'
Assert-That ((Install-Flipbook "/D=$other") -eq 0) 'it moves to another folder'
Assert-That ((Test-Path "$other\Flipbook.exe") -and -not (Test-Path $usual)) 'the old folder is gone'
Assert-That ((Get-Listed).InstallLocation -eq $other) 'an agent finds the new folder'
Assert-That ((New-Object -ComObject WScript.Shell).CreateShortcut($start).TargetPath -eq "$other\Flipbook.exe") 'the shortcut opens the new one'
Assert-That ((Install-Flipbook) -eq 0 -and (Test-Path "$other\Flipbook.exe")) 'the next update stays there'
Remove-Item "$other\Flipbook.exe"
Assert-That ((Install-Flipbook) -eq 0 -and (Test-Path "$other\Flipbook.exe")) 'it repairs a damaged one'
Assert-That ((Install-Flipbook '/allusers') -eq 2) 'installing for everyone is refused'
New-Item -ItemType Directory $taken | Out-Null
'mine' | Out-File "$taken\notes.txt"
Assert-That ((Install-Flipbook "/D=$taken") -eq 2) 'a folder with other files is refused'
Assert-That ((Test-Path "$taken\notes.txt") -and (Test-Path "$other\Flipbook.exe")) 'nothing was removed'
Assert-That ((Install-Flipbook "/D=$shared\in\..") -eq 0) 'it installs in a shared folder'
Assert-That ((Get-Listed).InstallLocation -eq "$shared\Flipbook") 'it makes a folder of its own there'
$agent = Join-Path $env:RUNNER_TEMP 'agent'
$asked = Join-Path $agent 'asked.txt'
New-Item -ItemType Directory $agent | Out-Null
'@echo %*>>"%~dp0asked.txt"' | Out-File "$agent\claude.cmd" -Encoding ascii
$env:Path = "$agent;$env:Path"
$env:CLAUDE_CONFIG_DIR = $agent
@{ mcpServers = @{ flipbook = @{ command = "$shared\Flipbook\Flipbook.exe"; args = @("$shared\Flipbook\resources\app.asar\desktop\flipbook-connector.mjs"); env = @{ ELECTRON_RUN_AS_NODE = '1' } } } } | ConvertTo-Json -Depth 5 | Out-File "$agent\.claude.json" -Encoding ascii
Assert-That ((Install-Flipbook) -eq 0 -and -not (Test-Path $asked)) 'an update leaves agents connected'
Start-Process -Wait -FilePath "$shared\Flipbook\Uninstall Flipbook.exe" -ArgumentList '/S', '/currentuser'
for ($i = 0; $i -lt 60 -and (Test-Path "$shared\Flipbook"); $i++) { Start-Sleep -Milliseconds 500 }
Assert-That (-not (Test-Path $other) -and -not (Test-Path "$shared\Flipbook") -and -not (Test-Path $start) -and -not (Get-Listed)) 'removing it leaves nothing'
Assert-That ((Get-Content $asked) -eq 'mcp remove --scope user flipbook') 'removing it disconnects the agent'
