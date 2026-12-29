import * as S from '../store.js';
import { backToTheApp, hasShell, isFromTheApp, keepAsDesigned, libraryNow, libraryProblems, madeUp, planLibrary, scannedHere, searchLibrary, writeLibrary } from '../app/library.js';
import { candidateList, hasPicked } from '../app/candidates.js';
import { acceptShell, writtenShell } from '../app/ownShell.js';
import { appReady } from '../app/guide.js';
import { stylesNotLoaded } from '../app/globalStyles.js';
import { nextInUse } from '../app/next.js';
import { appSetup } from '../app/files.js';
import { JOB_OVER } from './jobs.js';
import { isLocked } from '../app/merge.js';
import { splitWork, tellOnce } from './fixPlan.js';
import { canDraw } from './agentState.js';
import { canShoot } from '../host.js';
import { bothPages } from './screenshot.js';
import { fail, notDrawing, ok, wait } from './kit.js';
import { activeCompiler } from '../compile/compiler.js';

const NO_APP = 'No app is connected to this workspace, so it has no components of its own to look through.';
const some = (list, most = 40) => (list.length > most ? [...list.slice(0, most), `and ${list.length - most} more`] : list);

export async function findComponent(args) {
  if (!S.repoRoot()) return fail(NO_APP);
  await scannedHere();
  const query = String(args.query || '').trim();
  const found = searchLibrary(query, { limit: Math.max(1, Math.min(20, Number(args.limit) || 6)) });
  if (!query) return ok(`# All components of the app, by folder (name: what its code says or shows)\n${found.catalog()}\n\nJudge by what each is for, then search by its name for its import line and props.`);
  return ok({ matches: found.matches, note: 'These match by words. When none fits, call this once without a query: it lists all components of the app, to judge by what each is for.' });
}

const scenesIn = (now) => [...now.entries.map((e) => e.item), ...now.gone].filter((i) => i?.kind === 'page');
const onThePage = (now) => now.entries.filter((e) => e.item && e.item.kind !== 'page');

function summary(now) {
  const names = (state) => now.entries.filter((e) => e.state === state && (e.item || e.kind !== 'page')).map((e) => e.item?.name ?? e.component.name);
  const fresh = names('new');
  const changed = names('changed');
  const other = names('needs a stand-in');
  return {
    shown: onThePage(now).length,
    ...(names('redesigned').length ? { redesigned: names('redesigned') } : {}),
    ...(fresh.length ? { new: some(fresh) } : {}),
    ...(changed.length ? { changedInTheApp: some(changed) } : {}),
    ...(other.length ? { needStandIn: { why: 'Not written in React, so each needs a small React stand-in in app/stand-ins/ (flipbook_guide topic "app"). Write one for each part the person wants to see or design with, the basic ones first, then call action "add" with their names in ids.', components: some(other, 60) } } : {}),
    ...(now.unread.length ? { couldNotRead: now.unread.map((u) => `${u.name}: ${u.file} does not parse right now, so its link was left as it is`) } : {}),
    ...(now.gone.length ? { gone: now.gone.map((g) => `${g.name}: the app no longer has ${g.file} (${g.export})`) } : {}),
  };
}

const UP_TO_DATE = 'flipbook_library with action "add" and no ids brings the changed ones up to date and lists the ones that are not here. A new one is added only when you name it in ids, and only a building block is worth adding.';

export function librarySummary() {
  const now = libraryNow();
  if (!now) return null;
  const count = (state) => now.entries.filter((e) => e.state === state && (e.item || e.kind !== 'page')).length;
  const scenes = scenesIn(now).length;
  return { picked: hasPicked(now), shown: onThePage(now).length, ...(scenes ? { scenes } : {}), new: count('new'), changed: count('changed'), gone: now.gone.length, goneNames: now.gone.map((g) => g.name) };
}

export function libraryLine() {
  if (!S.repoRoot()) return {};
  const now = libraryNow();
  if (!now?.entries.length) return {};
  const s = summary(now);
  const count = (list) => (list ? list.length : 0);
  if (!s.shown && !scenesIn(now).length) return { library: { shown: 0, found: now.entries.filter((e) => e.state === 'new' || e.state === 'needs a stand-in').length, next: 'The app\'s building blocks are not on the Components page yet. Once app/preview.tsx is written, flipbook_library with action "add" lists its components for you to pick from.' } };
  if (!count(s.new) && !count(s.changedInTheApp) && !count(s.gone)) return { library: { shown: s.shown } };
  return { library: { ...s, next: `${UP_TO_DATE} Ask the person before you delete one that is gone.` } };
}

