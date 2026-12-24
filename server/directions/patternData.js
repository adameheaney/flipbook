export const PATTERN_USES = ['Navigation', 'Page transitions', 'Panels', 'Popovers', 'Feedback', 'Lists and cards'];

const POST = { title: '10 navigation ideas that are not AI slop (Kevin K. on LinkedIn)', url: 'https://www.linkedin.com/posts/kevin-k-857792371_10-navigation-ideas-that-are-not-ai-slop-ugcPost-7538545666243993600--aPf/' };

const DIALOG = { title: 'Dialog (Modal) Pattern (WAI-ARIA Authoring Practices)', url: 'https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/' };
const DISCLOSURE = { title: 'Disclosure (Show/Hide) Pattern (WAI-ARIA Authoring Practices)', url: 'https://www.w3.org/WAI/ARIA/apg/patterns/disclosure/' };
const LAYOUT = { title: 'Layout animation (Motion)', url: 'https://motion.dev/docs/react-layout-animations' };
const TRANSITIONS = { title: 'Transitions (Motion)', url: 'https://motion.dev/docs/react-transitions' };
const CONTAINER = { title: 'Motion: container transform (Material Components for Android, GitHub)', url: 'https://github.com/material-components/material-components-android/blob/master/docs/theming/Motion.md' };
const ALERT = { title: 'Alert Pattern (WAI-ARIA Authoring Practices)', url: 'https://www.w3.org/WAI/ARIA/apg/patterns/alert/' };
const REORDER = { title: 'Reorder (Motion)', url: 'https://motion.dev/docs/react-reorder' };
const SHEETS = { title: 'Sheets (Apple Human Interface Guidelines)', url: 'https://developer.apple.com/design/human-interface-guidelines/sheets' };

