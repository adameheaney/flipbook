import { checksFor } from './ruleEffect.js';

export const RULE_GROUPS = [
  { id: 'mobile', name: 'Mobile and touch' },
  { id: 'webapp', name: 'Web apps' },
  { id: 'content', name: 'Content and text' },
  { id: 'forms', name: 'Forms' },
  { id: 'accessibility', name: 'Accessibility' },
  { id: 'motion', name: 'Motion' },
  { id: 'international', name: 'International' },
  { id: 'data', name: 'Data and tables' },
];

const rule = (group, id, title, level, scope, text) => ({ id, group, title, level, scope, rule: text });

export const RULE_CATALOG = [
  rule('mobile', 'works-at-320', 'Works at 320 px', 'must', 'all', 'Every example and state fits a container 320 CSS pixels wide with nothing clipped, overlapping or scrolling sideways. Parts wrap or stack, long text wraps or truncates on purpose, and fixed parts do not shrink. Flipbook renders each one in a frame 300 pixels wide with 242 of room for it (a scene or app shell: 390 with 360 of room) and flags overflow.'),
  rule('mobile', 'touch-targets', 'Touch targets', 'must', 'all', 'Every interactive target is at least 44 by 44 CSS pixels (a smaller visual may sit inside a larger hit area), and targets do not touch each other.'),
  rule('mobile', 'no-hover-only', 'Nothing depends on hover', 'must', 'all', 'Whatever hover reveals is also visible or reachable by tap and by keyboard.'),
  rule('mobile', 'thumb-reach', 'Primary action in reach', 'prefer', 'page', 'On a phone, the primary action of a page sits in the lower half of the screen, within reach of a thumb.'),
  rule('mobile', 'safe-areas', 'Safe areas', 'must', 'page', 'Bars fixed to the top or bottom edge keep clear of the device safe areas: they pad by env(safe-area-inset-top) and env(safe-area-inset-bottom).'),
  rule('mobile', 'field-text-16', 'Field text of 16 px', 'must', 'component', 'Text typed into a field uses a font size token of at least 16 CSS pixels, so a phone does not zoom the page on focus.'),
  rule('mobile', 'page-stays-still', 'The page never scrolls sideways', 'must', 'page', 'A wide table or a row of chips scrolls inside its own region while the page stays still.'),
  rule('mobile', 'sheets-on-phones', 'Sheets on phones', 'prefer', 'all', 'On a phone, a menu or picker opens as a sheet from the bottom edge, not as a small popover.'),
  rule('mobile', 'one-column-phone', 'One column on phones', 'prefer', 'page', 'Below 600 pixels wide a page is one column: side panels stack under the main content or move behind a button.'),

  rule('webapp', 'page-states', 'Loading, empty and error', 'must', 'page', 'Every page has a loading, an empty and an error state in its spec, and each one is drawn.'),
  rule('webapp', 'empty-says-next', 'Empty lists explain themselves', 'must', 'all', 'Every list has an empty state that says what goes there and offers the action that adds the first one.'),
  rule('webapp', 'keyboard-reach', 'Everything works by keyboard', 'must', 'all', 'Whatever works with a pointer works with the keyboard: Tab reaches it, Enter or Space activates it and Esc closes what it opened.'),
  rule('webapp', 'confirm-what-cannot-be-undone', 'Ask before what cannot be undone', 'must', 'all', 'An action that cannot be taken back asks first, and its confirm button names the action (Delete project), never OK.'),
  rule('webapp', 'undo-over-confirm', 'Undo instead of asking', 'prefer', 'all', 'Where an action can be taken back, do it at once and offer Undo in a toast instead of asking first.'),
  rule('webapp', 'one-primary', 'One primary button', 'must', 'all', 'A view has at most one primary button. Every other action is secondary or quieter.'),
  rule('webapp', 'show-work', 'Show that it is working', 'must', 'all', 'An action that takes longer than a second shows that it is working in the control that started it, and that control cannot be pressed twice.'),
  rule('webapp', 'skeletons', 'Skeletons while loading', 'prefer', 'page', 'A page that is loading shows skeletons in the shape of its content, not a spinner in the middle.'),
  rule('webapp', 'errors-in-place', 'Errors where they happen', 'must', 'all', 'An error shows next to what caused it, says what happened in plain words and offers a way forward: retry, edit or go back.'),
  rule('webapp', 'disabled-says-why', 'Disabled says why', 'prefer', 'all', 'A disabled control says why it is disabled, in a line of text beside it.'),
  rule('webapp', 'current-nav', 'Navigation marks where you are', 'must', 'page', 'The navigation marks the page you are on, by more than color.'),
  rule('webapp', 'dialogs-sparing', 'Dialogs only for decisions', 'prefer', 'all', 'A dialog is only for a decision or a short task that must finish before anything else. Everything else is shown in the page.'),

  rule('content', 'text-heavy', 'Text-heavy content', 'must', 'all', 'Real content is long. Every text prop is designed for a value three times its usual length: say where it wraps and where it truncates, keep actions and icons in place, and include an example with long content. For a component, Flipbook renders each example again with long text and flags what breaks.'),
  rule('content', 'sentence-case', 'Sentence case', 'prefer', 'all', 'Titles, buttons and labels use sentence case: only the first word and proper names are capitalized.'),
  rule('content', 'buttons-say-what', 'Buttons say what they do', 'must', 'all', 'A button is labeled with a verb and its object (Save changes, Add member), never OK, Yes or Submit.'),
  rule('content', 'real-words', 'No filler text', 'must', 'all', 'No lorem ipsum and no made-up filler: every word in a design is content the product could really show.'),
  rule('content', 'plain-words', 'The words people use', 'prefer', 'all', 'Text uses the words the people using the product use. No internal names, codes or jargon.'),
  rule('content', 'readable-numbers', 'Numbers made for reading', 'must', 'all', 'A quantity has thousands separators and a unit, and a date spells its month as a word. Years, ids and codes stay as they are.'),
  rule('content', 'exact-time', 'Relative times give the exact one', 'prefer', 'all', 'A relative time (2 hours ago) shows the exact date and time on hover and on focus.'),
  rule('content', 'no-blame', 'Messages never blame', 'prefer', 'all', 'A message says what happened and what to do next, not what the person did wrong.'),
  rule('content', 'cut-text-readable', 'Cut text can be read in full', 'must', 'all', 'Text cut short with an ellipsis can be read in full, in a tooltip or by opening the item.'),
  rule('content', 'line-length', 'Line length', 'prefer', 'all', 'Running text is 45 to 75 characters to a line.'),

  rule('forms', 'visible-labels', 'Labels stay visible', 'must', 'all', 'Every field has a label that stays visible. A placeholder is never the only label.'),
  rule('forms', 'errors-say-fix', 'Field errors say how to fix it', 'must', 'all', 'A field error sits under its field, says how to fix it and stays until the value is fixed.'),
  rule('forms', 'check-on-leave', 'Check on leaving a field', 'prefer', 'all', 'A field is checked when the person leaves it or submits, not while they are still typing.'),
  rule('forms', 'mark-optional', 'Mark what is optional', 'prefer', 'all', 'Optional fields are marked (optional). A required field is never marked by an asterisk alone.'),
  rule('forms', 'one-column-forms', 'Forms are one column', 'prefer', 'all', 'A form is one column. Two fields share a row only when they are one thing, such as a city and a postal code.'),
  rule('forms', 'keep-what-was-typed', 'A failed submit keeps the input', 'must', 'all', 'A failed submit keeps everything the person typed and moves focus to the first field with an error.'),
  rule('forms', 'right-keyboard', 'The right keyboard and autofill', 'must', 'component', 'A field sets the input type and autocomplete of its content (email, tel, one-time-code), so the right keyboard and autofill appear.'),
  rule('forms', 'help-under-label', 'Help is text, not a tooltip', 'prefer', 'all', 'Help for a field sits under its label as text, not inside a tooltip.'),
  rule('forms', 'primary-last', 'Forms end with their action', 'prefer', 'all', 'A form ends with its primary action, labeled with what it does, and Cancel beside it as the quieter button.'),
  rule('forms', 'few-choices-shown', 'Show few choices', 'prefer', 'all', 'Up to five choices are shown as radio buttons or a segmented control. A select is for six or more.'),

  rule('accessibility', 'text-contrast', 'Text contrast', 'must', 'all', 'Text has a contrast of at least 4.5 to 1 against its background, and large text and icons that carry meaning at least 3 to 1, in light and in dark.'),
  rule('accessibility', 'not-color-alone', 'Never color alone', 'must', 'all', 'Color is never the only signal: a status, an error or a selection also has an icon, text or a shape.'),
  rule('accessibility', 'visible-focus', 'Visible focus', 'must', 'all', 'Every interactive element has a visible focus ring with at least 3 to 1 contrast against what is around it. The ring is never removed.'),
  rule('accessibility', 'accessible-names', 'Every control has a name', 'must', 'all', 'Every control has a name a screen reader can say. A button with only an icon has an aria-label that says what it does.'),
  rule('accessibility', 'focus-order', 'Focus follows reading order', 'must', 'all', 'Tab moves through a view in reading order. A dialog keeps focus inside it and returns focus to what opened it when it closes.'),
  rule('accessibility', 'real-elements', 'Real buttons and links', 'must', 'all', 'What goes somewhere is an a element and what does something is a button element. No clickable div or span.'),
  rule('accessibility', 'heading-order', 'Headings in order', 'prefer', 'page', 'A page has one h1, and headings go down one level at a time.'),
  rule('accessibility', 'text-in-rem', 'Text sizes in rem', 'prefer', 'all', 'Font size tokens are in rem, so text follows the browser text size and a page still works at 200 percent.'),
  rule('accessibility', 'announce-changes', 'Announce changes away from focus', 'must', 'all', 'A change that happens away from focus, such as a toast or a result count, is announced through a live region.'),
  rule('accessibility', 'alt-text', 'Alt text', 'must', 'all', 'An image that carries meaning has alt text that says what it shows. A decorative image has an empty alt.'),

  rule('motion', 'respect-reduced-motion', 'Respect reduced motion', 'must', 'all', 'With reduced motion on, nothing moves, scales or slides: a state change is instant or a fade.'),
  rule('motion', 'no-movement', 'No movement at all', 'must', 'all', 'For a product with no motion, in place of the other motion rules: design it as if reduced motion were always on. No movement, scaling, sliding, looping or parallax anywhere: a state change is instant or a fade of opacity or color at the fast duration token. List only those transitions in the spec.'),
  rule('motion', 'motion-tokens', 'Motion comes from tokens', 'must', 'all', 'Every duration and easing comes from the motion tokens. No hard-coded milliseconds or curves.'),
  rule('motion', 'no-looping', 'Nothing loops', 'must', 'all', 'Nothing loops or moves on its own for more than five seconds, apart from a loading indicator.'),
  rule('motion', 'motion-has-reason', 'Motion has a reason', 'prefer', 'all', 'Motion shows where something came from or went to. Nothing moves only for decoration.'),
  rule('motion', 'quick-feedback', 'Quick feedback', 'prefer', 'all', 'Feedback to a press or a hover finishes within 200 milliseconds. Only a surface that enters or leaves takes longer.'),
  rule('motion', 'exits-faster', 'Leaving is faster than arriving', 'prefer', 'all', 'A surface leaves in less time than it took to arrive.'),
  rule('motion', 'transform-and-opacity', 'Animate transform and opacity', 'prefer', 'all', 'Animations change transform and opacity, not width, height, top or left.'),

  rule('international', 'right-to-left', 'Right-to-left ready', 'must', 'all', 'It must work right to left. Use logical properties only (inline-start and inline-end, never left and right), mirror directional icons and motion with the reading direction, and add an example whose props set dir="rtl" with realistic right-to-left text.'),
  rule('international', 'room-to-grow', 'Room for translation', 'must', 'all', 'Labels have room to grow by 40 percent for translation: no fixed widths on buttons, tabs or table headers.'),
  rule('international', 'no-words-in-images', 'No words in images', 'must', 'all', 'No words inside images or icons: every word is text that can be translated.'),
  rule('international', 'locale-formats', 'Formats follow the locale', 'must', 'all', 'Dates, numbers and currency are formatted with the locale of the person reading, never by hand.'),
  rule('international', 'one-name-field', 'A name is one field', 'prefer', 'all', 'A person\'s name is one field and is shown as typed, not split into first and last.'),

  rule('data', 'numbers-align-end', 'Numbers align to the end', 'must', 'all', 'Numbers in a column align to its end and use tabular figures. Text aligns to its start.'),
  rule('data', 'empty-cells', 'Empty cells show a dash', 'must', 'all', 'An empty cell shows a dash, never a blank and never a zero that is not a real value.'),
  rule('data', 'header-stays', 'Table headers stay in view', 'prefer', 'all', 'A table that scrolls keeps its header row in view, and its first column when it scrolls sideways.'),
  rule('data', 'sort-is-shown', 'Sorting is shown', 'must', 'all', 'A sortable column shows that it is, and the sorted column shows its direction.'),
  rule('data', 'row-actions', 'Row actions at the end', 'prefer', 'all', 'Actions on a row sit at its end and are reachable by keyboard, not only on hover.'),
  rule('data', 'selection-count', 'Selection says how many', 'must', 'all', 'Selecting rows shows how many are selected with the actions for them, and offers to clear the selection.'),
  rule('data', 'list-says-how-many', 'Lists say how many', 'must', 'page', 'A list says how many items it has and how many are shown, and loads more through pages or a button, not by endless scroll alone.'),
  rule('data', 'charts-labeled', 'Charts are labeled', 'must', 'all', 'A chart has a title, labeled axes with units, and values a person can read without hover.'),
  rule('data', 'unit-in-header', 'Units go in the header', 'prefer', 'all', 'A unit goes in the column header once, not in every cell.'),
];

export const CATALOG_ID_PREFIX = 'flipbook-';

export const ruleCatalog = () => ({
  groups: RULE_GROUPS,
  rules: RULE_CATALOG.map((r) => ({ ...r, checks: checksFor(r) })),
});

export function ruleCatalogGuide() {
  const groups = RULE_GROUPS.map((g) => `## ${g.name}\n${RULE_CATALOG.filter((r) => r.group === g.id).map((r) => `- ${r.title} (${r.level}, scope ${r.scope}): ${r.rule}`).join('\n')}`);
  return [
    'Rules Flipbook recommends. None is in force until it is in standards.json. The person adds one themself on the Rules page, with Explore rules. When they ask you to add one instead, first see that standards.json does not have it, then call flipbook_rules with action "add", the title, rule, level and scope below, and their words in said. Suggest the ones that fit the product; never add one they did not ask for.',
    ...groups,
  ].join('\n\n');
}
