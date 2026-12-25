import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import { KEYS } from '../desktop/keys.js';
import { folderOf } from '../desktop/signed.js';
import { INSTALLERS } from '../desktop/update.js';
import { VERSIONS } from '../site/changelog/versions.ts';
import { approvalOf, checkNews, filesOf, lockKey, makeKey, nextNumber, openedWith, passphraseFileOf, plain, readKeys, retiredIn, seal, unlockKey } from './signing.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REPO = 'adameheaney/flipbook';
const REMOTE = `https://github.com/${REPO}.git`;
const BRANCH = 'refs/heads/signed';
const HOME = path.join(os.homedir(), '.flipbook-signing');
const MAIN = path.join(HOME, 'main.key.json');
const LAST = path.join(HOME, 'last.json');
const KINDS = ['release', 'news'];
const HELP = `npm run sign -- keys                 Make the two keys, once
npm run sign -- release 0.2.0       Check a draft release, sign it and publish it
npm run sign -- news [file]         Sign and post the news in news.json
npm run sign -- news --clear        Take the news down
npm run sign -- retire              Stop trusting the main key, with the backup key

--yes <code> signs what the same command just showed, when it runs outside a terminal.
--backup <file> signs with the backup key. After that, apps never trust the main key again.
--keys <version> signs for the copies that have that version's keys, after new keys were made. It needs --backup.`;

const run = (program, args, options = {}) => execFileSync(program, args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['pipe', 'pipe', 'inherit'], ...options }).trim();
const git = (...args) => run('git', args);
const gh = (...args) => run('gh', args);
const say = (...lines) => console.log(lines.join('\n'));
const inTerminal = () => Boolean(process.stdin.isTTY && process.stdout.isTTY);
const stop = (why) => {
  throw new Error(why);
};

async function ask(question) {
  const lines = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return (await lines.question(question)).trim();
  } finally {
    lines.close();
  }
}

function askHidden(question) {
  const { stdin, stdout } = process;
  stdout.write(question);
  return new Promise((resolve, reject) => {
    let typed = '';
    const done = (then) => {
      stdin.off('data', heard);
      stdin.setRawMode(false);
      stdin.pause();
      stdout.write('\n');
      then();
    };
    const heard = (chunk) => {
      for (const key of chunk) {
        if (key === '\r' || key === '\n') return done(() => resolve(typed));
        if (key === '\u0003') return done(() => reject(new Error('Stopped. Nothing was signed.')));
        if (key === '\b' || key === '\u007f') typed = [...typed].slice(0, -1).join('');
        else if (key >= ' ') typed += key;
      }
    };
    stdin.setEncoding('utf8');
    stdin.setRawMode(true);
    stdin.resume();
    stdin.on('data', heard);
  });
}

async function newPassphrase(name) {
  const first = await askHidden(`Passphrase for the ${name} key: `);
  if (first !== (await askHidden('The same again: '))) stop('Those were not the same. Nothing was made.');
  return first;
}

async function keys() {
  if (KEYS.main || KEYS.backup) stop('Flipbook has its keys already (desktop/keys.js). Apps out there trust only those.');
  if (fs.existsSync(MAIN)) stop(`${MAIN} is there already.`);
  const folder = path.resolve(await ask('Folder for the backup key, on a USB stick you keep offline: '));
  if (!fs.existsSync(folder)) stop(`${folder} is not there.`);
  if ([ROOT, HOME, os.homedir()].some((home) => !path.relative(home, folder).startsWith('..') && !path.isAbsolute(path.relative(home, folder)))) stop('Put the backup key somewhere else than this computer’s own folders.');
  const backup = path.join(folder, 'flipbook-backup.key.json');
  if (fs.existsSync(backup)) stop(`${backup} is there already.`);
  const made = { main: makeKey(), backup: makeKey() };
  const locked = {};
  for (const by of ['main', 'backup']) {
    const passphrase = await newPassphrase(by);
    locked[by] = lockKey(by, made[by], passphrase);
    unlockKey(locked[by], passphrase);
  }
  fs.mkdirSync(HOME, { recursive: true, mode: 0o700 });
  fs.writeFileSync(backup, locked.backup, { flag: 'wx', mode: 0o600 });
  fs.writeFileSync(MAIN, locked.main, { flag: 'wx', mode: 0o600 });
  fs.writeFileSync(path.join(ROOT, 'desktop/keys.js'), `export const KEYS = { main: '${made.main.publicKey}', backup: '${made.backup.publicKey}' };\n`);
  say('', `Main key: ${MAIN}`, `Backup key: ${backup}`, 'Take the USB stick out now, and keep its passphrase apart from it.', 'desktop/keys.js now has the public halves. Commit it: they are not secret.');
}

const kept = () => {
  try {
    return JSON.parse(fs.readFileSync(LAST, 'utf8'));
  } catch (err) {
    if (err.code === 'ENOENT') return {};
    throw err;
  }
};
const keep = (more) => {
  fs.mkdirSync(HOME, { recursive: true, mode: 0o700 });
  fs.writeFileSync(LAST, `${JSON.stringify({ ...kept(), ...more }, null, 2)}\n`);
};

