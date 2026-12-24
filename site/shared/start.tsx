import type { ReactNode } from 'react';
import { createRoot, hydrateRoot } from 'react-dom/client';

export function start(page: ReactNode) {
  const root = document.getElementById('root')!;
  if (root.hasChildNodes()) hydrateRoot(root, page);
  else createRoot(root).render(page);
}
