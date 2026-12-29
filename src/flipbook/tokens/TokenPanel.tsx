import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { hex6, themed, type TokenIndex } from '../../tokenRowView';
import { shellPreviewKey } from '../../shells';
import { itemDrawKey } from '../../tokenShowcase';
import { tokenVars } from '../../tokenRound';
import type { Artifact, Token } from '../../types';
import { worstOf } from '../../../server/contrastPairs.js';
import { roleOf } from '../../../server/tokenRoles.js';
import { examplesOf, nowCard } from '../flip/cards';
import { Thumb } from '../flip/Design';
import { Pencil, Trash2, Undo2 } from '../icons';
import { addressOf, itemPlace } from '../shell/address';
import { useLive, useTools } from '../shell/context';
import { spoken } from '../shell/places';
import { turnOf } from '../shell/shortcuts';
import { Button, Dialog, Field, Segments, Slider, TextLink } from '../ui';
import { fixFor, matchAccent, readyColors, type Match } from './colors';
import { dialOf, niceName } from './sheets';
import { hardPairs } from './contrast';
import { FollowToken, RenameToken } from './Dialogs';
import { designsWith, draftOf, followed, followersOf, isAsBefore, isOwn, keepingDark, ownValue, putBack, removeToken, setValue, wrongWith, type Draft, type Mode } from './edits';
import { painted, supports } from './paint';
import { indexOf, rolesOf } from './perFlat';
import type { Edits } from './useEdits';
import { ForAgent, useToAgent } from '../shell/ForAgent';

const MOST = 5;

type PanelProps = { path: string; flat: Token[]; mode: Mode; setMode: (mode: Mode) => void; edits: Edits; was: Token | null | undefined; start: string; touch: (path: string) => void; allBack?: () => void; open: (path: string) => void; gone: () => void };

