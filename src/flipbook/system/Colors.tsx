import type { Color } from './saved';
import { useMode } from './useSystems';

export function Colors({ colors, most = 8 }: { colors: Color[]; most?: number }) {
  const mode = useMode();
  return (
    <span className="fb-system-colors" aria-hidden="true">
      {colors.slice(0, most).map((c) => <i key={c.name} style={{ backgroundColor: c[mode] }} />)}
    </span>
  );
}
