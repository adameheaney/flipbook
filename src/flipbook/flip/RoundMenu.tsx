import type { Artifact } from '../../types';
import { Ellipsis, Trash2 } from '../icons';
import { ItemMenu } from '../item/ItemMenu';
import type { Place } from '../shell/address';
import { Menu } from '../ui';

export function RoundMenu({ title, artifact, place, again, busy, remove }: { title: string; artifact?: Artifact; place: Place; again: () => Promise<void>; busy: boolean; remove?: () => void }) {
  const more = remove ? [{ id: 'round', label: 'Delete round', icon: Trash2, danger: true, disabled: busy, run: remove }] : [];
  if (artifact) return <ItemMenu artifact={artifact} place={place} again={again} more={more} />;
  return more.length > 0 && <Menu label={`More for ${title}`} icon={Ellipsis} items={more} />;
}
