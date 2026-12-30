# The desktop app

Flipbook as an app of its own, in Electron, for Windows, Mac and Linux. **It is a beta:** expect rough edges, and changes between versions. Only the Windows app has been used by a person; the others were only started by an automatic check. It shows the same screens as the browser version and runs the same server, but opens no network port. It says when a newer version is out and downloads it when you ask, but you run the installer ([Updates](#updates)). Back to the [README](../README.md).

## Get it

Download the installer for your computer from the [README](../README.md#get-flipbook) and open it. [The installers](#the-installers) says what each one does.

### Build it yourself

You need Node.js 22.12 or newer.

```
npm install                      # in the Flipbook folder
npm run build
cd desktop && npm install
npm run pack                     # writes the app to a folder in desktop/dist/, such as Flipbook-win32-x64/
```

`npm start` in `desktop/` runs it from the checkout instead. To update a copy you built, pull, then run `npm run build` and `npm run pack` again with the app closed.

### Try a change

```
npm run desktop                  # in the Flipbook folder, after npm install there and in desktop/
```

It builds Flipbook and opens the app from the checkout, and ends when you close the window. It uses a config folder and a sample workspace of its own, in `desktop/dist/dev/`, so it can be open beside the installed app and never touches your work. Delete that folder, with the app closed, to start fresh. `FLIPBOOK_CONFIG_DIR` and `FLIPBOOK_WORKSPACE` choose other folders. Run it again after a change: it closes the copy it opened before, then builds and opens.

What follows `--` goes to the app: `npm run desktop -- --from-agent` opens the window without taking the keyboard, and `--remote-debugging-port=9333` opens a port on this computer through which a script can look at the window, until the app closes. `npm run desktop -- --quit` only closes the copy it opened. Do not press **Connect** in it, unless you want your agents to use this copy: it replaces their entry for the installed app.

## The installers

`npm run installer` in `desktop/` does what `npm run pack` does, then makes an installer for the computer it runs on, in `desktop/dist/`. It takes a few minutes. The version comes from `package.json` in the Flipbook folder.

| Made on | Installer |
| --- | --- |
| Windows | `Flipbook-Setup.exe` |
| A Mac with Apple silicon | `Flipbook-Mac-Apple-silicon.dmg` |
| A Mac with Intel | `Flipbook-Mac-Intel.dmg` |
| Linux, 64-bit Intel or AMD | `Flipbook-Linux.deb`, for Ubuntu, Debian and systems based on them |

GitHub makes all four (`.github/workflows/installers.yml`): when a pull request changes `desktop/` or that file, when someone starts it by hand, and for a tag such as `v0.1.0`. Each one is installed there, opened by an agent's connector and asked for a picture of a design (`desktop/trial/installed.mjs`). For a tag it also records which commit they were built from, as a GitHub attestation, and puts them in a draft release, titled as a beta, with what changed and how to install it ([Versions and releases](releases.md)), which nobody else sees until someone publishes it. A tag that is moved replaces its draft; a published release is never replaced. Do not mark a release as a pre-release on GitHub: the download links skip those.

### Windows

- **It asks three things, all answered already**: the folder (`%LOCALAPPDATA%\Programs\Flipbook`), a shortcut on the desktop and one in the Start menu. **Install** goes on, and at the end **Open Flipbook** is on. It installs for you alone, needs no administrator rights, and adds Flipbook to Windows' list of installed apps. If another copy of Flipbook is already open, that one comes forward instead.
- **Flipbook gets a folder of its own.** The installer adds `\Flipbook` to a folder with another name, and refuses one that holds other files, because updating or removing Flipbook removes its folder with everything in it. Do not keep your own files there.
- **To update, run a newer installer.** It keeps the folder and the shortcuts you have, so your agents stay connected. Choosing another folder moves Flipbook there. Then press **Connect** again for each agent, because agents remember the old one.
- **Without questions:** `/S` installs with the same answers, or keeps yours in an update. `/D=C:\Apps\Flipbook`, last and without quotes, sets the folder; `\Flipbook` is added here too when it is missing. It ends with code 2 when it cannot use that folder, and with `/allusers`, which is refused.
- **It closes Flipbook first.** It ends the connectors that open agent chats started, because they run from the same `Flipbook.exe`, then closes the app as closing its window does, and by force only if it is still open after several seconds. In those chats, reconnect Flipbook or start a new chat. A copy of Flipbook in another folder is left alone.
- **Uninstalling keeps your work.** Your workspaces and the config folder (`~/.flipbook`) stay.
- **Uninstalling disconnects your agents.** It runs each connected agent's own remove command, as **Disconnect** does, and removes only entries that start the copy being uninstalled. When one cannot be removed, it says so and goes on. An update, or a move to another folder, leaves the entries alone.
- **It is not signed yet**, so Windows may say it protected your PC. **More info**, then **Run anyway**, goes on.

### Mac

- Open the `.dmg` and drag Flipbook into **Applications**. Opened from anywhere it only runs for now (the disk image, or the temporary place macOS starts a downloaded app from), it asks to move there, so your agents always find it in the same place.
- **Apple has not checked it.** It has no Apple developer signature, so macOS stops it the first time. Open **System Settings**, then **Privacy & Security**, and press **Open Anyway**.
- **To update,** quit Flipbook, then drag the newer one over it and choose **Replace**. **To uninstall,** move it to the Trash.

### Linux

- `sudo apt install ./Flipbook-Linux.deb` installs it in `/opt/Flipbook`, or open the file with your software installer. A newer one installs over it. `sudo apt remove flipbook` removes it.
- Quit Flipbook before you update it.

On both, updating and uninstalling keep your workspaces and `~/.flipbook`. Neither has an uninstaller that can disconnect your agents, so press **Disconnect** for each one before you remove Flipbook.

## Updates

The installed app looks for a newer version when it opens, once setup is done, and about every six hours while it stays open. When there is one for this computer, **Update to** with its version appears at the right of the title bar. It opens what is new in that version, with **Download**. When the download is done and checked, **Open the installer** opens it. The sections above say what happens next. Flipbook never downloads or installs anything until you press the button.

- **Only signed versions count.** The app reads `release.json` on the repository's `signed` branch, in the folder named after its own two keys, and believes it only when one of Flipbook's two keys signed it (`desktop/keys.js`). It holds the version, what is new, and the size and SHA-256 fingerprint of each installer. A file with another fingerprint is deleted, and the fingerprint is checked again just before the installer opens. So someone who gets into the repository can hold back an update, but cannot make the app offer another file ([Signing](releases.md#signing)).
- **Older files are refused.** Each signed file has a number that only goes up. The app keeps the last one it took as `signed-release.json` in Electron's folder for the app's own data, checks it again when it opens, and never goes back.
- **Where the installer goes:** a folder of the app's own, emptied when Flipbook starts. On Linux it goes to your Downloads, because some software installers cannot read an app's own folder. Your system may not show its usual warning for it, because Flipbook downloaded it and not a browser.
- **What it sends:** a plain request to `raw.githubusercontent.com`, and to `github.com` for the installer, with the version of Flipbook in it. Nothing about you, your app or your designs.
- **Without a connection** nothing new is shown, and it tries again about half an hour later.
- **The app run from a checkout** does not look.
- **A copy you packed yourself** with `npm run pack` shows the button too, but the installer puts another copy beside it. Pull and pack again instead.

## News

Now and then the title bar shows one line from Flipbook's maker, at most with one link, in the place of **Update to**. An update comes first. The cross closes it for good, and it goes by itself on its end date. None shows during setup.

- **It is signed too,** as `news.json` beside `release.json`, with the same keys and rules. It is shown as plain text, and a link opens in your browser and can only be an `https://` address.
- **Everyone gets the same file.** Nothing says who you are, and Flipbook counts neither who saw it nor who opened the link.
- **To turn it off:** **News from Flipbook** in **Settings**, **App**. Every Flipbook window then stops asking for the file. That choice and what you closed are kept in the app's window storage, on this computer.

## Its config folder

The app uses the same config folder (`~/.flipbook`) as the browser version, so it opens the workspace you had open there. Do not run both at once: when both change the same file, the last write wins. The theme and other choices kept by the browser start fresh. The packaged app keeps its sample workspace in `workspace` in the config folder, because it cannot write inside itself; `npm start` uses `workspace/` in the Flipbook folder. `FLIPBOOK_CONFIG_DIR` and `FLIPBOOK_WORKSPACE` work as in [Reference](reference.md#environment-variables). On a Mac and on Linux the path of the config folder can be about 90 characters long, because the app keeps its connection in there; with a longer one it says so and does not start.

## Connect your agent

**Connect** under **Your agent**, in Setup or in Settings, adds Flipbook to the agent's own settings with the agent's own command. An entry for the browser version's address is replaced. **Use a different agent** shows the settings to paste into any other MCP client. Then start a new chat.

The entry starts a small program, `flipbook-connector.mjs`, with the app's own program (`Flipbook.exe` on Windows). It names the app by its full path, so connect again after you move the app's folder.

- **Starting a chat does not open Flipbook.** While the app is closed, the connector answers the agent's greeting and its list of tools from `mcp-greeting.json` in the config folder, which Flipbook writes each time it starts.
- **Using a tool does.** The first call opens Flipbook without taking the keyboard from what you are doing, and waits up to 45 seconds for it. On Linux, an agent such as Codex starts the connector without saying which screen you use, so the connector takes that from `mcp-greeting.json` too: open Flipbook yourself once first.
- **Closing the window quits Flipbook.** The agent's next call opens it again.

## What differs from the browser version

- **Checks** run in a hidden window of the app, so no Edge or Chrome is needed and a covered or minimized window does not slow them. `FLIPBOOK_BROWSER` has no effect.
- **Screenshots.** Agents get one more tool, `flipbook_screenshot`, which draws a design in a hidden window and returns pictures of it. It also draws a variant of a tokens round, on the round's showcase and a sample sheet, and a variant of a component inside an approved scene that uses it. Up to three are drawn at the same time, whether one call asks for them or several do, and the rest wait their turn. The app keeps a hidden window awake while it draws, the background checker's too, since one that is never shown otherwise moves at one frame a second and a design could be caught halfway through fading in. A picture is taken once nothing moves and no timer of the design is due within a second, so content a design brings in later than that is not in it. An animation that never ends is held one second in, so it looks the same in every picture. A page taller than 4,200px comes in several calls. A design's own page has no web address an agent's browser could open. With `compare` it draws a linked item and the design it was built from, and marks what differs, 1,400px at a time. Each of the two is drawn in a process of its own, apart from every other hidden window, so when one never stops the answer says which: the other is not held up by it.
- **Sharing.** **Share** can also save a picture, asks where to save, and then offers **Show in folder** ([Sharing a design](using-flipbook.md#sharing-a-design)).
- **Links.** Web links open in your browser, and **Copy and open in** opens your agent's app: only the exact links in `desktop/appLinks.js`, which carry no text, and only right after a click or a key. **Open in its own window** (**Open in new tab** in a browser) opens a design in a second Flipbook window, with a bar that names the design. A picture on the mood board opens the same way. Neither happens unless you clicked or pressed a key just before, so a design cannot open them by itself. A link to a Flipbook screen always opens in the same window: holding Ctrl, Shift or Alt changes nothing, and the middle button does nothing.
- **The window** has a bar across the top with **Menu**, **Back**, **Forward** and the workspace's name. Drag it to move the window.
- **Menu** (the three lines) opens **File** (show the workspace folder, Settings, close, quit), **Edit** (undo, redo, cut, copy, paste, select all), **View** (back, forward, zoom, full screen) and **Help** (how a round works, keyboard shortcuts). While you type in a field, or after you click in a design, its Undo and Redo change only text; anywhere else they take back or repeat your last change in Flipbook. During the first setup, and when Flipbook cannot open, the items that lead to a screen are gray.
- **On a Mac,** the Edit menu is the system's own, at the top of the screen, and the zoom keys below use Cmd instead of Ctrl.
- **Keys.** Ctrl and + or - zoom Flipbook, and Ctrl+0 puts it back to its actual size, which is one step smaller than the pages are written (91%). Windows with a design zoom with it; the pictures and checks of a design are always taken at full size. No step lands on exactly 100%, because the desktop window forgets that size when it closes. Ctrl+R draws the design you are looking at again, and does not reload Flipbook. Alt+Left and Alt+Right go back and forward. F11 fills the screen.
- **Starting.** The window opens at once, in the color of the rail, and Flippy and Booky, the note behind him, trade places: the front one slides out and tucks in behind while the other comes forward. As soon as your designs are read he flies to his place in the rail and the cover draws back after him. A normal start takes about a second. On a busy computer the window may be empty at first, but it opens within a second of being made; in a slow start they keep trading places until Flipbook is ready, and he leaves from the front. With less motion set in your system he stands still and fades away.
- **Opening it again.** The window opens where you left it. Opening Flipbook twice shows the window that is already open.
- **When something fails.** If Flipbook cannot start, or its server or window stops, it says why and offers to try again.

## How it is private

There is no port, so no other device can reach Flipbook, and no page in your browser can either. A website shown inside a design is refused: Electron says where each request comes from. The window loads `flipbook://localhost`, an address that exists only inside the app, and each request goes to the server over a named pipe, one per config folder (`desktop/place.js`). Windows lets only your account, administrators and the system write to that pipe. On a Mac and on Linux it is a socket file in the config folder, `flipbook.sock`, that only your account can use. Programs that run as you can still call Flipbook, as they can already change your files.

Pages have no access to Node, cannot leave Flipbook, and are refused every browser permission except writing to the clipboard and full screen. Code your agent writes runs at `flipbook://designs`, in a process of its own that can reach neither Flipbook's page nor its API ([How designs are kept apart](limitations.md#how-designs-are-kept-apart)). When a design never stops working, the app ends that process after about 20 to 24 seconds and the previews start again (`endStuckDesigns` in `desktop/main.js`). The window can draw the same design once more after that; the previews then stop a second time, and that process is ended too. The frames of a process that ended stay listed for a while and cannot be read; `desktop/stuck.js` passes over them, so the next one is ended too.

The app itself goes online only to ask GitHub whether a newer version is out ([Updates](#updates)), to download it when you ask, to look for [news](#news) unless you turned it off, and, where the system has no spelling checker of its own, as on Linux, to download a spelling dictionary. None of these sends anything about you or your designs.

## What the package leaves out

`npm run pack` leaves out the checks in `desktop/trial/`, the files only the dev server uses, and what no running program reads in the packages: source maps, type declarations and the parser's WebAssembly copy (`NEVER_READ` in `desktop/pack.mjs`). The packaged app has no dev tools. It also turns off Electron's debugging: `--inspect` and `NODE_OPTIONS` by Electron's fuses (`desktop/pack.mjs`), and `--remote-debugging-port` when the app starts (`desktop/main.js`). One switch stays on, because the connector needs it: `ELECTRON_RUN_AS_NODE` runs Flipbook's program as plain Node.

Packing also joins the server's modules into a few files (`desktop/bundleServer.mjs`), so the packaged app starts sooner. The modules stay in the app as they are too: the connector, the workers and the compiler's cache read them. `npm start` in `desktop/` runs the modules themselves.

The server also keeps its own code compiled, in `cache/code` in the config folder, written five seconds after a start, so the next start is sooner. It is used only while the code it came from is unchanged, what a version with another Electron kept is deleted, and it can be deleted at any time while the app is closed.

## The files

```
desktop/main.js                 The app: windows, links, starting the server again, and answering flipbook://.
desktop/server.js               Runs server/handlers.js in a process of its own and listens on the pipe.
desktop/place.js                The pipe's name and the greeting file.
desktop/shoot.js                Pictures of a design's page, for flipbook_screenshot (server/mcp/screenshot.js).
desktop/differ.js               Finds where two of those pictures differ.
desktop/sheets.js               Puts several of them side by side on one.
desktop/opening.js, start.html  What covers the window while Flipbook starts: a view of its own, so the app loading under it
                                never makes it stutter. It goes when the page sets `data-opened`, after 4 seconds at most.
desktop/appMenu.js              What Menu holds. The page asks for it at /menu, and is told what was chosen when it closes.
desktop/signed.js               Opens a signed file, refuses an older one, and asks GitHub for the next.
desktop/keys.js                 The public halves of the two keys. npm run sign -- keys writes them.
desktop/update.js               Whether a newer version is out, and downloading and checking its installer. The page asks at /update.
desktop/news.js                 What news may hold. The page asks for it at /news.
desktop/saved.js                When a shared file is saved, and showing it in its folder. The page asks at /saved.
desktop/coverOrder.js           When the window opens without its cover, and when the cover leaves or is left out.
desktop/windowPlace.js          Where the window opens.
desktop/appLinks.js             Which links may leave the app: web links, and the ones that open an agent's app.
desktop/zoom.js                 The zoom keys.
desktop/stuck.js                Finds the processes designs run in, for ending one that never stops.
desktop/flipbook-connector.mjs  The MCP server an agent starts.
desktop/disconnect.js           Disconnects every agent from this copy. The Windows uninstaller runs it.
desktop/pack.mjs, icon.mjs      Make the packaged app, and its icon from the Flipbook symbol.
desktop/bundleServer.mjs        Joins the server's modules into a few files while packing.
desktop/installer.mjs           Wraps the packaged app in an installer for the system it runs on, with electron-builder.
desktop/installer.nsh           What the Windows installer does its own way: closing Flipbook before it changes any files, and disconnecting agents when it is uninstalled.
desktop/closeFlipbook.ps1       How it closes Flipbook. installer.mjs puts it in the installer as one line, so each line must
                                be a whole statement, without double quotes or backticks.
desktop/trial/probe.js          Checks the app from inside.
desktop/trial/installed.mjs     Checks an installed app from outside, through its connector: node installed.mjs <program> <folder for the picture>.
server/host.js                  What the app gives the server: the connector and the screenshots.
```

`tests/installer.test.js` runs `closeFlipbook.ps1` on Windows. `tests/desktop.test.js` covers the connector, the agents' settings, the screenshot tool, how two pictures are compared, the window's place and the order of its cover. For the rest, set `FLIPBOOK_TRIAL` to an existing folder and start the app from the checkout, or a build made with `npm run pack -- --trial` (in `desktop/dist/trial`): it runs `probe.js` in hidden windows, writes a report and pictures there, and quits. `FLIPBOOK_TRIAL_APPS` names copies of apps to link, separated by `;`. `FLIPBOOK_TRIAL_CONNECT=1` also presses Connect, so set `CLAUDE_CONFIG_DIR` to an empty folder with it. `FLIPBOOK_TRIAL_HOSTILE=1` runs `hostile.js` instead: a design that tries to reach Flipbook, your files and other sites, and one that never stops. Run it after changing `server/designsHost.js`, `src/designs/` or how `main.js` handles requests.
