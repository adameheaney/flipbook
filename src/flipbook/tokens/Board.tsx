import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode, Ref } from 'react';
import { tokenIndex } from '../../tokenRowView';
import type { Theme, Token } from '../../types';
import { rolesIn } from '../../../server/tokenRoles.js';
import { PanelLeft, Pencil, TriangleAlert } from '../icons';
import { useShortcuts } from '../shell/context';
import { IconButton, SearchField, TextLink } from '../ui';
import { boardOf, findTokens, nameOf, niceName, sheetInfo, SHOWN, type BoardRow } from './sheets';
import { hardTokens, listed, modesOf } from './contrast';
import { Face } from './Face';
import { painted, sayValue } from './paint';
import { Shown } from './Shown';

type BoardProps = { ref?: Ref<HTMLDivElement>; sheet: string; mode: Theme; flat: Token[]; at: string; all: boolean; setAll: (on: boolean) => void; pick?: (path: string) => void; onList?: () => void; past?: ReactNode; tools?: ReactNode; news?: ReactNode };

export function Board({ ref, sheet, mode, flat, at, all, setAll, pick, onList, past, tools, news }: BoardProps) {
  const { id, title } = sheetInfo(sheet);
  const [words, setWords] = useState('');
  const finding = Boolean(words.trim());
  const index = useMemo(() => tokenIndex(flat), [flat]);
  const [kept, setKept] = useState('');
  const find = (text: string, keep = '') => findTokens(flat, text, (t) => `${sayValue(t.type, index.resolve(t.value))} ${sayValue(t.type, index.resolveDark(t.dark ?? t.value))}`, keep);
  const groups = useMemo(() => (finding ? find(words, kept) : boardOf(flat, sheet)), [flat, sheet, words, kept, finding, index]);
  const look = (text: string) => {
    setWords(text);
    setKept(text.trim() && find(text).some((g) => g.rows.some((r) => r.path === at)) ? at : '');
  };
  const choose = (path: string) => {
    if (finding) setKept(path);
    pick?.(path);
  };
  useEffect(() => {
    if (finding && at && !groups.some((g) => g.rows.some((r) => r.path === at))) setWords('');
  }, [at]);
  const seen = modesOf(flat).includes(mode) ? mode : 'light';
  const roles = useMemo<Map<string, Token>>(() => rolesIn(flat), [flat]);
  const colorOf = (name: string, mode: Theme) => {
    const token = roles.get(`color.${name}`);
    return token ? read(token)[mode] : '';
  };
  const field = useRef<HTMLDivElement>(null);
  const [keys] = useState(() => [{ keys: '/', label: 'Find a token', run: () => field.current?.querySelector('input')?.focus() }]);
  useShortcuts(keys);
  const found = useRef(false);
  useEffect(() => {
    if (found.current && !finding) field.current?.closest('.fb-token-board')?.querySelector('[aria-pressed="true"][data-token]')?.scrollIntoView({ block: 'nearest' });
    found.current = finding;
  }, [finding]);
  const hard = useMemo(() => (id === 'color' || finding ? hardTokens(flat, painted) : new Set<string>()), [flat, id, finding]);
  const missing = groups.reduce((n, g) => n + g.missing, 0);
  const isBare = (g: (typeof groups)[number]) => g.missing > 0 && g.missing === g.rows.length;
  const bare = groups.filter(isBare);
  const read = (t: Token) => ({ light: index.resolve(t.value), dark: index.resolveDark(t.dark ?? t.value) });

  const row = ({ path, token, use }: BoardRow) => {
    if (!token) {
      if (!all && !finding) return null;
      return (
        <button key={path} type="button" className="fb-token" data-token data-unset aria-pressed={path === at} disabled={!pick} onClick={() => choose(path)}>
          <i aria-hidden="true" />
          <b>{niceName(path)}</b>
          <span>{use}</span>
        </button>
      );
    }
    const { light, dark } = read(token);
    const color = token.type === 'color';
    return (
      <button key={path} type="button" className="fb-token" data-token data-color={color || undefined} aria-pressed={path === at} disabled={!pick} onClick={() => choose(path)}>
        <Face path={path} type={token.type} light={light} dark={dark} />
        <b>
          {hard.has(path) && (
            <span className="fb-token-warns" role="img" aria-label="Hard to read" title="Hard to read">
              <TriangleAlert aria-hidden />
            </span>
          )}
          {niceName(path)}
        </b>
        <span>{sayValue(token.type, light)}</span>
        {color && <span>{sayValue(token.type, dark)}</span>}
        {color && path === at && <Pencil aria-hidden />}
      </button>
    );
  };

  return (
    <div ref={ref} className="fb-token-board">
      <header>
        {onList && <IconButton label="Show the list" icon={PanelLeft} onClick={onList} />}
        <h1>{finding ? 'All tokens' : title}</h1>
        {past}
        {!finding && missing > 0 && (
          <TextLink aria-pressed={all} onClick={() => setAll(!all)}>
            {all ? 'Hide what is not set' : `Show ${missing} not set`}
          </TextLink>
        )}
        <div className="fb-token-tools">
          <div ref={field}><SearchField label="Find a token" hint="/" value={words} onChange={look} /></div>
          {tools}
        </div>
      </header>
      {!finding && news}
      {groups
        .filter((g) => all || finding || !isBare(g))
        .map((g) => (
          <section key={g.id} aria-label={g.title} data-shown={(!finding && SHOWN.has(g.id)) || undefined}>
            <div>
              <h2>{g.title}</h2>
              {g.about && <p>{g.about}</p>}
            </div>
            <div>
              {!finding && id === 'color' && (
                <p className="fb-token-cols" aria-hidden="true">
                  <span>Light</span>
                  <span>Dark</span>
                </p>
              )}
              {g.rows.map(row)}
              {g.ramps.map((r) => (
                <div key={r.name} className="fb-ramp" role="group" aria-label={r.name}>
                  <b>{r.name}</b>
                  <div>
                    {r.rows.map(({ path, token }) => {
                      const { light, dark } = read(token!);
                      return (
                        <button key={path} type="button" data-token aria-label={niceName(path)} title={`${niceName(path)}, ${sayValue(token!.type, light)}`} aria-pressed={path === at} disabled={!pick} onClick={() => choose(path)}>
                          <Face path={path} type={token!.type} light={light} dark={dark} />
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
            {!finding && !isBare(g) && <Shown group={g.id} at={at ? nameOf(at).replace(/^color-/, '') : ''} mode={seen} get={colorOf} />}
          </section>
        ))}
      <p className="fb-sr" role="status">{finding && `${groups.reduce((n, g) => n + g.rows.length, 0)} found`}</p>
      {finding && !groups.length && <p className="fb-token-none">No token matches “{words.trim()}”.</p>}
      {!finding && !all && bare.length > 0 && <p className="fb-token-none">Nothing set yet in {listed(bare.map((g) => g.title.toLowerCase()))}.</p>}
      {!finding && id === 'other' && !groups.length && <p className="fb-token-none">You have no tokens of your own yet. Add one for anything the standard ones don’t cover.</p>}
    </div>
  );
}
