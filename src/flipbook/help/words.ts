import { addressOf, placeOf } from '../shell/address.ts';

export type Step = { who: 'You' | 'Your agent' | 'Flipbook' | 'They' | 'Both of you'; title: string; text: string };
export const STEPS: Step[] = [
  { who: 'You', title: 'You ask your agent', text: 'In its own chat, such as Claude Code or Codex. Flipbook can’t start a conversation there, so its buttons copy your words, and can open your agent’s app for you to paste them.' },
  { who: 'Your agent', title: 'It reads', text: 'What Flipbook is, what your workspace has, and which design you have open or picked.' },
  { who: 'Your agent', title: 'It starts a round', text: 'The round shows up in Activity, and your agent gets the brief: your request, your direction, your tokens and the components it can build with.' },
  { who: 'Your agent', title: 'It draws the options', text: 'One to four for a design, or a few for each question it asks you. Each shows up here as soon as it is drawn.' },
  { who: 'Flipbook', title: 'Flipbook checks them', text: 'It reads the code, then draws every example and state in the background to find what overflows, overlaps or gets cut off. Your agent hears what it found, and fixes it. What is left shows beside the design.' },
  { who: 'You', title: 'You flip and pick', text: 'Flip through the options and approve one, dismiss them, or say what to change in one and ask for another round. In a round of questions you pick one for each, and it builds from your picks.' },
  { who: 'Flipbook', title: 'Flipbook keeps it', text: 'What you approve becomes the design, and the one before stays as an earlier version. Ctrl+Z takes it back, and you can go back to an earlier version any time.' },
];

export const TOGETHER: Step[] = [
  { who: 'You', title: 'Open your project’s folder', text: 'Flipbook keeps the design system in a .flipbook folder inside it. In the sample store, start your own first.' },
  { who: 'You', title: 'Approve what they should have', text: 'Options you did not approve stay on your computer, and so do your comments. What goes along is what you approved with its earlier versions, your tokens, rules, product, brief and mood board, and a log of what you asked for, with your notes that a next round was made from.' },
  { who: 'You', title: 'Commit and push .flipbook', text: 'With the rest of your project, for example to GitHub. Your agent can do it for you.' },
  { who: 'They', title: 'They open the same project', text: 'They pull it, then choose Open another folder from the workspace button in their Flipbook, and pick the project’s folder. Their own agent designs from there.' },
  { who: 'Both of you', title: 'Pull before you start, push when you are done', text: 'Flipbook shows what changed as soon as the files do. If you both worked at once, Git can report a conflict, as with code. In the log, decisions.jsonl, keep the lines from both.' },
];

type Told = { title: string; text: string; href: string };
const direction = (tab: string) => addressOf(placeOf('direction', { tab }));
export const TOLD: Told[] = [
  { title: 'Product', text: 'Who it is for and how it speaks.', href: direction('product') },
  { title: 'Design brief', text: 'How it should look and feel.', href: direction('brief') },
  { title: 'Rules', text: 'What it always, never or preferably does.', href: direction('rules') },
  { title: 'Mood board', text: 'That you pinned things, and where to look at them.', href: direction('mood') },
  { title: 'Tokens', text: 'Your colors, type, space and motion. It uses these instead of raw values.', href: addressOf(placeOf('system', { tab: 'tokens' })) },
  { title: 'Components', text: 'The approved ones it can build with.', href: addressOf(placeOf('system')) },
];

