import type { Theme } from '../types';

const HARNESS_DARK = `
@layer studio-page { html[data-theme='dark'] body { background: #131314; } }
html[data-theme='dark'] .pv-cell { border-color: #303034; }
html[data-theme='dark'] .pv-grid[data-kind='page'] .pv-label { border-color: #303034; }
html[data-theme='dark'] .pv-label, html[data-theme='dark'] .pv-group-label { color: #9d9da6; }
html[data-theme='dark'] .pv-error { color: #fca5a5; }
html[data-theme='dark'] .pv-error.pv-failed { border-color: #48302d; background: #1f1918; color: #ececf1; }
html[data-theme='dark'] .pv-failed-where, html[data-theme='dark'] .pv-failed-more { color: #9d9da6; }
html[data-theme='dark'] .pv-failed-more pre { background: #19191b; color: #c9c9d1; }
`;

export function harnessTheme(doc: Document, theme: Theme) {
  const style = doc.createElement('style');
  style.textContent = HARNESS_DARK;
  doc.head.appendChild(style);
  if (theme === 'dark') doc.documentElement.dataset.theme = 'dark';
}
