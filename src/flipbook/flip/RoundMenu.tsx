import type { Artifact } from '../../types';
import { openApart } from '../shell/desktop';
import { Ellipsis, ExternalLink, RefreshCw, Trash2, X } from '../icons';
import { ItemMenu } from '../item/ItemMenu';
import type { Place } from '../shell/address';
import { useReloadKey } from '../shell/context';
import { Menu, ruled, type MenuItem } from '../ui';

type RoundMenuProps = { title: string; artifact?: Artifact; place?: Place; again?: () => Promise<void>; busy?: boolean; reload: () => void; href?: string; dismiss?: () => void; remove?: () => void };

export function RoundMenu({ title, artifact, place, again, busy, reload, href, dismiss, remove }: RoundMenuProps) {
  useReloadKey(reload);
  const first: MenuItem[] = [
    { id: 'reload', label: 'Reload', icon: RefreshCw, run: reload },
    ...(href !== undefined ? [{ id: 'apart', label: openApart(), icon: ExternalLink, disabled: !href, run: () => void window.open(href, '_blank', 'noopener') }] : []),
  ];
  const last: MenuItem[] = [
    ...(dismiss ? [{ id: 'dismiss', label: 'Dismiss round', icon: X, danger: true, disabled: busy, run: dismiss }] : []),
    ...(remove ? [{ id: 'round', label: 'Delete round', icon: Trash2, danger: true, disabled: busy, run: remove }] : []),
  ];
  if (artifact && place && again) return <ItemMenu artifact={artifact} place={place} again={again} first={first} last={last} />;
  return <Menu label={`More for ${title}`} icon={Ellipsis} items={[...first, ...ruled(last)]} end />;
}
