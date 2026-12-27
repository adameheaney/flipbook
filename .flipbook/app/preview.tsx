import type { ReactNode } from 'react';

export const page = { light: { attributes: { 'data-theme': 'light' } }, dark: { attributes: { 'data-theme': 'dark' } } };

export function Preview({ children, arrived = true }: { children: ReactNode; arrived?: boolean }) {
  document.documentElement.toggleAttribute('data-arrived', arrived);
  return children;
}
