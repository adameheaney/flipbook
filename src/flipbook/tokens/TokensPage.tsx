import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { RefObject } from 'react';
import { tokenIndex } from '../../tokenRowView';
import type { Kind } from '../../types';
import { roleOf } from '../../../server/tokenRoles.js';
import { Copy, History, Plus, RotateCcw } from '../icons';
import { useDoing } from '../item/useDoing';
import { useStory } from '../item/useStory';
import { VersionDetails } from '../item/VersionDetails';
import type { Place } from '../shell/address';
import { useCopy, useLive, useTools } from '../shell/context';
import { Trouble } from '../shell/States';
import { Button, TextLink } from '../ui';
import { Board } from './Board';
import { firstToken, niceName, sheetInfo, sheetOf } from './sheets';
import { AddToken } from './Dialogs';
import { goToToken, landing, onToken } from './landing';
import { changedSince, ownValue, putBack, withDrafts, type Before, type Mode } from './edits';
import { TokenFonts } from './Face';
import { TokenRounds, TokenSide, TokenVersions, useTokensAt } from './Past';
import { TokenPanel } from './TokenPanel';
import { TokensLost } from './TokensLost';
import { useEdits } from './useEdits';

type PageProps = { place: Place; sheet: string; onList?: () => void };

const PROBLEMS = 3;

export function TokensPage(props: PageProps) {
  const { project } = useLive();
  const story = useStory('tokens' as Kind, 'Tokens', undefined);
  const { again } = story;
  const { hash, broken } = project!.tokens;
  const was = useRef<Before>(new Map());
  useEffect(() => void again(), [again, hash]);
  if (broken) return <TokensLost story={story} />;
  return <TokenSheet key={props.sheet} {...props} story={story} was={was} />;
}

