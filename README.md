<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/pictures/logo-dark.webp">
  <img src="docs/pictures/logo-light.webp" width="640" alt="The Flipbook logo: a smiling pink sticky note flips over, and the word flipbook unfolds from it.">
</picture>

### You guide the design. Your agent carries it out.

A local design tool for the coding agent you already use.<br>
Ask for a screen, get up to four real designs, flip through them and keep the one you like.

[**Get started**](#get-started) &nbsp;·&nbsp; [**How it works**](#how-it-works) &nbsp;·&nbsp; [**Docs**](#docs) &nbsp;·&nbsp; [**License**](#license)

<br>

<img src="docs/pictures/flip.webp" width="100%" alt="Flipping through three designs of a plant care app in Flipbook: a sunny windowsill, a wall of plant portraits, and a week of pots to water.">

</div>

## How it works

**1. Ask your agent, in the chat you already have open.**

```text
Design the Today screen for Sprout, my plant care app.
It should make watering feel like fun, not a chore. Give me three.
```

**2. Flip through what it draws.** These are live React designs, not pictures: click them, resize them, try every state.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/pictures/side-by-side-dark.webp">
  <img src="docs/pictures/side-by-side-light.webp" width="100%" alt="Three designs of the same screen side by side, named The windowsill, Plant portraits and The week ahead. The first is marked as the agent's pick.">
</picture>

**3. Pick one.** Approve it and it joins your design system as plain files. Or leave a note, such as "A's layout with C's colors", and ask for another round. The ones you passed on stay in the round until you clear them out.

## What you get

### Light and dark, together

See both themes at once, at phone, tablet, laptop or monitor size.

<img src="docs/pictures/light-and-dark.webp" width="100%" alt="One design in light and dark, side by side.">

### A design system that keeps itself honest

Every component shows its use cases, edge cases and states on one page. Turn its options and tune its feel by hand. Change a token, and Flipbook tells you which designs deserve another look.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/pictures/component-dark.webp">
  <img src="docs/pictures/component-light.webp" width="100%" alt="A Button component with its use cases, options, tuning sliders and every state.">
</picture>

### Ideas to point your agent at

Browse flavors, libraries, references and motion patterns. Pin what you like to a mood board, and your agent sees it every round.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/pictures/ideas-dark.webp">
  <img src="docs/pictures/ideas-light.webp" width="100%" alt="The Explore ideas screen, with flavors such as Swiss grid, Editorial, Terminal and Bauhaus.">
</picture>

### And the rest

| | |
| --- | --- |
| **Your app's real components** | Link your React app and designs use its own buttons, menus and frame. Nothing is copied. |
| **Every version kept** | Go back to any earlier look of anything you approved. |
| **Checked as it is drawn** | Flipbook lints each design and renders it to catch overlap, clipping and overflow. |
| **Plain files** | Tokens, rules and components live in a `.flipbook/` folder you can commit. No database. |
| **Local** | No account and no API key. Flipbook runs no AI model: you guide the design, and your own agent carries it out on its own plan. |

## Get started

You need [Node.js](https://nodejs.org) 22.12 or newer and an agent that speaks MCP, such as Claude Code or Codex.

```sh
git clone https://github.com/adameheaney/flipbook.git
cd flipbook
npm install
npm run build
npm start
```

Open **http://127.0.0.1:5199**. A short setup connects your agent and starts your first design.

> [!NOTE]
> **Flipbook is in beta.** It works, but expect rough edges, and things may change between versions. Please [report anything odd](https://github.com/adameheaney/flipbook/issues/new/choose).
>
> Installers for Windows, Mac and Linux are on the way. Until then you can also [build the desktop app](docs/desktop-app.md) yourself. Flipbook has only been tried on Windows 11 so far.

More ways to install it, every script and a five-minute tour are in [Install and first steps](docs/install.md).

> [!IMPORTANT]
> Flipbook runs the code your agent writes, kept apart from Flipbook and your files. Use agents and folders you trust. [What is stopped, and what is not](docs/limitations.md#how-designs-are-kept-apart).

## Docs

| Start here | Go deeper |
| --- | --- |
| [Install and first steps](docs/install.md) | [How designs are briefed and checked](docs/briefs-and-checks.md) |
| [Using Flipbook](docs/using-flipbook.md), screen by screen | [File formats](docs/file-formats.md) |
| [Use your own agent](docs/use-your-own-agent.md) | [Workspaces and files on disk](docs/workspaces.md) |
| [Where Flipbook fits](docs/where-flipbook-fits.md) next to Figma and Storybook | [Reference](docs/reference.md): settings and project layout |
| [The desktop app](docs/desktop-app.md) | [Known limitations](docs/limitations.md) |

The ideas and the research behind them: [flavors](docs/flavors.md), [libraries](docs/libraries.md), [references](docs/references.md) and [patterns](docs/patterns.md).

Found a problem, or have an idea? [Open an issue](https://github.com/adameheaney/flipbook/issues/new/choose). [Helping with Flipbook](CONTRIBUTING.md) says how they are handled, and when code is welcome. Security problems go [here, in private](SECURITY.md).

Working on Flipbook itself? Run `npm run dev`, and read [CLAUDE.md](CLAUDE.md), [AGENTS.md](AGENTS.md) or [GEMINI.md](GEMINI.md) first. Its website is in `site/` ([The website](docs/website.md)), and [Versions and releases](docs/releases.md) says how a new version is made.

## License

Flipbook is **source available** under the [PolyForm Shield License 1.0.0](LICENSE.md). Use it for anything, at work included, change it, and share it with the license and its notice. The one thing you may not do is use it to provide a product that competes with Flipbook, paid or free. The license text is what counts, not this summary.

The license covers the code. It gives no rights to the Flipbook name, its logo, the characters Flippy and Booky, or the design and artwork of its website. If you share a changed version, take those out and give it its own name. The logos of other products on the website belong to their owners.
