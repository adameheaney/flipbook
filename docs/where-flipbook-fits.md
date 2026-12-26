# Where Flipbook fits

What Flipbook is for, who it is for, and how it sits next to the tools you may already use. Back to the [README](../README.md).

## In one line

Flipbook is where a small app's design system gets decided: you and your own agent try many options and directions, and what you approve becomes one cohesive system that the app's code then follows.

## Who it is for

Small developers building small things: an internal tool, an app for yourself, an app you want to publish. You may not have a designer, and you do not want to spend weeks on a design system, but you want the app to look like one person designed it on purpose.

Flipbook is for one person and their agent, on their own machine. Others can read what you decided, or open the same design system in their own Flipbook ([it is plain files you can commit](workspaces.md)), but Flipbook itself runs only on your machine, for one person ([Known limitations](limitations.md)). There are no accounts and no hosted version. To show someone a design, [save it as a file](using-flipbook.md#sharing-a-design) and send it.

## What it does for you

- **Options, not one answer.** A design round gives one to four variants, each drawn live in every example and state, side by side. Your agent says which one it would pick, and why. You approve one, or ask it to refine one or combine two.
- **Directions to choose from.** **Explore ideas** has flavors (design directions), free component libraries rebuilt in your tokens, references and motion patterns, each one a request away. A tokens round tries different sets of token changes (colors, type, spacing) on your approved designs (or on a sample, before you have any), and nothing changes until you approve one.
- **Cohesion that holds.** Everything is built from your tokens (once you have some) and rules, and every new design is asked to build on what you already approved. Change a token and the approved designs that use it are listed in Activity under **Worth another look**. Rules can carry a check, and the linter shows which designs break them.
- **Nothing is lost.** Every change made in Flipbook or by your agent with its tools keeps the design, the tokens, the rules, the product description and the design brief as they were, and you can go back to any version.

## How it fits together

- **The workspace is the source of truth for design decisions.** Tokens, rules, the product description, the design brief and the approved components, scenes and app shells live as plain files in the workspace ([File formats](file-formats.md)). When the app and the workspace disagree about how something should look, the workspace is what was decided.
- **Your app's code implements those decisions.** Flipbook does not change your app's code: everything it writes in your app's folder stays in its own `.flipbook/` folder ([Workspaces](workspaces.md)). When a design is approved, building it into your app's own code is a separate request you make to your agent. Once it is built, the agent links the design, and Flipbook shows the app's own code in place of its copy, so there is one version to keep. Flipbook's tools say so to the agent too.
- **You guide the design, and your agent carries it out.** Flipbook runs no model. Your agent (Claude Code, for example) connects over MCP, writes the variants and changes the tokens and rules when you ask. Flipbook renders, lints, checks and stores ([Use your own agent](use-your-own-agent.md)).
- **An existing app is linked, not imported.** If you already have a React app, your agent maps its tokens onto Flipbook's standard roles and links its components and app shell. Flipbook draws them from the app's own files and copies nothing, so new designs start from what the app looks like now ([Linking your app](use-your-own-agent.md#using-the-apps-real-components)).

```
your words, tokens, rules  ──▶  design rounds with your agent  ──▶  approved designs in the workspace
(and an existing app, connected)      (you pick)                          │
                                                                          ▼
                                                     your agent builds them into the app, when you ask
```

## Next to the tools you know

| Tool | What it is for | How Flipbook differs |
| --- | --- | --- |
| Figma | Drawing what the UI should look like | Your agent writes real React from your tokens, and you judge it rendered live, in every state |
| Storybook | Showing and documenting components that already exist in your code | Flipbook is where the components are made and changed; Storybook shows what is already in the app |
| zeroheight, Supernova | Design system documentation you write by hand | In Flipbook the tokens and rules you read are the same ones your agent is briefed with in every design round |
| v0, Lovable, one-off generated pages | Generating a UI once | Flipbook keeps the system, so each new design builds on what you approved and is checked against it |
| Tokens Studio | Managing tokens | Tokens are one part of Flipbook; a change to one flags the designs that use it |
| Your app's repository | The real product | Flipbook sits before it: designs use its own components, and your agent builds approved designs back into it when you ask |

## What Flipbook is not

- **Not your app.** The components it holds are designs to pick from and build from. Flipbook does not deploy, run or change your app.
- **Not a drawing tool.** There is no canvas to draw on by hand; designs are code your agent writes, and you steer them with words, picks and tuning knobs.
- **Not an AI service.** It makes no model calls and holds no keys. Your agent runs as it always does.
- **Not for a team, yet.** One person on their own machine ([Known limitations](limitations.md)).
