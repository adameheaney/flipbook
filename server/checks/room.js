import os from 'node:os';

const GB = 2 ** 30;
export const HELPERS = 2;
export const CORES = 8;
export const START = { idle: 0.5, free: 5 * GB };
export const STAY = { idle: 0.2, free: 2.5 * GB };

export function makeRoom({ cpus = os.cpus, free = os.freemem, cores = os.availableParallelism } = {}) {
  let before = null;
  let idle = 0;
  const enough = (least) => idle >= least.idle && free() >= least.free;
  return {
    look() {
      let [rest, all] = [0, 0];
      for (const { times } of cpus()) {
        rest += times.idle;
        for (const ms of Object.values(times)) all += ms;
      }
      if (before && all > before.all) idle = (rest - before.rest) / (all - before.all);
      before = { rest, all };
    },
    toStart: () => cores() >= CORES && enough(START),
    toStay: () => enough(STAY),
  };
}
