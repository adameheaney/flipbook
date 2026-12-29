import { addressOf, placeOf } from '../shell/address';
import { Group, None } from '../shell/ListParts';
import { Row } from '../ui';
import { Colors } from './Colors';
import { countsLine } from './saved';
import { useSystems } from './useSystems';

export function SavedList({ at }: { at: string }) {
  const { data, error } = useSystems();
  if (!data) return error ? <None>Your saved design systems couldn’t be read.</None> : null;
  if (!data.systems.length) return <None>Design systems you save are listed here.</None>;
  return (
    <Group>
      {data.systems.map((s) => (
        <Row key={s.id} title={s.name} note={s.broken ? 'Can’t be read' : s.open ? 'The open project' : countsLine(s)} face={<Colors colors={s.colors} most={4} />} href={addressOf(placeOf('system', { tab: 'saved', item: s.id }))} current={at === s.id} />
      ))}
    </Group>
  );
}
