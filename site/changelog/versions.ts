export type Version = { id: string; date: string; about: string; groups: { title: 'New' | 'Better' | 'Fixed' | 'Good to know'; items: string[] }[] };

export const VERSIONS: Version[] = [
  {
    id: '0.2.0',
    date: 'December 2026',
    about: 'Save a design system once and use it in all your projects.',
    groups: [
      { title: 'New', items: ['Save a project’s colors, type, rules, components and app shells as a design system, and use all or part of it in another project.', 'Start a new product from a design system you saved, or open one to look around in it.', 'Components linked from your app are copied into a saved design system with their styles, so they work without the app.', 'Add a saved design system again to get what changed in it. What you edited yourself stays as it is, unless you pick the saved one.', 'Your agent can save design systems and add them too.', 'Share a whole flow as one file that anyone can open in a browser and click through.'] },
      { title: 'Better', items: ['A page made for a phone or a tablet opens at that size. For one you already have, ask your agent to set its size once.', 'Uninstalling Flipbook on Windows also disconnects it from your agents.'] },
      { title: 'Good to know', items: ['Some linked components can’t be copied yet, such as those styled with CSS modules. Flipbook says which ones, and why.', 'Saved design systems stay on your computer.', 'Pages stay in their project: a saved design system doesn’t hold them.'] },
    ],
  },
  {
    id: '0.1.0',
    date: 'December 2026',
    about: 'The first version anyone can download.',
    groups: [
      { title: 'New', items: ['Design components, whole pages and your colors and type with Claude Code, Codex or Antigravity.', 'Flip through up to four options, see them side by side, and approve one.', 'Put pages that belong together in a flow, see them all on one canvas, and click through them as if they were real.', 'Click something in an option and say what to change. Claude Code or Codex makes that one change.', 'Link a React app, so new designs use the components it already has.', 'Compare what was built in your app with the design you approved.', 'Go back to any earlier version of a design.', 'Browse good places to find gradients, shaders, dithering effects, illustrations, icons and more. Your agent knows the same list and can look there for you.', 'Save a design or a whole round as one file that opens in any browser, and send it to anyone.', 'A button at the top of the app says when a newer version is out, and downloads and checks it for you.', 'Now and then, one line of news at the top. You can close it, or turn news off in Settings.'] },
      { title: 'Good to know', items: ['This is a beta, so expect rough edges and changes between versions.', 'It isn’t signed yet, so your computer may stop it the first time.', 'It has been used most on Windows 11. On Mac and Linux it has only been through automatic checks.'] },
    ],
  },
];
