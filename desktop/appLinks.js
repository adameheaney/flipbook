const APP_LINKS = new Set(['claude://', 'codex://', 'antigravity://', 't3code://', 'hermes://launch']);

export const opensOutside = (url) => /^https?:\/\//i.test(url) || APP_LINKS.has(url);
