# Reference

Environment variables, the project layout and the tests. Back to the [README](../README.md).

## Environment variables

| Variable | Effect |
| --- | --- |
| `FLIPBOOK_WORKSPACE` | The folder to use as the sample workspace instead of `workspace/` (relative paths are resolved from the Flipbook folder; for the `flipbook` command, from where it runs). The `flipbook` command and the packaged desktop app set it to `workspace` in the config folder when it is not set. The tests use it to work in a temporary folder. |
| `FLIPBOOK_SAMPLE` | `empty` starts a new sample workspace with no tokens, no rules and no components instead of the demo design system in `server/sample/`. It changes nothing in a sample workspace that already has files. The tests set it so their workspaces start empty. |
| `FLIPBOOK_CONFIG_DIR` | The folder for `config.json` (the open and recent folders, whether the design guide is off, and whether background checks are off), `agents.json` (when each agent last called) and `systems/` (your [saved design systems](workspaces.md#saved-design-systems)) instead of `~/.flipbook`, and for the `flipbook` command also its sample workspace. The tests use it so they never touch your real configuration. |
| `FLIPBOOK_BROWSER` | The Chromium browser that runs the [background checks](briefs-and-checks.md#background-checks), as a full path, instead of the Edge or Chrome Flipbook finds. `off` turns them off, whatever Settings says; the tests set it so they never start a browser. |
| `PORT` | The port `npm start` and the `flipbook` command listen on, 5199 by default. When it is taken, the next free one is used and printed; `npm start -- --strictPort` or `flipbook --strict-port` stops instead. `flipbook --port <n>` wins over it. |
| `FLIPBOOK_AGENT_NAME` | The name of Flipbook's entry in your agents' MCP settings when Flipbook adds or removes it, `flipbook` by default. Small letters, digits and hyphens, up to 40, not starting with a hyphen. Use it to connect a second Flipbook beside the first. |
| `FLIPBOOK_URL` | Read by the stdio bridge (`scripts/flipbook-mcp.mjs`): the Flipbook address it forwards to, `http://127.0.0.1:5199` by default. |

## Project layout

```
index.html              The app's page. Its two small scripts drop one harmless browser message and reload when Flipbook was not there yet.
src/                    What the screens, the design pages and the checks share. The screens are in src/flipbook/.
                        sharedEvents.ts shares one `/api/events` stream across open tabs; workspaceFollow.ts moves a page to a
                        newly opened workspace; status.ts works out what waits for you; names.ts turns any typed name into a
                        component name; devices.ts the device widths and screen heights; attached.ts and directionCatalog.ts the
                        directions a request can carry; board.ts the mood board's pins; tuning.ts a design's knobs; newToken.ts
                        and tokenLeaf.ts a token's kinds and its place in the file; variantNotes.ts splits a variant's notes
                        into its title and the line shown; rulesSheet.ts which rules apply to a component or a scene.
src/hash.ts, src/colorMath.ts, src/anyColor.ts  One copy of the short hash, the color math and reading a color.
src/preview/            Previews: Preview.tsx is one preview and previewHost.tsx mounts a design in it (designLoader.ts loads it,
                        keepInside.ts keeps its links and forms in place, scrollInside.ts its scrolling, designRoom.ts waits until it is still and measures it,
                        reachDom.ts how far it reaches, openLayers.ts what is open over it (a dialog, a sheet or a popover), rects.ts the arithmetic, frameFit.ts decides the screen it is drawn on
                        and the part of it shown, thumbFit.ts fits a thumbnail, spotlight.ts lights one part,
                        crashGuard.ts catches a design that stops with an error, reactErrors.ts puts React's shortened errors into words,
                        entrance.ts plays a design's entrance once it can be seen).
src/designs/            The two sides of a preview: client.ts, on Flipbook's page, says what to draw; runtime.ts, on the designs'
                        address, draws it and runs the probes; wire.ts is the messages between them and how each is read;
                        address.ts the two addresses; clock.ts gives an animation one step per screen refresh, on that page and
                        in each design's frame, though every frame asks for its own. The page keeps one pixel in sight, at the top, because Chromium slows a hidden page
                        and the bottom can be past the edge of a screenshot's window.
                        It wakes a design's frame whenever an element, attribute or text changes in its document or in a shadow root made
                        with attachShadow, and after each step when one of those has a canvas: what this page changes or draws there, as
                        Motion does, is otherwise put on screen late or not at all. Without a canvas, a step that changes only a stylesheet's rules or a
                        scroll position wakes nothing.
                        preview/designs.html is the page runtime.ts runs on.
src/flowMemory.ts       What the pages of a flow share while someone walks through them, and which values may cross from a
                        design. src/designFlow.ts is @flow, the useFlow and useGo a design imports.
src/flowSteps.ts        The steps of a walkthrough, in Flipbook and in a shared flow.
src/clipboardGuard.ts   Drops a design's clipboard writes while checks run.
src/share/              The page inside a shared file: viewer.ts mounts the designs with the same previewHost.tsx as Flipbook, which
                        takes them from src/preview/packed.ts instead of the server. credit.ts is the Made in Flipbook credit,
                        which src/flipbook/flip/drawWhichOne.ts also draws on the picture that asks which one.
src/checks/             The rendered checks, run only by the background checker's page (checksPage.tsx): renderChecks.ts decides
                        what to check, runs.tsx and LiveFiles.tsx follow the rounds and files, renderProbe.ts runs the probes,
                        probeFrame.ts is their pool of frames, domChecks.ts measures the drawn page and renderMath.ts holds
                        what a test can reach. recheck.ts decides when an approved design is checked again.
src/lucideCore.ts       createLucideIcon on its own, so a design's icons are drawn without loading all of lucide-react.

src/preview/previewHost.tsx, preview/  Renders mockups: each in its own iframe document (isolated CSS and forced states), all sharing the designs page's one copy of React, Motion and the icons.
                        preview/view.html is each design's own page, at its view address (see View addresses below), and in the
                        desktop app the window of a mood board picture (preview/picture.ts, at /view/picture/<file>);
                        preview/windowBar.ts draws the bar of such a window. preview/tokenSet.tsx draws a variant of a tokens round there.
                        preview/checks.html (src/checks/checksPage.tsx) is the page the background checker opens.
                        A preview never imports a design file itself: it asks /api/compiled for the design's .demo.tsx
                        (src/preview/compiledDesign.ts) and imports the module address the answer gives, or shows the answer's
                        problems the way a load failure shows. A compiled design imports react, react-dom, motion/react
                        and the icons through an import map that vite.config.js (and scripts/start.mjs, in the built
                        app) puts in every page, for preview/designs.html; those addresses hand back the page's own
                        modules, which src/sharedModules.ts sets on `window.__flipbookShared` just before the first
                        design import. When the events stream
                        says compiled files changed, each preview asks again, draws
                        anew if its module address changed, and the CSS each preview needs is asked again.
                        The styles a library writes while it runs are copied into every preview by src/preview/runtimeCopies.ts:
                        each new rule at once, any other change within 0.2 s of hearing of it. Only JSS edits rules in place, which
                        nothing announces, so its styles alone are read again every 0.4 s, while a design is live.
                        Thumbnails draw nearest to the view first (src/preview/drawQueue.ts), one after another for up to 8 ms of
                        an animation frame and then on in the next, all at once while the tab is hidden; rendered-check frames and a preview you work in draw at once.
                        While a design you opened is loading, thumbnails wait to load theirs, up to 1.5 s
                        (src/preview/openedFirst.ts), so it does not share the server and the browser's connections with them.
                        Otherwise a thumbnail in view starts at once. One up to 320 px outside its list (nearOptions in
                        src/nearView.ts) starts as soon as none in view is waiting (src/ahead.ts), so it is ready when
                        it is scrolled to.
                        All of them share one IntersectionObserver for each list and margin (watchView in src/nearView.ts). The
                        history popover shows every round's name at once, and draws its brief and pictures as it comes near.
                        Flipbook's own waits while a design draws run on the designs page's timers, never the frame's: a browser
                        slows the timers of a frame nobody sees to once a second, which held finished thumbnails back.
                        A thumbnail tells its design the person asked for less motion (src/preview/stillMotion.ts), so an
                        animation that honors that draws its finished frame and leaves the thread to the design being looked at.
                        A rendered check says the same, on the page and in its frames, so it measures a design at rest
                        (src/preview/calm.ts says when it is).
                        A design in a workspace without app/preview.tsx asks the page the previews share, so that page
                        gives the same answer while a thumbnail draws, and only then: the design being looked at still
                        hears the person's own setting. So does Motion's useReducedMotion in a thumbnail, because Motion
                        asks once for the whole page, and code that asks before its design draws. A thumbnail turns into a static copy about 1.5 s after it draws (src/preview/freezeDom.ts). A thumbnail with a canvas is
                        copied only after the browser has laid its page out, because a design often sizes and draws its canvas then.
                        A browser empties a WebGL canvas once it has shown it and drops the oldest when a page has about 16, so
                        thumbnails ask for drawings that are kept, hold at most 8 between them and give them back after the copy
                        (src/preview/keptDrawings.ts). One that finds no room is told there is no WebGL, and is drawn again when
                        there is room for every canvas it asked for. One with a canvas, drawn while Flipbook is covered or minimized, waits and is
                        drawn again once it is laid out. What the design attached to the page's
                        body, such as an open popover, is copied with it, and such a thumbnail is not kept. One that has such a part, or is still moving,
                        waits until it is on the screen, because a browser stops the animations of a frame nobody sees. Any other copy is
                        kept in memory (src/preview/thumbCache.ts: at most 600 thumbnails and 8 MB, a stylesheet they share counted once, least recently used goes
                        first), under the workspace, item folder, view, version (tokens and examples), tuned values,
                        theme and display flags, with the workspace CSS it used and its frame size. When a thumbnail
                        mounts again at the same look and size (back on a screen, or scrolled back), the copy is put in
                        at once: no module import, no React and no wait for its turn. Changing its view, props or forced
                        states draws it live as before. A design whose HTML a browser would nest differently when it reads it
                        back, such as a button inside a button, is never kept and draws live each time. While a new version draws, a thumbnail keeps the last picture
                        on top (src/flipbook/flip/layers.ts), and a first drawing finishes before the next version starts,
                        so files that keep changing never leave it on the loading lines. After any change to a compiled file, a design's own
                        .css files included, a kept copy is used only once the server gives the same module addresses for its design and
                        app shell; otherwise the design draws live. A copy is not kept when its app shell or part of its CSS did not load, the design used a canvas, its CSS list was not
                        known yet, or it drew outside its root. Before its turn, a thumbnail checks for a kept copy at
                        the app's current theme; a copy kept at another size still misses and draws as before.
src/flipbook/           The app's screens. ui/ has its basic components (ui.css styles them,
                        keys.ts and toasts.ts hold what a test can reach), icons.ts the icons it draws, base.css the page.
                        `data-ground="gray"` on a parent turns the plain controls inside it white. tokens.generated.css is
                        written by `npm run tokens` from .flipbook/tokens.json; run it after changing Flipbook's own tokens.
                        logo/ is the animated logo Setup draws.
                        preview/parts.html shows every basic component, in the dev server only.
                        flow/ is the page of a flow: plan.ts where its pages and lines go, pages.ts how far each is and which can
                        be approved together, sharing.ts what ShareFlow sends to be saved, FlowMap the canvas, Walk the walkthrough,
                        Remembers the values, FlowList its place in the list of scenes.
                        shell/ is the frame around its screens, address.ts the page addresses (and which page
                        an older address opens), places.ts what an address shows, live.ts the workspace data and how it
                        follows the files, shortcuts.ts the keys, singleKeys.ts the switch for keys that work on their own,
                        theme.ts light and dark, forced.css high contrast, teller.ts what the agent hears is open, picked
                        and tuned, undoing.ts what Ctrl+Z and Ctrl+Shift+Z do (a message still on screen is undone by its own button);
                        Rail, Lists, Pages and States draw it. flip/ is where a design is looked at, for a round and for an
                        approved scene, component or app shell: cards.ts what is on the stack and in what order, tuck.ts the
                        flip's motion, view.ts the canvas's fit and zoom, fitting.ts how large a design is drawn on the stage and the shape of a phone, look.ts the size and theme kept in the browser,
                        useRound.ts what approving, dismissing and picking send. Deck shows one design at a time, Board all of
                        them on a Canvas, and Design draws each through src/preview/. A scene or an app shell starts over
                        each time you try it with another state; a component keeps its instance, so the change animates. Stage is the frame Flip (a round, or
                        what you have now) and Earlier (one version) share. Cover says a design is being drawn, can't be drawn or
                        didn't load; failures.ts keeps which ones, for every picture of them, and draws the ones Flipbook did not
                        answer for again once it is back. item/ is what is around that design: history.ts its
                        rounds and versions in words, tunes.ts the tuning you try before you keep it, shellChoice.ts the app
                        shells a scene can sit in, stage.ts how far a design is (Designing, Not built or In the app) with StageChip to draw it, and the history, the three dots menu, the tiles and New. For a component, play.ts is
                        the example, state and options on show and how an example is saved, usePlay.ts keeps them, PartPage its
                        page (the bench, its examples, every state, where it is used) and PlayPanel the controls beside it;
                        a thumbnail (Thumb in flip/Design.tsx) is worked out again only when cards.ts `sameThumb` finds a difference in what it draws;
                        linked.ts, useLinked.ts and LinkedNews say what is new, changed or missing in the linked app, and
                        shell/LeftOut.tsx lists what was not linked, by kind. reacts.ts keeps which states a design's styles react to. activity/ is the Activity
                        list: rounds.ts its lines and which designs are worth another look, RoundThumb a round's picture,
                        CaughtUp the page Activity opens when nothing waits, FirstAsk the page an empty Activity, Scenes, Components or App shells opens, asked.ts what was asked there and
                        whether a round has come of it, and steps.ts with FirstSteps the first steps in a linked app, and missing.ts with NextSteps what the design system still
                        needs. shell/quiet.ts asks
                        `GET /api/runs/quiet`, while something is being drawn, which rounds went quiet. tokens/ is the token
                        sheets and token rounds: sheets.ts what is on each sheet, edits.ts what an edit, rename or delete does
                        to the file, useEdits.ts when an edit is a draft and when it is saved, perFlat.ts what is worked out once for each list of tokens (an edit makes a new list), contrast.ts the pairs that are
                        hard to read, options.ts what a round's option changes, colors.ts the colors to try, what goes with a new accent and the fix for text that is hard to read. direction/ is what the agent goes by: DocPage
                        edits product.md and design-brief.md part by part (parts.ts what is asked and where an answer goes,
                        markdown.ts what is drawn), RulesPage and ExploreRules the rules (rules.ts), MoodPage and ExploreIdeas
                        the mood board and the built-in and own ideas (ideas.ts) and the sites to look on (sites.ts), Earlier the kept versions. shell/kept.ts holds
                        what those screens read once and read again when a file changes, shell/drafts.ts what you were writing
                        (in the browser tab, per workspace), and writeOver.ts saves a file only over the text it was based on.
                        ui/failed.ts is what a failed save says, with Try again when Flipbook did not answer.
                        setup/ is the first minutes with a workspace: begin.ts which step it is on (kept in the browser tab, per
                        workspace, and carried across the reload when a step makes or opens one), look.ts when a first look is needed
                        and what the agent is doing about it, product.ts how the name and words go into product.md, folders.ts what a
                        folder says about itself. Setup draws it, in the whole window on a first start or from "Start something new",
                        and in Activity while a workspace has nothing but token rounds, or an app being linked. agents/ is the list of
                        agents and what connecting one is up to (connect.ts), and shell/Blank the page with a line drawing for a list with nothing in it.
                        sync/ is Sync with your app: syncing.ts which view it is on and its words, Sync.tsx the button and the window.
                        settings/ is the three Settings pages: lines.ts what they say about the guide, the checks and storage, and CleanUp
                        the dialog that says what goes for good. shell/agentApps.ts has the apps **Open in** can open and which one is chosen, ForAgent the button that
                        copies a request and opens it. shell/opening.ts keeps where the app starts, and where you left off, in the
                        browser; an address kept for another workspace, or for a design that is gone or a round already approved in Activity, opens Activity, and one for a version or a round that is gone opens the design. help/ is the Help pages:
                        words.ts holds all their words, and "What your agent is told" shows Flipbook's own texts as `GET /api/help/agent` gives them.
                        search/ is Ctrl+K: find.ts what can be found and in what order, features.ts what can be done from it, Search the dialog. shell/doors.ts
                        lets it open a form or menu on another page. flip/picks.ts says which options the
                        agent refines (picked ones, or ones you wrote about, kept in run.json as `yourNotes`), Change is the box for that, and
                        found.ts and FoundList show what the checks found on the design in view.
                        The screens draw no checks: the background checker does.
                        List and Main are memoized on what Shell shows, so opening Search or an agent's status does not draw them again.
                        A component inside them reads anything else it shows from a store it subscribes to, never from Shell drawing again.
                        The list beside the rail has `contain: strict` (shell/shell.css), so a thumbnail that is drawn or replaced in it
                        never lays out the open screen again. Around a design being drawn, avoid a `:has()` that a new child can match:
                        the browser then works out the styles of everything it covers for each frame that comes and goes.
src/ideas/              The pictures of flavors and patterns.
vite.build.config.js    `npm run build`: the app (index.html) and each design's page (preview/view.html)
                        and the background checker's page (preview/checks.html) built into dist/
                        with production React and hashed file names under dist/assets/. public/ is copied
                        as it is (it holds the library pictures). dist/ is not committed. Development keeps vite.config.js; the two share no settings.
scripts/start.mjs       `npm start`: runs the build without Vite. A node:http server on 127.0.0.1 (PORT, 5199 by default,
                        the next free port when taken, unless --strictPort) that answers only a Host of this machine and
                        sends every request through createFlipbook first (server/handlers.js), then serves dist/: a
                        /view/ address gets preview/view.html as in development, any other address with no file and no
                        extension gets index.html, and a missing asset is a 404. Each page gets the import map
                        (server/compile/sharedModules.js) right after <head>, before any module script. Pages are never cached;
                        dist/assets/ files are cached for a year, other files revalidated (an ETag of size and time, so an
                        unchanged picture is a 304). Without a build it says to
                        run `npm run build` and exits. Ctrl+C or SIGTERM closes createFlipbook and the server.
scripts/desktop.mjs     `npm run desktop`: closes the copy it opened before, builds, and opens the desktop app from the checkout
                        with its config folder and workspace in desktop/dist/dev/ (desktop-app.md, Try a change).
bin/flipbook.mjs          The `flipbook` command of the installed package ("bin" in package.json); bin/cli.mjs reads its
                        options (a folder, --port, --strict-port, --no-open, --help, --version) and runs it. Before any server
                        module loads, it sets FLIPBOOK_CONFIG_DIR and FLIPBOOK_WORKSPACE (the sample workspace goes to
                        `workspace` in the config folder, so nothing is written in the package). A folder is opened with
                        server/workspace.js openWorkspace, as **Open another folder** does in the app, then scripts/start.mjs run() serves
                        dist/ from the package. It prints the local and MCP addresses, the open workspace, and the line
                        that connects Claude Code, then opens the local address in the browser (start on Windows,
                        open on macOS, xdg-open elsewhere) unless --no-open is given, CI is set or the output is not a
                        terminal. Without dist/ it says so and exits.
package.json "files"    What `npm pack` puts in the package: bin/, dist/, server/, scripts/start.mjs, scripts/flipbook-mcp.mjs
                        (the stdio bridge, Node only), src/lucideCore.ts
                        (sharedModules.js reads its export names), and docs/file-formats.md (flipbook_guide sends it). "prepack" runs `npm run build`, so a packed tarball always has dist/.
                        "dependencies" holds only what the server loads at run time; what only the build uses (Vite) is in "devDependencies". tests/bin.test.js walks the
                        imports from bin/flipbook.mjs, scripts/start.mjs and server/handlers.js and fails when a file
                        is not in "files" or a package not in "dependencies".
desktop/                The desktop app, in Electron: desktop-app.md lists its files.
site/                   Flipbook's own website, with scripts/build-site.mjs: website.md says how it works.
scripts/check-sites.mjs  `npm run sites:check`: opens the full page addresses named in server/directions/siteData.js (the Sites
                        tab; not API addresses or ones with a word to fill in), and names the dead ones, those to look at
                        by hand and the sites last checked over 180 days ago. Run it before a release; it is not part of
                        `npm run check`, since it needs the web. After reading a site again, set its `checked` day.
scripts/release.mjs     Sets a new version and writes the notes of a release: releases.md.
scripts/sign.mjs        Makes the signing keys, and signs releases and news, with signing.mjs. Only for Flipbook's maker: releases.md.
scripts/flipbook-mcp.mjs  A stdio bridge to /mcp, for MCP clients that only start programs (some versions of Codex connect this way).
scripts/comments.mjs    `npm run comments:check`, `comments:baseline` and `comments:strip`: the comment ratchet (it skips tests/fixtures/ and server/sample/).
server/                 The local API, run inside the Vite dev server (vite.config.js loads it through viteFlipbook.js; `npm run dev`
                        has Node load the config as it is, `--configLoader native`, instead of bundling it first), or
                        by scripts/start.mjs for the built app. In the dev server, a change
                        to any .js file under server/ restarts the dev server, also to one the API only loads when first needed.
                        The dev server compiles the app's screens ahead at start. Vite serves only Flipbook's own screens: designs are
                        compiled by compile/compiler.js, so Vite neither serves nor watches the workspace (server/watch.js
                        follows it), and in Flipbook's own folder it does not watch what it never serves (UNSERVED_DIRS in
                        server/workspacePlugin.js: tests/, docs/, scripts/, site/, desktop/, .flipbook/, server/sample/ and a few
                        more). Until the first app tab connects to /api/events (and a second after), or
                        for 10 seconds when none does, Vite does not look through Flipbook's folder, so that work does not
                        slow the first screen; meanwhile it watches only server/, and once it looks, any file it served
                        that changed meanwhile is updated as if just saved (server/workspacePlugin.js).
  handlers.js           createFlipbook: every Flipbook route as one plain Node handler, (req, res, next), in this order:
                        the compiled designs (compile/routes.js), the view page, the versions sync and /api/versions,
                        /api, /mcp. It starts what the API needs (the store, the events stream) and
                        the design compiler, which follows the workspace files; its listening(address) records the
                        origin the views are served at. It needs no Vite: /api/compiled and /api/load-problem answer
                        from its compiler, and when the compiler finds that changed files touch designs it compiled,
                        the events stream sends {"compiled":{"files":[...]}} with the workspace paths of those
                        designs' entries. At start, and when another workspace opens, it also begins the scan of the app's
                        code (libraryReady in app/library.js), so the first screen that lists the app's components has less to wait for.
  viteFlipbook.js         The Vite plugin that mounts createFlipbook in the dev server. workspacePlugin.js stays a plugin
                        of its own.
  api.js                Routes under /api, including the /api/events stream and /api/compiled?entry=<workspace path or
                        base address>, which answers {url, css, styles, problems}: the module address (null when there
                        are problems), the style ids its CSS adds, in order, the same stylesheets as {id, url} with
                        each one's module address, and the compile problems. A path outside the workspace is 400 and a
                        missing file 404; origin.js refuses it, like /api/load-problem, to pages of other sites.
  host.js               What the desktop app gives the server: the connector agents start and the screenshots. Empty in a
                        browser, where agents get addresses instead.
  http.js               Reads a request's JSON body, for /api, /api/versions and /mcp.
  origin.js             Refuses a change sent from another web page on /api and /api/versions; /mcp refuses any such
                        request.
  viewRoute.js          Serves each design's own page under /view/ (viewAddress.js builds the address and knows the
                        origin Flipbook is served at).
  board.js              The mood board: reads and cleans board.json, saves and serves the images in board/, and finds
                        the images no pin uses for Clean up.
  flows.js              The flows: reads and checks flows/<id>.json, saves, deletes, follows a renamed scene and approves
                        pages together. flowPath.js says which page an address is, for the server and the app.
  contrastPairs.js      Which colors are read against which, and how those pairs are measured, for the app and the
                        server.
  packagePaths.js       The Flipbook folder, found from the server's own files and never from the current folder, and
                        the node_modules folders above it, as Node searches them: compile/compiler.js, compile/lucide.js
                        and fonts.js find packages there, so an installed package whose dependencies sit in a parent
                        node_modules works too. runtimePackages() is every package Flipbook's "dependencies" reach, with
                        theirs: compile/compiler.js loads a design's bare import from the workspace's node_modules
                        folders (compile/packages.js), or from Flipbook's for the four packages Flipbook ships, and lets a
                        bundled file come from one of these packages wherever npm put it.
  brand.js              The app's name and the folder names that follow from it (.flipbook in a repository, ~/.flipbook
                        for settings).
  fonts.js              The fonts tokens.json lists: checking them, the lines tokens.css loads them with, and serving
                        their files under /api/fonts/.
  artifacts.js          Renaming and deleting a component, scene or shell (and the scenes that use it), and saving
                        tuned knobs.
  overview.js           The system at a glance for flipbook_overview: unused tokens, rules and what fails them,
                        and the health section of flipbook_overview.
  workspace.js          Which folder is open, switching, making a new product's folder, checking a folder before it is
                        opened, a saved folder that is gone, and the folder browser. GET /api/workspace,
                        POST /api/workspace/create { parent, name, about? }, GET /api/workspace/check?path= (in a worker thread,
                        scan/checkFolderApart.js).
  folderSlug.js         The folder name a product's name becomes. Setup shows it before it is made.
  reveal.js             Opens the workspace's folder in the file manager (explorer.exe, open or xdg-open, never through
                        a shell): POST /api/workspace/reveal, which takes no path.
  agents/               Finding Claude Code, Codex and Antigravity on this machine, and adding or removing Flipbook in
                        their MCP settings with their own command. Starting Claude Code or Codex to link an app, to make
                        the change a comment asks for, or to combine picks.
    index.js            GET /api/agents, and POST /api/agents/connect { id, replace } and /disconnect { id }, one at a
                        time.
    account.js          Which account Claude Code or Codex is signed in to, for GET /api/agents: the email, or that it is
                        an API key.
    headless.js         How Claude Code and Codex are started without a window, with what limits, and how each one's
                        messages are read.
    models.js           GET /api/agents/jobs, and PUT { job, agent, model }: which agent and model for comments and picks,
                        and for a sync.
    comment.js          GET /api/comments?run=, POST /api/comments { runId, variant, spot, view, text }, or { kind,
                        name, spot, view, text } for an approved design, which opens a round with a copy of it. And
                        /reply, /stop, /back and /resolve { runId, id }: comments on an element.
    combine.js          POST /api/combine { runId } and /combine/stop { runId }: one design from the picks of a round of
                        questions, in a new round.
    edit.js             The one run that comment.js and combine.js share: it may write in one variant's folder, and
                        whether what it wrote can be drawn.
    link.js             POST /api/agents/link { id }, /link/stop and /link/tokens { tokens }: the one link that can
                        run, what the agent may do and is asked, and which step it is on. GET /api/agents has it as
                        link. In a workspace already in use it is a sync (app/merge.js).
    clients.js          The agents' ids, which MCP client is which agent, and the name of Flipbook's entry.
    find.js             Looks for each agent's command on PATH and in the usual folders.
    config.js           Reads Flipbook's own entry in an agent's settings, and nothing else of them.
    run.js              Runs the agent's command, with no shell except for a Windows .cmd, stopped after 30 seconds
                        (a link after 40 minutes). A link gets its request on stdin and is followed on stdout.
  workspacePlugin.js    Decides what Vite watches, holds its watching until the first screen, and restarts the dev
                        server when a server/ file changes.
  watch.js              Watches the workspace and sends changes to the app. It also passes on what app/watch.js hears,
                        as the topic "app".
  versionsApi.js        /api/versions, and the sync before and after every change (mounted before api.js), skipped for
                        the requests in KEEPS_VERSIONS, which write no versioned file (the selection, checks).
                        mcp/tools.js does the same around the agent's tools.
  storage.js            What a workspace takes on disk, and Clean up.
  tokenRoles.js         The standard token roles: names, groups, types and what each is for. The app, tokens.css,
                        flipbook_guide topic "roles" and the sample sheet read them from here.
  starter/              The empty rules file a folder you open starts with.
  sample/               The demo design system a new sample workspace starts with: tokens.json, tokens.ts (what Flipbook
                        compiles from that tokens.json; tests/sample.test.js fails when they differ), standards.json,
                        20 components (19 approved, Toast a draft), the OrdersList scene and the AppShell app shell.
                        The typecheck includes its components, pages and shells; @ds/* and @tokens resolve to
                        workspace/ first and to server/sample/ when workspace/ does not have them (a checkout without
                        workspace/, CI). The comment ratchet skips it: it is design content, not Flipbook code.
  store.js              The workspace files, in store/ (below). versions.js does the same for versions/.
  readAhead.js          Reads the items' files into the store's cache, several at a time and off the main thread: each item's
                        spec.json and .tsx as Flipbook starts (`GET /api/project` waits for them), the rest a second later,
                        so nothing else in a large workspace waits for them. The background checker first looks for work once they are
                        read, or after 15 seconds. A file that changes while it is read is not kept.
  writeWhole.js         Replaces a file in one step, so a crash leaves the old one or the new one, not half of it:
                        every workspace file saved with S.writeText or S.writeJson, and the settings. The new text is
                        written in runs/.writing/ and flushed to the disk first. A file another program holds
                        open is tried for about 0.2 seconds and then written in place, as is one with a second name (a hard link) or on another disk: a
                        crash during such a write can leave half a file.
                        tokens.css and tokens.ts are always written in place: opening the workspace makes them again, and
                        a replaced file would make every design beside them compile again.
  screens.js            The screens a design can be made for, and how wide each is.
  text.js, paths.js, mediaTypes.js, fileStamp.js, resolveFile.js  Small helpers several folders share. They import
                        nothing of Flipbook but each other.
  useCases.js, viewAddress.js, tokenRoles.js, contrastPairs.js  Plain modules the app imports too, each with a .d.ts
                        beside it. The app may import the server's plain modules; the server never imports from src/.
  store/                The workspace files.
    root.js             Which folder is open, config.json, and preparing a new workspace. It imports nothing of the
                        store, so anything may ask it for the open folder.
    files.js            Reading and writing with a cache that follows the watcher: text, JSON, folder listings, an
                        item's code. readCodeShared() gives the same frozen object while no file of the folder changed, and
                        oncePerCode() keeps what was worked out from such an object.
    names.js            Item, round and variant names, and their folders.
    tokens.js           tokens.json: reading, aliases, dark values, saving, and tokens.css and tokens.ts.
    rules.js, documents.js  standards.json; product.md and design-brief.md.
    items.js            spec.json of components, scenes and shells, app shells, and what makes a design need review.
    checks.js           What a rendered check was made with, and which designs are due one.
    drawn.js, looks.js  Whether a scene looks different since a component it uses changed; how each scene last looked,
                        kept in cache/looks of the settings folder.
    runs.js, approve.js  Rounds, and the options put aside; approving a variant.
    comments.js         runs/.comments/<round>.json, a variant's files, and the token values it was drawn with, before a comment
                        changed them, and which variants are being changed.
    log.js              decisions.jsonl, read from its end and only as far back as asked.
  versions/             Versions of components, scenes, the product description, the design brief, tokens and rules: made
                        by comparing the files, stored as blobs.
    files.js            The index and blobs of each item's versions.
    tried.js            An option of a component laid out inside the approved scenes that use it.
    changes.js          What changed between two versions, in words.
    sync.js             Comparing the files with the last version and adding one; renaming and removing,
                        with the history of every deleted item set aside in versions/.trash/.
    list.js             Listing, naming, comparing and restoring versions.
  history/              Undo and Redo.
    history.js          The undo history: one labeled step per change you make in Flipbook (never your agent's), the
                        last 40 kept; history/labels.js words each step, and says when a rule really changed.
    blobs.js            The texts the undo history keeps, stored once by content in runs/.blobs/.
  rounds/               Design rounds, from the brief to approval.
    tokenRound.js       Tokens rounds: the showcase, the token patches and their checks.
    drawnWith.js        The token values an option was drawn with, its components and app shell included, and which
                        changed since (GET /api/runs/tokens-since?run=).
    dropped.js          Options put aside: what Clean up may remove, removing them, and refusing while a later round was
                        made from one.
    personExamples.js   The person's examples: marking them, and carrying them over when a variant is approved.
    generate.js         Opens a round (creating each variant's folder, seeded with the design it revises), reads the
                        folder your agent wrote when it finishes a variant and stores it (and compiles it right after,
                        adding a does-not-compile finding for each compile problem in the variant's own files; a
                        component it uses that does not compile is named in the answer instead), records checks, logs
                        a change to product.md, design-brief.md or design-guide.md made outside Flipbook, and dismisses
                        variants and rounds.
    roundPlan.js        Reads the plan line of a round (a name, an idea and the axis each variant leads with).
    recommend.js        The variant your agent would pick, or one for each question, and why.
    context.js          The brief and how to write a variant, and reading the folder of a variant your agent wrote.
    designGuide.md      Flipbook's design guide, sent with every design round unless turned off.
    designGuide.js      Which design guide is in use (Flipbook's or the workspace's design-guide.md), its switch in
                        config.json, and copying it into the workspace. /api/design-guide reads it and sets the switch;
                        /api/design-guide/copy copies it.
    jsonText.js         Reads a spec.json that JSON.parse refused: says the line and column, and leaves undefined
                        values out.
  directions/           What a request can draw on.
    flavors.js          Directions: the built-in flavors, libraries, references and patterns (flavorData.js,
                        libraryData.js, referenceData.js, patternData.js), your own, the cap of 3, and spreading them
                        over a round's variants.
    siteData.js         The sites outside Flipbook to look on, for the Sites tab and flipbook_guide topic "sites".
  checks/               The linter, the rendered checks and the rules.
    tokenContrast.js    Measures text contrast from token values, for a tokens round with no showcase.
    browser.js          Finds the Edge or Chrome on the machine, starts it with no window and closes it.
    checker.js          Background checks: when to start and close that browser, and what waits for a check.
    room.js             Whether the computer has room for more checking browsers.
    tokenCheck.js       Checks tokens.json on every read and save: a token's shape, aliases to tokens that do not
                        exist, alias loops and aliases to a token of another type.
    lint.js             The linter; deadCss.js finds the rules in an imported item's CSS that its
                        code no longer writes, which its count of raw values leaves out; parseCss.js reads the CSS.
    findings.js         The kinds of finding Flipbook no longer reports, hidden whenever a saved finding is read.
    ruleCatalog.js      The rules Flipbook recommends, by group, for Explore rules on the Rules page and flipbook_guide
                        topic "rules".
    ruleEffect.js       Which checks can judge a rule, and which designs fail it now; ruleSource.js saves a rule your
                        agent writes as the agent's, never as yours.
  mcp/                  The MCP server your own agent drives Flipbook with.
    server.js           The MCP server at /mcp, where your own agent drives Flipbook (JSON-RPC over HTTP, one answer per
                        POST; each answer closes its connection, so no call goes out on a kept-alive socket the server
                        is about to drop).
    answerSize.js       Keeps tool answers short enough for an agent's client: a design answer under 30,000
                        characters, a file read under 40,000.
    agentState.js       What the app reports to your agent (what is open, picked and tuned) and whether an agent is connected, kept in memory; when each
                        agent last called is also kept in agents.json.
    quiet.js            Which rounds being drawn went quiet: three minutes with no call from the agent that draws them
                        and no file written in the round.
    jobs.js             Which calls come from an agent Flipbook started, by the key it gave it
    agentLog.js         The last 300 MCP calls, kept in memory (full arguments and answers for the 40 most recent and for
                        short calls), at GET /api/help/activity; no screen shows them. helpApi.js answers the Help pages, and about.js names this version and kind of computer for a problem report.
    agentWorkspace.js   Lets an agent open its own app's workspace, and stops one whose workspace changed since its
                        last call
    fixPlan.js          Splits the linked components that need fixing into groups for helper agents.
    tools.js            The tools it offers (flipbook_overview,
                        flipbook_start_round, flipbook_write_variant...) and what runs them; mcp/housekeeping.js has
                        flipbook_dismiss, flipbook_mark_reviewed, flipbook_versions, flipbook_restore_version and
                        flipbook_rename.
    kit.js              What every tool file uses: answers, the shared parameters, words for kinds and folders.
    overview.js, read.js, guide.js, rounds.js, checks.js, rules.js, housekeeping.js, library.js  The tools,
                        by group. selection.js puts what the person picked and tuned in words.
  share/                Saving a design to send (POST /api/share, POST /api/share/picture). share.js packs the compiled designs,
                        their styles, tokens and examples into one HTML page, inline.js puts pictures and fonts in as data,
                        env.js takes out the app's settings that the code does not read,
                        viewer.js builds the page's code from src/share/ (from the code), or reads it from dist/, where
                        `npm run build` puts what the same function makes, and picture.js asks the desktop app for a picture.
                        There are two: share-viewer.js has everything, and share-viewer-still.js, half its size, has no Motion.
                        imports.js reads what the packed code requires. The smaller one goes in only when none of it asks
                        for `motion/react` and every import could be read. A copy of Motion that a design bundles
                        itself (`motion`) is in the design's own code and needs neither.
  compile/              Compiling designs.
    routes.js           GET /__c/<hash>/<path>.js and .css, compiled modules and stylesheets (cached for good, 404
                        when unknown); GET /__shared/<name>.js, a module that hands back one of the app's own shared
                        modules (react, react-jsx-runtime, react-dom, react-dom-client, motion-react, lucide-core, flow)
                        from `window.__flipbookShared`; and the workspace's images, fonts and videos at the workspace's
                        base address, which compiled CSS and image imports point at. All three answer only a Host of
                        this machine and refuse pages of other sites.
    sharedModules.js    Writes those /__shared/ modules, with export names read once from the real packages in Node
                        (in a worker, packageNamesWorker.js), and importMap(), the import map both servers put in the
                        page so a compiled design's bare imports reach them.
    buildTogether.js    Builds many linked components of a connected app in one go, and keeps apart what each one
                        read.
    loadProblem.js      The shape of a compile problem: file, line, column, frame, and for an @ds import that does not
                        resolve, the components that are missing.
    packages.js         Whether a design's package import is installed: found from the workspace folder as Node would,
                        leaving out node_modules folders Flipbook's own folder also sees, or one of the packages Flipbook
                        ships for designs (react, react-dom, motion, lucide-react). The linter, the compiler
                        and the rendered checks use it. It also reads a file's imports with oxc-parser
                        (moduleSpecifiers), and lists the files whose change means an install happened.
    lucide.js           Rewrites a design's named imports from lucide-react to one small module per icon, built from
                        Lucide's own icon data. Also lists every name lucide-react exports, read from its entry file,
                        for the linter.
    compiler.js         Compiles designs on the server with Rolldown, in the dev server and without it. Every file
                        under components/ and tokens.ts becomes its own module, so all designs share one copy of each
                        approved component; a design's other files (a variant's files in runs/, a scene's, a shell's)
                        are bundled into it. Imports of react, react/jsx-runtime, react-dom, react-dom/client,
                        motion/react and the lucide core stay bare, for the page's import map to point at the app's
                        own copies. Each module is served at /__c/<hash>/<path>.js, where the hash is taken from its
                        code and the addresses of what it imports, so an unchanged design keeps its address and a
                        change to a component or to tokens.ts gives every design above it a new one. Each stylesheet a
                        design imports is served as plain CSS at /__c/<hash>/<path>.css, the hash taken from its text,
                        and previewHost.tsx loads those stylesheets directly into each preview iframe; relative url()
                        points at the served file and a local @import is inlined. watch.js tells it which files
                        changed; a design it compiled is told again when a change touches a file it read, a module it
                        used (even one no longer kept in memory), or, for a design that failed, an import it could not
                        find, and a design whose file is gone is told once and forgotten. A change in the connected
                        app tells the designs that read the changed file, and those that did not compile. An entry is
                        a workspace path, an absolute path inside the workspace, or an address under the workspace's
                        base. A compile problem has the same shape and wording as a load problem: file, line and
                        column, and on each @ds import that does not resolve, the components that are missing.
    cache.js            Built designs kept on disk between restarts.
    css.js, graph.js, paths.js, lru.js  A design's CSS with its imports inlined; the order of modules that import each
                        other; paths that stay inside the workspace; the memory limit.
  app/                  The connected app.
    watch.js            Watches the connected app's own files, and says which ones changed (or "." for the whole app
                        when more than 200 did). forgetOldScan() drops the remembered scan of the app when a file
                        changed since.
    guide.js            What the agent is told about using the connected app's components.
    next.js             Flipbook's own stand-ins for links, images, navigation and fonts of Next.js.
    files.js            The connected app's files: @app/... addresses, stand-ins, its setup in app/config.json.
    redesigns.js        Putting an approved redesign in the place of the app's own component.
    styles.js, appStyles.mjs  The app's styles, made by its own Tailwind, PostCSS or Sass in a process of their own.
    ownFiles.js         What a design's own stylesheets and import.meta.glob may ask for in a linked app.
    readSheet.js        Reads those stylesheets strictly: text that style tools could read in different ways is refused.
    load.js             The modules the compiler makes for the app's files: the preview around a demo, CSS modules,
                        svg components, older React. Between the app's preview and the demo it puts the guard of
                        src/preview/crashGuard.ts, so a design that stops with an error is caught by Flipbook before the
                        app's router or an error boundary in app/preview.tsx can show a screen of its own.
    candidates.js       Ranks the app's components for the agent to pick from, the Left out list, and whether the agent has picked
    globalStyles.js     Whether app/preview.tsx, or the component, loads any of the app's global stylesheets
    merge.js            What a sync leaves alone: the files the agent may not edit, the tokens it may not change, and
                        the tokens that differ from the app
    ownShell.js         Accepts an app shell the agent wrote from the app's parts, without a round
    library.js          The app's components on the Components page: which there are, linking them, and going back to
                        the app's own after a redesign.
  scan/                 Reading the app's code.
    scan.js             scanRepo(repo): what the app's code is made of, without running it. scanSoon(repo) makes a
                        scan that is not kept yet in a worker (scanWorker.js), at start, for /api/library, for adding or updating the app's components, and for a build
                        that needs it, so the server answers meanwhile; scanReady(repo) also waits for the next one when a
                        change in the app stopped the first; the worker rests for two minutes after a scan and keeps the text of
                        the files, so the next scan reads only those whose time or size changed; if the worker fails, or something needs the scan sooner, scanRepo scans directly. It reads as the list of
                        steps, each in a file: walk.js the files, resolve.js import paths, entryStyles.js the stylesheets
                        the entry files import, readModules.js and
                        analyze.js each file (candidates.js, routeSpecs.js, switches.js, shadows.js and tops.js are
                        its parts), links.js what an import leads to, items.js and compounds.js the components and
                        their names, usage.js who uses what, and routes.js, shell.js and appItems.js the pages, the
                        frame and what the app shows.
    ast.js              Helpers for the syntax tree.
    source.js, propHints.js, shortcuts.js, otherComponents.js  Unusual ways to write a component; prop types from code
                        without types; import shortcuts no config names; Vue, Svelte and Astro files.
    search.js           Finding a component by words, for flipbook_find_component. What a file says is read again only when
                        the file changed.
    safeRead.js, repoOverview.js  Reading one file of the app safely (inside the folder, never a secret), and the app
                        at a glance.
  port/                 Writing a component of the app as a Flipbook design.
    source.js, slice.js  A component's own source with the parts of other files it needs.
    transplant.js       That source as one Flipbook design: its code and imports.
    spec.js, compound.js  Its spec.json and demo; the parts of a compound put together. Linking a component uses these
                        for its examples.
  systems/              Saved design systems, kept in systems/ of the settings folder.
    folder.js           Where they are, reading, listing and deleting them, what each design in one needs, and
                        systems.json, the workspace's record of what it added.
    save.js             Saving the open project as one, with its font files, and replacing one.
    copyLinked.js       A linked component as a design of its own, without the app: its code, demo and styles.
    portableCss.js, selectors.js  The part of the app's styles that such a component uses.
    add.js              Comparing one with the workspace, and adding it.
tests/fixtures/         What the tests read and write: small repositories to scan (tw-app, tw3-app), stock designs (sample.js) and what
                        several test files share.
workspace/              The sample workspace of a checkout: not in Git, created on first start from server/sample/. The typecheck
                        includes its components, pages and shells.
tests/                  Unit tests (node --test).
```

## View addresses

Every design has its own page on Flipbook's origin (`http://127.0.0.1:5199` unless Vite picked another port), drawn alone with every example and state, and updated live as its files change. It is what your own agent opens to see what it drew. `server/viewAddress.js` and `src/viewAddress.ts` build and read the address:

```
/view/<components|scenes|shells>/<Name>                          the approved design
/view/<components|scenes|shells>/<Name>/round/<runId>/<variant>  a variant of a round
/view/tokens/round/<runId>/<variant>                             a variant of a tokens round
```

| Query | Effect |
| --- | --- |
| `theme=dark` | The dark theme. Light by default. |
| `width=<px>` | The frame width, 200 to 3000. Without it the page fills the window. The usual set passes it: `width=1440` for scenes and app shells (or the screen their `size` names), `width=1180` for components (light and dark), and `width=390`. |
| `height=<px>` | Scenes and app shells: the screen height each example is drawn in, one frame per example (200 to 4000). By default it is the device's height at a device width (844 at 390, 1024 at 768, 900 at 1440, 1080 at 1920), and between them the shape of the nearest device (a phone below 600px, a tablet below 1100px, a laptop below 1680px, else a monitor). A longer page grows its frame once, up to 20 screens. |
| `state=<id>` | Only that example or state, by its id in `spec.json`. By default every one. |
| `shell=0` | A scene without its app shell. |
| `tune=<knob>:<value>;...` | Draw with those knobs tuned, by knob id (as **Tune** sets them). |
| `dir=versions/.view/<components\|pages\|shells>/<Name>/<version id>` | That version instead of the approved design. Not with a round. `flipbook_library` with `built` gives it for the design an item was built from, when Flipbook runs in a browser. For a scene it can also be `versions/.view/tried/<round>/<variant>/pages/<Name>`: the scene with that variant of a component in it, which `flipbook_screenshot` draws with `in`. |
| `state=<n>` or `state=sample` | A variant of a tokens round: only that entry of the showcase, by its number, or only the sample sheet. By default the whole showcase, then the sheet. Of the other options, a tokens round takes `theme`, `width` and `live=0`. |
| `live=0` | Draw once, at the left edge rather than centered, and do not follow the files. A headless browser needs it: the live connection stays open, so a virtual time budget never runs out. |

When the page has drawn, it sets `data-ready="1"` on `<html>`; when the design failed to draw it also sets `data-error` to the reason. A variant of a tokens round sets it only when nothing drew: a showcase entry that is gone or fails says so in its own place, beside the others. Over MCP, `flipbook_write_variant`, `flipbook_open` and, for a design, `flipbook_start_round` give the full address, `flipbook_overview` gives its templates, and `flipbook_guide` topic `"screenshots"` tells the agent how to take a screenshot of it with a browser tool it has, or with the Edge or Chrome on the machine, headless.

Flipbook's own screens have addresses after a `#` (`src/flipbook/shell/address.ts`), such as `#/system/tokens` for the tokens and `#/saved` for the saved design systems.

## Tests

`npm test` runs the tests in `tests/` with Node's built-in runner and no extra dependencies. They cover the brief and how to write a variant (`server/rounds/context.js`), the screens' own logic (`src/flipbook/`, the plain `.ts` files, run directly by Node), what waits for you (`src/status.ts`), the plain sentence for every problem and change (`src/plainWords.ts`, `src/flipbook/whatChanged.ts`), a design's knobs (`src/tuning.ts`), names (`src/names.ts`), renaming a component across the scenes that use it, token flattening, aliases and compilation, the linter, stale detection, the folder browser and workspace switching, the demo a new sample workspace starts with (`tests/sample.test.js`), the file watcher and the events stream, reading the connected app (the scan, a component's sources, its classes, spec and demo), and storage: undo texts stored by content, and Clean up (what it removes and what is never touched); the desktop app's connector and window (`tests/desktop.test.js`); and the MCP server your own agent uses, its tools and the stdio bridge (`tests/mcp.test.js`, with what takes longest in `mcpSizes`, `mcpHealth` and `mcpFolders`). Each test file works in a new temporary folder (through `FLIPBOOK_WORKSPACE` and `FLIPBOOK_CONFIG_DIR`), never in your workspaces or your `~/.flipbook`, and none of them call a model.

Test files run at the same time, in the order of their names, and the tests in one file run one after another. A file that takes long and comes late in the alphabet keeps the whole run waiting, so long groups of tests have files of their own (`mcpSizes`, `designsApartAddresses`, `folderWatch`), with what they share in `tests/fixtures/`.
