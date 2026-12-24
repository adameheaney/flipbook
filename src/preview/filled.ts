const SHOWS = 'svg, img, canvas, video, input, textarea, select, button, table';
export const FILL_WAIT_MS = 6000;

export function filled(doc: Pick<Document, 'querySelectorAll'> | null | undefined): boolean {
  const stages = Array.from(doc?.querySelectorAll('.pv-stage') ?? []);
  return !stages.length || stages.some((stage) => Boolean(stage.querySelector(`.pv-error, ${SHOWS}`)) || Boolean((stage.textContent || '').trim()));
}

export async function untilFilled(docs: () => (Document | null | undefined)[], going: () => boolean = () => true, ms = FILL_WAIT_MS): Promise<void> {
  const until = Date.now() + ms;
  while (going() && Date.now() < until && !docs().every(filled)) await new Promise((r) => setTimeout(r, 100));
}
