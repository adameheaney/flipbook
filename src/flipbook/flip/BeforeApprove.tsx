import { useRef, useSyncExternalStore } from 'react';
import type { Kind } from '../../types';
import { plural } from '../../names';
import { X } from '../icons';
import { useLive, useTools } from '../shell/context';
import { modesOf } from '../tokens/contrast';
import { niceName } from '../tokens/sheets';
import { IconButton } from '../ui';
import type { Card } from './cards';
import { Thumb } from './Design';
import { mainFirst, otherLooks, type Place, type TokenChange } from './otherLooks';

type LooksProps = { card: Card; kind: Kind; name: string; tokens: string; example: string; vars: Record<string, string>; ownDark?: boolean };
const SAYS: Record<Place, string> = { phone: 'phones', laptop: 'laptops' };

export function Elsewhere({ ownDark, ...p }: LooksProps) {
  const { look: looks, leftOut } = useTools();
  const { project } = useLive();
  const look = useSyncExternalStore(looks.subscribe, looks.get);
  const without = useSyncExternalStore(leftOut.subscribe, leftOut.get);
  const part = p.kind === 'component';
  const width = part ? look.part : look.scene;
  const box = useRef<HTMLDivElement>(null);
  const away = (place: Place) => {
    leftOut.set(place, true);
    requestAnimationFrame(() => box.current?.querySelector('button')?.focus());
  };
  const others = otherLooks({ kind: p.kind, width, paper: look.paper, dark: ownDark || modesOf(project?.tokens.flat ?? []).length > 1, without });
  if (!others.length) return null;
  return (
    <section>
      <h3>How it looks elsewhere</h3>
      <div ref={box} className="fb-elsewhere">
        {others.map((o) => (
          <div key={o.label} data-place={o.place || undefined}>
            <button type="button" aria-label={`Look at it: ${o.label}`} onClick={() => looks.set(part ? { paper: o.paper } : { scene: o.width, ...(o.paper !== look.paper && look.paper !== 'both' && { paper: o.paper }) })}>
              <Thumb {...p} paper={o.paper} width={o.width} />
              <span>{o.label}</span>
            </button>
            {o.place && <IconButton label={`Not made for ${SAYS[o.place]}`} icon={X} onClick={() => away(o.place as Place)} />}
          </div>
        ))}
      </div>
    </section>
  );
}

const MOST = 3;

export function ChangedSince({ changes }: { changes: TokenChange[] }) {
  const { project } = useLive();
  const flat = project?.tokens.flat ?? [];
  if (!changes.length) return null;
  const isColor = (name: string) => flat.some((t) => t.type === 'color' && t.name === name);
  return (
    <section>
      <h3>Changed since this was drawn</h3>
      <ul className="fb-since">
        {mainFirst(changes).slice(0, MOST).map((c) => (
          <li key={c.name}>
            {isColor(c.name) && (
              <span aria-hidden="true">
                <i style={{ background: c.was }} />
                <i style={{ background: c.now }} />
              </span>
            )}
            {niceName(c.name)}{c.now === undefined ? ', removed' : c.dark ? ', in dark' : ''}
          </li>
        ))}
        {changes.length > MOST && <li>{plural(changes.length - MOST, 'more token')}</li>}
      </ul>
    </section>
  );
}
