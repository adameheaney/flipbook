import { useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { TextLink } from './Button';

export function More({ lines, children }: { lines: number; children: ReactNode }) {
  const box = useRef<HTMLParagraphElement>(null);
  const [all, setAll] = useState(false);
  const [cut, setCut] = useState(false);
  useLayoutEffect(() => {
    const el = box.current!;
    const measure = () => setCut((was) => (el.dataset.all ? was : el.scrollHeight > el.clientHeight + 1));
    const sizes = new ResizeObserver(measure);
    measure();
    sizes.observe(el);
    return () => sizes.disconnect();
  }, [children]);
  return (
    <div className="fb-more">
      <p ref={box} data-all={all || undefined} style={{ '--fb-lines': lines } as CSSProperties}>{children}</p>
      {cut && <TextLink aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'Less' : 'More'}</TextLink>}
    </div>
  );
}
