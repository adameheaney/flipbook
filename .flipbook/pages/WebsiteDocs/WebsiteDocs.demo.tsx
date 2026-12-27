import type { ComponentProps } from 'react';
import { WebsiteDocs } from './WebsiteDocs';

export default function Demo({ id = 'docs' }: Partial<ComponentProps<typeof WebsiteDocs>>) {
  return <WebsiteDocs id={id} />;
}
