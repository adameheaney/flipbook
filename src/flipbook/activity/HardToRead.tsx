import { useMemo, useState } from 'react';
import { TriangleAlert } from '../icons';
import { useLive } from '../shell/context';
import { Group } from '../shell/ListParts';
import { hardRows } from '../tokens/contrast';
import { goToToken } from '../tokens/landing';
import { painted } from '../tokens/paint';
import { Row, TextLink } from '../ui';

const FEW = 3;

export function HardToRead() {
  const { project } = useLive();
  const flat = project?.tokens.flat;
  const rows = useMemo(() => (flat ? hardRows(flat, painted) : []), [flat]);
  const [all, setAll] = useState(false);
  if (!rows.length) return null;
  return (
    <Group title="Hard to read" count={rows.length}>
      {(all ? rows : rows.slice(0, FEW)).map((r) => (
        <Row key={r.path} title={r.title} note={r.note} icon={TriangleAlert} onClick={() => goToToken(r.path)} />
      ))}
      {rows.length > FEW && (
        <div className="fb-list-end">
          <TextLink onClick={() => setAll(!all)}>{all ? 'Show fewer' : 'Show them all'}</TextLink>
        </div>
      )}
    </Group>
  );
}
