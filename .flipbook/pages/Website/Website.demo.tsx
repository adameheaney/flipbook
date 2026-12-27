import type { ComponentProps } from 'react';
import { Website } from './Website';

export const preview = { arrived: false };

export default function Demo({ opening = true, ...props }: ComponentProps<typeof Website> & { opening?: boolean }) {
  if (!opening) document.documentElement.setAttribute('data-arrived', '');
  return <Website {...props} />;
}
