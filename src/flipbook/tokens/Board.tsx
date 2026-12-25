import { useMemo } from 'react';
import type { ReactNode, Ref } from 'react';
import { tokenIndex } from '../../tokenRowView';
import type { Token } from '../../types';
import { PanelLeft, TriangleAlert } from '../icons';
import { IconButton, TextLink } from '../ui';
import { boardOf, niceName, sheetInfo, type BoardRow } from './sheets';
import { hardTokens, listed } from './contrast';
import { Face } from './Face';
import { painted, sayValue } from './paint';

type BoardProps = { ref?: Ref<HTMLDivElement>; sheet: string; flat: Token[]; at: string; all: boolean; setAll: (on: boolean) => void; pick?: (path: string) => void; onList?: () => void; past?: ReactNode; tools?: ReactNode; news?: ReactNode };

export function Board({ ref, sheet, flat, at, all, setAll, pick, onList, past, tools, news }: BoardProps) {
  const { id, title } = sheetInfo(sheet);
  const groups = useMemo(() => boardOf(flat, sheet), [flat, sheet]);
  const index = useMemo(() => tokenIndex(flat), [flat]);
  const hard = useMemo(() => (id === 'color' ? hardTokens(flat, painted) : new Set<string>()), [flat, id]);
  const missing = groups.reduce((n, g) => n + g.missing, 0);
  const isBare = (g: (typeof groups)[number]) => g.missing > 0 && g.missing === g.rows.length;
  const bare = groups.filter(isBare);
  const read = (t: Token) => ({ light: index.resolve(t.value), dark: index.resolveDark(t.dark ?? t.value) });

  const row = ({ path, token, use }: BoardRow) => {
    if (!token) {
      if (!all) return null;
      return (
        <button key={path} type="button" className="fb-token" data-unset aria-pressed={path === at} disabled={!pick} onClick={() => pick?.(path)}>
          <i aria-hidden="true" />
          <b>{niceName(path)}</b>
          <span>{use}</span>
        </button>
      );
    }
    const { light, dark } = read(token);
    const color = token.type === 'color';
    return (
      <button key={path} type="button" className="fb-token" data-color={color || undefined} aria-pressed={path === at} disabled={!pick} onClick={() => pick?.(path)}>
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
      </button>
    );
  };

  return (
    <div ref={ref} className="fb-token-board">
      <header>
        {onList && <IconButton label="Show the list" icon={PanelLeft} onClick={onList} />}
        <h1>{title}</h1>
        {past}
        {missing > 0 && (
          <TextLink aria-pressed={all} onClick={() => setAll(!all)}>
            {all ? 'Hide what is not set' : `Show ${missing} not set`}
          </TextLink>
        )}
        {tools}
      </header>
      {news}
      {groups
        .filter((g) => all || !isBare(g))
        .map((g, i) => (
          <section key={g.id} aria-label={g.title}>
            <div>
              <h2>{g.title}</h2>
              {g.about && <p>{g.about}</p>}
            </div>
            <div>
              {id === 'color' && i === 0 && (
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
                        <button key={path} type="button" aria-label={niceName(path)} title={`${niceName(path)}, ${sayValue(token!.type, light)}`} aria-pressed={path === at} disabled={!pick} onClick={() => pick?.(path)}>
                          <Face path={path} type={token!.type} light={light} dark={dark} />
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </section>
        ))}
      {!all && bare.length > 0 && <p className="fb-token-none">Nothing set yet in {listed(bare.map((g) => g.title.toLowerCase()))}.</p>}
      {id === 'other' && !groups.length && <p className="fb-token-none">You have no tokens of your own yet. Add one for anything the standard ones don’t cover.</p>}
    </div>
  );
}