const FIX_SETUP = 'app/preview.tsx lacks what they need: add the provider, router or element to it, and all of them draw.';
const FIX_STYLES = 'The app\'s styles did not compile. When its bundler adds something before each Sass file, or has a shortcut Flipbook did not find, name it in the workspace\'s app/config.json (sass, aliases: flipbook_guide topic "app"), not in a config.json elsewhere.';
const FIXES = {
  install: 'Its package.json lists packages that are not there. Run the app\'s own install command (npm install, pnpm install, yarn or bun install) in the app\'s folder, or ask the person to when you have no command line. Nothing in app/ can stand in for it.',
  theme: 'app/preview.tsx lacks the theme: put the app\'s own theme provider around the children, with its light or dark theme, and all of them draw.',
  next: 'Write a stand-in for it in app/stand-ins/ and name it under standIns in app/config.json (flipbook_guide topic "app", config.json), and all of them draw.',
  server: 'Leave it out, and link the client components it renders instead. When a design needs it, write a stand-in that takes its data as props (flipbook_guide topic "app").',
  load: 'Sample values do not help here: its code does not load. Look up what it names in the app. An import the app\'s bundler resolves goes under aliases in app/config.json; a package or file that is not there, or that only works in the running app, gets a stand-in under standIns (flipbook_guide topic "app").',
  define: 'The app gets this value from its bundler or a .env file. Name it under define in app/config.json, with that value or a sample.',
  global: 'Its code uses a name that nothing here sets: a script tag of the page, or a missing import in the app. Set it on window in a file that app/preview.tsx imports first, or write a stand-in for the file (flipbook_guide topic "app").',
  date: 'A sample that should be a date is not one. Give its <Name>.demo.tsx a real date, such as "2026-03-14", in the form the app itself uses.',
};
const FIX_DEMO = 'Give it what it needs: sample values in its <Name>.demo.tsx (in components/<Name>/, or pages/<Name>/ for a scene), an answer in app/answers.json for what it fetches, or a stand-in when it cannot run here.';

const setupNews = tellOnce();
const sharedNews = (seen) => setupNews.fresh(seen.causes, `${S.getRoot()}\n${S.appFolderHash()}`);

async function drawnBy(until, names) {
  let seen = libraryProblems(names);
  const undecided = () => seen.waiting > 0 || (seen.again > 0 && (Boolean(names) || !seen.causes.length));
  while (undecided() && !(!names && sharedNews(seen)) && canDraw() && Date.now() < until) {
    await wait(700);
    seen = libraryProblems(names);
  }
  return seen;
}

const doNotDraw = (causes) => causes.slice(0, 15).map((c) => ({ why: c.cause, components: some(c.names, 15), fix: /styles in .* did not compile/.test(c.cause) ? FIX_STYLES : FIXES[c.fix] ?? (c.setup ? FIX_SETUP : FIX_DEMO) }));
const whyLate = () => (canDraw() ? 'Call again for the rest.' : notDrawing());
const notDrawn = (seen, left = seen.waiting) => `${left} of ${seen.linked}. ${whyLate()}`;

async function statusOfSome(names, seconds) {
  const known = new Set(S.listArtifacts().filter(isFromTheApp).map((a) => a.name.toLowerCase()));
  const unknown = names.filter((n) => !known.has(n.toLowerCase()));
  const seen = await drawnBy(Date.now() + seconds * 1000, names);
  const left = seen.waiting + seen.again;
  const filler = madeUp().filter((m) => names.some((x) => x.toLowerCase() === m.name.toLowerCase()));
  return {
    linked: seen.linked,
    ...(unknown.length ? { notLinked: unknown } : {}),
    ...(seen.causes.length ? { doNotDraw: doNotDraw(seen.causes) } : {}),
    ...(filler.length ? { madeUp: madeUpWords(filler) } : {}),
    ...(left ? { notDrawnYet: notDrawn(seen, left) } : {}),
    next: seen.causes.length || filler.length ? 'Fix these, then call this again with the same ids.' : left ? 'Call this again with the same ids.' : seen.linked ? 'All of these draw.' : 'None of these is a linked component.',
  };
}

