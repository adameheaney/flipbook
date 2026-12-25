# Install Flipbook with an agent

Steps for an agent that was asked to install Flipbook and connect itself. A person can follow [The desktop app](desktop-app.md) instead. Back to the [README](../README.md).

Flipbook is a desktop app for designing UI. It runs on this computer only, needs no account, and runs no model of its own: you design in it over MCP.

**Flipbook is a beta.** Before you install it, tell the person so: it works, but they can expect rough edges, and things may change between versions.

## 1. Download the installer

| Computer | Installer |
| --- | --- |
| Windows | https://github.com/adameheaney/flipbook/releases/latest/download/Flipbook-Setup.exe |
| Mac with Apple silicon | https://github.com/adameheaney/flipbook/releases/latest/download/Flipbook-Mac-Apple-silicon.dmg |
| Mac with Intel | https://github.com/adameheaney/flipbook/releases/latest/download/Flipbook-Mac-Intel.dmg |
| Ubuntu, Debian and systems based on them, 64-bit Intel or AMD | https://github.com/adameheaney/flipbook/releases/latest/download/Flipbook-Linux.deb |

There is no installer for other systems. If a link answers 404, no version has been released yet: say so, and stop. Offer the other way, and wait for a yes: [running Flipbook from its code](install.md#run-it-from-the-code), in the browser. It needs Git and Node.js 22.12 or newer, stops when its terminal closes, and is connected by an address instead of the command in step 3.

## 2. Install it

- **Windows:** in PowerShell, `(Start-Process -Wait -PassThru -FilePath "<full path>\Flipbook-Setup.exe" -ArgumentList '/S').ExitCode`. It prints 0 when Flipbook is installed. Do not run it from Git Bash, which turns `/S` into a folder. It installs for this person only, asks nothing and needs no administrator. It adds Flipbook to the desktop and the Start menu. If Flipbook is there already, it closes and updates it, in the folder the person chose. If it ends with code 2, ask the person to run the installer and choose a folder.
- **Mac:** if Flipbook is there already, quit it and move `/Applications/Flipbook.app` to the Trash. Then open the disk image, copy the app with `ditto "/Volumes/Flipbook/Flipbook.app" /Applications/Flipbook.app`, and eject the image.
- **Ubuntu or Debian:** `sudo apt install ./Flipbook-Linux.deb`. It needs the person's password, so ask them to run it in a terminal. Never ask them for the password.

Flipbook is not signed yet, so the computer may stop it. Tell the person what to press, and do not turn off or work around any protection yourself. On Windows it is **More info**, then **Run anyway**. On a Mac it is **Open Anyway** in **System Settings**, under **Privacy & Security**.

## 3. Connect yourself

Add an MCP server named `flipbook` to your own settings, for all of the person's projects. It is a command, not an address. Use full paths, with the person's real folder in place of `%LOCALAPPDATA%`, and set `ELECTRON_RUN_AS_NODE` to `1` in its environment.

On Windows, first ask where Flipbook is, because the person may have chosen another folder: `(Get-ItemProperty HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\* | Where-Object DisplayName -eq 'Flipbook').InstallLocation`. The table has the usual one.

| Computer | Command | Its one argument |
| --- | --- | --- |
| Windows | `%LOCALAPPDATA%\Programs\Flipbook\Flipbook.exe` | `%LOCALAPPDATA%\Programs\Flipbook\resources\app.asar\desktop\flipbook-connector.mjs` |
| Mac | `/Applications/Flipbook.app/Contents/MacOS/Flipbook` | `/Applications/Flipbook.app/Contents/Resources/app.asar/desktop/flipbook-connector.mjs` |
| Ubuntu or Debian | `/opt/Flipbook/flipbook` | `/opt/Flipbook/resources/app.asar/desktop/flipbook-connector.mjs` |

In Claude Code: `claude mcp add --scope user flipbook -e ELECTRON_RUN_AS_NODE=1 "--" "<command>" "<argument>"`. In Codex: `codex mcp add flipbook --env ELECTRON_RUN_AS_NODE=1 "--" "<command>" "<argument>"`. Keep every quote, also around the two dashes: PowerShell can drop them without. On Windows, run it in PowerShell.

If there is a `flipbook` server already, look at it first. Replace it only if it is Flipbook's.

## 4. Open it and hand over

Open Flipbook. It asks the person a few questions the first time. Then tell them to start a new chat with you, because a chat finds its tools only when it starts, and to ask there for something to design, such as "Design a settings screen for my app in Flipbook. Give me three."