const lines = (text) => text.split('\n').filter(Boolean);

function published(keys) {
  const folder = folderOf(keys);
  if (!git('ls-remote', REMOTE, BRANCH)) return { keys, folder, parent: '', others: [], files: {} };
  git('fetch', '--quiet', '--no-tags', REMOTE, BRANCH);
  const parent = git('rev-parse', 'FETCH_HEAD');
  const entries = lines(git('ls-tree', parent));
  const mine = (line) => line.endsWith(`\t${folder}`);
  const names = entries.some(mine) ? lines(git('ls-tree', '--name-only', `${parent}:${folder}`)) : [];
  const files = Object.fromEntries(KINDS.filter((kind) => names.includes(`${kind}.json`)).map((kind) => [kind, `${git('show', `${parent}:${folder}/${kind}.json`)}\n`]));
  return { keys, folder, parent, others: entries.filter((line) => !mine(line)), files };
}

async function passphraseOf(by, file) {
  const beside = passphraseFileOf(file);
  if (fs.existsSync(beside)) {
    if (inTerminal() && (await ask('\nType yes to sign this: ')) !== 'yes') stop('Stopped. Nothing was signed.');
    return fs.readFileSync(beside, 'utf8').trim();
  }
  if (!inTerminal()) stop(`${beside} is not there, so the passphrase has to be typed in a terminal.`);
  return askHidden(`\nPassphrase for the ${by} key, or Ctrl+C to stop: `);
}

async function signer(there, wanted, { backup, yes }) {
  const file = backup || MAIN;
  if (!backup && (kept()[there.folder]?.retired || retiredIn(there.files, there.keys))) stop('The main key is retired, so apps would ignore this. Sign with --backup <file>.');
  if (!fs.existsSync(file)) stop(`${file} is not there.${backup ? '' : ' Sign on the computer that has the main key.'}`);
  const text = fs.readFileSync(file, 'utf8');
  const { by, publicKey } = JSON.parse(text);
  if (by !== (backup ? 'backup' : 'main')) stop(`${file} is not the ${backup ? 'backup' : 'main'} key.`);
  if (publicKey !== there.keys[by]) stop(`${file} is not the ${by} key of the copies this is for.`);
  if (backup) say('', 'This is the backup key. Once an app sees it, that app never trusts the main key again.');
  const code = approvalOf(wanted);
  if (!inTerminal() && yes !== code) stop(`${yes ? 'This is not what that code was for. ' : ''}Nothing was signed. When Flipbook’s maker has said yes to exactly this, run it again with --yes ${code}`);
  return unlockKey(text, await passphraseOf(by, file));
}

function publish(there, changed, message) {
  const tree = (rows) => run('git', ['mktree'], { input: rows.map((row) => `${row}\n`).join('') });
  const inside = tree(Object.entries({ ...there.files, ...changed }).map(([kind, text]) => `100644 blob ${run('git', ['hash-object', '-w', '--stdin'], { input: text })}\t${kind}.json`));
  const commit = git('commit-tree', tree([...there.others, `040000 tree ${inside}\t${there.folder}`]), ...(there.parent ? ['-p', there.parent] : []), '-m', message);
  git('push', '--quiet', REMOTE, `${commit}:${BRANCH}`);
}

function sealed({ keys, folder, files }, wanted, key) {
  const out = {};
  const { by } = key;
  for (const [kind, data] of Object.entries(wanted)) {
    const own = kept()[folder] ?? {};
    const sequence = nextNumber(by, files[kind] ? openedWith(files[kind], kind, keys) : null, own[`${by} ${kind}`]);
    out[kind] = seal(kind, sequence, data, key, keys);
    keep({ [folder]: { ...own, [`${by} ${kind}`]: sequence, ...(by === 'backup' ? { retired: true } : {}) } });
  }
  return out;
}

const digest = (file) => createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const releaseNow = (tag) => JSON.parse(gh('release', 'view', tag, '--repo', REPO, '--json', 'isDraft,assets'));
const listed = (release) => filesOf(release.assets.map(({ name, size, digest: is }) => ({ name, size, sha256: String(is).replace(/^sha256:/, '') })));

function knownCommit(commit) {
  try {
    return Boolean(commit) && run('git', ['cat-file', '-t', commit], { stdio: ['ignore', 'pipe', 'ignore'] }) === 'commit';
  } catch {
    return false;
  }
}