const madeUpWords = (filler) => ({
  why: 'Flipbook made these words up, and the page is not done while they are there. In spec.json write what the component is for and when to use it, and examples with values from the app\'s own world, taken from how the app uses it. Use the same values in <Name>.demo.tsx. One that is listed only because the app really uses such a word may stay.',
  components: some(filler.map((m) => `${m.name}: ${m.what.join(', ')}`), 60),
});

const SHELL_GUIDE = 'flipbook_guide topic "app", The app shell';
function shellToAdd(now) {
  if (hasShell()) return {};
  if (now.shell) return { appShell: { name: now.shell.name, file: now.shell.file, next: `It takes its screen as children. Call action "add" with shell: "${now.shell.name}".` } };
  if (now.frame) {
    const parts = now.frame.uses.map((id) => now.scan.components.find((c) => c.id === id)?.name).filter(Boolean);
    return { appShell: { name: now.frame.name, file: now.frame.file, builtFrom: some(parts, 20), next: `It does not take its screen as children, so it cannot be linked. Write shells/AppShell/ from its real parts (${SHELL_GUIDE}), then call action "add" with shell: "AppShell".` } };
  }
  return { appShell: { next: `Flipbook found no frame around the app's screens. Read its entry file. When there is one, link it or write it (${SHELL_GUIDE}).` } };
}

function nextParts(now) {
  const used = nextInUse(now.scan, appSetup(S.getRoot()));
  if (!used) return {};
  return { nextStandIns: { inUse: used.parts, note: `Flipbook draws its own small stand-ins for these parts of Next.js, which the app\'s files import: links and the router go nowhere, and pictures and fonts are not optimized. Tell the person.${used.webFonts.length ? ` Flipbook does not load these Google fonts: ${used.webFonts.join(', ')}. Unless app/preview.tsx brings them, their text is drawn in another font.` : ''}` } };
}

function leftToFix(seen, filler) {
  const nearOf = new Map(S.listArtifacts().filter((a) => a.spec.link).map((a) => [a.name, a.spec.link.file]));
  const names = [...new Set([...seen.causes.filter((c) => !c.setup).flatMap((c) => c.names), ...filler])];
  return names.map((name) => ({ name, near: nearOf.get(name) ?? '' }));
}

async function statusOf(seconds) {
  const seen = await drawnBy(Date.now() + seconds * 1000);
  const now = libraryNow();
  const left = now.entries.filter((e) => e.passedOver && !e.item);
  const shared = sharedNews(seen);
  if (shared) setupNews.said(seen.causes, `${S.getRoot()}\n${S.appFolderHash()}`);
  const filler = shared || seen.waiting ? [] : madeUp();
  const split = shared || seen.waiting ? null : splitWork(leftToFix(seen, filler.map((m) => m.name)), S.getRoot());
  const pages = now.entries.filter((e) => e.kind === 'page');
  const frame = seen.linked ? shellToAdd(now) : {};
  const sheets = seen.linked && appReady() ? stylesNotLoaded({ app: now.repo, root: S.getRoot(), scan: now.scan }) : [];
  return {
    ...summary(now),
    ...frame,
    ...(seen.linked ? nextParts(now) : {}),
    ...(sheets.length ? { stylesNotLoaded: `app/preview.tsx loads none of the global stylesheets that the app's entry file imports (${some(sheets, 10).join(', ')}). Import them there through "@app/..." (flipbook_guide topic "app"), unless the components need none of them.` } : {}),
    ...(left.length ? { leftOut: `${left.length} of the app's components are not on the page. Designs can still import them, and flipbook_find_component finds them.` } : {}),
    ...(pages.length ? { pages: some(pages.map((e) => `${e.component.name} (${e.component.file})`), 20) } : {}),
    ...(seen.causes.length ? { doNotDraw: doNotDraw(seen.causes) } : {}),
    ...(filler.length ? { madeUp: madeUpWords(filler) } : {}),
    ...(seen.waiting ? { notDrawnYet: notDrawn(seen) } : {}),
    ...(seen.again ? { drewBefore: `${seen.again} drew before your last change around them and are being checked once more, last. Carry on with what is left to fix, and call this once more at the end.${canDraw() ? '' : ` ${whyLate()}`}` } : {}),
    ...(split ? { split } : {}),
    next: shared
      ? 'Fix what the first ones share now, in app/, before anything else: every component is drawn again after it. When a part only works inside its own parent, write that parent in its demo instead. Then call this again.'
      : split
        ? 'Fix the groups in split, then call this again. Change only the demo and spec.json of a linked component, never its <Name>.tsx or the app.'
      : seen.causes.length
      ? 'Fix what several share first, then call this again, with ids to hear only about the ones you changed. Change only the demo and spec.json of a linked component, never its <Name>.tsx or the app.'
      : !seen.linked
        ? 'None is on the Components page yet: call this with action "add" for the list to pick from.'
      : seen.waiting
        ? 'Call this again to see whether the rest draw.'
        : filler.length
          ? `${seen.again ? 'None fails so far.' : 'All of them draw.'} Now write what madeUp lists, then look at a picture of each (flipbook_guide topic "screenshots").`
          : seen.again
          ? 'None fails so far. Call this once more: the ones that drew before your last change are still being checked again.'
          : frame.appShell?.name
          ? 'All of them draw. The app shell is still missing: see appShell.'
          : `All of them draw. ${canShoot() ? 'Look at each one with flipbook_screenshot' : 'Look at some of them'} before you say that they are right: one can draw unstyled, cut off, or in a color that does not show on its background.${S.getStandards().length ? '' : ' The workspace has no rules yet: suggest a few to the person from what the app says and does, and add only those they agree to (the same topic, Suggest rules).'}`,
  };
}

