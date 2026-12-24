let probing = 0;
export const isProbing = () => probing > 0;

export async function whileProbing<T>(run: () => Promise<T>, signal?: AbortSignal): Promise<T> {
  probing++;
  let done = false;
  const end = () => {
    if (done) return;
    done = true;
    probing--;
    signal?.removeEventListener('abort', end);
  };
  if (signal?.aborted) end();
  else signal?.addEventListener('abort', end, { once: true });
  try {
    return await run();
  } finally {
    end();
  }
}

type GuardedWindow = { navigator: { clipboard?: Clipboard }; event?: Event };

export function guardClipboard(win: GuardedWindow) {
  const clip = win.navigator.clipboard;
  if (!clip) return;
  for (const name of ['writeText', 'write'] as const) {
    const current = clip[name] as (((...args: unknown[]) => Promise<void>) & { unguarded?: (...args: unknown[]) => Promise<void> }) | undefined;
    if (typeof current !== 'function') continue;
    const real = current.unguarded || current;
    const guarded = Object.assign((...args: unknown[]) => (isProbing() && !win.event?.isTrusted ? Promise.resolve() : real.apply(clip, args)), { unguarded: real });
    Object.defineProperty(clip, name, { configurable: true, value: guarded });
  }
}
