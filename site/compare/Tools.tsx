import { useState } from 'react';
import { Mark } from '../../.flipbook/components/FlipbookSymbol/FlipbookSymbol';
import { Logo } from '../shared/Logos';

const ROWS = ['What it’s for', 'How you start', 'Who designs', 'Canvas', 'Your design system', 'What you end up with', 'Where it runs', 'Account', 'What it costs'];
const OURS = ['Design done by your agent, guided by you and the design skills and references you choose', 'Download it, connect your agent and ask', 'You guide the design, and your agent carries it out', 'None, on purpose. There’s nothing to draw or arrange: you ask, flip through the designs and comment.', 'All in one place: colors, components, screens, rules and references. Your agent designs from it every time.', 'Up to four working designs, and the one you approve saved as code', 'On your computer', 'None. There’s nothing to sign up for.', 'Completely free. There’s no paid plan.'];
const TOOLS = [
  ['Figma', 'Figma', ['Designers and design teams, drawing screens together', 'Sign up and learn the canvas', 'You and your team, by hand or with AI', 'A canvas you draw and arrange on. Agents can work on it too.', 'In Figma libraries, drawn separately from your app’s code', 'A design file, usually for someone to build from', 'In your browser or its app, stored in Figma’s cloud', 'Needed', 'Free plan, then paid seats'], 'you want to draw it yourself, or work on it with other people at the same time.'],
  ['Lovable', 'Lovable', ['Creating a whole app from a description', 'Sign up and describe an app', 'Lovable’s AI, from what you ask', 'None. You chat beside a live preview.', 'A project of its own that your other projects copy from, on paid plans', 'A working app, put online', 'On Lovable’s website', 'Needed', 'Some free credits, then paid plans'], 'you have an idea but no app yet, and want something online today.'],
  ['v0', 'v0', ['Creating pages and apps from a description', 'Sign up and describe a page', 'v0’s AI, from what you ask', 'None. You chat beside a live preview.', 'Your components and colors, packaged for v0 to read', 'Working pages, ready to put online', 'On v0’s website', 'Needed', 'Some free credits, then paid plans'], 'you want a page made and hosted in one place.'],
  ['21st', '21st', ['Giving your agent ready-made components and examples to design from', 'Run its setup command, sign in and ask your agent', 'You and your agent, or the people who made the components', 'A canvas where your agent puts its drafts', 'Your saved taste for each project, beside a public library of components', 'Component code to copy into your app, or drafts on its canvas', 'On 21st’s website, connected to your agent', 'Needed for its canvas and saved examples', 'Free with a daily limit on components, then a paid plan'], 'you want a big library of components to copy, or a team commenting on the same drafts.'],
  ['Storybook', 'Storybook', ['Showing the components already in your code', 'Add it to your code, then write an example of each component', 'Nobody. It shows what’s built.', 'None. You browse a list of components.', 'Your finished components in one place, with the notes you write about them', 'A catalog of your finished components', 'On your computer, or online if you publish it', 'None', 'Nothing'], 'you need to document and test finished components.'],
  ['Claude Code', 'Your agent alone', ['Changing your app’s code as soon as you ask', 'Ask it', 'You guide it, and it writes the code', 'None, and nothing to look at until it’s built', 'Spread through your code, for your agent to find each time', 'One version, written straight into your app', 'On your computer', 'The one you already have', 'The plan you already have'], 'it’s one small fix and you already know what it should be.'],
] as const;

export function Tools() {
  const [at, setAt] = useState(0);
  const [logo, name, theirs, instead] = TOOLS[at];
  return (
    <section className="site-in site-tools" data-part="tools">
      <h2>What do you use now?</h2>
      <div role="group" aria-label="Compare Flipbook with">{TOOLS.map(([of, x], i) => <button key={x} type="button" aria-pressed={i === at} onClick={() => setAt(i)}><Logo of={of} />{x}</button>)}</div>
      <table>
        <thead><tr><td /><th scope="col"><span><Logo of={logo} />{name}</span></th><th scope="col" data-ours><span><Mark />Flipbook</span></th></tr></thead>
        <tbody>{ROWS.map((row, i) => <tr key={row}><th scope="row">{row}</th><td data-of={name}>{theirs[i]}</td><td data-of="Flipbook" data-ours>{OURS[i]}</td></tr>)}</tbody>
      </table>
      <p><b>Stay with {name === 'Your agent alone' ? 'your agent alone' : name} if</b> {instead}</p>
    </section>
  );
}
