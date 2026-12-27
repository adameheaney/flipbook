import type { ComponentProps } from 'react';
import { WebsiteCompare } from './WebsiteCompare';

export default function Demo(props: ComponentProps<typeof WebsiteCompare>) {
  return <WebsiteCompare {...props} />;
}
