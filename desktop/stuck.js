const reads = (read, otherwise) => {
  try {
    return read();
  } catch {
    return otherwise;
  }
};

export function designProcesses(windows, address) {
  const pages = windows.map((win) => reads(() => win.webContents.mainFrame, null)).filter(Boolean);
  const own = new Set(pages.map((page) => reads(() => page.osProcessId, 0)));
  const found = new Map();
  for (const frame of pages.flatMap((page) => reads(() => page.framesInSubtree, []))) {
    const pid = reads(() => (frame.url.startsWith(`${address}/`) ? frame.osProcessId : 0), 0);
    if (pid > 0 && !own.has(pid)) found.set(pid, frame);
  }
  return found;
}
