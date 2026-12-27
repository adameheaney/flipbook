import type { ComponentProps } from 'react';
import { WebsitePricing } from './WebsitePricing';

export default function Demo(props: ComponentProps<typeof WebsitePricing>) {
  return <WebsitePricing {...props} />;
}
