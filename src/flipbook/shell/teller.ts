import type { AgentPick } from '../../agentSelection';
import type { Told } from './address.ts';

const WAIT = 300;

export function createTeller(send: (body: { open: Told | null; picks: AgentPick[]; tuned: unknown[] }) => Promise<unknown>, later: (fn: () => void, ms: number) => unknown = (fn, ms) => setTimeout(fn, ms), clear: (id: any) => void = (id) => clearTimeout(id)) {
  let open: Told | null = null;
  let held: { round: string; variant: string } | null = null;
  let tuned: unknown[] = [];
  let picks: AgentPick[] = [];
  let sent = '';
  let timer: unknown = null;
  const soon = () => {
    if (timer !== null) clear(timer);
    timer = later(() => {
      timer = null;
      const at = open && held && (open.round ?? held.round) === held.round && 'kind' in open ? { ...open, ...held } : open;
      const said = JSON.stringify([at, picks, tuned]);
      if (said === sent) return;
      sent = said;
      send({ open: at, picks, tuned }).catch(() => {
        if (sent === said) sent = '';
      });
    }, WAIT);
  };
  return {
    tell(next: Told | null) {
      open = next;
      soon();
    },
    holding(next: { round: string; variant: string } | null) {
      held = next;
      soon();
    },
    picking(next: AgentPick[]) {
      picks = next;
      soon();
    },
    tuning(next: unknown[]) {
      tuned = next;
      soon();
    },
    again() {
      sent = '';
      soon();
    },
  };
}
export type Teller = ReturnType<typeof createTeller>;
