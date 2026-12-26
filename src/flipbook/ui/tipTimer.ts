const WAIT = 450;
const LINGER = 100;

export function createTipTimer(show: () => void, hide: () => void) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const later = (then: () => void, ms: number) => {
    clearTimeout(timer);
    timer = setTimeout(then, ms);
  };
  return {
    enter: () => later(show, WAIT),
    focus: () => later(show, 0),
    leave: () => later(hide, LINGER),
    close() {
      clearTimeout(timer);
      hide();
    },
  };
}