export type Fix = { id: string; title: string; see: string; does: string[]; say?: string; go?: { label: string; href: string } };
export const FIXES: Fix[] = [
  {
    id: 'agent',
    title: 'Your agent can’t see Flipbook',
    see: 'It says it has no Flipbook tools, or nothing it does shows up here.',
    does: ['Connect it in Settings. Flipbook adds itself to that agent’s settings.', 'Then start a new chat with it. An agent reads its settings when a chat starts.', 'Keep Flipbook running while it works. It connects to the Flipbook on this computer.'],
    go: { label: 'Connect your agent', href: addressOf(placeOf('settings')) },
  },
  {
    id: 'quiet',
    title: 'Your agent went quiet',
    see: 'A round says your agent went quiet. It has not called Flipbook for three minutes.',
    does: ['Look in its chat. It may be waiting for your yes, or it may have stopped.', 'If it stopped, ask it to carry on.', 'If you don’t need the round any more, dismiss it.'],
    say: 'Use Flipbook: carry on with the round you started.',
  },
  {
    id: 'checks',
    title: 'Designs don’t get checked',
    see: 'Your agent says nothing was rendered, or it only hears about the code.',
    does: ['Look at “Check designs in the background” in Settings. It says whether it is on, and which browser it uses.', 'In a browser, Flipbook needs Edge or Chrome on this computer for it, or the Chromium browser FLIPBOOK_BROWSER names. The desktop app needs neither.', 'Then ask your agent to read the checks again.'],
    say: 'Use Flipbook: read the checks for the last round again, and fix what they found.',
    go: { label: 'See the setting', href: addressOf(placeOf('settings', { tab: 'app' })) },
  },
  {
    id: 'broken',
    title: 'A design shows an error',
    see: 'There is a message where the design should be. Its code stops while it draws, or uses something that isn’t installed.',
    does: ['Ask your agent to read the checks and write that design again.', 'If you just restarted Flipbook, reload this page first.'],
    say: 'Use Flipbook: a design in the last round shows an error. Read its checks and write it again.',
  },
  {
    id: 'stopped',
    title: 'Flipbook stopped',
    see: 'A bar at the top says so. You can look around, but nothing you change is saved.',
    does: ['Start Flipbook again, the way you started it before.', 'This page finds it by itself. If it doesn’t, use Try again in the bar.'],
  },
];

export const WORDS: { word: string; text: string }[] = [
  { word: 'Workspace', text: 'The folder with your design system, as plain files. Each product has its own.' },
  { word: 'Round', text: 'One request to your agent, with the options it drew for it.' },
  { word: 'Option', text: 'One design in a round. Flip through them with the arrow keys.' },
  { word: 'Question', text: 'A round can ask you a few things at once, such as which layout or which header. You pick an option for each.' },
  { word: 'Approve', text: 'Make an option the design. Your agent builds on approved designs from then on.' },
  { word: 'Note', text: 'What you want kept or changed in an option. Your agent reads it with your next request.' },
  { word: 'Dismiss', text: 'Put an option or a round aside. You can bring it back until you clean up.' },
  { word: 'Version', text: 'How a design looked each time it changed. You can go back to any of them.' },
  { word: 'Token', text: 'A named value, such as a color, a space or a corner. Change it and every design that uses it changes.' },
  { word: 'Component', text: 'A piece of interface you use again, such as a button or a card.' },
  { word: 'Scene', text: 'A whole screen, built from your components and drawn at the widths of a phone, a tablet, a laptop and a monitor.' },
  { word: 'App shell', text: 'The frame around your scenes: the navigation and the top bar.' },
  { word: 'Rule', text: 'Something your agent always, never or preferably does. A design round gets the rules that apply to it.' },
  { word: 'Idea', text: 'A look, a library, an app or a way of moving that you can pin to your mood board and ask your agent to follow.' },
  { word: 'Saved design system', text: 'A copy of a project’s tokens, rules and designs, kept on this computer to use in your other projects.' },
  { word: 'Linked', text: 'An app whose components Flipbook draws from its own files. Nothing is copied.' },
];

type KeyLine = [string[], string];
const DESIGN_KEYS: KeyLine[] = [
  [['←', '→'], 'Flip through the designs'],
  [['A', 'F'], 'Go straight to one, from A to F'],
  [['X'], 'Flip between a design and what you have now'],
  [['1', '9'], 'Try it with another example, or go to a question'],
  [['M'], 'Comment on an element of the design you see'],
  [['[', ']'], 'The round before or after'],
  [['-', '='], 'Zoom, with all of them side by side'],
  [['0'], 'Fit everything'],
  [['/'], 'Find a token, on the Tokens page'],
];
export const designKeys = (singles: boolean) => (singles ? DESIGN_KEYS : DESIGN_KEYS.filter(([keys]) => keys[0] === '←'));
export const WRITE_KEYS: KeyLine[] = [
  [['Ctrl', 'Enter'], 'Save what you are writing, or ask for the change'],
  [['Esc'], 'Cancel it'],
];

type Tool = { name: string; description: string };
export type AgentText = { instructions: string; tools: Tool[]; format: string; tokens: string };
export const toolsText = (tools: Tool[]) => tools.map((t) => `${t.name}\n${t.description}`).join('\n\n');
