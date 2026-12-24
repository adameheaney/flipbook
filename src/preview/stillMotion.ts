type Ask = Window['matchMedia'] & { real?: Window['matchMedia'] };

const ALWAYS = '(min-width: 0px)';
const NEVER = '(max-width: 0px)';

export const asReduced = (query: string) => query.replace(/\(\s*prefers-reduced-motion\s*(?::\s*([\w-]+)\s*)?\)/gi, (_, value?: string) => (value?.toLowerCase() === 'no-preference' ? NEVER : ALWAYS));

const asReducedWhenNamed = (query: string) => query.replace(/\(\s*prefers-reduced-motion\s*:\s*[\w-]+\s*\)/gi, asReduced);

export function whileReduced(win: Pick<Window, 'matchMedia'>, draw: () => void) {
  const before = win.matchMedia;
  win.matchMedia = (query: string) => before.call(win, asReducedWhenNamed(String(query)));
  try {
    draw();
  } finally {
    win.matchMedia = before;
  }
}

export function reduceMotion(win: Pick<Window, 'matchMedia'>, on: boolean) {
  const now = win.matchMedia as Ask;
  const real = now.real ?? now;
  win.matchMedia = on ? Object.assign((query: string) => real.call(win, asReduced(String(query))), { real }) : real;
}