export function TokenPanel({ path, flat, mode: wanted, setMode, edits, was, start, touch, allBack, open, gone }: PanelProps) {
  const { project } = useLive();
  const [asking, setAsking] = useState<'' | 'follow' | 'rename' | 'delete'>('');
  const token = flat.find((t) => t.path === path);
  const role = roleOf(path);
  const saved = project!.tokens.flat.find((t) => t.path === path);
  const type = (token?.type !== 'other' && token?.type) || role?.type || 'other';
  const name = niceName(path);
  const index = indexOf(flat);
  const twoWays = Boolean(saved) && themed({ ...saved!, type });
  const mode: Mode = twoWays ? wanted : 'light';
  const own = ownValue(token, mode);
  const real = mode === 'dark' ? index.resolveDark(own) : index.resolve(own);
  const follows = followed(own);
  const dial = token ? dialOf(path, type, real, start) : null;
  const same = twoWays && mode === 'dark' && token!.dark === undefined;
  const changeIn = (m: Mode, value: string): Draft => {
    touch(path);
    return keepingDark(project!.tokens.flat, draftOf({ path, type }, m, value));
  };
  const change = (value: string) => changeIn(mode, value);
  const hits = useMemo(() => designsWith(flat, path, project!.artifacts), [flat, path, project]);
  const follower = useMemo(() => followersOf(flat, path), [flat, path]);
  const ready = useMemo(() => (type === 'color' ? readyColors(flat, path) : []), [flat, path, type]);
  const match = useMemo(() => matchAccent(flat, path, was, painted), [flat, path, was]);
  const changed = (token || !was) && was !== undefined && !isAsBefore(token, was ?? undefined);
  const direct = hits.filter((h) => h.direct).map((h) => spoken(h.artifact.name));

  const settles = useCallback(
    (el: HTMLDivElement | null) => {
      el?.addEventListener('change', edits.settle);
      return () => el?.removeEventListener('change', edits.settle);
    },
    [edits.settle],
  );

  const matchUp = ({ drafts, what, to }: Match) => {
    const paths = [...new Set(drafts.map((d) => d.path))];
    paths.forEach(touch);
    void edits.act({ make: (raw) => drafts.reduce(setValue, raw), note: `${paths.join(', ')}: matched to ${to}`, text: `${what[0].toUpperCase()}${what.slice(1)} ${paths.length > 1 ? 'match' : 'matches'} ${roleOf(to)?.path === 'color.accent' ? 'the accent' : niceName(to).toLowerCase()} now`, paths });
  };
  const goBack = () =>
    void edits.act({
      make: (raw) => putBack(raw, flat, new Map([[path, was ?? null]]), [path]),
      note: `${path}: put back`,
      text: `${name} is back to what it was`,
      paths: [path],
    });
  const remove = async () => {
    if (!token) return;
    setAsking('');
    await edits.act({ make: (raw) => removeToken(raw, token), note: `removed ${path}`, text: role ? `${name} isn’t set any more` : `Deleted ${name}`, paths: [path], after: gone, undone: () => open(path) });
  };

  return (
    <>
      <h2>{name}</h2>
      <p>{role?.use || token?.description || 'One of your own tokens.'}</p>
      {twoWays && (
        <div className="fb-token-mode">
          <Segments label="Which one you change" value={mode} onChange={setMode} options={[{ id: 'light', label: 'Light' }, { id: 'dark', label: 'Dark' }]} />
        </div>
      )}
      <div ref={settles} onBlur={edits.settle}>
        {type === 'color' && <Swatch name={name} mode={mode} value={real} set={(v) => edits.try(change(v))} />}
        {ready.length > 0 && <Ready tokens={ready} index={index} mode={mode} pick={(t) => edits.save(change(`{${t.path}}`))} />}
        {dial && <Slider label="Value" value={dial.n} min={dial.min} max={Math.max(dial.max, dial.n)} step={dial.step} unit={dial.unit} onChange={(n) => edits.try(change(`${n}${dial.unit}`))} />}
      </div>
      <Exact key={`${path}|${mode}`} label={token ? 'Exact value' : 'Set a value'} value={follows ? painted(real) || real : own} check={(value) => wrongWith(flat, { path, type, mode, value }, supports)} save={(value) => edits.save(change(value))} begin={() => edits.begin(path)} end={() => edits.release(path)} />
      <p className="fb-token-follows">
        {same ? (
          'The same as in light, until you change it here.'
        ) : follows ? (
          <>
            Follows <TextLink onClick={() => open(follows)}>{niceName(follows)}</TextLink>
          </>
        ) : null}
        <TextLink onClick={() => setAsking('follow')}>{follows ? 'Follow another' : 'Follow another token'}</TextLink>
        {follows && !same && <TextLink onClick={() => edits.save(change(real))}>Give it its own value</TextLink>}
        {mode === 'dark' && !same && <TextLink onClick={() => edits.save(change(''))}>Same as in light</TextLink>}
      </p>
      {(changed || match || allBack) && (
        <div className="fb-side-do">
          {match && <Button onClick={() => matchUp(match)}>Match {match.what}</Button>}
          {changed && <Button icon={Undo2} onClick={goBack}>Put back</Button>}
          {allBack && <Button icon={Undo2} onClick={allBack}>Put all back</Button>}
        </div>
      )}
      {type === 'color' && token && <Reading path={path} role={role?.path ?? ''} flat={flat} open={open} matching={Boolean(match)} matchUp={matchUp} use={(d) => {
        touch(d.path);
        edits.save(d);
      }} />}
      {token && <Hits hits={hits.map((h) => h.artifact)} vars={edits.drafts.length ? tokenVars(flat.filter((t) => edits.drafts.some((d) => d.path === t.path)), mode) : undefined} mode={wanted} />}
      {follower.length > 0 && (
        <section>
          <h3>{follower.length === 1 ? '1 token follows it' : `${follower.length} tokens follow it`}</h3>
          <ul className="fb-links">
            {follower.slice(0, 12).map((t) => (
              <li key={t.path}>
                <TextLink onClick={() => open(t.path)}>{niceName(t.path)}</TextLink>
              </li>
            ))}
            {follower.length > 12 && <li>and {follower.length - 12} more</li>}
          </ul>
        </section>
      )}
      {token && (
        <section>
          <h3>{role ? 'Don’t need it?' : 'This token is yours'}</h3>
          <div className="fb-side-do">
            {!role && <Button icon={Pencil} onClick={() => setAsking('rename')}>Rename</Button>}
            <Button look="danger" icon={Trash2} onClick={() => (direct.length || follower.length ? setAsking('delete') : void remove())}>{role ? 'Unset it' : 'Delete'}</Button>
          </div>
        </section>
      )}
      {asking === 'follow' && <FollowToken path={path} type={type} flat={flat} onClose={() => setAsking('')} follow={(to) => {
        setAsking('');
        edits.save(change(`{${to}}`));
      }} />}
      {asking === 'rename' && isOwn(path) && token && (direct.length ? <AskRename path={path} direct={direct} onClose={() => setAsking('')} /> : <RenameToken token={token} flat={flat} edits={edits} onClose={() => setAsking('')} renamed={open} />)}
      <Dialog open={asking === 'delete'} title={role ? `Unset ${name}?` : `Delete ${name}?`} onClose={() => setAsking('')} actions={
        <>
          <Button onClick={() => setAsking('')}>Keep it</Button>
          <Button look="danger" icon={Trash2} onClick={remove}>{role ? 'Unset it' : 'Delete'}</Button>
        </>
      }>
        {direct.length > 0 && <p>{direct.length === 1 ? `${direct[0]} asks for it by name and loses it.` : `${direct.length} designs ask for it by name and lose it: ${direct.slice(0, 6).join(', ')}${direct.length > 6 ? ` and ${direct.length - 6} more` : ''}.`}</p>}
        {follower.length > 0 && <p>{follower.length === 1 ? `${niceName(follower[0].path)} follows it, and keeps the value it has now.` : `${follower.length} tokens follow it, and keep the values they have now.`}</p>}
        <p>You can undo this.</p>
      </Dialog>
    </>
  );
}