export const PATTERNS = [
  {
    id: 'morphing-menu',
    name: 'Morphing menu',
    uses: ['Navigation', 'Panels', 'Popovers'],
    line: 'The menu button grows into the panel, and the links follow in one by one.',
    guidance: 'Trigger: a small round menu button in a top corner opens it and becomes the close button; Esc and a press on the dimmed page also close it. Choreography: the button grows into a tall panel at the inline end as one shared layout element, the links fade and rise in with a short stagger, then a second card grows beside it with section pictures. Page: dims behind the backdrop. Path: the panel grows out of the button along a gentle arc, never a straight diagonal. Timing: the move easing, slower than the move duration, for the grow, the enter duration per link, the exit easing on close. Focus and keyboard: the button reports aria-expanded; focus moves to the first link, stays inside, and returns to the button; the page is inert. Reduced motion: panel and card fade in at full size. Good for: sites with a few rich sections. Avoid: links that wait for pictures.',
    preview: 'morphing-menu',
    refs: [POST, LAYOUT, DIALOG],
  },
  {
    id: 'bouncy-bar',
    name: 'Bouncy bar',
    uses: ['Navigation', 'Popovers'],
    line: 'A compact card springs open under the bar, past its size and back.',
    guidance: 'Trigger: the menu icon in the top bar opens it and turns into a close icon; Esc, a press outside or a chosen link closes it. Choreography: a compact card appears centered under the bar, scaling past its final size and settling back; links on one side, a picture on the other, the links arriving with a light stagger. Page: dims. Path: the card grows from a point under the icon, dropping out of the bar rather than sliding across. Timing: a spring with a small bounce and the enter duration to open; the exit duration and the exit easing to close, no bounce. Lacking a spring token, use the closest easing and duration tokens. Focus and keyboard: focus goes to the first link, Esc returns it to the icon, the page is inert. Reduced motion: the card fades in at its final size. Good for: menus of four to eight links. Avoid: a big bounce.',
    preview: 'bouncy-bar',
    refs: [POST, TRANSITIONS, DISCLOSURE],
  },
  {
    id: 'layered-drawer',
    name: 'Layered drawer',
    uses: ['Navigation', 'Page transitions'],
    line: 'Colored bands sweep down in turn, and the last one becomes the menu.',
    guidance: 'Trigger: a menu button opens it; a close button in the same spot and Esc close it. Choreography: three or four full-width bands in different color roles sweep down from the top one after another like stacked sheets; the last stays and becomes the menu, large centered links rising in one at a time, small secondary links at the side. On close the bands lift away in reverse. Page: covered completely. Path: bands drop from the top edge across the full width. Timing: the enter easing, slower than the move duration, per band, offset by a fraction of the enter duration; the enter duration per link. Focus and keyboard: focus moves to the first link once the last band lands, the page is inert, and focus returns to the button. Reduced motion: the final band fades in with its links. Good for: bold brand sites. Avoid: more than four bands.',
    preview: 'layered-drawer',
    refs: [POST, TRANSITIONS, DIALOG],
  },
  {
    id: 'side-push',
    name: 'Side push',
    uses: ['Navigation', 'Panels'],
    line: 'A panel slides in and pushes the page aside instead of covering it.',
    guidance: 'Trigger: a menu button opens it; the same button, Esc and a press on the visible page close it. Choreography: a dark panel slides in from the inline end while the whole page moves aside by its width, so nothing is covered; the links then appear line by line, each sliding up from behind a mask, the current one in the accent. Page: pushed aside with the panel, never scaled or dimmed. Path: panel and page travel together along the edge as one motion. Timing: the move duration and the move easing for the push, the enter duration per link with a short stagger, the exit easing on close. Focus and keyboard: focus goes to the first link; the pushed page is inert; Esc returns focus to the button. Reduced motion: the panel appears and the page shifts without travel. Good for: portfolios and studios. Avoid: a panel wider than half the view.',
    preview: 'side-push',
    refs: [POST, LAYOUT, DIALOG],
  },
  {
    id: 'bottom-bar',
    name: 'Bottom bar',
    uses: ['Navigation', 'Popovers'],
    line: 'A pill at the bottom grows up into a card with links and an action.',
    guidance: 'Trigger: a small pill fixed at the bottom center, within thumb reach, opens it; the close control sits where the pill was, and Esc and a press on the dimmed page also close it. Choreography: the pill grows upward into a card as one shared layout element, its label crossfading into the close control, then the links and one primary button fade in with a short stagger. Page: dims and stays put. Path: the card\'s top edge rises from the pill on a gentle curve, widening as it goes. Timing: the move duration and the move easing to grow, the enter duration per link, the exit easing to shrink back. Focus and keyboard: the pill reports aria-expanded; focus moves to the first link, stays inside, and returns to the pill; the page is inert. Reduced motion: the card fades in at full size. Good for: mobile-first sites and apps. Avoid: hiding the pill on scroll.',
    preview: 'bottom-bar',
    refs: [POST, LAYOUT, DIALOG],
  },
  {
    id: 'serif-drawer',
    name: 'Serif drawer',
    uses: ['Navigation'],
    line: 'A quiet drawer from the side with large serif links that fade in one by one.',
    guidance: 'Trigger: a menu button opens it; a plain close button, Esc and a press on the darkened page close it. Choreography: a light panel slides in from the inline start, then large links in the display text style, a serif where the tokens have one, fade in one after another with a gentle stagger; secondary details sit small at the foot. Page: darkens behind the backdrop. Path: the panel slides in along its edge; links fade with at most a tiny rise. Timing: the enter easing, slower than the move duration, for the panel, the enter duration per link, the exit duration and the exit easing on close. Focus and keyboard: focus goes to the first link, stays in the drawer, and returns to the button; the page is inert. Reduced motion: the drawer fades in with every link shown. Good for: editorial and luxury sites. Avoid: more than six links; a hard-coded serif (without a serif token, use the closest type token).',
    preview: 'serif-drawer',
    refs: [POST, TRANSITIONS, DIALOG],
  },
  {
    id: 'diagonal-slide',
    name: 'Diagonal slide',
    uses: ['Navigation', 'Page transitions'],
    line: 'The page tilts and leaves on a curve, revealing the menu underneath.',
    guidance: 'Trigger: a menu button opens it; a close button, Esc and a press on the visible corner of the page bring the page back. Choreography: the whole page tilts a few degrees and slides away toward the bottom, revealing a dark menu that was underneath all along; a picture and the links then rise in with a short stagger. Page: tilted and mostly out of view, one corner left as the way back. Path: the page leaves on a gentle downward arc, rotating as it goes, and returns along the same curve. Timing: the move easing, slower than the move duration, for the page, the enter duration per link, the exit easing on return. Focus and keyboard: focus moves to the first link; the tilted page is inert; Esc returns focus to the button. Reduced motion: the menu fades in over the page. Good for: playful, confident brand sites. Avoid: a large tilt.',
    preview: 'diagonal-slide',
    refs: [POST, TRANSITIONS, DIALOG],
  },
  {
    id: 'expanding-pill',
    name: 'Expanding pill',
    uses: ['Navigation', 'Popovers'],
    line: 'A floating pill stretches down into a tall menu, keeping its controls on top.',
    guidance: 'Trigger: the menu control inside a small floating pill at the top center opens it; the same control, Esc and a press outside close it. Choreography: the pill stretches downward into a tall menu card as one layout element; its own controls stay fixed at the top, so the menu grows out of the bar; links and groups fade in beneath with a short stagger. Page: dims lightly. Path: the corners widen and lower together on a gentle curve, the radius easing from pill to card. Timing: the move duration and the move easing to stretch, the enter duration per link, the exit easing to shrink back. Focus and keyboard: the control reports aria-expanded; focus moves to the first link and returns to the control; the page is inert. Reduced motion: the card fades in at full size. Good for: sites with a floating nav. Avoid: controls that jump while the pill stretches.',
    preview: 'expanding-pill',
    refs: [POST, LAYOUT, DISCLOSURE],
  },
  {
    id: 'page-drop',
    name: 'Page drop',
    uses: ['Navigation', 'Page transitions'],
    line: 'The page shrinks to a card and falls to the bottom edge, revealing what was behind it.',
    guidance: 'Trigger: a menu or explore button opens it; pressing the peeking page or Esc brings it back. Choreography: the whole page shrinks into a rounded card and falls toward the bottom of the screen, where it stays peeking up; behind it a full screen of tall category tiles was there all along, and they lift in with a short stagger. Page: becomes the card, scaled down and parked at the bottom edge. Path: the card falls on a gentle arc, shrinking as it goes, returning the same way. Timing: the move easing, slower than the move duration, for the drop, the enter duration per tile, the exit easing to return. Focus and keyboard: focus moves to the first tile; the parked page is one button that restores it, and focus returns to the trigger. Reduced motion: the page fades out and the tiles fade in. Good for: shops with few big categories. Avoid: more than six tiles.',
    preview: 'page-drop',
    refs: [POST, LAYOUT, DIALOG],
  },
  {
    id: 'push-down-drawer',
    name: 'Push-down drawer',
    uses: ['Navigation', 'Panels'],
    line: 'The menu opens from the top and pushes the whole page down.',
    guidance: 'Trigger: a menu button opens it; the same button and Esc close it. Choreography: a full-width dark area opens from the top with three columns of links, each column fading in a beat after the last; the whole page moves down by its height instead of being covered. Page: pushed down and still visible, not dimmed. Path: drawer and page move down together as one motion. Timing: the move duration and the move easing for the push, the enter duration per column with a short stagger, the exit easing on close. Focus and keyboard: a disclosure, not a dialog: the button reports aria-expanded, focus moves to the first link, Tab may continue into the page, and Esc closes and returns focus to the button. Reduced motion: the drawer appears at full height and the page shifts at once. Good for: sites with deep navigation. Avoid: a drawer taller than the view.',
    preview: 'push-down-drawer',
    refs: [POST, DISCLOSURE, LAYOUT],
  },
  {
    id: 'card-expand',
    name: 'Card expand',
    uses: ['Lists and cards', 'Page transitions'],
    line: 'A card grows into the full view along a curve, with the grid left behind it.',
    guidance: 'Trigger: pressing a card in a grid opens it; a close button, Esc and the back gesture return it. Choreography: the card and its full view share one layoutId, so container, picture and title grow into the detail as one element while the rest fades in after it lands; on close it shrinks back into its slot. Page: the grid stays behind, dimmed and still. Path: the card travels from its slot to the center on a gentle arc (Motion\'s arc option on the layout transition), never a straight line. Timing: the move easing, slower than the move duration, to open, the move duration and the exit easing to close. Focus and keyboard: the opened view is a dialog with focus on its title; the grid is inert; focus returns to the card. Reduced motion: the detail crossfades in with no growth. Good for: galleries, products, case studies. Avoid: text that reflows while it grows.',
    preview: 'card-expand',
    refs: [CONTAINER, LAYOUT, DIALOG],
  },
  {
    id: 'toast-stack',
    name: 'Stacked toasts',
    uses: ['Feedback'],
    line: 'Notifications pile into a neat stack and fan out on hover or focus.',
    guidance: 'Trigger: each notification arrives on its own in a corner; hovering or focusing the stack fans it out, leaving collapses it. Choreography: a new toast enters at the front while older ones step back, each a little smaller and lower, at most three showing as edges; on hover they fan into a full list with a short stagger. Page: untouched. Path: a dismissed toast leaves on a short curve toward its edge, and the others close the gap with a layout animation. Timing: the enter duration and the enter easing to arrive, the move duration and the move easing to fan out, the exit duration and the exit easing to leave. Focus and keyboard: arrival never moves focus; the region is a status, alert only for errors; timers pause on hover and focus. Reduced motion: toasts fade in and out, the stack opens without travel. Good for: background results and confirmations. Avoid: errors that dismiss themselves.',
    preview: 'toast-stack',
    refs: [ALERT, LAYOUT],
  },
  {
    id: 'list-reorder',
    name: 'List reorder',
    uses: ['Lists and cards'],
    line: 'A dragged row lifts and travels on an arc while the others close the gap.',
    guidance: 'Trigger: dragging a row by its handle, or Space on a focused row, grabs it; letting go or Space again drops it, and Esc cancels. Choreography: the grabbed row lifts with a slight scale and the popover shadow and follows the pointer while the other rows slide aside to open its new slot. Page: stays still; only the list moves. Path: when the row moves by keyboard or settles after a drop, it travels on a gentle arc away from the list. Timing: a spring with no bounce and the move duration for the gap, the hover duration for the lift. Focus and keyboard: arrows move the grabbed row, focus stays on it, its new position is announced, and Esc restores the old order. Reduced motion: rows swap at once with a brief highlight. Good for: playlists, priorities, ordered steps. Avoid: drag as the only way to reorder.',
    preview: 'list-reorder',
    refs: [REORDER, LAYOUT],
  },
  {
    id: 'sheet-recede',
    name: 'Sheet recede',
    uses: ['Panels', 'Popovers'],
    line: 'The page steps back and dims as a sheet rises over it.',
    guidance: 'Trigger: an action opens it; dragging the grabber down, a Cancel or Done button, Esc and a press on the receded page close it. Choreography: a sheet with rounded top corners rises from the bottom edge while the page behind scales back slightly, rounds its corners and dims; the sheet may rest at half height. Page: recedes, a little smaller and dimmed, never hidden. Path: the sheet enters from off screen along its own edge; the page recedes in place. Timing: the enter easing, slower than the move duration, to open, the move duration and the exit easing to close; a spring with no bounce when a drag is let go. Focus and keyboard: focus moves into the sheet, stays there, and returns to the trigger; the page is inert. Reduced motion: the sheet fades in and the page dims without scaling. Good for: focused tasks over a screen. Avoid: a sheet on a sheet.',
    preview: 'sheet-recede',
    refs: [SHEETS, DIALOG, TRANSITIONS],
  },
];
