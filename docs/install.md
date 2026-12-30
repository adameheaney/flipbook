# Install and first steps

Getting Flipbook onto your computer, and your first five minutes with it. Back to the [README](../README.md).

You need an agent that can use MCP tools and write files in your workspace folder, such as Claude Code (in a terminal, the Claude desktop app's Code tab or T3 Code), Codex or Antigravity. You connect it to Flipbook, and design from its own chat; Flipbook starts it only to link your app or to make a change you comment on. See [Use your own agent](use-your-own-agent.md).

## Install the app

Download the installer for your computer from the [README](../README.md#get-flipbook) and open it. [The desktop app](desktop-app.md#the-installers) says what each one does, how to get past your computer's warning, and how to update or remove Flipbook. It needs nothing else, and opens no port.

An agent can do it for you with [Install Flipbook with an agent](install-with-an-agent.md).

## Your first five minutes

1. **Start.** The first time, Flipbook opens on a short setup. **Start something new** makes a workspace for a new product and ends with a look you picked. **Bring an app I have** links your React app, so Flipbook draws its real components and copies nothing. **Look around a sample store first** skips it and opens the sample workspace (`~/.flipbook/workspace`, or `workspace/` in the Flipbook folder when you run it from the code). Press `?` for every keyboard shortcut, and Ctrl+K to find anything.
2. **Connect your agent.** Setup does this first, and **Your agent** in **Settings** has it any time: **Connect** adds Flipbook to Claude Code, Codex or Antigravity. From the code you can also do it yourself: `claude mcp add --transport http --scope user flipbook http://127.0.0.1:5199/mcp` for Claude Code (also the Claude desktop app's Code tab and T3 Code). Then start a new chat. Other clients are in [Use your own agent](use-your-own-agent.md).
3. **Ask for a component.** In your agent's chat, ask "Make a Card component in Flipbook, in three directions". Your agent starts a round, and Flipbook shows a message with **Open**. Each option appears as your agent writes it: flip through them with the arrow keys, or see them all side by side. To give it a point of view, open **Mood board** in **Direction**, then **Explore ideas** (flavors, libraries, references and patterns), and use **Copy for your agent** on one to paste into the same chat.
4. **Decide.** The side panel says which option your agent would pick, and why. **Approve** the one you want, **Dismiss** the ones you do not, or write a note on one and ask your agent for another round. You can also ask it in the chat to combine two ("take A's layout with C's color"). Approving is what puts code into your design system; the first time, Flipbook says once what generated code can do in your browser. Ctrl+Z takes an approval back. The options you did not pick stay in the round until you delete them or clean up in **Settings**.
5. **Change a token.** Open **Tokens** in **System**, click a value and change it. Approved designs that use it show up in **Activity** under **Worth another look**.

To work on your own product, open its folder with the workspace button at the bottom left (**Open another folder**): Flipbook writes only to a `.flipbook/` folder inside it ([Workspaces](workspaces.md)).

## Run it from the code

This runs Flipbook in your browser, for looking inside it or working on it. You need **Node.js 22.12 or newer** (the `engines` field in `package.json`; Vite 8 itself also accepts 20.19). Flipbook is developed on Node 26. It has been tried this way on Windows 11 only, in Microsoft Edge and in the Claude desktop app's built-in browser.

```
git clone https://github.com/adameheaney/flipbook.git
cd flipbook
npm ci
npm run build
npm start
```

`npm ci` installs exactly the packages Flipbook was tested with. (`npm install` works too, but some versions of npm then change `package-lock.json`, which gets in the way when you pull.)

Open http://127.0.0.1:5199, and leave the terminal open: Flipbook stops with it. The port is 5199 unless `PORT` says otherwise; if it is taken, Flipbook uses the next free one and prints it.

Then connect your agent, with **Connect** in Flipbook or the command it prints, such as this one for Claude Code:

```
claude mcp add --transport http --scope user flipbook http://127.0.0.1:5199/mcp
```

Start a new chat in your agent, one that may write in the workspace folder. For the sample workspace that is `workspace/` in the Flipbook folder: `claude --add-dir <that folder>`. [Your first five minutes](#your-first-five-minutes) goes on from there.

To update, pull, run `npm ci` and `npm run build` again, then restart.

To work on Flipbook itself, run `npm run dev` instead: the same app and API in a Vite development server, which reloads as you edit. Its port is set in `vite.config.js`, with the same next-free-port rule.

| Script | What it does |
| --- | --- |
| `npm run build` | Builds the app into `dist/` (`vite.build.config.js`), in a few seconds |
| `npm start` | Flipbook from that build: a plain Node server with the API inside it (`scripts/start.mjs`). Without a build it says to run `npm run build` first |
| `npm run desktop` | The desktop app from this checkout, built first, with a config folder and workspace of its own ([The desktop app](desktop-app.md#try-a-change)). It needs `npm install` in `desktop/` once |
| `npm run dev` | Flipbook for working on it: a Vite development server with the API inside it |
| `npm run typecheck` | `tsc --noEmit` over the app, the preview harness and the sample workspace's components |
| `npm test` | The unit tests in `tests/`, with Node's built-in test runner |
| `npm run check` | Both of the above. GitHub Actions runs it on Windows, Mac and Linux, on every pull request and every push to `main`, and a new push to a pull request cancels its earlier run (`.github/workflows/check.yml`) |
| `npm run sites:check` | Opens the pages of the sites on the Sites tab and names the dead ones. Needs the web |
| `npm run comments:check`, `comments:baseline`, `comments:strip` | The comment ratchet: check every file against `scripts/comment-baseline.json`, lower the baseline after deleting comments, or strip the comments under a path (see [CLAUDE.md](../CLAUDE.md)) |

### Install as a package

Flipbook is not on npm yet, but a checkout can be packed into one and installed as a `flipbook` command:

```
npm install
npm pack                          # builds the app first (prepack), then writes flipbook-<version>.tgz
npm install -g ./flipbook-<version>.tgz
flipbook                            # the last workspace you had open, or the sample workspace
flipbook ../my-product              # open a folder (relative or full path), as **Open another folder** does in the app
```

`flipbook` serves the built app from the installed package with a plain Node server on 127.0.0.1, prints the local address, the MCP address and the line that connects Claude Code, and opens Flipbook in your browser. `--port <n>` picks the port (5199, or `PORT`, by default; the next free one when it is taken), `--strict-port` stops instead, `--no-open` leaves the browser alone (it is not opened when `CI` is set or the output is not a terminal either), and `--help` and `--version` say the rest. Settings and the sample workspace live in `~/.flipbook` (`FLIPBOOK_CONFIG_DIR` moves both), never in the package. The package holds the built app, `server/` and only the packages the server loads (Rolldown, oxc-parser, Tailwind, React, Motion, Lucide and the Fontsource fonts); Vite and the packages only the build uses stay in the checkout.
