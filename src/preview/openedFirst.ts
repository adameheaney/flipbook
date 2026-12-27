export const THUMBS_WAIT_MS = 1_500;

export function createOpenedFirst(later: (run: () => void, ms: number) => void = (run, ms) => void setTimeout(run, ms), most = THUMBS_WAIT_MS) {
  let loading = 0;
  let waiting: (() => void)[] = [];
  const letGo = () => {
    const go = waiting;
    waiting = [];
    for (const run of go) run();
  };
  return {
    opens(): () => void {
      let done = false;
      loading += 1;
      return () => {
        if (done) return;
        done = true;
        loading -= 1;
        if (!loading) letGo();
      };
    },
    turn(): Promise<void> {
      if (!loading) return Promise.resolve();
      return new Promise((go) => {
        waiting.push(go);
        later(go, most);
      });
    },
  };
}
