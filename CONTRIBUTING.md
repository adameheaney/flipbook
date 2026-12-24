# Helping with Flipbook

Thank you. The most useful things are telling us what went wrong and what you were trying to do.

## Report a problem or an idea

[Open an issue](https://github.com/adameheaney/flipbook/issues/new/choose) and pick the form that fits. Search first: if it's already there, a thumbs up on it counts. For a security problem, [follow these steps](SECURITY.md) instead.

In Flipbook, **Help**, then **When something's wrong**, then **Report a problem** opens the form with your version and computer filled in.

## Code

**Please ask before you write any.** Code is only taken when it was agreed on in an issue first. Other pull requests are closed, however good they are.

That's because one person looks after Flipbook, and because you keep the rights to what you write. We need to settle those rights before your code goes in. You can always change your own copy, within [the license](LICENSE.md).

When we've agreed on a change:

1. Read [CLAUDE.md](CLAUDE.md), [AGENTS.md](AGENTS.md) or [GEMINI.md](GEMINI.md). They have the same rules, for people and agents.
2. Run `npm install`, then `npm run dev`.
3. Keep it to one change, with a test for new logic and the docs updated.
4. Run `npm run check` before you open the pull request.

## How issues are handled

| Label | Means |
| --- | --- |
| `new` | Nobody has looked at it yet |
| `bug`, `idea`, `question` | What it is |
| `needs info` | We asked you something. It closes after three quiet weeks, and your answer takes the label off |
| `windows`, `mac`, `linux` | It only happens there |

An issue with a milestone, such as 0.2.0, is planned for that version. One without is not planned yet. Bugs are never closed only because they're old. [Versions and releases](docs/releases.md) says what the numbers mean.