function TokenSheet({ place, sheet: asked, onList, story, was }: PageProps & { story: ReturnType<typeof useStory>; was: RefObject<Before> }) {
  const { api, live, look: looks } = useTools();
  const { project, runs } = useLive();
  const look = useSyncExternalStore(looks.subscribe, looks.get);
  const { tokens } = project!;
  const sheet = sheetInfo(asked).id;
  const edits = useEdits(story.again);
  const { busy, doing, back, undoStep } = useDoing(story.again);
  const flat = useMemo(() => withDrafts(tokens.flat, edits.drafts), [tokens.flat, edits.drafts]);
  const [picked, setPicked] = useState(() => (landing.token && sheetOf(landing.token) === sheet ? landing.token : firstToken(tokens.flat, sheet)));
  const [all, setAll] = useState(() => Boolean(picked) && !tokens.flat.some((t) => t.path === picked));
  const [adding, setAdding] = useState(false);
  const [seen, setSeen] = useState(() => landing.version);
  const board = useRef<HTMLDivElement>(null);
  const page = useRef<HTMLDivElement>(null);
  const mode: Mode = look.paper === 'dark' ? 'dark' : 'light';

  useEffect(() => {
    const { token } = landing;
    Object.assign(landing, { token: '', version: '' });
    if (!token) return;
    board.current?.querySelector('[aria-pressed="true"][class="fb-token"], .fb-ramp [aria-pressed="true"]')?.scrollIntoView({ block: 'center' });
  }, []);

  const known = flat.some((t) => t.path === picked) || Boolean(roleOf(picked));
  const at = known ? picked : firstToken(flat, sheet);
  const versions = story.versions?.versions ?? [];
  const version = versions.find((v) => v.id === seen && !v.live);
  const then = useTokensAt(version?.id ?? '');

  const start = useMemo(() => {
    const t = tokens.flat.find((x) => x.path === at);
    const { resolve, resolveDark } = tokenIndex(tokens.flat);
    return mode === 'dark' ? resolveDark(ownValue(t, 'dark')) : resolve(ownValue(t, 'light'));
  }, [at, mode]);

  const choose = (path: string) => {
    edits.flush();
    setPicked(path);
    looks.set({ tab: 'details' });
    const el = page.current;
    const side = el?.querySelector('.fb-side');
    if (!el || !side) return;
    const inside = side.contains(document.activeElement);
    const stacked = el.scrollHeight > el.clientHeight + 1;
    requestAnimationFrame(() => {
      if (inside) side.querySelector<HTMLElement>('[role="tabpanel"]')?.focus();
      if (stacked) side.scrollIntoView({ block: 'nearest' });
    });
  };
  const open = (path: string) => {
    if (sheetOf(path) === sheet) {
      setSeen('');
      if (!tokens.flat.some((t) => t.path === path) && roleOf(path)) setAll(true);
      return choose(path);
    }
    looks.set({ tab: 'details' });
    goToToken(path);
  };
  const landed = useRef(open);
  landed.current = open;
  useEffect(
    () =>
      onToken((path) => {
        if (sheetOf(path) !== sheet) return;
        landing.token = '';
        landed.current(path);
        requestAnimationFrame(() => board.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: 'center' }));
      }),
    [sheet],
  );
  const useAgain = () =>
    doing('version', async (from) => {
      const v = version!;
      const { step } = await api.post<{ step?: string }>('versions/restore', { kind: 'tokens', name: 'tokens', id: v.id, part: 'all' });
      await live.retry();
      await story.again();
      was.current.clear();
      if (window.location.hash === from) setSeen('');
      back(`Your tokens are version ${v.n} again`, undoStep(step), () => setSeen(v.id));
    });

  const touch = (path: string) => void (was.current.has(path) || was.current.set(path, tokens.flat.find((t) => t.path === path) ?? null));
  const changed = changedSince(flat, was.current);
  const allBack = () => {
    const before = new Map(was.current);
    void edits.act({ make: (raw) => putBack(raw, flat, before, changed), note: `${changed.join(', ')}: put back`, text: `${changed.length} tokens are back to what they were`, paths: changed });
  };

  const drawn = version ? then.flat : flat;
  return (
    <div className="fb-tokens-room">
      <div ref={page} className="fb-tokens">
        <TokenFonts href={version ? `/api/versions/tokens.css?id=${encodeURIComponent(version.id)}` : `/api/tokens.css?v=${encodeURIComponent(tokens.hash)}`} />
        <div className="fb-tokens-main" data-ground="panel">
          {drawn ? (
            <Board ref={board} sheet={sheet} flat={drawn} at={version ? '' : at} all={all} setAll={setAll} pick={version ? undefined : choose} onList={onList}
              tools={
                <div className="fb-tools">
                  <Button icon={History} aria-pressed={look.tab === 'versions'} onClick={() => looks.set({ tab: look.tab === 'versions' ? 'details' : 'versions' })}>Earlier versions</Button>
                  {!version && <Button icon={Plus} onClick={() => setAdding(true)}>Add a token</Button>}
                </div>
              }
              news={!version && <Problems open={open} />}
            />
          ) : then.failed ? (
            <Trouble title="That version didn’t load" line="Your tokens are fine. Reading the earlier ones went wrong." said={then.failed}>
              <Button onClick={then.retry}>Try again</Button>
              <Button onClick={() => setSeen('')}>Close</Button>
            </Trouble>
          ) : (
            <p className="fb-tokens-wait" role="status">Opening version {version!.n}</p>
          )}
          {version && (
            <footer className="fb-tokens-bar">
              <p>
                <b>Version {version.n}</b> This is how your tokens were.
              </p>
              <div className="fb-act">
                <Button onClick={() => setSeen('')}>Close</Button>
                <Button look="main" icon={RotateCcw} busy={busy === 'version'} onClick={useAgain}>Use this again</Button>
              </div>
            </footer>
          )}
        </div>
        <TokenSide story={story} first="Details">
          {{
            details: version ? (
              <VersionDetails key={version.id} kind={'tokens' as Kind} name="tokens" version={version} versions={versions} runs={runs} then={false} setThen={() => {}} again={story.again} busy={false}>{null}</VersionDetails>
            ) : at ? (
              <TokenPanel key={at} path={at} flat={flat} mode={mode} setMode={(m) => {
                edits.flush();
                looks.set({ paper: m });
              }} edits={edits} was={was.current.get(at)} start={start} touch={touch} allBack={changed.length > 1 ? allBack : undefined} open={open} gone={() => {
                was.current.delete(at);
                setPicked((p) => (p === at && !roleOf(at) ? '' : p));
              }} />
            ) : (
              <p className="fb-side-none">Pick a token to see what it’s for and change it.</p>
            ),
            rounds: <TokenRounds story={story} place={place} at="" />,
            versions: <TokenVersions story={story} at={version?.id ?? ''} choose={(v) => {
              edits.flush();
              setSeen(v.live ? '' : v.id);
            }} />,
          }}
        </TokenSide>
        {adding && <AddToken sheet={sheet} flat={tokens.flat} edits={edits} onClose={() => setAdding(false)} added={open} />}
      </div>
    </div>
  );
}

function Problems({ open }: { open: (path: string) => void }) {
  const { project } = useLive();
  const copy = useCopy();
  const list = project!.tokens.problems ?? [];
  if (!list.length) return null;
  const paths = new Set(project!.tokens.flat.map((t) => t.path));
  return (
    <div className="fb-news" role="note">
      <b>{list.length === 1 ? 'One token needs a look' : `${list.length} tokens need a look`}</b>
      {list.slice(0, PROBLEMS).map((p, i) => (
        <p key={i}>
          {p.text} {p.path && paths.has(p.path) && <TextLink onClick={() => open(p.path!)}>Open {niceName(p.path)}</TextLink>}
        </p>
      ))}
      {list.length > PROBLEMS && <p>And {list.length - PROBLEMS} more.</p>}
      <Button icon={Copy} onClick={() => copy(`Use Flipbook: fix these in my tokens, and tell me before you change how anything looks.\n${list.map((p) => `- ${p.text}`).join('\n')}`)}>Copy for your agent</Button>
    </div>
  );
}
