import type { ComponentProps } from 'react';
import { WebsiteDownload } from './WebsiteDownload';

export default function Demo(props: ComponentProps<typeof WebsiteDownload>) {
  return <WebsiteDownload {...props} />;
}