function Swatch({ name, mode, value, set }: { name: string; mode: Mode; value: string; set: (value: string) => void }) {
  const hex = painted(value);
  const alpha = hex.length === 9 ? hex.slice(7) : '';
  return (
    <div className="fb-swatch">
      <label style={{ background: value || undefined }}>
        <input type="color" value={hex6(hex.slice(0, 7)) ?? '#888888'} aria-label={`${name} in ${mode}`} onChange={(e) => set(`${e.target.value}${alpha}`)} />
      </label>
      <div>
        <b>{hex || 'Not set'}</b>
        <small>{mode === 'dark' ? 'In dark' : 'In light'}. Click to change.</small>
      </div>
    </div>
  );
}

function Ready({ tokens, index, mode, pick }: { tokens: Token[]; index: TokenIndex; mode: Mode; pick: (t: Token) => void }) {
  return (
    <div className="fb-ready" role="group" aria-label="Colors to try">
      {tokens.map((t) => (
        <button key={t.path} type="button" style={{ background: mode === 'dark' ? index.resolveDark(ownValue(t, mode)) : index.resolve(t.value) }} aria-label={`Try ${niceName(t.path)}`} title={niceName(t.path)} onClick={() => pick(t)} />
      ))}
    </div>
  );
}

function Exact({ label, value, check, save, begin, end }: { label: string; value: string; check: (value: string) => string; save: (value: string) => void; begin: () => void; end: () => void }) {
  const [text, setText] = useState<string | null>(null);
  const [wrong, setWrong] = useState('');
  const { undoing } = useTools();
  const over = useRef(end);
  over.current = end;
  useEffect(() => () => over.current(), []);
  const keep = () => {
    if (text === null) return;
    const next = text.trim();
    if (!next || next === value) {
      setText(null);
      end();
      return setWrong('');
    }
    const bad = check(next);
    setWrong(bad);
    if (bad) return;
    setText(null);
    save(next);
  };
  return (
    <Field label={label} value={text ?? value} spellCheck={false} error={wrong} onBlur={keep} onEnter={keep}
      onChange={(v) => {
        begin();
        setText(v);
        setWrong('');
      }}
      onKeyDown={(e) => {
        const turn = turnOf(e, text, value);
        if (turn) {
          e.preventDefault();
          setText(null);
          setWrong('');
          end();
          if (!e.repeat) void undoing[turn]();
          return;
        }
        if (e.key !== 'Escape' || text === null) return;
        e.preventDefault();
        end();
        setText(null);
        setWrong('');
      }}
    />
  );
}