const HOW_TO_COMPARE = () => `${canShoot() ? 'call flipbook_screenshot with compare true for each, one at a time' : 'take the same screenshot of both addresses in compare for each (flipbook_guide topic "screenshots")'}: it is the approved design beside what you built. Fix the app where it differs by mistake, and tell the person what you changed on purpose.`;

async function built(args) {
  const why = String(args.keepDesign ?? '').trim().slice(0, 300);
  if (!why && !appReady()) return fail('Write app/preview.tsx first, so that the app\'s own code gets its styles, fonts and providers: flipbook_guide topic "app" says how. Then call this again. The approved design stays until then.');
  const builtAt = args.builtAt && typeof args.builtAt === 'object' && !Array.isArray(args.builtAt) ? args.builtAt : {};
  const names = [...new Map([...(Array.isArray(args.ids) ? args.ids.map(String) : []), ...Object.keys(builtAt)].map((n) => [n.toLowerCase(), n])).values()];
  if (!names.length) return fail('Name what you built into the app in ids, by its name in Flipbook.');
  if (why) {
    const { kept, unknown } = keepAsDesigned(names, builtAt, why);
    return (kept.length ? ok : fail)({ ...(kept.length ? { staysAsDesigned: kept, next: 'Make later changes in the app. The scene stays as it was designed, and says so on its page.' } : {}), ...(unknown.length ? { notFound: unknown } : {}) });
  }
  const out = await backToTheApp(names, { builtAt });
  return (out.linked.length || !out.unknown.length ? ok : fail)({
    ...(out.linked.length ? { showsTheAppAgain: out.linked } : {}),
    ...(Object.keys(out.approved).length ? { approvedDesign: out.approved } : {}),
    ...(out.linked.length && !canShoot() ? { compare: Object.fromEntries(out.items.slice(0, 10).map(({ kind, name }) => [name, bothPages(kind, name)]).filter(([, pages]) => pages)), ...(out.items.length > 10 ? { compareTheRest: 'Those are the first 10. flipbook_guide topic "screenshots" says how the address of a design is made, and flipbook_versions gives the version ids.' } : {}) } : {}),
    ...(out.notes.length ? { notes: out.notes } : {}),
    ...(out.unknown.length ? { notFound: out.unknown } : {}),
    ...(out.linked.length ? { next: `Make later changes in the app\'s code, which Flipbook now shows (a part that is not React shows its stand-in, so change that too). Call flipbook_library with action "status" and these ids to see that they draw, then ${HOW_TO_COMPARE()} When the app takes other props than the design did, correct <Name>.demo.tsx and spec.json. If you cannot get one to draw, put the approved design back with flipbook_restore_version and tell the person.` } : {}),
  });
}

function turnedDown(ids, now) {
  const wanted = new Set(ids.map((i) => i.toLowerCase()));
  const hit = (e) => [e.component.id, e.component.name, e.component.file].some((n) => wanted.has(n.toLowerCase()));
  return now.entries.filter((e) => e.passedOver && !e.item && hit(e));
}

