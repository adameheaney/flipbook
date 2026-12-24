export function createFollower(leave: () => void) {
  let switching = 0;
  let leaving = false;
  const go = () => {
    if (leaving) return false;
    leaving = true;
    leave();
    return true;
  };
  return {
    isLeaving: () => leaving,
    async switchTo(post: () => Promise<unknown>) {
      switching++;
      try {
        await post();
      } finally {
        switching--;
      }
      go();
    },
    async announced(root: unknown, loaded: () => Promise<unknown>) {
      if (typeof root !== 'string' || !root || switching || leaving) return false;
      let mine: unknown;
      try {
        mine = await loaded();
      } catch {
        return false;
      }
      if (typeof mine !== 'string' || !mine || mine === root || switching) return false;
      return go();
    },
  };
}
