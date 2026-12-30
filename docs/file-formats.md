# File formats

The files a workspace is made of, field by field. Back to the [README](../README.md).

## tokens.json

Design tokens in the [W3C Design Tokens](https://www.designtokens.org/) format. Groups nest; a token is an object with `$value`, `$type` and an optional `$description`. A value can point at another token as `{group.name}`.

```json
{
  "color": {
    "blue": { "600": { "$value": "#2563eb", "$type": "color" } },
    "accent": { "$value": "{color.blue.600}", "$type": "color", "$description": "Primary actions" }
  },
  "motion": {
    "duration": { "fast": { "$value": "120ms", "$type": "duration" } },
    "easing": { "standard": { "$value": "cubic-bezier(0.2, 0, 0, 1)", "$type": "cubicBezier" } }
  }
}
```

A token can also have a value for the dark theme. It sits in the format's own place for extra data, so the file stays valid for other tools:

```json
"bg": { "$value": "{color.neutral.0}", "$type": "color", "$extensions": { "mode": { "dark": "{color.neutral.900}" } } }
```

A token brought in from the connected repository records the custom property names the repository has for it, in the same place, as `$extensions.from`:

```json
"accent": { "$value": "#2563eb", "$type": "color", "$extensions": { "from": ["--primary", "--brand"] } }
```

In designs that use the connected app's components, Flipbook gives each of those names the token's value (`var(--primary)` gets the value of `var(--color-accent)`), so each name belongs to one token. Your agent sets them with `"from": { "color.accent": ["--primary"] }` in a `flipbook_set_tokens` patch (`null` clears them); a patch that gives one name to two tokens is refused, and when the file itself does, the first token has it. A token with no `from` whose description says `From <file> --name` counts as having that name.

A token with no dark value is the same in dark, or follows the token it points at, so in practice the role tokens (background, surface, text, border, accent) get dark values and the palette steps do not. The Tokens page shows both values side by side and edits them one at a time. Your agent sets dark values with `"dark": { "color.bg": "#101012" }` in a `flipbook_set_tokens` patch, or both values at once with `"set": { "color.bg": ["#ffffff", "#101012"] }`. That short form is for a color or a shadow; any token that exists or is a standard role can also be set to its value alone (`"set": { "layer.overlay": 40 }`), and its dark value then stays as it was. A new token that is not a standard role needs its `$type`, so it takes the long form. `tokens.json` itself always holds the long form. A design is shown in light, in dark, or in both at once, and "needs review" covers both: a design is stale when a token it uses changed in either theme.

A value with no type of its own in the format is kept as CSS text: a gradient is type `gradient` (`"repeating-linear-gradient(135deg, {color.hatch-ink} 0 1.5px, transparent 1.5px 5px)"`), a border style (`"dashed"`) is type `strokeStyle`, a font style (`"italic"`) is type `fontStyle`, and a keyword (`"tabular-nums"`, `"uppercase"`) or an image written into the stylesheet (`url("data:image/svg+xml,...")`) is type `other`. Braces in a value always mean a reference, so an image written as text spells them `%7B` and `%7D`.

The fonts designs are drawn in sit in the format's place for extra data at the top of the file, as `$extensions.fonts`:

```json
"$extensions": {
  "fonts": [
    { "family": "Inter Variable", "package": "@fontsource-variable/inter", "file": "index.css" },
    { "family": "Brand Sans", "src": ["src/fonts/brand.woff2"], "weight": "400 700", "style": "normal" }
  ]
}
```

Each font is one of two kinds. A **package** font names an npm package and the stylesheet in it that holds its `@font-face` rules (`file`, `index.css` when left out), such as a Fontsource package; Flipbook looks for the package in the connected repository's `node_modules` (and in each folder above it, as Node does), then in Flipbook's own. A **file** font names font files in the connected repository (`src`, paths from its root, each a `.woff2`, `.woff`, `.ttf` or `.otf`), with an optional `weight`, `style` and `unicodeRange` as CSS writes them. `family` is the name the font tokens use. Your agent sets it with `"fonts": [...]` in a `flipbook_set_tokens` patch, which replaces the whole list; a list that leaves out a family the workspace has (`[]` leaves out all) is refused unless the call names that family in `leaveOut`. The answer names the fonts Flipbook cannot find (`fontsMissing`), which draw in the next typeface of the stack. A tokens round cannot change the list, and approving one keeps it. There are at most 40 fonts: a patch with more than 40, or with one that is not either kind, is refused, and a font in the file that is not either kind is skipped.

Flipbook checks the file every time it reads or saves it, and reports what it finds on the Tokens page and in `flipbook_overview`'s health:

- **Errors.** A token with a `$value` and tokens inside it, a `$value` that is not text or a number, a `$type` that is not text, a dark value that is not text, a misspelled `$value` (such as `$vaule`), and tokens whose aliases point to each other in a loop (in light or in dark).
- **Warnings.** An alias to a path that is not a token, a token whose whole value is an alias to a token of another `$type` (`other` and a missing type match anything), and a color that starts with `#` and is not one (`#12g`).

A save that adds an error the file did not have is refused, and so is one that adds an alias to a token that does not exist, with the problem in the answer; an error already in the file does not block a change to something else. When `tokens.json` does not parse, Flipbook keeps the last `tokens.css` and `tokens.ts`, shows no tokens, and refuses every token change, round start, approval and review until it parses. Two things replace it then: `flipbook_set_tokens` with the whole file as `tokens`, and restoring an earlier version of the tokens in the app (`flipbook_restore_version` refuses it, since no version keeps the text it would replace). Either one refuses a file with any error, and first copies the text that does not parse to `tokens.json.broken` in the workspace folder, replacing an earlier copy.

### Standard roles

Flipbook has 133 standard token names, by job. Designs use the role that fits before any other token, so every design in a workspace reads the same ones. `flipbook_guide` topic `"roles"` gives each one's type and what it is for, and marks the ones the workspace lacks.

| Group | Tokens |
| --- | --- |
| Surfaces | `color.bg`, `color.surface`, `color.surface-sunken`, `color.surface-raised`, `color.surface-inverse`, `color.surface-disabled`, `color.backdrop`, `color.skeleton` |
| Text colors | `color.text`, `color.text-muted`, `color.text-subtle`, `color.text-disabled`, `color.text-inverse`, `color.link` |
| Lines | `color.border`, `color.border-strong`, `color.focus` |
| Accent | `color.accent`, `color.accent-hover`, `color.accent-pressed`, `color.on-accent`, `color.accent-soft`, `color.accent-text` |
| Status | `color.danger`, `color.danger-soft`, `color.danger-text`, `color.danger-border`, `color.on-danger`, `color.danger-hover`, `color.success`, `color.success-soft`, `color.success-text`, `color.success-border`, `color.on-success`, `color.warning`, `color.warning-soft`, `color.warning-text`, `color.warning-border`, `color.on-warning`, `color.info`, `color.info-soft`, `color.info-text`, `color.info-border`, `color.on-info` |
| Text styles | `text.display.size`, `text.display.weight`, `text.display.line`, `text.page-title.size`, `text.page-title.weight`, `text.page-title.line`, `text.section-title.size`, `text.section-title.weight`, `text.section-title.line`, `text.card-title.size`, `text.card-title.weight`, `text.card-title.line`, `text.body-lg.size`, `text.body-lg.weight`, `text.body-lg.line`, `text.body.size`, `text.body.weight`, `text.body.line`, `text.body-sm.size`, `text.body-sm.weight`, `text.body-sm.line`, `text.label.size`, `text.label.weight`, `text.label.line`, `text.caption.size`, `text.caption.weight`, `text.caption.line`, `text.code.size`, `text.code.weight`, `text.code.line` |
| Fonts | `font.family.sans`, `font.family.heading`, `font.family.mono` |
| Shadows | `shadow.card`, `shadow.popover`, `shadow.dialog` |
| Motion | `motion.duration.hover`, `motion.duration.enter`, `motion.duration.exit`, `motion.duration.move`, `motion.easing.hover`, `motion.easing.enter`, `motion.easing.exit`, `motion.easing.move` |
| Shape | `control.radius`, `surface.radius`, `overlay.radius`, `border.width`, `border.width-selected`, `focus.ring-width`, `focus.ring-offset` |
| Controls | `control.height.sm`, `control.height.md`, `control.height.lg`, `control.padding-inline.sm`, `control.padding-inline.md`, `control.padding-inline.lg`, `control.icon.sm`, `control.icon.md`, `control.icon.lg`, `control.font-size.sm`, `control.font-size.md`, `control.font-size.lg`, `control.gap`, `control.hit-min` |
| Spacing | `inset.sm`, `inset.md`, `inset.lg`, `inset.xl`, `gap.tight`, `gap.related`, `gap.group`, `gap.section`, `row.height` |
| Layout | `page.padding`, `page.max-width`, `overlay.width.sm`, `overlay.width.md`, `overlay.width.lg` |
| States | `state.hover`, `state.pressed`, `state.selected`, `state.disabled-opacity` |
| Layers | `layer.raised`, `layer.sticky`, `layer.dropdown`, `layer.overlay`, `layer.toast`, `layer.tooltip` |

A role holds a raw value or points at another token. Any other token (palette steps, a spacing scale, a product's own groups) is allowed beside the roles. A workspace needs no tokens at all: with an empty `tokens.json`, rounds start and designs use plain CSS values. A missing role is only reported, on the Tokens page (**Show N not set**) and in `flipbook_overview`: it is not a problem with the file and never blocks a save, a round or an approval. In a patch, a new role needs no `$type`: Flipbook knows it.

### What Flipbook makes from it

Flipbook compiles `tokens.json` into two files beside it. Do not edit them by hand.

- `tokens.css`: the fonts first, then one CSS custom property per token on `:root`: the standard roles by group, then the other tokens, each with a comment on what it is for (its `$description`, or the role's own note). Each is named after its path with dashes (`color.blue.600` becomes `--color-blue-600`). A package font becomes `@import url("/api/fonts/package/<package>/<file>")` and a file font an `@font-face` rule with `src: url("/api/fonts/repo/<path>")`: Flipbook's own server serves those, from this machine only, and only the files of the fonts listed, never through a link that leads out of the repository or the package, so the fonts load in Flipbook's previews and nowhere else. A past version of the tokens, shown to compare, loads its own fonts the same way under `/api/fonts/at/<version>/`. Aliases become `var()` references, so `--color-accent: var(--color-blue-600)`. Dark values follow in a `[data-theme="dark"]` block, which applies wherever that attribute is set on the root element; a workspace with no dark values gets no such block. Every preview loads this file, and a preview's page text is in the `font.family.sans` token's font (`var(--font-family-sans)`), or the system's sans-serif font when there is no such token.
- `tokens.ts`: `motionTokens` for Motion. Tokens of type `duration` (in `ms` or `s`) become seconds in `motionTokens.duration`, and `cubicBezier` tokens become arrays in `motionTokens.easing`. Both are keyed by the last part of the path in camelCase (`motion.duration.extra-fast` becomes `motionTokens.duration.extraFast`), so two duration tokens with the same last part collide.

## library.json

Which of the connected app's components stay off the Components page: `{ "leaveOut": ["src/ui/Old.tsx#Old"] }`, each the file from the app's folder and the export. Flipbook writes it when a linked component is deleted, and when `flipbook_library` links the ones you picked: the others go on the list. Adding one by name takes it off. A component of the app that is neither linked nor on the list counts as new. Designs can import the ones on the list all the same.

## systems.json

Which saved design systems were added to this workspace, and what each brought. Flipbook writes it; do not edit it.

```json
{
  "night-market": {
    "name": "Night Market",
    "at": "2026-12-29T10:00:00.000Z",
    "items": { "component/Button": "88522916dc", "shell/Main": "168aa5f2f8" },
    "tokens": { "color.accent": "01f624cbad" },
    "rules": { "focus-visible": "bd7d32595d" }
  }
}
```

| Field | What it is |
| --- | --- |
| the key | The design system's folder name, its id |
| `name` | Its name |
| `at` | When it was last added here |
| `items` | `component/<Name>` or `shell/<Name>`, with a hash of the design's `.tsx` and `.css` files and what its `spec.json` says about the design (description, props, examples, states and so on; not its group, status or what it replaces). Two hashes, here and in the design system, when it was written here slightly differently |
| `tokens` | A token's path, with a hash of its value, dark value and type. Two hashes, here and in the design system, when it was written here with the plain value because the token it points at could not be added, or points back at it |
| `rules` | A rule's `id`, with a hash of the rule |

Something is listed once it was added, or was already the same here. When the design system is added again, a hash that still matches what is here means nobody edited it, so it can be updated; something listed that is no longer here counts as deleted. A renamed design is not followed: its old name counts as deleted.

## standards.json

The rules, as an array. A new workspace starts with an empty one:

```json
[{ "id": "icon-style", "title": "Outline icons", "rule": "Icons are lucide outline icons at the text's size.", "scope": "all" }]
```

`id` is kebab-case, `scope` is `all`, `component` or `page` (scenes and app shells). Rules go to your agent as text in the brief of every round in scope, each labeled with its strength. The linter's own checks are fixed in code (see [How designs are briefed and checked](briefs-and-checks.md#the-linter)); a rule with `check` adds one of its own.

A rule may also have:

| Field | Meaning |
| --- | --- |
| `level` | `must` (a hard constraint) or `prefer` (the default unless a request asks otherwise). Missing means `must`, so older files read as before. |
| `items` | PascalCase names of the components, scenes or app shells it applies to. Missing or empty means every item in its scope. |
| `source` | Where it came from: `{ "by": "person" \| "agent", "said": "the person's own words", "at": "2026-12-15" }`. `said` is kept to 300 characters. Your agent cannot record `"by": "person"`: a rule it adds or changes is saved as `"agent"`. |
| `check` | `{ "pattern": "cursor:\\s*pointer", "message": "No pointer cursor" }`. A JavaScript regular expression the linter flags, as `rule:<id>`, in the CSS and TSX of every design the rule applies to. A pattern that does not compile, or that repeats a group that itself repeats (such as `(\s*)*`), is refused when the rules are saved; `message` is kept to 300 characters. |

```json
{ "id": "avatar-no-pointer", "title": "No pointer cursor on Avatar", "rule": "Avatar keeps the default cursor.", "scope": "component", "level": "prefer", "items": ["Avatar"], "source": { "by": "agent", "said": "the avatar shouldn't get the hand cursor", "at": "2026-12-15" }, "check": { "pattern": "cursor:\\s*pointer" } }
```

Saving drops unknown fields, trims the `id`, `items`, `source` and the check's `message`, and removes repeated `items`. Two rules with the same `id` are refused.

## design-brief.md

Optional, beside `product.md`: a few paragraphs of prose about what the design system is going for and why, and how that shows in type, color, space, shape, motion and interaction. It has no required shape. The Design brief page asks for four parts, each saved as a `##` heading: `The feeling`, `Look`, `Motion` and `Stay away from`. You write it there, or your agent edits the file; the agent writes only from what you have said or asked for. It goes in the brief of every round. It has versions like `product.md` (`versions/design-brief/`), and edits on the Design brief page have Undo; the agent takes back its own changes by writing the text again, or restores an earlier version when the person asks.

## design-guide.md

Optional, beside `product.md`: the workspace's own design guide, plain Markdown with no required shape, at most 8,000 characters read. Without it, rounds carry Flipbook's built-in guide. **Copy it** in Settings, under **Your agent**, writes Flipbook's guide here as a starting point (one step, with Undo); the person then edits it in their own editor. While it has text, every component, scene and app shell round carries it in place of Flipbook's, ranked last: the request, tokens, rules, design brief, product description and the round's directions all win over it. With the guide turned off in Settings, no round carries it. The agent edits it only from what the person said or asked for, and `flipbook_guide` topic `"guide"` gives the guide in use.

## product.md

The product description: the product's audience, personality, voice and look, as plain Markdown, beside `tokens.json` and `standards.json`. It has no required shape. A first line that is a level one heading, `# Night Market`, is the name of the product: Flipbook shows it as the workspace's name. Keep it when you write the rest. A file with only that line counts as not written yet. The Product page asks for these four parts, and saves each answer under its `##` heading. A part with no answer is not in the file, and any other heading is fine too:

```markdown
## What it is

*What it is, in a sentence or two.*

## Who it is for

*Who opens it, and what they are trying to get done.*

## How it speaks

*If it were a person, how it would talk.*

## What matters most

*What should always come first.*
```

The whole file goes in the brief of every component, scene and app shell, revisions included. Your own agent reads the file and edits it, only from what you have said or asked for ([Use your own agent](use-your-own-agent.md)). It is direction to follow; where it and the tokens or rules disagree, the tokens and rules win. An empty or missing file means no product description. Like a rule, and unlike a token, a change to it does not flag approved designs for review. It has versions like the tokens and the rules (`versions/product/`), and edits on the Product page have Undo; Flipbook's Undo never takes back a change the agent made.

## flavors.json

Optional, at the root of the workspace: the flavors you added yourself in **Explore ideas** (the built-in ones ship with Flipbook, see [Flavors](flavors.md)). Delete the file to have none.

```json
{ "flavors": [{ "id": "y-warm-editorial", "name": "Warm editorial", "line": "Editorial, but friendly.", "guidance": "Large serif headings, cream surfaces, one warm accent used for prices only." }] }
```

`id` is lowercase letters, digits and hyphens and must not be the id of a built-in flavor; `name` is at most 40 characters; `line` is what a card shows under the name (optional); `guidance` is what the designer is told, at most 2,000 characters. An entry without a name or guidance is ignored.

## libraries.json, references.json and patterns.json

Optional, at the root of the workspace, beside `flavors.json`: the libraries, references and patterns you added yourself in **Explore ideas** (the built-in ones ship with Flipbook, see [Libraries](libraries.md) and [References](references.md) and [Patterns](patterns.md)). Delete a file to have none of that type.

```json
{ "libraries": [{ "id": "yl-acme-ui", "name": "Acme UI", "link": "https://ui.acme.example", "line": "Our in-house kit.", "guidance": "Pill buttons, inputs with a bottom border only, one teal accent for the primary action." }] }
```

```json
{ "references": [{ "id": "yr-field-notes", "name": "Field Notes app", "link": "", "line": "Calm, paper-like journaling.", "guidance": "Cream surfaces, a serif for entries, dates in small caps, no shadows." }] }
```

The fields are those of `flavors.json` plus `link`, an `http` or `https` address of at most 300 characters, or `""` for none, which goes in the brief with the guidance (the built-in ones carry their home page the same way). An `id` starts with `yl-` in `libraries.json`, `yr-` in `references.json` and `yp-` in `patterns.json` (an entry without its prefix is ignored, so an id never names two types), then lowercase letters, digits and hyphens, and must not be the id of a built-in entry. A name is unique across flavors, libraries, references and patterns. Each file keeps at most 40 entries; Flipbook reads the first 40.

## board.json and board/

Optional, at the root of the workspace: the mood board, what the person likes. `board.json` lists the pins and `board/` holds their images. The person pins on the Mood board page and from **Explore ideas**. You pin only when the person asks: save the image in `board/`, then add an entry to `pins`. There is no tool for it and no limit on how many pins a board holds.

```json
{
  "pins": [
    { "id": "pricing-table", "title": "Pricing table with quiet dividers", "image": "pricing-table.png", "link": "https://example.com/pricing", "source": "Mobbin", "note": "Hairline dividers instead of cards, one accent on the plan we recommend." },
    { "id": "linear", "pick": "linear", "type": "reference", "title": "Linear", "note": "The density, not the dark theme." }
  ]
}
```

A pin is one of two kinds:

- **A find**, something from outside Flipbook. `title` says what it is, at most 120 characters. `image` is the name of a file in `board/`, with no folder: it starts with a letter or digit, then the letters a to z in either case, digits, dots, dashes and underscores, at most 120 characters before the ending, which is `.png`, `.jpg`, `.jpeg`, `.webp`, `.gif` or `.svg`. Keep an image at 5 MB or less, which is as large as an agent opens reliably; the app refuses a larger one. `link` is an `http` or `https` address of at most 300 characters. `source` says where it came from, such as the tool you found it with, at most 60 characters. A find needs at least one of `title`, `image` and `link`: with no `title`, the image's name or the link's host stands in.
- **A pick**, a flavor, library, reference or pattern from **Explore ideas**. `pick` is its id, `type` is `"flavor"`, `"library"`, `"reference"` or `"pattern"`, and `title` is its name, kept so the file reads on its own. A pick whose id Flipbook no longer knows still shows, by its `title`; with no `title` it is left out. `flipbook_guide` with the topic for its type and the id gives its guidance.

Both kinds take `note`, one line on what the person likes about it, at most 1,000 characters. Write one: on a large board it is how a later round chooses which images to open. `id` starts with a lowercase letter or digit, then lowercase letters, digits and hyphens, at most 40 characters, and is unique on the board. Leave it out, or give one that is not in that form or is already taken, and Flipbook derives one from the title (from the `pick` id for a pick) and writes it into the file the next time the person adds, changes or removes a pin in the app. Fields Flipbook does not know are kept, on a pin and beside `pins`; the app changes only the fields the person changed, so a `link` or `image` it could not read stays as you wrote it.

Flipbook reads the file again whenever it changes. An entry it cannot read is left out of the app, an image that is not in `board/` shows as missing, and `flipbook_overview` lists both under `moodBoard.problems`. When the file is not `{"pins": [...]}`, nothing is read and the app does not write to it until it is fixed.

Every round's brief points at the board when it has pins; it never pastes them. Read `board.json` before you write, then open the images that bear on the design. Borrow the ideas and rebuild them in the workspace's tokens; never copy a logo, a name or an asset. The request, the tokens and the rules win where they disagree. The person's changes in the app have Undo; yours do not, so take a pin back by removing its entry. Clean up removes an image in `board/` that no pin names once it is an hour old, so add the entry soon after you save the image.

## flows/

A flow is a set of scenes that belong together, such as signing up. Flipbook shows them on one canvas and the person walks through them by clicking the designs' own links. Each flow is one file, `flows/<id>.json`, which `flipbook_flow` writes; `<id>` is lowercase letters, digits and dashes, and does not change when the flow is renamed.

```json
{
  "name": "Getting started",
  "size": "phone",
  "pages": [
    { "scene": "SignIn", "path": "/sign-in", "next": [{ "to": "/plants", "when": "Continue" }] },
    { "scene": "PlantList", "path": "/plants", "label": "Your plants", "next": [{ "to": "/plants/[id]", "when": "A plant" }] },
    { "scene": "PlantDetails", "path": "/plants/[id]", "state": "thirsty" }
  ],
  "sample": { "name": "Maya", "invited": false }
}
```

- `name`: what the person calls it, at most 60 characters.
- `size`: the screen its pages are drawn at: `phone` (390 wide), `tablet` (768), `laptop` (1440, the default) or `monitor` (1920).
- `pages`: 1 to 24 pages, in order. A walkthrough starts at the first. Each has:
  - `scene`: the name of a scene in `pages/`. One that does not exist yet shows as a page not drawn yet. A scene can be in the flow more than once, with another `path` and `state`.
  - `path`: its address, starting with `/`, and different for each page. A part in brackets stands for any one part: `/plants/[id]` is also `/plants/42`. A page with the exact address goes first.
  - `label`: what it is called here. Default: the scene's name.
  - `state`: the id of one of the scene's examples or states to show. Default: its first.
  - `next`: where it leads, `[{ "to", "when" }]`, at most 12. `to` is an address and `when` a few words on what leads there. The canvas draws these as lines; when nearly every page leads to every other, as with a site's menu, it draws none. They change nothing about what a click does.
- `sample`: example values of what the pages share, by key: text of at most 500 characters, a number, `true` or `false`, at most 40 of them. A key is letters, digits, `.`, `_` and `-`, at most 40 characters, and starts with a letter. The person can change these while they look, so name every key the pages use.

**Links.** Write them as the app would: `<a href="/plants">`. In a walkthrough a click opens the page with that address, in the same flow. `useGo` does it from code: `const go = useGo(); go('/plants')`. A form's submit goes nowhere by itself, so call `event.preventDefault()` and `go` there. A linked app's own `next/link` and `useRouter().push` and `.replace` work too. A click whose own handler calls `event.preventDefault()` opens nothing. An address no page has says so, and the person can ask for that page. An address on another site opens nothing. Links to a part of the same page (`#faq`) scroll as before.

**What the pages share.** `useFlow` is `useState` with a key, and every page of the flow that uses the key sees the value:

```tsx
import { useFlow, useGo } from '@flow';

const [name, setName] = useFlow('name', '');
```

Use it only for what one page passes on to another, such as a name or a choice, and `useState` for the rest. The value is text, a number or `true` or `false`; a value of another kind than the start value is ignored. In a scene's own round, on its page and in the shared file of a single design or round there is no flow, so `useFlow` is a plain `useState` and `useGo` does nothing. Nothing that is typed is saved.

## A component, scene or app shell folder

Components live in `components/<Name>/`, scenes in `pages/<Name>/`, app shells in `shells/<Name>/`. Keep names unique across all three: the app refuses a name another kind has, but an item your agent creates is only checked against its own kind. `<Name>` is PascalCase letters and digits; when the person renames one in the app they can type any name and Flipbook converts it.

| File | What it is |
| --- | --- |
| `<Name>.tsx` | A React function component with a named export `<Name>` and an exported props type. It may import `react`, `react-dom`, `motion/react` and `lucide-react`, which Flipbook ships; any other package Node finds from the workspace folder (its own `node_modules`, or one above it such as the app's when the workspace sits in the app's repository, but not one Flipbook's own folder also sees; Node built-ins such as `fs` are not packages here; to add one, put it in a `package.json` in the workspace folder and run `npm install` there); other approved components, with the parts their files export, as `@ds/<Other>/<Other>`; `motionTokens` from `@tokens`; and `useFlow` and `useGo` from `@flow` ([flows/](#flows)). |
| `<Name>.css` | Plain CSS the component imports (`import './<Name>.css';` in `<Name>.tsx`). A `.css` with styles that no `.tsx` of the item imports never applies, and the linter reports it (`css-not-imported`). Class names start with `ds-` plus the name in kebab-case. Every color, space, radius, font, shadow, duration and easing is a `var(--token)`. In a workspace with no tokens they are plain CSS values, and a value that repeats is a private custom property, named with an underscore (`--_ink`). |
| `<Name>.demo.tsx` | Default-exports `Demo(props)`, which renders one instance of the component with realistic content and spreads `props` onto it. Flipbook renders this once per example and once per state, passing that example's or state's props. A scene's Demo is a clickable prototype: it keeps local state and passes handlers for the page's actions, so each click shows its result (a status changes, a note joins the list, a Toast appears), with no fetching, routing or saving. A scene's Demo that handles none of the page's callback props is reported (`dead-demo`). |
| `spec.json` | What the component is, how it can look and every state it can be in (below). |
| `checks.json` | What the rendered checks found in the approved design, written by Flipbook: `{ code, against, at, findings }`, and for a scene that uses approved components `drawn`. `code` is a hash of the design's code, `against` holds hashes of what the checks measured with (`tokens`: the resolved light values of every token the design and the approved components it imports use; `shell`: for a scene, its app shell; `uses`: the code of those imported components; `packages`: the installed version of each package other than react, react-dom, motion and lucide-react that the design and those components import, so installing or updating one checks it again; `app`: the files in the workspace's `app/` folder; `source`: the connected app's files that the design and those components import directly, not what those import in turn), `at` is when this `code` was first checked against this `against` (checking the same again leaves it), and `findings` is `[{ rule, text, cells? }]`. Carried over from the variant on approval, and written again in the background by Flipbook when `against` no longer matches. A check drawn from code that has changed since (an approval or a restored version in the meantime) is dropped, not written. On approval, findings of a variant checked with other tokens, or before Flipbook recorded the tokens a variant was checked with, are kept as not current. Findings whose `code` or `against` no longer match are not current: `flipbook_read` returns them with `current: false` and what `changed`. Rules are not part of `against`: they do not change what renders. `drawn` is what Flipbook knows of a scene's drawing: `base` holds the hash of each component the scene is known to look right with, `last` the components of the last drawing (`unsure` when there was nothing to compare it with), `code` a hash of the scene's own code, `of` a hash of the `builtAgainst.components` they belong to, and each `id` names a drawing. How a drawing looked is kept outside the workspace, because it depends on the computer's fonts. When a component changed and the scene still draws the same, `base` moves on to the new code; when the scene's own code changed, `base` follows the components it uses now. |

The folder may also hold other `.tsx` and `.css` files the component imports.

### A variant's folder

A round keeps each variant in `runs/<round>/<variant>/`, which Flipbook creates when the round starts; your agent writes the variant's files there, then calls `flipbook_write_variant`. It holds the files above except `checks.json`, and Flipbook checks the folder when the tool is called: `<Name>.tsx` and `<Name>.demo.tsx` must be there and not empty, `spec.json` too, `<Name>.css` too when `<Name>.tsx` imports it (it may be empty), names are matched exactly, other files are `.tsx` or `.css` with only letters, digits and dots in the name, and there are no subfolders. Files whose names start with a dot, `Thumbs.db` and `desktop.ini` are left alone. `spec.json` is the whole spec, never a patch, and a byte order mark at its start is fine. After a change to a ready variant's files, call `flipbook_write_variant` again: a variant whose folder changed since its last check is not approved until it is checked again. A revision's folders start with the design they revise. In a tokens round the folder holds `tokens.json` (the patch: `set` and `dark`; in `set` a token is a plain value, `["light", "dark"]` for a color or shadow, or `{ "$value": "..." }`) and, optionally, `showcase.txt`.

### app/, the connected app's setup

With a folder connected, a design can import the app's own files as `"@app/<path from the app's folder>"`, except files that usually hold secrets (`.env`, keys, anything in `.git`), which nothing in a design can import, its packages included. In a design's own CSS modules `@plugin` and `@config` are refused, and so are `@import`, `@reference` and `@source` that lead outside the app or to such a file (a package goes by its name, without `..`). A `@source` or `source()` names a folder, or a pattern that ends with the kind of file, such as `src/**/*.tsx`; one that could match such a file, such as `src/*`, is refused. So is a `sourceMappingURL` comment that is not a `data:` one. When the app's own style tools make them, write `@import "path"` or `@import url(path)`, and after it only `layer`, `supports`, `source`, `theme`, `prefix` or a media query: other forms, `data:` addresses and a sheet with an unclosed quote, comment or bracket are refused. A design imports only code, `.css`, `.json`, `.txt`, pictures, fonts and videos, and `import.meta.glob` in a design lists only files of the workspace. `app/` in the workspace says how to draw them. `flipbook_guide` topic `"app"` explains each file with an example.

| File | Meaning |
| --- | --- |
| `preview.tsx` | Exports `Preview({ children, theme, ... })`, which Flipbook wraps around every design: global styles, providers, an in-memory router. An optional `page` (`{ light, dark }`, each with `className`, `attributes` or `style`) is put on the page's `<html>`. A demo's `export const preview = { ... }` is passed to it as props. |
| `answers.ts` or `answers.json` | Sample data by request path (`"/api/orders"`, or `"POST /api/orders"` for another method), or a function that is given `{ method, path }`. A request with no answer never finishes. |
| `config.json` | Optional: `package`, `standIns`, `aliases`, `roots`, `define` and `sass`. |

When the connected folder is not the React app itself, Flipbook looks for the app one or two folders down (such as `frontend/` or `client/`), by its `package.json` and installed packages; `package` names the folder when there are several. Images in the app's `public/` folder load at the same addresses as in the app.

These calls from a design are stopped before they leave the page: `fetch`, `XMLHttpRequest`, `EventSource`, `WebSocket` and `sendBeacon`. They are answered from `answers` when it has one. The functions of a `"use server"` file never finish.

A component's `spec.json` can have `replaces`: `{ "file": "src/ui/Button.tsx", "export": "Button" }`, the app's component it redesigns. Flipbook writes it when a round started with `replaces` is approved. While the component is approved, every design that uses the app's one gets this one instead. A redesigned scene that was linked has `replaces` too, for the view it was drawn from; nothing else is drawn with it. When the app's file changes after that, the item needs review.

`standIns` in `config.json` maps a package, or one of the app's own files (`"@app/src/ui/Card.vue"`, with its extension), to a file in `app/` that is used in its place, in designs and inside the app's other files. A stand-in for an app file is a React mockup of a part that cannot run here. Approving a design keeps which of the app's files its stand-ins copy (`builtAgainst.standIns` in its `spec.json`); when one of them changes, the design needs review. In an app on Next.js 13 or newer, `next/link`, `next/image`, `next/navigation`, `next/font/google` and `next/font/local` need no entry: Flipbook draws its own stand-ins for them, unless `standIns` names another file. In the app's own files, one that the app's shortcuts (tsconfig paths, bundler aliases) name also goes first; a design that imports such a part itself does not follow them.

### Packages in a design

- **Which.** `react`, `react-dom`, `motion` and `lucide-react` always. Any other package counts when Node finds it from the workspace folder: in its own `node_modules` or one above it, but not one Flipbook's own folder also sees. To add one, put it in a `package.json` in the workspace folder and run `npm install` there. An install with npm, pnpm or Yarn in the workspace folder redraws open designs; one in a folder above it is picked up the next time the design is compiled.
- **What works.** `react`, `react-dom` and `motion/react` are shared with the page, also by packages written as CommonJS, so hooks and context from those work. A package's stylesheets, imported by the design (`import 'pkg/style.css'`) or by the package itself, apply to the design, with the images and fonts they use.
- **What does not work in a preview, and what to do instead.** A design is a mockup: it only has to look right, so change how something works when that is what it takes.
  - In a workspace with no `app/preview.tsx`, package code runs in a hidden page, not in the preview frame. What a package adds to `document.body`, such as the portal of a dialog, popover, menu, tooltip or toast (Radix, Headless UI, sonner and the like), lands there and is never seen. Render it in place instead: open and without its portal, or the same look in your own markup.
  - Styles a package injects while it runs (styled-components, Emotion) are copied into every preview, a global style included. Plain CSS files keep a design's styles to itself.
  - Each design and each approved component bundles its own copy of a package, so a provider from a package (a theme, an icon context) reaches only the item it is in. Set it up in the item that needs it, or pass the value as props.
  - A package that needs the running app (a router, data fetching, sign-in, translations) throws without it: draw what it gives with plain markup and sample data.
  - Node.js modules such as `fs` and `path` do not exist in a browser.

### spec.json, field by field

| Field | Meaning |
| --- | --- |
| `name`, `kind` | The name, and `component`, `page` (a scene) or `shell`. |
| `status` | `draft` or `approved`. |
| `description` | One sentence: what it is for. |
| `group` | Optional: the group the item is listed under, such as `"Inputs"`, 1 to 40 characters after trimming. Missing means no group; Flipbook never writes `""`. The Components, Scenes and App shells lists put it under that heading. It is organization, not design: an approval keeps the item's current group whatever the variant's spec.json says, restoring a version keeps the current group, a rename keeps it, and changing it makes no version and never marks the design for review. Edit `spec.json`, or the person uses **Move to a group** in Flipbook. Valid on components, scenes and app shells. |
| `props` | `[{ name, type, default, description }]`: every prop the component's own props type declares (the type on its function, else its `Props` or `<Name>Props` type), except `className`, `style`, `id`, `ref`, `key`, `as`, `asChild`, `sx`, `css`, `classNames`, `styles`, `testId`, `innerRef`, `forwardedRef`, `aria-*`, `data-*`, and the props it takes from an element's attributes or another approved component's props. An agent designing with an approved component is told only these. |
| `parts` | Optional: `[{ name, description?, props? }]`, the other components `<Name>.tsx` exports for composing this one (`CardHeader`, `CardTitle`), with their props as in `props`. Flipbook writes it for a component of the connected app made of several exported parts. A design imports them with the component, `import { Card, CardHeader } from "@ds/Card/Card"`; a name the file does not export is reported (`unknown-part`). A rename in Flipbook renames them too. |
| `examples` | `[{ id, label, props, kind?, when?, notFor?, wording?, note?, by? }]`: named appearances, each a set of props passed to the demo. No order and no transitions. `kind` is `use` (a use case, with its contract: `when` to use it, what it is `notFor`, the `wording` rule for its text) or `edge` (an edge case; `note` says what it checks). Without a `kind`, Flipbook guesses from the id and label (`server/useCases.js`): "long", "overflow", "truncate", "extreme", "stress", "huge" or "very large" (or long, wide, tall, big) make an edge case; anything else is a use case. Set the kind to correct a guess. The first example is a use case, the default look. Optional: a spec without it has no examples. `"by": "person"` marks one the person added or changed in Flipbook. Keep those, and leave the mark alone: Flipbook sets it, and takes off one a variant adds. When a variant is approved without one of them, or with one the person changed since the round started, Flipbook puts the person's in, without the props the design no longer has; one the person removed since the round started stays out. The mark is not part of the design: it makes no version and never marks the design for review. |
| `states` | `[{ id, label, via }]`: the behavior of one instance over time. `via.pseudo` is one of `hover`, `focus-visible`, `focus-within`, `active` (a focus state is shown on one element: the first one Tab reaches, or the one a CSS selector in the optional `via.focus` names); `via.props` are props passed to the demo. A state can use both. |
| `transitions` | `[{ from, to, trigger, motion, duration, easing, properties }]`, between states only. `motion` is one sentence on what moves. `duration` and `easing` are token names without the dashes, or `""` when the change is instant. In a workspace with no tokens they are plain values, such as `"200ms"` and `"ease-out"`. |
| `knobs` | Tuning knobs for this one design, each read in the CSS as `--knob-<id>`: `[{ id, label, description, type: "range", min, max, step, unit, default }]` or `[{ id, label, description, type: "select", default, options: [{ label, value }] }]`. The person tunes them under **Tune**, beside the design; tuned values are reported to the agent with the variant, carried into a round that refines it, and baked in when it is approved. Options the product needs at run time are props, not knobs. |
| `uses` | `{ components: [...] }`: approved components it composes. Flipbook fills it when a variant is written, from the `import ... from "@ds/<Name>/<Name>"` lines in the design's `.tsx` files (not `<Name>.demo.tsx`, and not `import type`), keeping only approved components other than the item itself. A named import counts unless every name in it is `type`, and an `export ... from` line counts too. What spec.json said is replaced; names it listed keep their order, ahead of the rest. On approval Flipbook works it out again from the code, keeping every component that has code by then. |
| `rules` | `{ "<rule id>": "Only Save is filled." }`: in one short, plain line each (up to 200 characters), how this design follows the rules in scope. The person reads it beside the design, in Flipbook's list of their rules, so say plainly when it does not follow one. A line stays tied to the wording of the rule it was written for: when the rule changes, the old line is no longer shown, also not in a revision or once approved, until a new line replaces it. Lines that are not text are left out. |
| `replaces` | Written by Flipbook: the app's component or view this design redesigns ([app/, the connected app's setup](#app-the-connected-apps-setup)). Leave it alone. |
| `rulesFor` | Written by Flipbook: for each line in `rules`, a stamp of the rule it was written for. Leave it out or leave it alone. |
| `specDirty` | True when the states or transitions were edited after the code was written (editing examples or the description does not set it). The next design revises the code to match; marking the design reviewed does not clear it. |
| `approvedFrom` | `{ run, variant }`: the variant that was approved. |
| `builtAgainst` | Written on approval and on review: `{ tokens, dark, standards, at }`. Marking a design reviewed also keeps the stamp it replaced as `before`, so the mark can be put back (`flipbook_mark_reviewed` with `reopen`). A renamed app shell updates `before` as it updates the stamp; marking a design that is not marked keeps it; an approval or a restored version drops it, and versions never store it. `tokens` holds the resolved value of every token the code uses (`var()` in CSS, `motionTokens` in TSX), and `dark` the dark value of each of those that differs; `standards` holds a stamp of each rule in scope, made from its title, text, level and check pattern (`r2:` and a hash; a stamp without the prefix was made from the title and text only, and is still compared on those); Flipbook uses it to tell which designs were made with a rule in force. A scene's also has `shell`: `{ name, hash }` of the approved app shell it was drawn in, and `components`: a hash of the code of each approved component it uses, directly or through another one. Renaming a component keeps these in step. It needs review when a used token changes or disappears (in light or dark, or gains a dark value), or (for a scene) when its shell's approved design changes or it is drawn in another shell or none, or when a component it uses changed and the scene draws differently since (`drawn` in `checks.json`). A rule that is added, changed or removed never marks it. |
| `link` | On a component, app shell or scene that Flipbook draws from the connected app's own file: `{ file, export, access?, hash, made }`. `<Name>.tsx` then only re-exports the app's file and must stay that way; `<Name>.demo.tsx` and the rest of `spec.json` may be edited. `flipbook_library` writes it. |
| `builtInApp` | On a scene that was built into the app but could not be linked: `{ file, why }`, the app's file and the reason. The design stays as it was approved and is not marked for review. `flipbook_library` writes it. A new approval or a link removes it, and going back to an earlier version brings back what that version had. |
| `imported` | On an item brought in from the repository: `{ from, id, at, rawLeft }`, the source file, the scan's id, when it landed and how many values with no token were left then. Flipbook shows and tells the agent the count as it is now, worked out from the current code and tokens. |
| `shell` | A scene only: the app shell it is drawn in and what it fills that shell's slots with, `{ "name": "AppShell", "props": { "current": "settings", "title": "Settings" } }`, or `"none"` for a page with no shell. Missing means the default shell. A new scene designed with `"none"` is approved with no shell; after its first approval only the person changes which shell it has. A state or example can set other slot values with `via.shell`. |
| `size` | A scene or app shell only: the screen it is made for, `phone` (390 wide), `tablet` (768), `laptop` (1440, the default) or `monitor` (1920). Flipbook opens the design and draws its small pictures at that width; the person can look at it at any other. Any other value is ignored. |
| `default` | An app shell only: true on the one drawn around every scene that names no other. Flipbook keeps exactly one (the first shell made, until you choose another). |
| `slots` | An app shell only: the props a scene fills in, `[{ prop, type, description, options }]`, usually the current nav item (with the nav ids its demo knows as `options`), the page title, a breadcrumb and top-bar actions. |
| `contentWidths` | An app shell only, measured by Flipbook: how wide a page is inside it at each viewport, `{ "390": 390, "768": 528, "1440": 1200, "1920": 1680 }`. Written when a variant is rendered and kept on approval, and again when the approved shell is checked again. |

An **app shell** is the app's frame: its navigation, its top bar and the region every page sits in. Its component takes the page as `children` and renders them in that region; its `<Name>.demo.tsx` renders the shell with the product's real navigation items and passes `children` through (`export default function Demo({ children, ...props }) { return <AppShell nav={NAV} {...props}>{children}</AppShell>; }`). On the shell's own page Flipbook passes a dashed "Page content" placeholder as the children, and measures it for `contentWidths`. A scene does not import its shell: Flipbook draws each of the scene's examples and states inside the approved shell's demo, with the scene's `shell.props` (and the state's `via.shell`) on top, unless the person hides the shell while they look. The rendered checks of a scene run without the shell, so they judge the page alone. Flipbook draws an app shell and each scene on one screen of the device it is shown on (Phone 390 by 844, Tablet 768 by 1024, Laptop 1440 by 900, Monitor 1920 by 1080; at any other width, in the shape of Phone below 600 px, Tablet below 1100, Laptop below 1680, else Monitor), and `100vh` inside it is that screen, so a shell that fills the viewport fills it here too. A page taller than the screen scrolls inside it, as in a browser.

An app shell written from the connected app's real parts needs no design round. Write `<Name>.tsx`, `<Name>.demo.tsx`, `<Name>.css` and `spec.json` in `shells/<Name>/`, import the parts from `"@app/..."`, and call `flipbook_library` with action `add` and `shell: "<Name>"`. Flipbook refuses it when it does not compile, imports nothing from the app, does not pass `children` on or has no description. Otherwise it sets `status`, `uses`, `builtAgainst` and `default` itself: the first app shell is the default. Call it again after a change. One that was approved from a round changes only with another round.

Pseudo-states are shown by the preview harness (`preview/`), which copies every `:hover`, `:focus-visible`, `:focus-within` and `:active` rule into a twin that matches a wrapper class, so all states can be seen side by side without touching the CSS you ship.

Examples and states are two kinds of thing. An **example** is how the component can look, and is one of two kinds. A **use case** is a distinct job the product gives it, one a designer chooses on purpose (each tone or emphasis that means something different; an optional part such as an icon or a description, or other text, is an option of the use case it serves and named in its contract, not a use case of its own), with its contract: when to use it, and where it is easy to pick wrongly what it is not for and the rule its wording follows. An **edge case** checks that it holds up (a long label, missing or empty content) and is checked with the rendered checks rather than offered as a way to use it. A **state** is what one instance becomes over time: hover, focus, pressed, loading, open, an error after validation. Only states have transitions. A use case has a `when` of its own: two that would share one are one use case. What the design becomes in use (on, off, checked, disabled, loading) is a state, and a size or a density is a toggle, never a use case or a mix of those; A Button has both (a use case per emphasis, a toggle for size; states for hover, pressed, focus and loading); a Badge is mostly use cases, one per tone; a Switch has one use case and its on, off, disabled and loading looks are states; a scene is mostly states (loading, empty, error, loaded). Example and state ids share one namespace: keep them unique, and where one id is both, the preview shows the state.
