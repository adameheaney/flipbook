import type { PageId } from '../pages';

export type Block = string | { list: string[] } | { ask: string } | { keys: [string, string][] };
export type Section = { id: string; title: string; body: Block[]; options?: number };
export type DocId = Extract<PageId, 'docs' | `docs${string}`>;
export type Doc = { id: DocId; title: string; lead: string; more: [text: string, file: string]; sections: Section[] };

export const DOCS: Doc[] = [
  {
    id: 'docs',
    more: ['Install Flipbook', 'install.md'],
    title: 'Get started',
    lead: 'Install Flipbook, connect your agent and make your first design. You guide the design, and your agent carries it out.',
    sections: [
      {
        id: 'install',
        title: 'Install Flipbook',
        body: [
          'Flipbook is an app for Windows, Mac and Linux. [Download](download) has the installer for each.',
          'It isn’t signed yet, so your computer may stop it the first time:',
          { list: ['**Windows:** choose **More info**, then **Run anyway**.', '**Mac:** drag Flipbook into Applications and open it. Then choose **Open Anyway** in **System Settings**, under **Privacy & Security**.', '**Ubuntu or Debian:** run `sudo apt install ./Flipbook-Linux.deb`.'] },
        ],
      },
      {
        id: 'choose',
        title: 'Choose what to work on',
        body: [{ list: ['**Start something new** asks what you’re making and how it should feel, and gives it its own folder.', '**Bring an app I have** links a React app, so designs use its real components.', '**Look around a sample store first** opens an example to look around in.'] }],
      },
      {
        id: 'connect',
        title: 'Connect your agent',
        body: [
          'Flipbook then lists Claude Code, Codex and Antigravity. Press **Connect** next to yours. If you chose the sample, connect in **Settings**, under **Your agent**.',
          'Then start a new chat with your agent. A chat that was already open can’t see Flipbook.',
          'Your agent works on the plan you already have. Flipbook has no account and no AI model of its own.',
        ],
      },
      {
        id: 'ask',
        title: 'Ask for a design',
        body: ['Ask in your agent’s chat, in your own words:', { ask: 'Make a Card component in Flipbook, in three directions.' }, 'Flipbook tells you when the round starts. Press **Open**, and each option appears as your agent finishes it.'],
      },
      {
        id: 'pick',
        title: 'Pick one',
        body: ['Flip through the options with the left and right arrow keys. A thumbs up marks the one your agent would pick, and the side panel says why.', 'Press **Approve** on the one you want. If none is right, write a note on the closest one and ask your agent for another round.'],
        options: 1,
      },
    ],
  },
  {
    id: 'docsDesign',
    more: ['Use your own agent', 'use-your-own-agent.md'],
    title: 'Design with your agent',
    lead: 'You ask in your agent’s chat. Flipbook shows what it draws.',
    sections: [
      { id: 'round', title: 'Ask for a round', body: ['Say what you need, what goes in it and how many options you want, up to four. Your request and its options are called a round.', { ask: 'Design a settings page for my app in Flipbook. It needs profile, billing and notifications. Give me three.' }] },
      { id: 'again', title: 'Ask for another', body: ['Tell your agent what to change, or what to combine:', { ask: 'Take A’s layout with C’s color.' }, 'You can also write a note on an option in Flipbook. Your agent reads it with your next request.'] },
      { id: 'comment', title: 'Change one thing', body: ['Press **M**, click something in an option, and write what should change. Claude Code or Codex makes that one change in the background, on your own plan.', 'Reply to adjust it, or press **Put it back** to undo it.'] },
      { id: 'direction', title: 'Tell it what you’re going for', body: ['**Direction** holds what your agent goes by in every round:', { list: ['**Product:** what you’re making and who it’s for.', '**Design brief:** how it should look and feel.', '**Rules:** short instructions it always follows.', '**Mood board:** pictures, links and ideas you like.'] }] },
    ],
  },
  {
    id: 'docsReview',
    more: ['Every screen and what it does', 'using-flipbook.md'],
    title: 'Review and approve',
    lead: 'Compare the options, try them at real sizes, and keep the one you want.',
    sections: [
      { id: 'compare', title: 'Compare the options', body: ['Flip through them one at a time, or choose **All** in the **View** menu to see them together. **Now** shows the design you already have.'], options: 0 },
      { id: 'sizes', title: 'Try each size and theme', body: ['See a page on a phone, tablet, laptop or monitor, in light, dark or both at once. The page is live: click it, type in it and open its menus.', 'A button such as **2 problems** appears when something overflows or gets cut off, with a request you can copy to have it fixed.'] },
      { id: 'approve', title: 'Approve', body: ['Approving makes an option your design. The one before it stays as a version, and the options you didn’t pick stay in the round.'] },
      { id: 'back', title: 'Go back', body: ['The history, beside a design’s name, shows how it looked each time it changed. **Use this again** brings one back.', '**Ctrl+Z** undoes what you did in Flipbook. For a change your agent made, ask your agent to take it back.'] },
      { id: 'keys', title: 'Keys', body: [{ keys: [['Left, Right', 'Flip through the options'], ['A to F', 'Go to that option'], ['X', 'Flip between an option and what you have now'], ['M', 'Comment on something in the option'], ['Ctrl+K', 'Search everything'], ['?', 'See every key']] }] },
    ],
  },
  {
    id: 'docsSystem',
    more: ['Folders and versions', 'workspaces.md'],
    title: 'Your design system',
    lead: 'Everything you approve stays in one place, so the next design can use it.',
    sections: [
      { id: 'parts', title: 'What’s in it', body: [{ list: ['**Tokens:** your named colors, type, spacing and motion.', '**Components:** pieces you use again, such as a button.', '**Scenes:** whole pages with real content.', '**App shells:** the frame around your pages, such as the menu and header.'] }] },
      { id: 'look', title: 'Get your first look', body: ['You can design without tokens. When you want one look for everything, ask for it:', { ask: 'Give me three looks for my colors, type and spacing in Flipbook.' }] },
      { id: 'change', title: 'Change a value once', body: ['Click a token and change it. You see the designs that use it change as you do. Approved ones then show up in **Activity**, under **Worth another look**.'] },
      { id: 'files', title: 'Where it’s kept', body: ['In plain files in a folder named `.flipbook`, inside your project. Commit it with your code to keep it and share it.'] },
    ],
  },
  {
    id: 'docsApp',
    more: ['How your app’s components are read', 'briefs-and-checks.md'],
    title: 'Use your existing app',
    lead: 'Link a React app and design new screens with the components it already has.',
    sections: [
      { id: 'link', title: 'Link it', body: ['Choose **Bring an app I have**, then your app’s folder. **Link it with Claude Code** or **Codex** has that agent read your code and set up Flipbook, on your own plan. It can write only in the `.flipbook` folder. With another agent, copy the request into its chat.', 'Your app’s components stay where they are. Nothing is copied.'] },
      { id: 'sync', title: 'Keep up with your code', body: ['A linked component is drawn from its own file, so a change in your code shows in Flipbook. **Sync with your app** updates what changed and lists what’s new, which your agent can then add.'] },
      { id: 'build', title: 'Build a design into your app', body: ['Approving doesn’t change your app. When you want a design in it, ask:', { ask: 'Build the approved settings page into my app, then link it in Flipbook.' }] },
      { id: 'check', title: 'Check what was built', body: ['Once it’s linked, open the design and press **Compare with the design**, under **About this scene** (or component) in the side panel. Flip between the two, see them side by side, or see only the differences.', 'Some whole pages can’t be compared, and then the button isn’t there.'] },
    ],
  },
  {
    id: 'docsHelp',
    more: ['Known limitations', 'limitations.md'],
    title: 'Updates, privacy and help',
    lead: 'How to update, what goes online, and what to do when something goes wrong.',
    sections: [
      { id: 'update', title: 'Update', body: ['When a new version is out, a button at the top of Flipbook shows what’s new and downloads it. Flipbook checks that it’s the file its maker signed, then opens the installer. On Windows it closes Flipbook for you. On a Mac, quit Flipbook, then drag the new Flipbook into Applications and choose **Replace**.', 'Your designs stay, and your agent stays connected. Start a new chat with it afterward.', 'The [changelog](changelog) lists what changed. The last number goes up for fixes, and the middle one when something is new.'] },
      { id: 'online', title: 'What goes online', body: [{ list: ['The app asks GitHub if there’s a newer version, and downloads it when you ask.', 'It also looks there for news from Flipbook’s maker. Everyone gets the same line, nothing is counted, and you can turn it off in **Settings**.', 'On Linux it may download a spelling dictionary.', 'Your agent talks to its own service, as it always does.', 'A design can load a picture or a font from the web.'] }, 'Flipbook itself sends nothing about you or your work. A design’s code could put some of it in an address it loads, so use agents you trust.', 'This website counts visits with Cloudflare Web Analytics, without cookies. The app doesn’t.'] },
      { id: 'safe', title: 'Code from your agent', body: ['Designs are code, and Flipbook runs them on your computer, apart from the rest of the app. Use agents and folders you trust.'] },
      { id: 'fix', title: 'When something’s wrong', body: [{ list: ['**Your agent can’t see Flipbook.** Open **Settings**. If your agent has a **Connect** button, press it. If it says **Added** or **Connected**, start a new chat.', '**Your agent went quiet.** Press **Copy for your agent** and paste it in the chat. It finishes what’s left.', '**A design can’t be drawn.** The message says why. **Copy for your agent** asks for a fix.', '**The folder is gone.** Type where it is now, or open the sample.'] }] },
      { id: 'limits', title: 'What to know about the beta', body: ['Flipbook has been used most on Windows 11. On Mac and Linux it has only been through automatic checks. If something is off, [tell us on GitHub](issues).'] },
    ],
  },
];
