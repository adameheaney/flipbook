import { useState } from 'react';
import { Mark } from '../../.flipbook/components/FlipbookSymbol/FlipbookSymbol';
import { Logo } from '../shared/Logos';

const ROWS = ['What it’s for', 'How you start', 'Who designs', 'Canvas', 'Your design system', 'What you end up with', 'Where it runs', 'Account', 'What it costs'];
const OURS = ['Design done by your agent, guided by you and the design skills and references you choose', 'Download it, connect your agent and ask', 'You guide the design, and your agent carries it out', 'None, on purpose. There’s nothing to draw or arrange: you ask, flip through the designs and comment.', 'All in one place: colors, components, screens, rules and references. Your agent designs from it every time.', 'Up to four working designs, and the one you approve saved as code', 'On your computer. Your designs are files you keep, and any agent you connect can use them.', 'None. There’s nothing to sign up for.', 'Completely free. There’s no paid plan.'];
const TOOLS = [
  ['Figma', 'Figma', ['Designers and design teams, drawing screens together', 'Sign up and learn the canvas', 'You and your team, by hand or with AI', 'A canvas you draw and arrange on. Agents can work on it too.', 'In Figma libraries, drawn separately from your app’s code', 'A design file, usually for someone to build from', 'In your browser or its app, stored in Figma’s cloud', 'Needed', 'Free plan, then paid seats'], 'you want to draw it yourself, or work on it with other people at the same time.'],
  ['Subframe', 'Subframe', ['Designing screens on a canvas with the components in your code', 'Sign in and start on its canvas', 'You and your team, by hand or with an agent', 'A canvas you draw and arrange on, shared with your team', 'Your components and theme, kept in step with your code', 'Screens on its canvas, for an agent to build into your code', 'The canvas is in Subframe’s cloud. Your code stays on your computer.', 'Needed', 'Free for one project, then paid seats'], 'you want to move things around by hand, or design with teammates.'],
  ['Onlook', 'Onlook', ['Designing your real app while it runs, with your own agent', 'Download it, open your project and connect Claude Code or Codex', 'You guide it, and your agent changes the code', 'A canvas with your running app on it, several pages and sizes side by side', 'Whatever is already in your app’s code', 'Changes to your app’s own code, made in a separate copy first', 'On your computer, with Windows or Mac', 'Its download has a sign-in. A version you build yourself needs none.', 'Free, with a paid version for teams planned'], 'you want to work on your whole running app, and you like a canvas.'],
  ['Lovable', 'Lovable', ['Creating a whole app from a description', 'Sign up and describe an app', 'Lovable’s AI, from what you ask', 'None. You chat beside a live preview.', 'A project of its own that your other projects copy from, on paid plans', 'A working app, put online', 'On Lovable’s website', 'Needed', 'Some free credits, then paid plans'], 'you have an idea but no app yet, and want something online today.'],
  ['v0', 'v0', ['Creating pages and apps from a description', 'Sign up and describe a page', 'v0’s AI, from what you ask', 'None. You chat beside a live preview.', 'Your components and colors, packaged for v0 to read', 'Working pages, ready to put online', 'On v0’s website', 'Needed', 'Some free credits, then paid plans'], 'you want a page made and hosted in one place.'],
  ['21st', '21st', ['Giving your agent ready-made components and examples to design from', 'Run its setup command, sign in and ask your agent', 'You and your agent, or the people who made the components', 'A canvas where your agent puts its drafts', 'Your saved taste for each project, beside a public library of components', 'Component code to copy into your app, or drafts on its canvas', 'On 21st’s website, connected to your agent', 'Needed for its canvas and saved examples', 'Free with a daily limit on components, then a paid plan'], 'you want a big library of components to copy, or a team commenting on the same drafts.'],
  ['Storybook', 'Storybook', ['Showing the components already in your code', 'Add it to your code, then write an example of each component', 'Nobody. It shows what’s built.', 'None. You browse a list of components.', 'Your finished components in one place, with the notes you write about them', 'A catalog of your finished components', 'On your computer, or online if you publish it', 'None', 'Nothing'], 'you need to document and test finished components.'],
  ['Claude Code', 'Claude Code', ['Changing your app’s code, with /design to look at options first', 'Ask it, or type /design', 'You guide it, and it does the work', 'None when you just ask. With /design, options on a canvas that you can also edit by hand.', 'In your code. For /design, a copy of your React components can be sent to claude.ai.', 'Code in your app. With /design, you pick an option first.', 'On your computer, but /design keeps its designs on claude.ai', 'A Claude account', 'Your Claude plan. /design is a preview for paid plans.'], 'it’s one small fix, or you only use Claude and don’t mind your designs living on claude.ai.'],
] as const;

export function Tools({ tool = 0 }: { tool?: number }) {
  const [at, setAt] = useState(tool);
  const [logo, name, theirs, instead] = TOOLS[at];
  return (
    <section className="site-in site-tools" data-part="tools">
      <h2>What do you use now?</h2>
      <div role="group" aria-label="Compare Flipbook with">{TOOLS.map(([of, x], i) => <button key={x} type="button" aria-pressed={i === at} onClick={() => setAt(i)}><Logo of={of} />{x}</button>)}</div>
      <table>
        <thead><tr><td /><th scope="col"><span><Logo of={logo} />{name}</span></th><th scope="col" data-ours><span><Mark />Flipbook</span></th></tr></thead>
        <tbody>{ROWS.map((row, i) => <tr key={row}><th scope="row">{row}</th><td data-of={name}>{theirs[i]}</td><td data-of="Flipbook" data-ours>{OURS[i]}</td></tr>)}</tbody>
      </table>
      <p><b>Stay with {name} if</b> {instead}</p>
    </section>
  );
}
