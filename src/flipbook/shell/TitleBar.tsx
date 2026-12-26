import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { ArrowLeft, ArrowRight, Menu, X } from '../icons';
import { placeOf } from './address';
import { useLive, useShortcuts, useTools } from './context';
import { hexOf, inDesktop } from './desktop';
import { isTyping, pressTurn } from './shortcuts';
import { go } from './useAddress';
import type { News } from './news';
import { UpdateButton } from './UpdateButton';
import { useFound } from './useFound';
import type { Update } from './update';

type History = EventTarget & { canGoBack: boolean; canGoForward: boolean; back: () => { finished: Promise<unknown> }; forward: () => { finished: Promise<unknown> } };
const trail = () => (window as unknown as { navigation: History }).navigation;
const step = (way: 'back' | 'forward') => {
  if (way === 'back' ? trail().canGoBack : trail().canGoForward) void trail()[way]().finished.catch(() => {});
};
const follow = (fn: () => void) => {
  trail().addEventListener('currententrychange', fn);
  return () => trail().removeEventListener('currententrychange', fn);
};
const KEYS = [
  { keys: 'Alt+ArrowLeft', label: 'Go back', run: () => step('back') },
  { keys: 'Alt+ArrowRight', label: 'Go forward', run: () => step('forward') },
];

function tellColor(bar: HTMLElement) {
  const color = hexOf(getComputedStyle(bar).backgroundColor);
  let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (!meta) {
    meta = document.createElement('meta');
    meta.name = 'theme-color';
    document.head.append(meta);
  }
  if (color && meta.content !== color) meta.content = color;
}

function MenuButton({ plain }: { plain: boolean }) {
  const { undoing, toasts } = useTools();
  const [open, setOpen] = useState(false);
  const closing = useRef(false);
  const inText = (way: 'undo' | 'redo') => {
    const box = document.activeElement;
    if (!plain && !isTyping(box)) return void undoing[way]();
    if (!isTyping(box) || !pressTurn(box!, way)) document.execCommand(way);
  };
  const runs: Record<string, () => void> = {
    undo: () => inText('undo'),
    redo: () => inText('redo'),
    back: () => step('back'),
    forward: () => step('forward'),
    settings: () => go(placeOf('settings')),
    help: () => go(placeOf('help')),
    keys: () => go(placeOf('help', { tab: 'keys' })),
  };
  const show = async (button: HTMLElement) => {
    if (closing.current) return void (closing.current = false);
    const { left, bottom } = button.getBoundingClientRect();
    const design = document.activeElement?.tagName === 'IFRAME';
    setOpen(true);
    try {
      const res = await fetch(`/menu?x=${left}&y=${bottom}${plain ? '&plain' : ''}${design ? '&design' : ''}`, { method: 'POST' });
      const { chosen } = (await res.json()) as { chosen: string };
      runs[chosen]?.();
    } catch {
      toasts.show({ text: 'The menu didn’t open. Try again.', bad: true });
    } finally {
      setOpen(false);
    }
  };
  return (
    <button
      type="button"
      title="Menu"
      aria-label="Menu"
      aria-haspopup="menu"
      aria-expanded={open}
      onPointerDown={() => (closing.current = open)}
      onKeyDown={() => (closing.current = false)}
      onMouseDown={(e) => e.preventDefault()}
      onClick={(e) => void show(e.currentTarget)}
    >
      <Menu aria-hidden />
    </button>
  );
}

function NewsLine() {
  const { news } = useTools();
  const { closed } = useSyncExternalStore(news.subscribe, news.get);
  const found = useFound<News>('news');
  if (!found || closed.includes(found.id)) return null;
  return (
    <aside aria-label="News from Flipbook">
      <p title={found.text}>{found.text}</p>
      {found.link && <a href={found.link.url} target="_blank" rel="noreferrer" title={found.link.url}>{found.link.label}</a>}
      <button type="button" title="Close" aria-label="Close this news" onClick={() => news.close(found.id)}>
        <X aria-hidden />
      </button>
    </aside>
  );
}

function Notice() {
  const { news } = useTools();
  const { on } = useSyncExternalStore(news.subscribe, news.get);
  const update = useFound<Update>('update');
  if (update) return <UpdateButton update={update} />;
  return on && update === null ? <NewsLine /> : null;
}

function Bar({ plain }: { plain: boolean }) {
  const { theme } = useTools();
  const { workspace } = useLive();
  const bar = useRef<HTMLElement>(null);
  const back = useSyncExternalStore(follow, () => trail().canGoBack);
  const forward = useSyncExternalStore(follow, () => trail().canGoForward);
  useShortcuts(KEYS);
  useEffect(() => {
    const tell = () => tellColor(bar.current!);
    const dark = matchMedia('(prefers-color-scheme: dark)');
    tell();
    dark.addEventListener('change', tell);
    const off = theme.subscribe(tell);
    return () => {
      dark.removeEventListener('change', tell);
      off();
    };
  }, [theme, plain]);
  return (
    <header ref={bar} className="fb-bar" data-plain={plain || undefined}>
      <MenuButton plain={plain} />
      {!plain && (
        <>
          <button type="button" title="Back (Alt+Left)" aria-label="Back" disabled={!back} onClick={() => step('back')}>
            <ArrowLeft aria-hidden />
          </button>
          <button type="button" title="Forward (Alt+Right)" aria-label="Forward" disabled={!forward} onClick={() => step('forward')}>
            <ArrowRight aria-hidden />
          </button>
        </>
      )}
      <span>{plain ? 'Flipbook' : workspace?.current.name}</span>
      {!plain && <Notice />}
    </header>
  );
}

export const TitleBar = (props: { plain: boolean }) => (inDesktop() ? <Bar {...props} /> : null);