async function release(version, how, keys) {
  const notes = VERSIONS.find((v) => v.id === version) ?? stop(`site/changelog/versions.ts has no entry for ${version ?? 'that version'}.`);
  const tag = `v${version}`;
  const commit = git('rev-parse', 'HEAD');
  if (git('status', '--porcelain', '--untracked-files=no')) stop('This checkout has changes. Sign from a clean one.');
  if (JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version !== version) stop(`This checkout is not version ${version}.`);
  const there = published(keys);
  const before = kept().commit;
  const known = knownCommit(before);
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'flipbook-sign-'));
  try {
    say(`Downloading the installers of ${tag}`);
    gh('release', 'download', tag, '--repo', REPO, '--dir', folder);
    const files = filesOf(fs.readdirSync(folder).map((name) => ({ name, size: fs.statSync(path.join(folder, name)).size, sha256: digest(path.join(folder, name)) })));
    for (const name of INSTALLERS) {
      gh('attestation', 'verify', path.join(folder, name), '--repo', REPO, '--signer-workflow', `${REPO}/.github/workflows/installers.yml`, '--signer-digest', commit, '--source-digest', commit, '--source-ref', `refs/tags/${tag}`, '--deny-self-hosted-runners');
      say(`GitHub built ${name} from this commit`);
    }
    say('', `Flipbook ${version}, from commit ${commit}`, '', known ? 'Changes since the last one you signed:' : 'The latest changes in it:', plainLines(git('log', '--no-color', '--first-parent', '--format=%h  %an  %s', ...(known ? [`${before}..${commit}`] : ['-15', commit]))));
    say('', 'People will see:', `  ${plain(notes.about)}`, ...notes.groups.flatMap((g) => [`  ${plain(g.title)}`, ...g.items.map((x) => `  - ${plain(x)}`)]), '', ...INSTALLERS.map((name) => `${files[name].sha256}  ${name}`));
    const { about, groups } = notes;
    const wanted = { release: { version, commit, notes: { about, groups }, files } };
    const ready = sealed(there, wanted, await signer(there, wanted, how));
    const same = (now) => JSON.stringify(Object.entries(listed(now)).sort()) === JSON.stringify(Object.entries(files).sort());
    const now = releaseNow(tag);
    if (!same(now)) stop('The files of the release changed while you were reading. Nothing was published. Find out why before you try again.');
    if (now.isDraft) gh('release', 'edit', tag, '--repo', REPO, '--draft=false', '--latest');
    if (!same(releaseNow(tag))) stop(`The files of the published release are not the ones you checked. The update is not offered to anyone. Delete the release ${tag} and find out why.`);
    publish(there, ready, `Flipbook ${version}`);
    keep({ commit });
    say('', `Flipbook ${version} is published and signed. The update button appears within about six hours.`);
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
}

const plainLines = (text) => text.split('\n').map((line) => `  ${plain(line)}`).join('\n');

async function news(file, clear, how, keys) {
  const data = { news: clear ? null : checkNews(JSON.parse(fs.readFileSync(path.resolve(file || path.join(ROOT, 'news.json')), 'utf8'))) };
  const there = published(keys);
  if (clear) say('This takes the news down.');
  else say('People will see:', '', `  ${data.news.text}${data.news.link ? `  [${data.news.link.label}]` : ''}`, '', `Link: ${data.news.link?.url ?? 'none'}`, `Until: ${new Date(data.news.until).toUTCString()}`);
  const wanted = { news: data };
  publish(there, sealed(there, wanted, await signer(there, wanted, how)), clear ? 'Take the news down' : 'Post news');
  say('', 'Done. Open apps see it within about six hours.');
}

async function retire({ backup, yes }, keys) {
  if (!backup && !inTerminal()) stop('Say where the backup key is: --backup <file>.');
  const file = backup || path.resolve(await ask('The backup key’s file: '));
  const there = published(keys);
  say('This takes down the news and the update on offer, and stops apps trusting the main key. It cannot be undone.');
  const wanted = { release: null, news: { news: null } };
  publish(there, sealed(there, wanted, await signer(there, wanted, { backup: file, yes })), 'Retire the main key');
  say('', 'Done. Sign with --backup from now on, and give the next version two new keys.');
}

async function main(args) {
  const option = (name) => {
    const at = args.indexOf(name);
    return at < 0 ? '' : args.splice(at, 2)[1] ?? stop(`Say what comes after ${name}.`);
  };
  const file = option('--backup');
  const backup = file && path.resolve(file);
  const older = option('--keys');
  const how = { backup, yes: option('--yes') };
  const clear = args.includes('--clear');
  const [what, more] = args.filter((x) => x !== '--clear');
  if (!['keys', 'release', 'news', 'retire'].includes(what)) return say(HELP);
  if (what === 'keys') return inTerminal() ? keys() : stop('Run this in a terminal. It asks for new passphrases.');
  if (!KEYS.main || !KEYS.backup) stop('Make the keys first: npm run sign -- keys');
  if (older && !backup && what !== 'retire') stop('Older keys sign only with their backup key: add --backup <file>.');
  const keysFor = older ? readKeys(git('show', `refs/tags/v${older.replace(/^v/, '')}:desktop/keys.js`)) : KEYS;
  if (what === 'release') return release(more, how, keysFor);
  if (what === 'news') return news(more, clear, how, keysFor);
  return retire(how, keysFor);
}

main(process.argv.slice(2)).catch((err) => {
  console.error(`\n${err.message}`);
  process.exitCode = 1;
});
