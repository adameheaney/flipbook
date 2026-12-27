export const MENU = '/menu';
const GONE_MS = 100;

const line = { type: 'separator' };

export function menuTemplate({ choose, reveal, zoom, mac = false, dev = false }) {
  const pick = (id, label, accelerator) => ({ id, label, click: () => choose(id), ...(accelerator && { accelerator, registerAccelerator: false }) });
  const sized = (label, accelerator, steps) => ({ label, accelerator, registerAccelerator: false, click: (_item, win) => zoom(win, steps) });
  return [
    ...(mac ? [{ role: 'appMenu' }] : []),
    { label: 'File', submenu: [{ label: 'Show workspace folder', click: reveal }, pick('settings', 'Settings'), line, { role: 'close' }, { role: 'quit' }] },
    mac
      ? { role: 'editMenu' }
      : { label: 'Edit', submenu: [pick('undo', 'Undo', 'Ctrl+Z'), pick('redo', 'Redo', 'Ctrl+Shift+Z'), line, { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, line, { role: 'selectAll' }] },
    { label: 'View', submenu: [pick('back', 'Back', 'Alt+Left'), pick('forward', 'Forward', 'Alt+Right'), line, sized('Zoom in', 'CmdOrCtrl+Plus', 1), sized('Zoom out', 'CmdOrCtrl+-', -1), sized('Actual size', 'CmdOrCtrl+0', 0), line, { role: 'togglefullscreen' }, ...(dev ? [{ role: 'toggleDevTools' }] : [])] },
    { label: 'Help', submenu: [pick('help', 'How a round works'), pick('keys', 'Keyboard shortcuts')] },
  ];
}

const SCREENS = new Set(['settings', 'back', 'forward', 'help', 'keys']);
export function allowScreens(menu, allowed) {
  for (const { submenu } of menu.items) for (const item of submenu?.items ?? []) if (SCREENS.has(item.id)) item.enabled = allowed;
}

export function menuPoint(params, zoom) {
  const at = (name) => Math.max(0, Math.round((Number(params.get(name)) || 0) * zoom));
  return { x: at('x'), y: at('y') };
}

export function createMenuAnswers(wait = GONE_MS) {
  let answer = null;
  const choose = (id) => {
    answer?.(id);
    answer = null;
  };
  return {
    choose,
    ask: (popup) =>
      new Promise((resolve) => {
        choose('');
        answer = resolve;
        popup(() => setTimeout(() => answer === resolve && choose(''), wait));
      }),
  };
}