export async function libraryTool(args, { job } = {}) {
  if (!S.repoRoot()) return fail(args.action === 'built' ? 'No app is connected to this workspace, so there is no app code to show. The approved design stays. If you opened this workspace yourself, such as one in a worktree, the one the person has open still says Not built: tell them so, and ask whether to bring their folder up to date and record it as built there. Do not write the link into spec.json yourself.' : NO_APP);
  await scannedHere();
  if (args.action === 'built') return job?.items ? fail('A sync leaves the designs that are here as they are. Only the person has a design go back to the app.') : built(args);
  if (args.action !== 'add') {
    const seconds = Math.max(0, Math.min(50, args.waitSeconds === undefined ? 40 : Number(args.waitSeconds) || 0));
    const names = Array.isArray(args.ids) ? args.ids.map(String).filter(Boolean) : [];
    return ok(names.length ? await statusOfSome(names, seconds) : await statusOf(seconds));
  }
  if (!appReady()) return fail('Write app/preview.tsx first, so that the components get the app\'s styles, fonts and providers: flipbook_guide topic "app" says how. Then call this again.');
  const list = (v) => (Array.isArray(v) ? v.map(String).filter(Boolean) : []);
  const ids = list(args.ids);
  const exclude = list(args.exclude);
  const shell = String(args.shell || '').trim();
  if (job?.items && shell && isLocked(job, 'shell', shell)) return fail(`${shell} was here before this sync, so it stays as it is.`);
  const skipped = job?.items && (ids.length || shell) ? turnedDown([...ids, ...(shell ? [shell] : [])], libraryNow()) : [];
  if (skipped.length) return fail(`Left out before, so a sync leaves them out: ${skipped.map((e) => e.component.name).join(', ')}. Call this again without them.`);
  const own = shell && writtenShell(shell) ? await acceptShell(shell).catch((e) => ({ problem: e.message })) : null;
  if (own?.problem && !ids.length) return fail(own.problem);
  const plan = own && !ids.length && !exclude.length ? null : await planLibrary({ ids, shell: own ? '' : shell, exclude, settle: true });
  if (job?.over) return fail(JOB_OVER);
  const out = plan && writeLibrary(plan);
  if (job?.sameName) for (const c of out?.clashes ?? []) job.sameName.set(c.name, c);
  if (canDraw()) void activeCompiler()?.ahead().catch(() => {});
  const pick = !ids.length && !shell ? toPick(args.from) : null;
  return ok({
    ...(out && !pick ? { added: out.added.length } : {}),
    ...(out?.added.length ? { names: some(out.added, 60) } : {}),
    ...(own?.problem ? { shellNotAccepted: own.problem } : own ? { shell: own.name, ...(own.isDefault ? { default: 'Scenes are drawn in it.' } : {}), ...(own.lint.length ? { lint: some(own.lint, 12) } : {}) } : {}),
    ...(out?.updated.length ? { updated: out.updated } : {}),
    ...(out?.kept.length ? { leftAsTheyWere: some(out.kept, 20) } : {}),
    ...(out?.unknown.length ? { notFound: out.unknown } : {}),
    ...(out?.needs.length ? { needExamples: out.needs.map((n) => `${n.name}: ${n.why}`) } : {}),
    ...(pick ?? { next: 'Call flipbook_library with action "status": Flipbook draws them, and it says which do not draw and why, and which still hold words Flipbook made up.' }),
  });
}

const HOW_TO_PICK = 'Nothing new was linked. Pick the building blocks and call this again with their names in ids (or "file#Export" when two share a name). A building block is generic, knows nothing of the app\'s data, and is what you would reach for when designing a new screen: a button, field, select, tabs, dialog, menu, card, badge, tooltip, row. Leave out pages and parts of them, dialogs for one job, loading and error screens, and anything named after one feature. Of several variants of one thing, take the general one. Usually 10 to 40. The hints only come from the code\'s structure: read the file when unsure, and decide yourself. One marked "left out" was passed over or removed before: add it only when asked.';

function toPick(from) {
  const now = libraryNow();
  const { count, groups, more } = candidateList(now, from);
  if (!count) return { ...shellToAdd(now), next: 'Every component Flipbook can link is already on the Components page.' };
  return { ...shellToAdd(now), notLinked: count, candidates: groups, ...(more ? { more } : {}), next: HOW_TO_PICK };
}