type ReadingProps = { path: string; role: string; flat: Token[]; matching: boolean; matchUp: (match: Match) => void; open: (path: string) => void; use: (draft: Draft) => void };

function Reading({ path, role, flat, matching, matchUp, open, use }: ReadingProps) {
  const pairs = useMemo(() => {
    const hard = role ? worstOf(hardPairs(flat, painted).filter((p) => p.fg === role || p.bg === role)) : [];
    return hard.map((p, i) => {
      const last = !hard.slice(i + 1).some((x) => x.mode === p.mode && x.fg === p.fg);
      return { ...p, last, fixed: fixFor(flat, p.fg, p.mode, painted) };
    });
  }, [flat, role]);
  if (!pairs.length) return null;
  const two = flat.some((t) => t.dark !== undefined);
  const at = (p: string) => rolesOf(flat).get(p)?.path ?? p;
  return (
    <section>
      <h3>Hard to read</h3>
      <ul className="fb-token-hard">
        {pairs.map(({ mode, fg, bg, ratio, last, fixed }) => {
          const other = at(fg === role ? bg : fg);
          const match = fixed && fixed.use === undefined ? fixed : null;
          const ink = fixed?.use !== undefined && fg === role ? fixed : null;
          return (
            <li key={`${mode}|${fg}|${bg}`}>
              <p>
                {niceName(fg)} on {niceName(bg)}
                {two && ` in ${mode}`} is {ratio} to 1. Text needs 4.5.
              </p>
              {match && last && !matching && <TextLink onClick={() => matchUp(match)}>Match {match.what}</TextLink>}
              {ink && last && <TextLink onClick={() => use(ink.drafts[0])}>Use {ink.use}</TextLink>}
              {!match && !ink && other !== path && <TextLink onClick={() => open(other)}>Open {niceName(other)}</TextLink>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Hits({ hits, vars, mode }: { hits: Artifact[]; vars?: Record<string, string>; mode: Mode }) {
  const { project } = useLive();
  const [all, setAll] = useState(false);
  const { artifacts, tokens } = project!;
  return (
    <section>
      <h3>{!hits.length ? 'No approved design uses it yet' : hits.length === 1 ? '1 design changes with it' : `${hits.length} designs change with it`}</h3>
      <div className="fb-tiles fb-hits">
        {(all ? hits : hits.slice(0, MOST)).map((a) => (
          <a key={`${a.kind}/${a.name}`} className="fb-tile" data-wide={a.kind !== 'component' || undefined} href={addressOf(itemPlace(a.kind, a.name)!)}>
            <Thumb card={{ ...nowCard(a)!, mark: itemDrawKey(a.spec, shellPreviewKey(a.spec, artifacts, a.kind)) }} kind={a.kind} name={a.name} tokens={tokens.hash} example={examplesOf(a.spec)[0]?.id ?? ''} paper={mode} vars={vars} />
            <span>
              <b>{spoken(a.name)}</b>
            </span>
          </a>
        ))}
      </div>
      {hits.length > MOST && (
        <div className="fb-side-do">
          <TextLink onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${hits.length}`}</TextLink>
        </div>
      )}
    </section>
  );
}

function AskRename({ path, direct, onClose }: { path: string; direct: string[]; onClose: () => void }) {
  const toAgent = useToAgent();
  return (
    <Dialog open title={`Your agent can rename ${niceName(path)}`} onClose={onClose} actions={
      <>
        <Button onClick={onClose}>Not now</Button>
        <ForAgent look="main" onClick={() => {
          onClose();
          void toAgent(`Use Flipbook: rename my token ${path}, and change every design that uses it (${direct.join(', ')}) so nothing looks different. Ask me what to call it.`);
        }} />
      </>
    }>
      <p>{direct.length === 1 ? `${direct[0]} asks` : `${direct.length} designs ask`} for it by this name, so their code has to change too.</p>
    </Dialog>
  );
}
