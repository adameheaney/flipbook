<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/pictures/logo-dark.webp">
  <img src="docs/pictures/logo-light.webp" width="640" alt="The Flipbook logo: a smiling pink sticky note flips over, and the word flipbook unfolds from it.">
</picture>

### You guide the design. Your agent carries it out.

A local design tool for the coding agent you already use.<br>
Ask for a screen, get up to four real designs, flip through them and keep the one you like.

[**Download**](#get-flipbook) &nbsp;·&nbsp; [**How it works**](#how-it-works) &nbsp;·&nbsp; [**Docs**](#docs) &nbsp;·&nbsp; [**License**](#license)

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

## Get Flipbook

Flipbook is an app for your computer. It's free, and there's no account to make.

| Your computer | Download |
| --- | --- |
| Windows | [**Flipbook-Setup.exe**](https://github.com/adameheaney/flipbook/releases/latest/download/Flipbook-Setup.exe) |
| Mac with Apple silicon (M1 or newer) | [**Flipbook-Mac-Apple-silicon.dmg**](https://github.com/adameheaney/flipbook/releases/latest/download/Flipbook-Mac-Apple-silicon.dmg) |
| Mac with Intel | [**Flipbook-Mac-Intel.dmg**](https://github.com/adameheaney/flipbook/releases/latest/download/Flipbook-Mac-Intel.dmg) |
| Ubuntu, Debian and systems based on them, on Intel or AMD | [**Flipbook-Linux.deb**](https://github.com/adameheaney/flipbook/releases/latest/download/Flipbook-Linux.deb) |

1. **Install it and open it.** Your computer may warn you, because Flipbook isn't signed yet. On Windows, choose **More info**, then **Run anyway**. On a Mac, drag it into Applications and open it, then choose **Open Anyway** in **System Settings**, under **Privacy & Security**.
2. **Connect your agent.** Press **Connect** next to Claude Code, Codex or Antigravity. [Other agents](docs/use-your-own-agent.md) work too.
3. **Start a new chat in your agent** and ask for a screen.

**Or let your agent do it.** Paste this into its chat:

```text
Install Flipbook on this computer and connect yourself to it. It's a design tool that runs on my computer.

The steps are here. Read them first, and tell me what you're about to do:
https://github.com/adameheaney/flipbook/blob/main/docs/install-with-an-agent.md

It isn't signed yet, so if my computer stops it, tell me what to press. Don't turn off any protection.
```

> [!NOTE]
> **Flipbook is in beta.** It works, but expect rough edges, and things may change between versions. So far, people have only used it on Windows. The Mac and Linux apps have only been through an automatic check. Please [report anything odd](https://github.com/adameheaney/flipbook/issues/new/choose).

> [!IMPORTANT]
> Flipbook runs the code your agent writes, kept apart from Flipbook and your files. Use agents and folders you trust. [What is stopped, and what is not](docs/limitations.md#how-designs-are-kept-apart).

New to it? Take [the five-minute tour](docs/install.md#your-first-five-minutes). You can also [run Flipbook from its code](docs/install.md#run-it-from-the-code), in your browser.

## What you get

### Light and dark, together

See both themes at once, at phone, tablet, laptop or monitor size.

<img src="docs/pictures/light-and-dark.webp" width="100%" alt="One design in light and dark, side by side.">

### A design system that keeps itself honest

Every component shows its use cases, edge cases and states on one page. Turn its options and tune its feel by hand. Change a token, and Flipbook tells you which designs deserve another look.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/pictures/component-dark.webp">
  <img src="docs/pictures/component-light.webp" width="100%" alt="A Button component with each use case beside its advice, and its options at the side.">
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

## Docs

| Start here | Go deeper |
| --- | --- |
| [Install and first steps](docs/install.md) | [How designs are briefed and checked](docs/briefs-and-checks.md) |
| [Using Flipbook](docs/using-flipbook.md), screen by screen | [File formats](docs/file-formats.md) |
| [Use your own agent](docs/use-your-own-agent.md) | [Workspaces and files on disk](docs/workspaces.md) |
| [Where Flipbook fits](docs/where-flipbook-fits.md) next to Figma and Storybook | [Reference](docs/reference.md): settings and project layout |
| [The desktop app](docs/desktop-app.md) | [Known limitations](docs/limitations.md) |

The ideas and the research behind them: [flavors](docs/flavors.md), [libraries](docs/libraries.md), [references](docs/references.md) and [patterns](docs/patterns.md).

Found a problem, or have an idea? [Open an issue](https://github.com/adameheaney/flipbook/issues/new/choose). [Helping with Flipbook](CONTRIBUTING.md) says how they are handled. Security problems go [here, in private](SECURITY.md).

Working on Flipbook itself? Run `npm run dev` for quick edits and `npm run desktop` to see them in the desktop app, and read [CLAUDE.md](CLAUDE.md), [AGENTS.md](AGENTS.md) or [GEMINI.md](GEMINI.md) first. Its website is in `site/` ([The website](docs/website.md)), and [Versions and releases](docs/releases.md) says how a new version is made.

## License

Flipbook is **source available** under the [PolyForm Internal Use License 1.0.0](LICENSE.md), with a few extra permissions at the end of that file. Use it for your own projects, at work and for clients, and change your own copy. You may not share Flipbook itself, changed or not: send people here instead. What you design with it is yours to use, share and sell. The license text is what counts, not this summary.

The license covers the code. It gives no rights to the Flipbook name, its logo, the characters Flippy and Booky, or the design and artwork of its website. The logos and screens of other products, on the website and in **Explore ideas**, belong to their owners.
