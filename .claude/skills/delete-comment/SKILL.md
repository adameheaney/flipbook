---
name: delete-comment
description: Clear the code comments under a path in Flipbook. Sort each comment as tautology, stale, excuse or decision record; move decisions into the docs/ page that covers them, file an issue for each excuse, delete every comment with the stripper, and lower the comment baseline. Use when asked to delete, clear, strip or sort comments, or when the comment ratchet fails.
argument-hint: "[path ...]  (default: every file still in scripts/comment-baseline.json)"
---

# /delete-comment

Flipbook keeps no code comments (see CLAUDE.md). `npm test` holds every file to its count in
`scripts/comment-baseline.json`, which only goes down. This skill clears the comments under the paths given in
`$ARGUMENTS`, or, with none, everything still listed in the baseline. Any part left for later stays in the baseline,
so a partial pass is safe.

## 0. Set up

- Work in your own worktree and branch from an up-to-date `origin/main` (`git fetch` first), named after the area
  (`comments-src-views`). Link `node_modules` from the main checkout with a junction.
- Find what is left: `node -e "import('./scripts/comments.mjs').then(m=>console.log(m.currentCounts()))"`.
- Only directives a tool reads are exempt (`@ts-expect-error`, `/// <reference>`, `@vite-ignore`, `#__PURE__`); the
  scripts already leave them alone.

## 1. Sort every comment

For each comment block, read the code it sits on and pick one category:

| Category | Means | Action |
|---|---|---|
| Tautology | Repeats what the code, a name or a type already says. Banners and section headers count. | Delete. |
| Stale | Describes code, behavior or plans that no longer match. | Delete. |
| Excuse | Covers a shortcut, hack, workaround, known bug, TODO, "for now", or text kept in step by hand. | Delete and file an issue for the real fix. |
| Decision record | Something a reader could not work out from the code and might undo: why not the obvious way, what an outside system does, an invariant others rely on, a measured number, a dropped alternative. | Move into the docs/ page that covers it, then delete. |
| Test intent (`tests/` only) | Says what a test checks or why. | Fold it into the test's title, then delete. |

Be strict: a long, well written paraphrase of the code is still a tautology. Only the non-obvious half of a mixed
comment goes to a doc.

For more than a few hundred comments, split the files into disjoint groups and give each to an Opus subagent with a
written brief: extract every block with its file and line into a JSON file per group, have each agent write one
JSON entry per block (`category`, plus `doc` as an existing `docs/` page or `CLAUDE.md`, `decision`, `excuse`,
`issue` as `#N` or `new:title`). Subagents never open a browser, never commit, and only edit test titles in their own
test files. Include the list of `docs/` pages and the open issues (`gh issue list`) in the brief so they reuse them.

## 2. File the excuses

Merge the excuses by underlying problem. For each, either comment on an open issue that already covers it, or open
one with `gh issue create` (label `bug` or `enhancement`) naming the files and the fix. Keep the issue numbers for the
PR description.

## 3. Record the decisions

There is no ADR folder. Put each decision in the `docs/` page that already covers that area (a check in
`docs/briefs-and-checks.md`, a file's shape in `docs/file-formats.md`, an MCP tool in `docs/reference.md`), written
as how Flipbook works today, not as history. A rule for whoever changes the code goes in `CLAUDE.md` instead. Check the
statement against the code before writing it, and correct any nearby text it contradicts. Parallel writers each own
their own pages.

## 4. Strip and lower the baseline

```
npm run comments:strip <path ...>
npm run comments:baseline
npm run check
```

The stripper refuses any script whose syntax tree would change and any CSS comment between two tokens, and writes
nothing if a file is refused: fix that comment by hand. If CLAUDE.md says which files still have comments,
update that sentence.

## 5. Review and land

- Have an Opus agent (no browser) review the diff against the sorting output: decisions that were deleted without
  reaching a doc, doc statements that do not match the code, excuses without an issue, test renames that changed
  meaning.
- Read the full diff yourself. Commit per folder with messages that say what changed and why.
- Open the PR against `main` with the counts per category, the docs that gained decisions, the issues filed or extended, the lines
  removed, and what was left in the baseline and why.
