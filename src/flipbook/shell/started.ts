import type { Run } from '../../types';
import type { Place } from './address.ts';
import { kindOfPlace, shownAt, type Data } from './places.ts';

const drawing = (at: Place): Run => ({ id: at.round, kind: kindOfPlace(at) ?? 'tokens', name: at.item, brief: '', createdAt: '', variants: [{ id: 'a', status: 'generating' }] }) as unknown as Run;

export function comesUpItself(place: Place, at: Place, data: Data | null): boolean {
  if (at.round && place.round === at.round) return true;
  if (!data || !at.round || place.room !== 'activity') return false;
  const { runs } = data;
  return shownAt(place, { ...data, runs: runs.some((r) => r.id === at.round) ? runs : [drawing(at), ...runs] }).run?.id === at.round;
}
