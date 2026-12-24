# Patterns

A pattern is a motion pattern: how a surface arrives and how the page reacts. A person browses patterns in **Explore ideas** and hands one to their agent with a request, so that "a site header" plus Page drop comes out as a header whose menu button shrinks the page into a card that falls to the bottom edge, and "a product grid" plus Card expand comes out with cards that grow into their detail view. Nothing about a look comes with it: a pattern says what moves, in what order, along what path and how the page behaves, and the designer builds it in the workspace's own tokens. This file is the research behind the built-in set: what defines each one in terms a designer can build, where it goes wrong, and the public pages that were read for it. The patterns themselves are data in `server/directions/patternData.js`; how they reach your agent's brief is in `server/directions/flavors.js` and described in [How designs are briefed and checked](briefs-and-checks.md#directions). Patterns sit beside [Flavors](flavors.md), [Libraries](libraries.md) and [References](references.md).

## How a pattern reaches the designer

- A pattern reaches a round like the other directions: your agent passes its id to `flipbook_start_round` as one of `patterns`. **Copy for your agent**, in the dialog a pattern opens on the Patterns tab of **Explore ideas**, copies the line that tells your agent to use it. The person's own patterns live in the workspace's `patterns.json`, with ids that start with `yp-`.
- Patterns share the cap of 3 directions on a request with flavors, libraries and references, in any mix.
- Patterns are spread over the variants separately from the look directions (flavors, libraries and references). Each variant gets its share of the looks and its share of the patterns, so a round with Editorial and Page drop has both on every variant, and a round with two flavors and one pattern gives each variant its own flavor and the same pattern. The look never changes the motion, and the pattern never changes the look.

## Ground rules

- **Motion tokens only.** A pattern is built with Motion (`motion/react`) and the workspace's motion tokens: `motionTokens.duration` and `motionTokens.easing` from `@tokens`. The guidance names them by the standard roles in `server/tokenRoles.js` (the `hover` duration for a small change in place; `enter` for things that arrive, `exit` for things that leave, `move` for things that travel or resize; a spring for overshoot), never as milliseconds or curves. No role is slower than `move`, so guidance for a whole page or a large panel says "slower than the move duration": the designer uses a longer duration token the workspace has, or a multiple of `move`. When a pattern wants a token the workspace lacks, such as a spring, the designer uses the closest one. Stagger steps are derived from a duration token, never typed as numbers. In a workspace with no tokens, durations and curves are plain values.
- **Curved paths.** Anything that travels between two places on screen (a card into its detail, a page falling to the bottom edge, a row to its new slot) follows a gentle arc, never a straight line. Motion's `arc()` option on a layout transition, or keyframes through an offset midpoint, does this. A surface that enters from a screen edge (a drawer, a sheet, a band) slides along that edge; it does not cross the screen.
- **Focus.** Focus moves into the surface that opens, Esc closes it, focus returns to what opened it, and what is behind it is inert while it is open. The menu buttons report `aria-expanded`. The exceptions say so: the push-down drawer is a disclosure that leaves the page reachable, toasts never take focus, and a reordered row keeps it.
- **Reduced motion.** Under reduced motion the same state change happens as a fade or an instant swap: nothing travels, scales or tilts. Motion's `useReducedMotion` or `MotionConfig` with `reducedMotion="user"` does most of this.
- **Borrow the motion, never the sites.** The ten navigation patterns were seen on real marketing sites. Their guidance describes motion and relationships only: no site, brand, logo, photograph, copy or color scheme from the recording, and the previews in **Explore ideas** are small drawings, never clips of those sites.
- **Pattern, not request.** A pattern shapes how things move. It never removes a part, state or example the request asks for, and the rendered checks, which cannot see motion, still apply to every state. The variant's NOTES line says how the choreography plays.
- Each guidance is 80 to 160 words (the tests hold patterns only to at least 30), written as decisions along the same axes, in this order where they apply: trigger, choreography, page, path, timing, focus and keyboard, reduced motion, good for, avoid. The exact text sent to the designer is the `guidance` field in `server/directions/patternData.js`, and the references below are sent with it as "Read more" links.

## How this was researched

The first ten patterns come from a LinkedIn post, [10 navigation ideas that are not AI slop (Kevin K. on LinkedIn)](https://www.linkedin.com/posts/kevin-k-857792371_10-navigation-ideas-that-are-not-ai-slop-ugcPost-7538545666243993600--aPf/), and the screen recording in it, which shows each menu on a real marketing site. **They are observed, not sourced.** The recording was watched frame by frame and each pattern written down as what moves, in what order, and what the page does; the post gives no account of how the sites were built, and the sites are not named here. Timing, focus and reduced motion are not visible in a recording: they come from the pages below and from the workspace's own motion rules. The last four (Card expand, Stacked toasts, List reorder, Sheet recede) were added as common patterns outside navigation.

These pages were opened and read on 15 December 2026:

- [Dialog (Modal) Pattern (WAI-ARIA Authoring Practices)](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/): focus on open, Esc, focus return, inert content behind.
- [Disclosure (Show/Hide) Pattern (WAI-ARIA Authoring Practices)](https://www.w3.org/WAI/ARIA/apg/patterns/disclosure/): a button with `aria-expanded` that shows and hides content, used for menus that are not modal.
- [Alert Pattern (WAI-ARIA Authoring Practices)](https://www.w3.org/WAI/ARIA/apg/patterns/alert/): alerts never move focus and should not vanish on their own.
- [Layout animation (Motion)](https://motion.dev/docs/react-layout-animations): the `layout` prop, shared `layoutId` transitions and the `arc()` option for curved paths.
- [Transitions (Motion)](https://motion.dev/docs/react-transitions): springs by duration and bounce, `stagger()` and `when` for ordering parent and children.
- [Reorder (Motion)](https://motion.dev/docs/react-reorder): drag to reorder with keyboard support, and Esc restoring the old order.
- [Accessibility (Motion)](https://motion.dev/docs/react-accessibility): `useReducedMotion` and `MotionConfig` `reducedMotion`.
- [Motion: container transform (Material Components for Android, GitHub)](https://github.com/material-components/material-components-android/blob/master/docs/theming/Motion.md): a container that grows into the next screen, and arc motion as its curved path. The Material 3 transitions page on m3.material.io is rendered by script and did not load, so it is not cited.
- [Sheets (Apple Human Interface Guidelines)](https://developer.apple.com/design/human-interface-guidelines/sheets): detents, dismissing, one sheet at a time. The page is rendered by script, so it was read through Apple's documentation JSON. The receding page behind a sheet is general knowledge of iOS, not stated on that page.
- [Hamburger Menus and Hidden Navigation Hurt UX Metrics (Nielsen Norman Group)](https://www.nngroup.com/articles/hamburger-menus/): hidden navigation is used less and found later, worst on desktop.
- [The Role of Animation and Motion in UX (Nielsen Norman Group)](https://www.nngroup.com/articles/animation-purpose-ux/): motion that is brief and has a job, and the cost of motion that competes for attention.
- [Understanding Success Criterion 2.3.3: Animation from Interactions (W3C)](https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions.html): motion from an interaction must be possible to turn off.

A caution that applies to all ten navigation patterns: each hides the navigation behind a button, which the Nielsen Norman Group study found is used less and found later than visible navigation, especially on desktop. A pattern makes the hidden menu a pleasure to open; it does not make hiding it the right call. Where a site has four or five top links and room for them, the designer should still show them.

## Navigation

### Morphing menu (`morphing-menu`)

The menu button grows into the panel, and the links follow in one by one. Uses: navigation, panels, popovers. Observed, not sourced.

- **What defines it.** A small round button in a top corner grows into a tall panel on the side, as one element; the page dims; links fade and rise in one after another; then a second card grows beside the panel and fills with section pictures. Built with a shared `layoutId` on the button and the panel and staggered children.
- **Where it goes wrong.** A panel that appears and then has the button fade out, which loses the morph; a straight diagonal grow; links that wait for the pictures to arrive; and a second card that crowds a small screen, where it should drop.
- **References.** [10 navigation ideas that are not AI slop (Kevin K. on LinkedIn)](https://www.linkedin.com/posts/kevin-k-857792371_10-navigation-ideas-that-are-not-ai-slop-ugcPost-7538545666243993600--aPf/); [Layout animation (Motion)](https://motion.dev/docs/react-layout-animations); [Dialog (Modal) Pattern (WAI-ARIA Authoring Practices)](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/)

### Bouncy bar (`bouncy-bar`)

A compact card springs open under the bar, past its size and back. Uses: navigation, popovers. Observed, not sourced.

- **What defines it.** The menu icon in the top bar opens a compact card centered under the bar that overshoots its final size and settles, with links on one side and a picture on the other, while the page dims. The overshoot is a spring with a small bounce; when the tokens have no spring, the designer uses the closest easing and duration tokens.
- **Where it goes wrong.** A bounce so large the card wobbles, a bounce on close (leaving should be quick and plain), and a card that grows from its center instead of from the bar.
- **References.** [10 navigation ideas that are not AI slop (Kevin K. on LinkedIn)](https://www.linkedin.com/posts/kevin-k-857792371_10-navigation-ideas-that-are-not-ai-slop-ugcPost-7538545666243993600--aPf/); [Transitions (Motion)](https://motion.dev/docs/react-transitions); [Disclosure (Show/Hide) Pattern (WAI-ARIA Authoring Practices)](https://www.w3.org/WAI/ARIA/apg/patterns/disclosure/)

### Layered drawer (`layered-drawer`)

Colored bands sweep down in turn, and the last one becomes the menu. Uses: navigation, page transitions. Observed, not sourced.

- **What defines it.** Several full-width bands in quick succession, each a different color role (in the recording, a pale one, the accent, a dark one and a final one), sweep down from the top like stacked sheets. The last stays and becomes the menu, with large centered links rising in one at a time and small secondary links at the side. Here the colors come from the workspace's own roles, never the recording's.
- **Where it goes wrong.** Too many bands or too slow a stagger, so the menu takes long to arrive; bands that clash because they ignore the color roles; and links that rise before the last band lands.
- **References.** [10 navigation ideas that are not AI slop (Kevin K. on LinkedIn)](https://www.linkedin.com/posts/kevin-k-857792371_10-navigation-ideas-that-are-not-ai-slop-ugcPost-7538545666243993600--aPf/); [Transitions (Motion)](https://motion.dev/docs/react-transitions); [Dialog (Modal) Pattern (WAI-ARIA Authoring Practices)](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/)

### Side push (`side-push`)

A panel slides in and pushes the page aside instead of covering it. Uses: navigation, panels. Observed, not sourced.

- **What defines it.** A dark panel slides in from the side and the whole page moves over by its width rather than being covered; the links appear line by line, each sliding up from behind a mask; the current link carries the accent.
- **Where it goes wrong.** Panel and page moving at different speeds, so a gap opens between them; a panel so wide the page is pushed out of sight; and a page that still scrolls or takes clicks while pushed.
- **References.** [10 navigation ideas that are not AI slop (Kevin K. on LinkedIn)](https://www.linkedin.com/posts/kevin-k-857792371_10-navigation-ideas-that-are-not-ai-slop-ugcPost-7538545666243993600--aPf/); [Layout animation (Motion)](https://motion.dev/docs/react-layout-animations); [Dialog (Modal) Pattern (WAI-ARIA Authoring Practices)](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/)

### Bottom bar (`bottom-bar`)

A pill at the bottom grows up into a card with links and an action. Uses: navigation, popovers. Observed, not sourced.

- **What defines it.** A small pill fixed at the bottom center grows upward into a card with links and one primary button; the page dims; the close control sits exactly where the pill was, so opening and closing happen in the same spot.
- **Where it goes wrong.** A pill that hides on scroll and cannot be found, a close control that moves to the top of the card, more than one primary button, and a pill that covers the page's own bottom content without padding for it.
- **References.** [10 navigation ideas that are not AI slop (Kevin K. on LinkedIn)](https://www.linkedin.com/posts/kevin-k-857792371_10-navigation-ideas-that-are-not-ai-slop-ugcPost-7538545666243993600--aPf/); [Layout animation (Motion)](https://motion.dev/docs/react-layout-animations); [Dialog (Modal) Pattern (WAI-ARIA Authoring Practices)](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/)

### Serif drawer (`serif-drawer`)

A quiet drawer from the side with large serif links that fade in one by one. Uses: navigation. Observed, not sourced.

- **What defines it.** A light panel slides in from the start side; large serif links fade in one after another, slowly enough to feel calm; the page darkens behind. It is the quietest of the set: nothing bounces or tilts.
- **Where it goes wrong.** A serif the tokens do not have, hard-coded instead of the closest font token; too many large links, so the list scrolls; and a stagger so slow the last link arrives after the person has looked away.
- **References.** [10 navigation ideas that are not AI slop (Kevin K. on LinkedIn)](https://www.linkedin.com/posts/kevin-k-857792371_10-navigation-ideas-that-are-not-ai-slop-ugcPost-7538545666243993600--aPf/); [Transitions (Motion)](https://motion.dev/docs/react-transitions); [Dialog (Modal) Pattern (WAI-ARIA Authoring Practices)](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/)

### Diagonal slide (`diagonal-slide`)

The page tilts and leaves on a curve, revealing the menu underneath. Uses: navigation, page transitions. Observed, not sourced.

- **What defines it.** The whole page tilts and slides away toward the bottom at an angle, revealing a dark menu that was underneath, with a picture and links rising in. In the recording the page moves along a straight diagonal; here it follows a gentle arc, by the house rule on travel.
- **Where it goes wrong.** A large tilt, which makes the motion feel like a crash and is the hardest on people sensitive to motion; a page that leaves entirely, so there is no visible way back; and long pages that stutter while they rotate.
- **References.** [10 navigation ideas that are not AI slop (Kevin K. on LinkedIn)](https://www.linkedin.com/posts/kevin-k-857792371_10-navigation-ideas-that-are-not-ai-slop-ugcPost-7538545666243993600--aPf/); [Transitions (Motion)](https://motion.dev/docs/react-transitions); [Dialog (Modal) Pattern (WAI-ARIA Authoring Practices)](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/)

### Expanding pill (`expanding-pill`)

A floating pill stretches down into a tall menu, keeping its controls on top. Uses: navigation, popovers. Observed, not sourced.

- **What defines it.** A small floating pill nav at the top center stretches downward into a tall menu card; the pill's own controls stay at its top, so the menu grows out of the bar rather than appearing under it. One layout element with its radius easing from pill to card.
- **Where it goes wrong.** Controls that jump or rescale while the pill stretches (they need their own `layout` so they hold still), and a card that keeps the pill's full radius and clips its content.
- **References.** [10 navigation ideas that are not AI slop (Kevin K. on LinkedIn)](https://www.linkedin.com/posts/kevin-k-857792371_10-navigation-ideas-that-are-not-ai-slop-ugcPost-7538545666243993600--aPf/); [Layout animation (Motion)](https://motion.dev/docs/react-layout-animations); [Disclosure (Show/Hide) Pattern (WAI-ARIA Authoring Practices)](https://www.w3.org/WAI/ARIA/apg/patterns/disclosure/)

### Page drop (`page-drop`)

The page shrinks to a card and falls to the bottom edge, revealing what was behind it. Uses: navigation, page transitions. Observed, not sourced.

- **What defines it.** Pressing a button shrinks the whole page into a card that falls to the bottom of the screen and stays there, peeking up; behind it, a full screen of tall category tiles was there all along. The parked page is the way back.
- **Where it goes wrong.** A parked page so small it no longer reads as the page, a fall in a straight line, too many tiles to take in, and a parked page that is not a real button for keyboard and screen reader users.
- **References.** [10 navigation ideas that are not AI slop (Kevin K. on LinkedIn)](https://www.linkedin.com/posts/kevin-k-857792371_10-navigation-ideas-that-are-not-ai-slop-ugcPost-7538545666243993600--aPf/); [Layout animation (Motion)](https://motion.dev/docs/react-layout-animations); [Dialog (Modal) Pattern (WAI-ARIA Authoring Practices)](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/)

### Push-down drawer (`push-down-drawer`)

The menu opens from the top and pushes the whole page down. Uses: navigation, panels. Observed, not sourced.

- **What defines it.** A full-width dark area opens from the top with three columns of links and pushes the entire page down; the page stays visible underneath, not dimmed. Because nothing is covered, it is a disclosure rather than a dialog: the page stays reachable.
- **Where it goes wrong.** A drawer taller than the view, which pushes the page out of sight and defeats the point; a page that jumps instead of moving with the drawer; and trapping focus as if it were a dialog.
- **References.** [10 navigation ideas that are not AI slop (Kevin K. on LinkedIn)](https://www.linkedin.com/posts/kevin-k-857792371_10-navigation-ideas-that-are-not-ai-slop-ugcPost-7538545666243993600--aPf/); [Disclosure (Show/Hide) Pattern (WAI-ARIA Authoring Practices)](https://www.w3.org/WAI/ARIA/apg/patterns/disclosure/); [Layout animation (Motion)](https://motion.dev/docs/react-layout-animations)

## Beyond navigation

### Card expand (`card-expand`)

A card grows into the full view along a curve, with the grid left behind it. Uses: lists and cards, page transitions. Sourced.

- **What defines it.** What Material calls a container transform: a card in a grid and its detail view share one element, so the card grows into the full view and shrinks back into its slot on close. In Motion this is a shared `layoutId` on the container, the picture and the title, with the `arc()` option on the layout transition for the curved path.
- **Where it goes wrong.** Text that reflows and jitters while the container grows (scale it as one, or fade it in after), a straight-line grow, and a grid that moves underneath so the card has no slot to return to.
- **References.** [Motion: container transform (Material Components for Android, GitHub)](https://github.com/material-components/material-components-android/blob/master/docs/theming/Motion.md); [Layout animation (Motion)](https://motion.dev/docs/react-layout-animations); [Dialog (Modal) Pattern (WAI-ARIA Authoring Practices)](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/)

### Stacked toasts (`toast-stack`)

Notifications pile into a neat stack and fan out on hover or focus. Uses: feedback. Sourced.

- **What defines it.** New notifications enter at the front of a corner stack while older ones step back, a little smaller and lower, so only their edges show; hovering or focusing the stack fans it out into a full list; the others close the gap when one is dismissed. The stack and its fan-out are general knowledge of a common open source toast pattern; the focus and timing rules come from the Alert pattern.
- **Where it goes wrong.** Toasts that take focus, errors that dismiss themselves before they can be read, timers that keep running while the person reads, and a stack so deep it hides the page.
- **References.** [Alert Pattern (WAI-ARIA Authoring Practices)](https://www.w3.org/WAI/ARIA/apg/patterns/alert/); [Layout animation (Motion)](https://motion.dev/docs/react-layout-animations)

### List reorder (`list-reorder`)

A dragged row lifts and travels on an arc while the others close the gap. Uses: lists and cards. Sourced.

- **What defines it.** A grabbed row lifts with a slight scale and shadow and follows the pointer while the other rows slide aside; on drop it settles. Motion's `Reorder` does the dragging and the gap, and supports the keyboard: Space grabs, arrows move, Space drops and Esc restores the old order. The arc on keyboard moves and on settling is this set's rule, not Motion's default.
- **Where it goes wrong.** Drag as the only way to reorder, a position change that is never announced, and a lift so large it hides the rows the person is aiming between.
- **References.** [Reorder (Motion)](https://motion.dev/docs/react-reorder); [Layout animation (Motion)](https://motion.dev/docs/react-layout-animations)

### Sheet recede (`sheet-recede`)

The page steps back and dims as a sheet rises over it. Uses: panels, popovers. Sourced.

- **What defines it.** A sheet with rounded top corners rises from the bottom while the page behind scales back slightly, rounds its corners and dims, so it reads as one layer stepping behind another. The sheet may rest at half height and expand to full. Detents, the grabber and the dismissing rules come from the Sheets page; the receding page is general knowledge of iOS.
- **Where it goes wrong.** A sheet opened from a sheet, long multi-step flows that want a full screen instead, a page that scales so far it looks broken, and a sheet that can only be dismissed by dragging.
- **References.** [Sheets (Apple Human Interface Guidelines)](https://developer.apple.com/design/human-interface-guidelines/sheets); [Dialog (Modal) Pattern (WAI-ARIA Authoring Practices)](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/); [Transitions (Motion)](https://motion.dev/docs/react-transitions)
