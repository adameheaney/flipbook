import * as S from '../store.js';
import { canShoot, shoot } from '../host.js';
import { isWide } from '../kinds.js';
import { clampHeight, clampWidth, viewPath } from '../viewAddress.js';

const PIECE = 1400;
const PIECES = 10;

export async function sharePicture({ design, state, theme, width, screen }) {
  if (!canShoot()) throw new S.HttpError(400, 'Only the desktop app can save a picture.');
  const kind = S.checkKind(design?.kind);
  const name = S.checkName(design?.name);
  const variant = design.runId ? String(design.variant || '').toLowerCase() : '';
  if (variant) S.variantDir(design.runId, variant);
  const wide = clampWidth(width) ?? (isWide(kind) ? 1440 : 1180);
  const path = viewPath({ kind, name, runId: variant ? design.runId : undefined, variant, theme, width: wide, state: state ? String(state) : undefined, live: false, vars: design.vars });
  const top = clampHeight(screen);
  const [piece, pieces] = top ? [top, 1] : [PIECE, PIECES];
  const { images, height, error } = await shoot({ path, width: wide, from: 0, piece, pieces, separate: Boolean(top) });
  if (error || !images.length) throw new S.HttpError(409, `The design did not draw${error ? `: ${error}` : '.'}`);
  return { images, cut: height > piece * pieces };
}
