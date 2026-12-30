# Using Flipbook

Every screen, and what you can do there. You guide the design in your agent's chat, and your agent carries it out; Flipbook is where you look, compare and decide. The [desktop app](desktop-app.md) shows the same screens. Back to the [README](../README.md).

- [Getting around](#getting-around)
- [Setup](#setup)
- [Activity](#activity)
- [A round](#a-round)
- [Scenes](#scenes)
- [System: components and app shells](#system-components-and-app-shells)
- [Looking at a design](#looking-at-a-design)
- [Sharing a design](#sharing-a-design)
- [History](#history)
- [System: tokens](#system-tokens)
- [A tokens round](#a-tokens-round)
- [Saved design systems](#saved-design-systems)
- [Direction](#direction)
- [Help](#help)
- [Settings](#settings)
- [When something goes wrong](#when-something-goes-wrong)

## Getting around

The bar on the left holds **Search**, the four main rooms (**Activity**, **Scenes**, **System** and **Direction**), then **Help**, **Settings** and the workspace button. A dot on **Activity** means a round is waiting for you. A room opens where you left it, except that an earlier round or version you were looking at gives way to the item itself. Beside the bar is the room's list, and beside that what you opened from it. In a window 1080 pixels wide or less the list is hidden: open it with **Show the list**, or by clicking the room you are in.

- **Flippy**, the pink note at the top of the bar, and **Booky**, the sleepy one behind him, dark in light mode and white in dark mode, do a trick when you click them, and you see every trick before one comes back. Flippy hops, flips, wiggles, winks or peeks around by himself. Together, Booky pops up over Flippy's head, they bump, Flippy startles Booky awake, they dance, or Flippy hides behind Booky. Click Booky for one of the tricks they do together, or click four times quickly to send them whirling. They also bump when you approve something. They stay still when your computer asks for less motion.
- **Connect** shows above **Help** only while no agent is connected to this Flipbook, which it needs to design anything. An agent connected to another copy of Flipbook does not count, and pointing at **Connect** says so. An agent you set up by hand counts once Flipbook hears from it. It opens the list of agents in [Settings](#settings).
- **Search** (Ctrl+K) finds rounds, designs (also by the name of an example or a state), flows, pages, tokens and rules. It also finds things to do by everyday words: **New scene**, **New component**, **New rule**, **Share**, **Earlier versions**, and seeing a design on a phone, tablet, laptop or monitor, in light or in dark. These act on the design on screen, or on your first scene when there is none. It can also undo, redo, sync with your app and switch Flipbook between light and dark. Its last row, **Ask your agent**, copies what you typed as a request for your agent's chat, and opens the app you chose under **Open in**.
- **Workspaces.** The button with the workspace's initials, at the bottom, lists the workspaces you opened before and the **Sample workspace**. **Start something new** begins [Setup](#setup) for a new product, **Saved design systems** opens [the ones you saved](#saved-design-systems), and **Open another folder** opens a folder of yours. Switching reloads every open Flipbook tab.
- **Updates.** In the desktop app, **Update to** and a version at the top right means a newer Flipbook is out. Press it to see what is new and download the installer. Flipbook checks it, then **Open the installer** opens it ([Updates](desktop-app.md#updates)).
- **News.** Now and then one line from Flipbook's maker shows in that same place. The cross closes it for good, and [Settings](#settings) turns news off ([News](desktop-app.md#news)).
- **Undo and redo.** Ctrl+Z and Ctrl+Shift+Z (or Ctrl+Y) take back and repeat the changes you make in Flipbook. Most changes also show a message with **Undo**. The cross on a message closes it. In a text field you are typing in, Ctrl+Z takes back what you typed; in the value of a token, that is until it is saved. Your agent's changes are not on this list: ask it to take them back. When a change can't be undone because something else changed since, the message says so and has **Skip this step**: it leaves that change as it is and goes on to the one before it. See [Undo and Redo](workspaces.md#undo-and-redo).
- **Comments and picks are the exceptions.** A [comment on an element](#comments-on-an-element) starts your agent by itself, for that one change, and **Combine my picks** does on a [round of questions](#a-round).
- **Buttons that ask your agent.** Flipbook cannot write in your agent's chat, so **Copy for your agent** copies a request for you to paste there. Choose your agent's app in [Settings](#settings), under **Open in**, and those buttons say **Copy and open in** and its name instead: they copy the request and bring that app to the front. Nothing is sent until you paste it and send it. The message that follows shows what was copied, and **See all** opens the whole text when it is long.
- **Your agent sees what you have open.** Flipbook tells it which design you are looking at, what you picked and noted, and what you tuned. It can also open a page for you. When it starts a round, a message says so, with **Open** unless Activity is already showing it. Messages show at the bottom right: over the side panel when it is open, otherwise above the options and buttons at the bottom.

### Keys

| Key | What it does |
| --- | --- |
| Ctrl+K | Search everything |
| Alt+1 to Alt+4 | Activity, Scenes, System, Direction |
| / | Find a component, or a token on the Tokens page |
| ? | See every key |
| Esc | Close what is open |
| Left and Right | Flip through the designs |
| A to F | Go straight to that option |
| X | Flip between a design and what you have now, or between your app and its design |
| M | Comment on an element of the design in view |
| 1 to 9 | Try another example, or go to a question |
| [ and ] | The round before or after |
| - and =, 0 | Zoom, and fit everything, with designs side by side |
| Ctrl+Enter, Esc | Save or cancel what you are writing in Direction. Ctrl+Enter also asks for the change you wrote on a round |

Turn off **Single-key shortcuts** in **Settings**, **App**, and every key that works on its own rests: letters, digits and signs such as / and =. Arrow keys, Esc, and keys with Ctrl or Alt stay. It is meant for people who speak to type, or who press keys by accident.

### With the keyboard, a screen reader or high contrast

- Tab from the top shows **Skip to the page** before it reaches the bar on the left. Enter goes past the bar and the list, straight to the page. The desktop app's title bar, and a message across the top of the window, come before it. It is not there while **Show them all** is open.
- When a button goes away with what it did, such as **Approve** or **Dismiss**, or a search result opens another page, the keyboard moves on to the page you are on.
- Flipping to another design by key says which one shows. The room's list and the page are named regions.
- In a high contrast (forced colors) theme, controls get outlines and what is selected gets the theme's highlight color. Color swatches keep their own colors.
- When the computer asks for more contrast without such a theme, a ring marks the current room in the bar and the picked part of a control such as **Theme**. In light, the knob of a switch that is off gets one too.
- In a very low window, such as at 400% zoom, a round scrolls as one page.
- A click anywhere outside an open menu or box closes it, also on a design. That click does nothing else in the design.
- The small label of a button stays while the pointer rests on it. Esc closes it. Until it closes, a design does not notice the pointer, so that Flipbook hears when it moves away.

## Setup

Setup fills the window the first time Flipbook starts, and when you choose **Start something new**. It also shows in Activity while a workspace has no tokens and no designs. You can leave it and come back.

**Start something new** has four steps, and one more once you have [saved a design system](#saved-design-systems): after **Your agent**, **Starting point** asks whether to start fresh or from one of those. Everything in the one you pick is added to the new product, except its product description. If that goes wrong, the product is still made, and you can add the design system later from that page. A design system that holds tokens or designs finishes setup, as there is no look to pick.

1. **Your agent.** Claude Code, Codex and Antigravity are listed, with whether each is on this computer. For Claude Code and Codex it also says which account is signed in there, when it can tell, so you can tell a work account from your own. To change it, sign in again in the agent. Antigravity does not keep its account where Flipbook can read it. **Connect** adds Flipbook to that agent's own settings; then open a new chat with it. **Use a different agent** shows what to add to any other MCP client. Flipbook is unusable until an agent is connected, and this step says so until one is; you can skip it and connect one later in Settings.
2. **Your product.** Its name, and what it is and who it is for. A new product gets its own folder, and **Change** picks where. The words go into `product.md`.
3. **The feeling.** Pick up to three flavors, which go on your mood board. **Deal six more** shows others.
4. **First look.** Copy the request for three looks and paste it in your agent's chat. The looks appear here as they are drawn. **Approve** makes one your tokens; **None of these** dismisses them. **Use a design system you saved instead** opens your saved ones, when you have any. When your agent approves one for you, setup closes by itself.

**Bring an app I have** has three:

1. **Your agent**, as above.
2. **Your app.** The folder with your app's code. Flipbook adds a `.flipbook` folder to it and changes nothing else.
3. **Link it.** With Claude Code or Codex connected, **Link it with Claude Code** (or **Codex**) runs it once, on your own sign-in and counting toward its usage. It reads your app and writes only in the `.flipbook` folder. It brings in the app's building blocks and its app shell, not every component. You see each stage, and can **Stop** it. **Leave it running** lets you look around, and Activity keeps showing how far it is. **Copy the request instead** has you paste the request in your agent's chat, which is also the way with other agents. When it is done, **Design your first screen** takes you to Activity to ask for it, and **See your components** opens them in System.

A linked app's components are drawn from its own files, and nothing is copied. See [Using the app's real components](use-your-own-agent.md#using-the-apps-real-components).

## Activity

The list has up to seven parts:

- **First steps.** After you link an app, and until you approve your first design: **Link your app**, **Ask for a design** and **Approve one**, each checked off as it happens.
- **Waiting for you.** Rounds being drawn, then rounds with something to look at, each with a line such as "3 directions to choose from" or "2 questions to settle". A round whose agent has not been heard from for three minutes says it went quiet.
- **Worth another look.** Approved designs that may look different now, because a token, their app shell or your app's own code changed, or a component a scene uses. A component counts when the scene really draws differently, so a scene can turn up here a little after you approved a component or went back to an older version of one ([how Flipbook knows](briefs-and-checks.md#a-component-changed)). What changed for several designs is said once, above the list, with how many when it is not all of them; a row says only what else changed for that one. The check on a row marks that design as fine, and **All N look fine** marks them all. **Copy for your agent** asks it to look at each one again, and to fix those that no longer look right.
- **Hard to read.** The text colors in your saved tokens that are too faint on their background. Click one to fix it. It is gone when everything reads well.
- **Your design system.** Once you have a look or a design, what your design system still needs, with a count such as "3 of 6": **Look**, **Ideas you like**, **Design brief**, **Rules**, **First components** and **First scene**. Each opens its page and is checked off once there is something in it, and the first one left is highlighted. It waits until **First steps** is done, and goes away when all six are there. **Hide this** hides it for this workspace in this browser. While you look at a round it folds to one line with the count; click it to open it.
- **This is a sample store.** Only in the sample workspace, above **Your design system**, or below it while you look at a round: **Start something new** gives your own product its own workspace. **Hide this** hides both.
- **Earlier.** The last seven approved rounds, by you or by your agent when you asked it to. One that had a single design opens the design's own page, and its [history](#history) still has the round. One with several designs opens the round, and so does one whose design was replaced since or has a new round waiting.

Activity opens the first round waiting for you. With nothing waiting it suggests **a good next step**, with a button that starts it, and shows the designs you approved last; click one to open the design. A design worth another look comes first, then what **Your design system** still needs and an empty [Product](#direction) page, then an approved design your linked app doesn’t have yet. After those come ideas for any time: your next page, another component, a new look for a scene you have, saving the project as a design system when you have not yet, or something new for your mood board. Once you chose **Hide this**, it leaves out what is missing, and the sample store never asks for your product. **Show another idea** goes through them all, and with nothing pressing you get a different one each time you come back. A round you already approved opens only when you click it. When your agent dismisses the round you have open there, the page says that it is gone, with a button back to what is waiting. With no designs yet, it asks **What should we design first?**: write what you need or start from a suggestion, then **Copy for your agent**. In a linked app it asks this in place of the next step until you approve your first design, with suggestions for an app that already has screens. While `product.md` says nothing about the product, it also has an optional line for what your app is and who it’s for, saved there when you copy. Scenes, Components and App shells ask the same way while they are empty, and point you to choosing a look first if you have no tokens either. When you have saved a design system, they also offer to add from it.

## A round

A round is one request to your agent, with the options it drew for it. The bar at the bottom has a small picture of each option, **Now** for the approved design if there is one, and what you can do with the option in view. The button beside the name, such as **Round 3**, opens the design's [history](#history), with what you asked for in each round. The [ and ] keys go to the round before and after.

- **Look.** Flip with the arrow keys or click a picture. **All**, in the **View** menu (the button that says the size and theme, such as **Laptop, light**), puts every option on a canvas: drag or scroll to move, Ctrl and scroll to zoom, double-click to zoom to one. Each option has a button beside its name to **focus** on it, which leaves the canvas and shows that one alone. In a round of questions a second one, the check mark, **picks** it right there, or clears the pick. Zoomed far out, the buttons hide until you zoom in. For a component, the canvas has a row per example.
- **Approve** makes that option the design. The first time, Flipbook tells you once what generated code can do. When the option leaves out examples the design has now, Flipbook names them and asks first, and it also asks when it could not read the option's examples; examples you added or edited yourself are always kept. **Use this instead** asks the same. Approving is what puts code into your design system, and the design before it stays as a version.
- **Dismiss**, with the option's letter, puts that one aside, and **Bring back** returns it. **Dismiss round**, in the **...** menu, puts the whole round aside. **Keep this one**, on **Now**, dismisses the round and keeps what you have.
- **Ask for a change**, in the side panel, says what to change in the option in view. The button under your words, or Ctrl+Enter, copies a request for the next round, with what you wrote about each option. Your words save as you write, and your agent also reads them with your next request. In a round of questions there is no button: they go along with your picks.
- **A comment** asks for a small change right now, on one element: see [Comments on an element](#comments-on-an-element). **Ask for a change** is for more than that, and waits for the next round.
- **Your agent's pick.** A round opens on the option your agent would pick, when it said so before you opened it. A round of questions opens on the first one you have not answered; once you answered them all, it opens on your own pick for the first. A gold thumbs up beside an option's letter marks the one your agent would pick: in the bar at the bottom, in the view of **All** and in the history. With that option in view, the panel says why. A round of questions has one for each question. The mark goes once you approve an option.
- **Still being drawn.** Options appear as your agent finishes them. **Show each one as it lands** flips to each new one. An option that went wrong or never finished has a button that copies a request to fix or finish it. When your agent goes quiet, **Copy for your agent** beside **Show each one as it lands** asks it to finish all that are left.
- **A in your scenes.** In a round of a component, the approved scenes that use it are shown with the option in view. Click one to see it beside how it looks now, in any of its examples. It is only a look: nothing you approved changes. It draws the option without your tuning and says so when you tuned it, since approving does keep the tuning. App shells that use the component are not in it, nor are scenes built in your app. When the component stands for one of your app's own, scenes that draw parts of your app are left out too, since those parts would still show the old one.
- **A newer round.** When the design gets a newer round while you look at this one, a notice at the top says whether it is being drawn, ready or never finished, with a button that opens it. The round you are looking at stays until you do. The notice does not show once the newest round is approved.

**A round of questions** asks you to settle one to six things, such as which header or which layout. Each question has its own options: **Pick** one, and Flipbook moves on to the next question without a pick. **Spotlight**, the button left of **View** at the top, fades everything but the part in question. When every question has a pick, **Combine my picks** makes one design of them:

- **It runs your agent once**, in the background, and a line above the options names it: Claude Code or Codex, on your own sign-in and counting toward its usage. It starts a new round from a copy of your first pick and brings in the part you picked in each other question, with what you wrote about each pick before you started it. The options you picked from stay as they are. When your picks are the same design already, it needs no agent and is ready at once.
- **The new round opens by itself** when it is ready, if you are still on the questions. It has one design, to approve like any other.
- **Stop** ends it. When you stop it or it goes wrong, the new round is gone and your picks are as you left them, with the reason above the options.

Without Claude Code or Codex connected, or when a pick is a **layout** to design in full, the button is **Copy for your agent** instead, and a line above the options says which it is: paste it in your agent's chat. The agent and its model are in [Settings](#settings), under **Comments and picks**.

**After you approve,** the round is a record. The top says which option you approved and opens the design, where the tuning is. The bottom has **Options from this round**, with the ones you did not pick labeled **not picked**: **Use this instead** switches to one of them, and the bin deletes one. If the design was replaced since, **Now** is there too, to compare. A round with nothing to compare has no pictures at the bottom; other rounds are in the history. **Delete round**, in the **...** menu, deletes the round. Clean up in Settings removes options you did not pick for good.

## Scenes

A scene is a whole page of your product with real content. The list shows a live picture of each: **Needs fixing** for those that cannot be drawn, **Waiting for you** for those with a round waiting, then the rest, under your groups if you made any.

Beside each name is its [stage](#the-stage-of-a-design).

- **Show them all** spreads the pictures over the window.
- **New scene** takes what you need in words and copies it for your agent as a request to design a new scene in Flipbook.

### Flows

A flow is a set of scenes that belong together, such as signing up or the pages of a website. Ask your agent for one ("make a flow of signing up"). Scenes then lists your **Flows** first, with the pages of the open one under it, and the scenes that are in none under **Not in a flow**.

Opening a flow shows all its pages on one canvas, joined by lines that say what leads where. When nearly every page opens every other, as with a site's menu, there are no lines. Under each page is its name and how far it is: **Approved**, **Waiting for you**, **Being drawn**, **Never finished** or **Not drawn yet**. Click the name to open that scene. A page that is waiting shows the option your agent recommends, or the first one that is ready. Drag to move around, and zoom as on the [canvas](#looking-at-a-design).

- **Walk through** fills the window with the first page and lets you use it: its links open the other pages. **From here**, on a page, starts there. The bar at the bottom goes back, starts over with nothing filled in, jumps to any page, and closes with **All pages** (or Esc). A link to a page nobody designed yet says so, with a button that asks your agent for it.
- **Remembers**, under the canvas, holds what the pages share, such as the name typed on the first one. Change a value and every page shows it. **Clear** empties them all, to see the pages as someone new does, and **Fill in** puts the examples back. It is there only when the flow has such values, and nothing you type is saved.
- **Approve 2 pages** approves every page of the flow that has a single finished option waiting. A page with several options, with questions to settle, or one you tuned is approved on its own page.
- **Share** saves the whole flow as one file that someone can click through ([Sharing a flow](#sharing-a-flow)).
- **...** has **Delete this flow**. Its scenes stay.

## System: components and app shells

System has three tabs: **Components**, **App shells** and [**Tokens**](#system-tokens). The button with a disk saves all of it as a [design system](#saved-design-systems) for your other projects. A component is a piece you use again, such as a button. An app shell is the frame around your scenes, such as the header and the menu.

Both lists work like Scenes, except that a [stage](#the-stage-of-a-design) shows only for a design that is **Designing** or **Not built**, since most of a linked app’s components are in it already. Components also has **New component** and **Find a component**. When something changed in a linked app, a notice at the top says so. **Bring up to date** updates the components that changed. When components are only new in the app or gone from it, the notice has **Sync with your app** instead, which opens the same window as the round arrows.

**Sync with your app**, the round arrows at the top of System, brings in what your app has and Flipbook lacks. It is also in **Settings**, **Workspace** and in Search, whenever the workspace is an app's folder.

- **The first time**, and while nothing is linked or your agent has not picked the building blocks, your agent links the app: its building blocks, its app shell and the tokens you don't have yet. The components are your own, drawn from your app's code: nothing is copied, so a change in the code shows in Flipbook. They show up in the first couple of minutes, and the details can take ten or so. Each thumbnail keeps its last picture until the new one is ready. **Sync with Claude Code** (or **Codex**, as chosen in [Settings](#settings)) runs it once, on your own sign-in and counting toward its usage. You can close the window and carry on; the button keeps turning, and a message says when it is done.
- **After that**, a click brings the components that changed up to date at once, with no agent, and says what is new in the app and what is gone from it. When some couldn't be updated, a link copies a request for your agent to look at them. **Sync with** your agent then has it pick from the new ones and compare the tokens.
- **What is here stays.** Your own designs, token values, brief, rules, scenes and what you left out are not touched, and neither are linked components whose examples or description were edited. A linked component or scene still follows its file in your app: a file that moved, and its props. When a design of yours has the name of a component in the app, yours stays and the summary says so. Nothing is deleted.
- **Tokens that differ** are listed at the end, yours beside the app's. **Use the app's** takes the app's value, and Undo takes it back. The list is gone once you close Flipbook; a new sync makes it again.

**Left out**, at the end of Components, holds the linked app's other components: the ones your agent did not pick and the ones you deleted from the page. **Add** links one, and Undo takes it out again. **Find a component** searches them too.

- **By kind.** Building blocks come first and are open; the app shell, the parts of a page and the ones made for one job are folded, each with its count. A list of 12 or fewer has no groups. A search shows every match, with nothing folded.
- **New ones** in the app are marked **New** on their row and come first in their group, whose count says how many there are.
- **Before your agent has picked,** a list of more than 12 is one line instead: sync first, and your agent picks the building blocks. When the notice at the top already says to sync, the line only says how to add one yourself: find it by name. Nothing is marked **New** yet. Adding a few by hand does not change this.
- **Without your app's styles.** When the setup your agent wrote (`app/preview.tsx`) loads none of your app's styles, the message after **Add** says that they aren't loaded and that a sync with your agent fixes it. The component is added all the same.

### Comments on an element

**Comment on an element**, the speech bubble at the top (or M), lets you ask for a small change to one thing in a design. Point at the design to see each element outlined, click one, write what should change and press Enter. With the keyboard, Right and Left move through the design, Down and Up go into an element and back out, and Enter picks it. Esc, or M, stops choosing and leaves the design as it is, also when it has a menu or dialog open. Shift and Enter starts a new line. It is there for a component, a scene or an app shell, on an option of an open round and on the approved design's own page: not on **Now** in a round, not side by side, and not in a tokens round.

- **On an approved design**, it starts a round with one option, a copy of the design, and makes the change there. The approved design stays as it is until you approve the option. The round stays until you approve or dismiss it, even when you stop the change. While your agent is still drawing a round of that design, or one waits for you, it asks you to settle that one first. A round that arrives while you are writing waits until you close the comment.
- **It runs your agent once**, in the background: Claude Code or Codex, on your own sign-in and counting toward its usage. A pin on the element shows that it is working. You can keep looking around, and **Stop** ends it.
- **At the end it says what it did**, in a sentence or two on the pin's card, and the option redraws. The card opens beside the pin, to the left when the side panel is in the way.
- **Reply** there to adjust it. The agent goes on from what it did.
- **Put it back** undoes the last change of that comment. It is offered while the option is as that change left it. It is not on Undo.
- **Resolve**, the check mark, deletes the comment and keeps the change. While the agent is working it stops it first, and the option goes back to how it was.
- **When it goes wrong**, or you stop it, the option goes back to how it was. The card says why and has **Try again**. A change that stops the design from drawing gets one try to fix itself first.

It changes that option only. When what you ask for sits in an approved component, the option is styled around it, or the agent says so. Several comments can wait at once: those on one option run one after another, those on different options up to three at a time. The pictures at the bottom show how many comments each option has. **Approve** waits until every change in the round is finished, and approving deletes the comments left in the round. When an element is gone, or the option cannot be drawn, its pin waits in the top left corner.

Without Claude Code or Codex connected, the card has **Copy for your agent** instead (or **Copy and open in** and your agent's app), to paste in your agent's chat. The agent and its model are in [Settings](#settings), and what a run may do is in [Use your own agent](use-your-own-agent.md#comments-on-an-element).

## The stage of a design

A small chip says how far a scene, a component or an app shell is. It is beside the name in the lists and wherever else its picture stands with its name, and next to the title on its own page, also while you look at one of its rounds or earlier versions. Point at it to read why:

- **Designing**: it has a round that is not approved or dismissed yet. The chip says whether the round is waiting for you or still being drawn. This comes first, also when your app already has an earlier design of it.
- **Not built**: you approved it, and your app doesn’t have it yet. A new look you approved for one of your app’s own components is **Not built** until your agent builds it. It also says this when your app no longer has the file.
- **In the app**: your app has it. It is drawn from the app’s own file or its stand-in, your agent recorded it as built, or it is an app shell written from the app’s own parts.

Where there is little room, as beside a component’s small picture or in a narrow window, only the icon shows: a pencil, a hammer or a check mark. When no app is linked, only **Designing** shows. A design has no stage when it has no round and nothing approved, or when nothing says where its approved design came from, such as files you wrote by hand.

Flipbook looks at whether the app’s file is there, not at what is in it. A design you built yourself stays **Not built** until your agent records it as built. When your agent built it on a branch or in another folder, it stays **Not built** until the folder open in Flipbook has that code: your agent tells you, and asks whether to bring the folder up to date and record it.

## Looking at a design

Opening a scene, component or app shell shows its waiting round if there is one, otherwise the approved design. The tools at the top:

- The **View** button says how the design is shown, such as **Laptop, light** or **Phone, dark**, and opens the choices. In a narrow window it says only the size. **Theme** is light, dark, or both together. Designs follow Flipbook's own theme until you pick another one here, and picking the one Flipbook is in follows it again. A design system with no dark values starts in light, and a line under **Theme** says that dark may be hard to read. You can still choose it, since a design can have dark styles of its own. Below it are the sizes: **Laptop** (1440), **Monitor** (1920), **Tablet** (768) or **Phone** (390). A scene or an app shell opens on the screen your agent made it for (`size` in its `spec.json`), and on a laptop when it doesn't say. When you pick another size, Flipbook remembers it for every design made for that same screen. A scene or an app shell on a phone is 390 by 844: in a lower or narrower window all of it is drawn smaller, so you see what fits on one screen. A component also has **Fit**, its own size: a small one is drawn larger, and one wider than the page is drawn smaller so all of it shows. It appears once it is in place, and going from one example to another of the same size moves nothing. In a round, **Show** switches between one option at a time and all of them. For a scene that sits in an app shell, **App shell** shows or hides the shell around every design, including the options of a round. It only changes what you see, and stays as you leave it.
- **Share** saves the design so you can send it to someone ([Sharing a design](#sharing-a-design)).
- **Your rules**, a small button beside the name, shows how the design in view stands with each of your rules. When the checks found something it becomes **N problems**, with the problems first, each in one plain sentence. A rule that looks for a pattern of its own says only once that the design goes against it. **The exact text, for your agent** opens everything that was found, with names and code; a request to your agent holds the same text. From there you can jump to the example it was found in, or copy a request to fix it. Nothing here stops you from approving. Each rule is one of:
  - **Broken**, in red: Flipbook found something that does not follow it.
  - **What your agent says**: a rule Flipbook cannot check, such as "keep it calm", with your agent's own line on how the design follows it. It is your agent's word, so look for yourself.
  - **Not checked**: nobody has said yet, the rule changed since, the design could not be drawn, or it shows your app's own file, which Flipbook does not read for your rules' patterns. In a round, **Ask about A** copies a request to check them.
  - **Checked by Flipbook**: its check found nothing. It looks only for what it can find in the code or the drawn design.

The **...** menu, at the far right, starts with **Reload**, which draws the design again, and **Open in new tab**, which opens it on a page of its own (**Open in its own window** in the desktop app). Then come **Rename** and **Move to a group** (a heading in the list). An app shell that is not the default also has **Make it the default**. Last, set apart, are **Dismiss round** or **Delete round**, when a round is open, and **Delete** for the design itself. A design that others use can't be deleted yet: the message lists them, with a link to each. For a component, **Copy for your agent** asks your agent to take it out of them; for an app shell, choose another one, or None, in each scene.

A **component's page** shows it large, then its use cases, each beside its advice (**Use it for**, **Not for** and **Wording**), its edge cases, **Every state**, and **Where it's used**. Click a use case or an edge case to try it at the top. A component without any advice shows its use cases as small pictures only.

The side panel has what applies to the design in view, with the controls first:

- What it is, in a few lines. **More** shows the rest of a long text.
- **Examples** switches a scene or an app shell between its examples and states.
- **Hold it in a state** and **Options** play with a component: hold it hovered, focused or with the mouse down, change its text or turn a part on. Only the states its styles react to are offered, and one that a single option sets is under Options. **Reset** puts it back, and on the approved design **Save as example** keeps what you made.
- **Tune** has the sliders and choices your agent gave the design. On a component it is folded until you open it, and Flipbook remembers which you chose. While you have tuned something, it says **Changed**. **Keep it like this** saves your tuning to the approved design. If the design's styles don't use the control, the message has **Copy for your agent** to get it fixed. On an option, approving saves it.
- **This example**, folded in the same way, edits or deletes the example in view.
- **Worth another look** says in plain words what changed since you approved the design, such as "The main color changed from red to green", with both colors beside it. **The exact text, for your agent** opens the exact names and values. **Looks fine** clears it, and **Copy for your agent** asks it to look and fix what is off.
- **Changed since this was drawn**, at the top on an option that is waiting for you, says in the same way which tokens it uses, also through its approved components and app shell, have another value now. A line above **Approve** says that it may look different. Changing the tokens back takes both away, and so does your agent changing the option, also from a comment. When a comment is stopped or fails, or you choose **Put it back**, the note is as it was before the comment. Options drawn by an older version of Flipbook don't have it.
- **Ask for a change**, on an option that is waiting for you, comes after the controls.

**About this scene** (or component, or app shell), at the end, is folded until you open it:

- **App shell** chooses which shell a scene sits in. **Hide it while I look** hides the shell for now, the same as **App shell** in the **View** menu. While a round is open it is in the side panel by itself, not folded, and it is for the whole scene: every option is drawn in the shell you choose, or in none, and so is the design you approve.
- **In your app** says whether an approved design is **Live from your app**, and from which file, or **Not built yet**. It also says when your app no longer has the file, when a component that is not React is drawn from its stand-in, and when a scene is **Built in your app** but stays as it was designed, because its page could not be split into a part Flipbook can draw. An app shell your agent wrote for the app says **Written from your app’s own parts**. It shows only when an app is connected. Older approved designs that you already built say **Not built yet** until your agent links them. **Compare with the design** opens the [comparison](#compare-with-the-design).
- **Built from**, **Used inside** and **Scenes in it** link to related designs.

**Hide panel** closes the side panel, and **Show panel** brings it back.

## Sharing a design

**Share**, at the top of a design or a round, saves it for someone who does not have Flipbook. Nothing is uploaded: you send the file yourself.

- **Save as a file** makes one HTML file that opens in any browser. The design works in it as it does in Flipbook, with every example and state, the size, light and dark, and the design as you tuned it. A round can go in whole, so the other person flips through the options with the buttons or the arrow keys, or you choose only the option you are looking at. It opens on the option and example you had on screen. An option that cannot be drawn is left out, and the message after saving says so. The arrow keys leave alone what uses them itself, such as a text field.
- **Save as a picture** saves the option and example on screen as a PNG, at the size you chose. A component on **Fit** is drawn in a page 1,180 wide. Only the desktop app has it. A design taller than 14,000px is cut there, and the message says so. With **All** the options of a round chosen, the picture shows them together under a big **Which one?**, each with its letter and name, for a post or a chat. Designs wider than they are tall sit under each other, and phone screens sit side by side. Each shows its first screen, and a component on **Fit** is drawn in a page 640 wide. In a round that asks several questions, the picture has the options of the question you are looking at. An option that does not draw is left out, and the message after saving says so.
- **The credit.** A shared file has a small **Made in Flipbook** in its bar, a link that opens Flipbook's website when someone clicks it. The **Which one?** picture has it too, as plain words. Turn it off with **Made in Flipbook** in **Settings**, **App**.

What you changed under **Options** or **Hold it in a state** is in neither.

Someone who has Flipbook does not need a file: commit your `.flipbook` folder, and they open the same design system from their copy of the repository. Rounds you have not approved stay on your computer. [What to commit](workspaces.md) has the list.

**Build it in your app**, in the same dialog, is for when the design should become real. For an approved design, **Copy for your agent** copies a request to build it in your app's own code, with your app's own components and tokens, and to record it in Flipbook as built. Recording needs a workspace that is connected to your app. For an option you have not approved, it says to approve a design first.

In the desktop app you choose where the file goes, and **Show in folder** opens that place. A browser puts it with your downloads.

**What the other person gets.** The file holds the design's code, squeezed together, with its examples and the names of the options. When it uses your app's components, it also holds their code, the sample data in `app/answers` and `app/preview.tsx`, and those `VITE_` settings from the app's `.env` that this code reads. Share it only with people who may see that. It leaves out descriptions, notes, rules, the brief, comments, other designs, other settings and the places of your files. Some things need care:

- A picture or font the design loads from the web still comes from there, so it needs a connection.
- A picture whose address the code puts together while it runs, or one over 20 MB, is not in the file, and neither is an icon taken from an SVG file by its name (`icons.svg#home`). When an address is written out in full, the message after saving names what is missing.
- A design that waits for something while its code loads (a top-level `await`) cannot be shared.
- The preview in a mail or chat app on a phone may show only a line asking to open the file in a browser. A picture is better there.

Earlier versions, comparisons, dismissed options and rounds of tokens have no **Share**.

### Sharing a flow

**Share**, at the top of a flow, saves all its pages as one HTML file. It opens on the first page, and the links open the other pages, as in **Walk through**. What the pages share, such as a name typed on the first one, is there on the next.

- The bar at the top has **Back a page**, **Start over**, a list of the pages, the size, and light or dark.
- The file starts with what **Remembers** holds when you save it. **Start over** empties that.
- Each page goes in as the flow shows it, so a page that is waiting for you goes in with the option on the canvas. The dialog says how many pages are not approved yet.
- A page that is not drawn, or cannot be, is still in the list, and the file says it isn’t there. A link to an address no page has says so too, and a link to another website opens nothing.

The file also holds the names and addresses of the pages. The rest of [what the other person gets](#sharing-a-design) is the same. A flow has no picture.

## History

The button beside a design's name says which round or version you are looking at, such as **Round 3** or **Version 2**. It opens everything that happened to the design in one list, newest first.

- **A round** has its request, its options and how it ended. Click its name or an option to open it. When one of its options was approved, the round says which version that became, with the name you gave it and a check on the one you have now.
- **A version** that did not come from a round, such as an edit or a tuning you kept, has a line of its own.
- **Dismissed rounds** are folded at the end. An open one has **Bring the round back**.
- While there are no rounds, **Copy for your agent** asks for three directions.

Opening a version shows how the design looked then. You can flip through the versions, see what changed and what you asked for, and give one a name. **Use this again** makes it the design you have now, as a new version. **Use only the look**, when offered, brings back its code and tuning and keeps today's examples. If your tokens were different then, **Draw it with** switches between today's tokens and the ones it had.

A version draws with today's components, so an old one can stop working when they change. It then says **This version can’t be drawn anymore**, or **here** when only the example you are looking at fails, with the error folded under **What the error said**. **Copy for your agent** asks for a new round that brings the version back so it works with today's components. **Use this again** becomes **Use it anyway**, which tells you what breaks and asks first, and so does **Use only the look**. A past round you approved works the same way. An error that comes from options you chose says so, and does not count against the version. Flipbook knows only about the examples it has drawn, so look at each one before you use an old version.

### Compare with the design

Once a design is built and drawn from your app, **Compare with the design** (under **In your app**, in the folded **About this scene**) shows it beside the one you approved, with the same example, size and theme. The buttons at the top choose how:

- **Flip between them** puts both in the same spot. X or an arrow key switches, so even a small shift stands out.
- **Side by side** shows both at once, and the pages scroll together. On **Phone** both keep the width of a phone here, but fill the height of the window. A pane that scrolls inside a page does not follow.
- **Only the differences** lays one over the other. What is the same disappears.

The design is the version you had when it was built, however much the app changed since. Delete that version and there is nothing to compare with. Both are drawn with today's tokens and today's version of the components inside them. Nothing is marked for review: a difference is often one you wanted. A scene marked **Built in your app** has no comparison, because Flipbook cannot draw the app's page.

## System: tokens

Tokens are your named values. There are five sheets: **Color**, **Type**, **Shape and space**, **Motion and depth**, and **Other** for your own tokens outside the standard ones. **Show N not set** lists the standard tokens you have not set.

**Find a token** (or /) looks through all five sheets, by name, by what a token is for and by value. Clicking a token of another sheet opens that sheet at it.

On **Color**, each group shows its colors **In use** beside the list, in light or dark, whichever you are changing. The token you are changing has a ring in the list and in the picture.

Click a token to change it in the side panel:

- A color has a color picker and, if you have a palette, **Colors to try**. A size, a weight or a duration has a slider. **Exact value** takes any value. A change shows at once and is saved when you let go.
- **Light** and **Dark** choose which value you change. It starts on the theme your designs are shown in. **Same as in light** removes the dark one.
- **Follow another token** ties it to another token's value, and **Give it its own value** unties it.
- **Match hover, pressed and text**, after you change the accent, fits the colors that go with it. The button names only the ones that change.
- **Put back** returns the token to what it was when you opened Tokens, and **Put all back** returns every token you changed since.
- **Hard to read** lists color pairs with too little contrast. **Use** gives a text color that reads on everything that text sits on. When no single color can, as with a pale accent and a dark hover, **Match hover, pressed and text** moves the fills that disagree and the text in one step. When neither would work, it links to the other color. A small warning marks these colors in the list.
- The panel shows the designs that change with the token, live, and the tokens that follow it.
- **Rename** and **Delete** are for your own tokens; a standard one has **Unset it**. When designs ask for a token by name, renaming it is a job for your agent, and Flipbook gives you the request.

**Add a token** makes one of your own. The button beside the name of the sheet opens the [history](#history) of your tokens; open a version to see it, and **Use this again** to go back. A notice at the top lists tokens with a problem, such as one that follows a token that does not exist. Designs that use a token you change show up under **Worth another look** in Activity.

## A tokens round

A tokens round has options for your colors, type or spacing, drawn on your own designs and on a sample of everything. It works like [a round](#a-round), with these differences:

- Click a design to see it alone. **All**, in the **View** menu (the button that says **Light** or **Dark**), shows every option in columns.
- The side panel lists each token the option changes, before and after.
- **N problems** lists the pairs that become **Harder to read than now** and what the checks found in your designs. **Ask it to fix A** copies a request with both lists.
- **Approve** changes your tokens, and every design that uses them. The options you did not pick stay to look at, without **Use this instead**: go back in the history. **Keep these**, on **Now**, dismisses the round.

## Saved design systems

A saved design system is a copy of what one project has, kept on this computer, to use in your other projects. **Saved design systems**, in the menu of the workspace button at the bottom left, opens a page with a card for each of yours, in its own colors and type. Search finds it too. Click a card to go inside: you see its components, app shells and tokens drawn live, and its rules. The rest of Flipbook is put away while you are inside: no left bar, search, Activity, Scenes, Help or Settings. The bar at the top has a tab for each kind of thing the design system holds, and **Back to**, which returns you to the project you came from. What you change in there changes the saved one ([where it is](workspaces.md#saved-design-systems)), and it never shows among your projects in the workspace menu. While you are inside one, it cannot be replaced, deleted or added to itself.

**Save as a design system** makes one from the open project. Give it a name and pick what goes in:

- **Tokens, rules, components and app shells.** Scenes are pages of one product, so they stay in their project. Only finished designs are offered, not drafts. A design you pick brings the components it uses. A rule made only for designs you did not pick stays out.
- **The product description** goes in only when you switch it on. It is there when you open the design system as a project, and is never added to another project.
- **Linked components are copied,** with the code and styles they are drawn with, so they work without your app. This is the only time Flipbook copies them: in this project they stay linked. Some cannot be copied. Those are left out, with the reason, and so are the designs that use them ([Known limitations](limitations.md#saved-design-systems)).
- **A name you used before** asks whether to replace that design system. The tokens, rules, product description and designs in it, also ones you made or changed while it was open as a project, are then only what you save this time. Everything else in its folder stays, such as its design brief, mood board, flows, versions and rounds.

**Use in this project** adds a saved design system to the open project, all of it or only what you pick:

- **What you have stays.** Where both have something different under the same name, yours is kept unless you choose the design system's. A design cannot be added when one of another kind has its name, and neither can a design that uses it. A token is left out when its name, or the CSS variable it would write, is taken here.
- **What a design needs comes along:** the components it uses, and the tokens it uses that you don't have, also when you add no tokens.
- **One Undo** takes it all back, except font files.
- **Packages** are not installed. Flipbook names the ones that are missing, with the command that installs them.
- **Adding it again** brings what changed in the design system since. What you edited or deleted here is left alone, unless you pick it, and a component you deleted also comes back when a design being added uses it.

A project never follows a saved design system by itself: nothing changes until you add it again. Deleting one is for good, with no Undo, and projects that use it keep what they have.

## Direction

What your agent goes by in every round.

**Product** (`product.md`) says what the product is and who it is for, and **Design brief** (`design-brief.md`) how it should look and feel. Each is a page of parts. Click a question or its heading to answer it, or the pencil to edit a part, and use **Add a part** for one of your own. **Have your agent interview you**, while a question is unanswered, copies a request for your agent to ask you and write the file. If the file changes while you write, you choose between **Keep mine** and **Take the new one**. Both have **Earlier versions**. The **Look** part of the design brief links to **Tokens** in System, where the exact colors, type and corners are.

**Rules** are short instructions your agent always follows. A rule has a name, the words, a strength (**Must** or **Prefer**) and what it is sent with (everything, components, or scenes and shells). It can also apply only to designs you name, or look for a pattern in the code. A design that breaks a rule is named under it, and **Copy for your agent** asks for a round that follows the rule. **Explore rules** has the ones Flipbook recommends, each with **Add**. **Earlier versions** goes back.

**Mood board** is what the product should feel like. **Add your own** takes a picture, a title, a link and what you like about it; you can also drop or paste a picture or a link on the page. Open a pin to change it, or take it off with its cross. Your agent can pin things too, when you ask. If `board.json` or a pin in it can't be read, the page says what is wrong, and **Copy for your agent** asks for a fix. The page says what **Explore ideas** holds: looks, component libraries, design systems and apps, ways of moving, and sites.

**Explore ideas**, from the mood board, has four kinds of idea, and a list of places to look:

- [**Flavors**](flavors.md): whole looks.
- [**Libraries**](libraries.md): component libraries to learn from.
- [**References**](references.md): products and design systems worth borrowing from.
- [**Patterns**](patterns.md): ways of moving. The picture plays while you point at it.
- **Sites**: places outside Flipbook, such as 21st.dev, Craftwork and Mobbin, for components, gradients and shaders, picture effects, illustrations, icons, fonts, real app screens and skills for your agent.

Filter by group, or search all of them at once. The tags on each card name the groups it is in. Open an idea to read what your agent is told about it, **Add to your board**, or **Copy for your agent** to use it in the next round. **One of your own** adds an idea you write, which you can edit and delete later. The pictures of libraries, references and sites, and the logos of references and sites, are kept with Flipbook, so it fetches nothing from their sites; they can be older than what is there now. A library or reference of your own shows its first letter.

A site has **Open**, which opens it in your browser. Click its card for what it costs, how you may use what you find, and the day that was last checked. There, **Copy for your agent** asks it to look on that site and show you what it finds as options (or, for a site you use by hand, copies a request to add what you made to), and **Copy MCP setup** or **Copy skill setup**, where a site has one, asks it to add that. **Use something you found**, on the Sites tab, takes a link, code or a prompt you paste and copies a request for a round built from it. Your agent reads the same list when you ask for something the workspace lacks, such as a dithering effect, so you need not name a site ([Finding things on other sites](use-your-own-agent.md#finding-things-on-other-sites)).

## Help

- **How a round works**: the steps, and who does each.
- **Working with someone**: sharing the design system through Git with someone who has Flipbook, what goes along (also a log of your requests, with the notes a next round was made from), what stays on your computer, and what to do about a conflict. **Copy for your agent** copies a request to commit and push the `.flipbook` folder; the sample workspace does not have it.
- **What your agent is told**: links to everything it reads, and Flipbook's own words to it, word for word: the first instructions, the tools, the brief for any of your designs, the design guide, and how to write a design or tokens.
- **When something's wrong**: common problems and what to do. **Report a problem** opens a form on GitHub in your browser, with your Flipbook version and kind of computer filled in. Nothing is sent until you send it there.
- **Words**: what Flipbook means by round, option, scene and the rest.
- **Keys**: every shortcut that works now.

## Settings

- **Your agent.** Connect or disconnect an agent, as in Setup. **Design guide** turns Flipbook's own advice on good design on or off, and **Copy it** puts it in your workspace as `design-guide.md` for you to edit.
  - **Open in** is the app you talk to your agent in: Claude, ChatGPT (which has Codex), Antigravity, T3 Code or Hermes. Buttons that ask for something then copy the request and open that app. **Just copy it** is for an agent in a terminal, or an app that is not in the list. The choice stays on this computer. If the app does not open, it may not be installed; the request is copied all the same.
  - **What Flipbook starts it for** has a row for **Comments and picks** and one for **Sync**, each with its own agent and model. The agents are the connected ones Flipbook can start, Claude Code and Codex (on Windows, Codex can sync only with its `elevated` sandbox). For comments and picks, one connected through another copy of Flipbook counts too. Until you choose, it is the one you used last. For comments the model starts as Sonnet or GPT-6.2-Sol; for a sync it is the agent's own default. The model is remembered for each agent, on this computer, and counts from the next run.
- **App.**
  - **Theme** for Flipbook itself: **Like my computer**, **Light** or **Dark**.
  - **Open on**: **Activity**, or **Where I left off**. A round you already approved in Activity does not open again by itself.
  - **Check designs in the background**: draws new designs in a hidden browser window and tells your agent what overflows or gets cut off. It uses Edge or Chrome on this computer, or the desktop app's own window, never the tab you have open. The line under it says what it is doing. See [Background checks](briefs-and-checks.md#background-checks).
  - **Single-key shortcuts**: on unless you turn it off ([Keys](#keys)). The choice stays on this computer.
  - **Made in Flipbook**: the small credit on files you share and on **Which one?** pictures ([Sharing a design](#sharing-a-design)). On unless you turn it off. The choice stays on this computer, and files you already saved keep what they have.
  - **News from Flipbook**, in the desktop app: turned off, Flipbook does not look for any.
- **Workspace.**
  - **Open folder** shows the workspace in your file manager.
  - **Storage** says how much it takes. **Clean up** lists what would go for good before it does anything: approved designs, their versions and anything Undo needs stay. The versions of designs you deleted are on the list once Undo does not need them. See [Disk space](workspaces.md#disk-space).
  - **Opened before** opens another workspace or takes it off the list. Its files stay.

## When something goes wrong

- **Flipbook stopped.** A bar at the top says so. You can look around, but nothing you change is saved. Start Flipbook again and the page finds it, or use **Try again**.
- **The folder is gone.** If the workspace was moved, renamed or deleted, type where it is now, or open the sample.
- **A design can't be drawn.** The message says why and where. **Copy for your agent** asks for a fix. When its code stops with an error on one example, only that example says so, and the others still draw. This holds in a linked app too, where the app's router would otherwise show an error screen of its own.
- **A file can't be read.** A design, a round, the tokens, the rules, the mood board, a list of versions or the Undo history has a mistake in its file. A bar at the top names the file, and the line when it is known (the Tokens page and the mood board say it on the page instead); everything else stays open. **Copy for your agent** asks for a fix ([When a file cannot be read](workspaces.md#when-a-file-cannot-be-read)).
- **Your tokens can't be read.** `tokens.json` has a mistake in it. The Tokens page says where, and Flipbook leaves the file alone until it is fixed. **Copy for your agent** asks for a fix, and **Use the last version** goes back to the last one Flipbook kept.
