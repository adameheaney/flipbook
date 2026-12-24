import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
} from "react";
import { useReducedMotion } from "motion/react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@ds/Button/Button";
import "./Tabs.css";

export type TabItem = {
  id: string;
  label: string;
  /** Optional count shown after the label, as in "Open 12". */
  count?: number;
  disabled?: boolean;
  /** Id of the panel this tab shows. */
  controls?: string;
};

export type Props = {
  items: TabItem[];
  /** Selected tab id (controlled). */
  value?: string;
  /** Selected tab id when uncontrolled. */
  defaultValue?: string;
  onValueChange?: (id: string) => void;
  size?: "sm" | "md";
  /** Shows each tab's count when it has one. */
  showCounts?: boolean;
  /** Accessible name of the tab list, such as "Order views". */
  label: string;
};

const fmt = new Intl.NumberFormat("en-US");

export function Tabs({
  items,
  value,
  defaultValue,
  onValueChange,
  size = "md",
  showCounts = true,
  label,
}: Props) {
  const reduce = useReducedMotion();
  const baseId = useId();
  const firstEnabled = items.find((i) => !i.disabled)?.id ?? "";
  const [inner, setInner] = useState(defaultValue ?? firstEnabled);
  const current = value ?? inner;
  const currentItem = items.find((i) => i.id === current);
  const focusId = currentItem && !currentItem.disabled ? current : firstEnabled;

  const scrollerRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const tabRefs = useRef(new Map<string, HTMLButtonElement>());
  const [ind, setInd] = useState<{ x: number; w: number } | null>(null);
  const [edges, setEdges] = useState({ start: false, end: false });
  const [ready, setReady] = useState(false);

  const select = (id: string) => {
    if (value === undefined) setInner(id);
    onValueChange?.(id);
  };

  const measure = useCallback(() => {
    const tab = tabRefs.current.get(current);
    setInd(tab ? { x: tab.offsetLeft, w: tab.offsetWidth } : null);
  }, [current]);

  const readEdges = useCallback(() => {
    const s = scrollerRef.current;
    if (!s) return;
    const max = s.scrollWidth - s.clientWidth;
    setEdges({ start: s.scrollLeft > 1, end: s.scrollLeft < max - 1 });
  }, []);

  useLayoutEffect(() => {
    measure();
    readEdges();
  }, [measure, readEdges, items, size, showCounts]);

  useEffect(() => {
    const id = requestAnimationFrame(() => setReady(true));
    return () => cancelAnimationFrame(id);
  }, []);

  useEffect(() => {
    const ro = new ResizeObserver(() => {
      tabRefs.current.get(current)?.scrollIntoView({ block: "nearest", inline: "nearest" });
      measure();
      readEdges();
    });
    if (listRef.current) ro.observe(listRef.current);
    if (scrollerRef.current) ro.observe(scrollerRef.current);
    return () => ro.disconnect();
  }, [current, measure, readEdges]);

  // Keep the selected tab in view; its scroll-margin keeps it clear of the edge fade.
  useEffect(() => {
    const tab = tabRefs.current.get(current);
    if (!tab) return;
    tab.scrollIntoView({ block: "nearest", inline: "nearest", behavior: ready && !reduce ? "smooth" : "auto" });
  }, [current, items, ready, reduce]);

  const page = (dir: 1 | -1) => {
    const s = scrollerRef.current;
    if (!s) return;
    s.scrollBy({ left: dir * s.clientWidth * 0.7, behavior: reduce ? "auto" : "smooth" });
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const enabled = items.filter((i) => !i.disabled);
    if (!enabled.length) return;
    const idx = enabled.findIndex((i) => i.id === focusId);
    let next: TabItem | undefined;
    switch (e.key) {
      case "ArrowRight":
        next = enabled[(idx + 1) % enabled.length];
        break;
      case "ArrowLeft":
        next = enabled[(idx - 1 + enabled.length) % enabled.length];
        break;
      case "Home":
        next = enabled[0];
        break;
      case "End":
        next = enabled[enabled.length - 1];
        break;
      default:
        return;
    }
    e.preventDefault();
    if (!next) return;
    select(next.id);
    tabRefs.current.get(next.id)?.focus();
  };

  return (
    <div className="ds-tabs" data-part="root" data-size={size} data-ready={ready || undefined}>
      <div
        ref={scrollerRef}
        className="ds-tabs__scroller"
        data-part="scroller"
        data-overflow-start={edges.start || undefined}
        data-overflow-end={edges.end || undefined}
        onScroll={readEdges}
      >
        <div
          ref={listRef}
          role="tablist"
          aria-label={label}
          aria-orientation="horizontal"
          className="ds-tabs__list"
          data-part="list"
          onKeyDown={onKeyDown}
        >
          {ind && (
            <span
              className="ds-tabs__indicator"
              data-part="indicator"
              aria-hidden="true"
              style={{ "--_x": `${ind.x}px`, "--_w": `${ind.w}px` } as CSSProperties}
            />
          )}
          {items.map((item) => {
            const selected = item.id === current;
            const hasCount = showCounts && item.count !== undefined;
            return (
              <button
                key={item.id}
                ref={(el) => {
                  if (el) tabRefs.current.set(item.id, el);
                  else tabRefs.current.delete(item.id);
                }}
                type="button"
                role="tab"
                id={`${baseId}-${item.id}`}
                aria-selected={selected}
                aria-controls={item.controls}
                tabIndex={item.id === focusId ? 0 : -1}
                disabled={item.disabled}
                className="ds-tabs__tab"
                data-part="tab"
                data-selected={selected || undefined}
                title={item.label.length > 24 ? item.label : undefined}
                onClick={() => select(item.id)}
              >
                <span className="ds-tabs__label" data-part="label">
                  {item.label}
                </span>
                {hasCount && (
                  <span className="ds-tabs__count" data-part="count">
                    {fmt.format(item.count as number)}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
      {edges.start && (
        <span className="ds-tabs__more" data-side="start" data-part="scroll-back">
          <Button label="Show earlier tabs" kind="plain" size="sm" icon={ChevronLeft} iconOnly onClick={() => page(-1)} />
        </span>
      )}
      {edges.end && (
        <span className="ds-tabs__more" data-side="end" data-part="scroll-more">
          <Button label="Show more tabs" kind="plain" size="sm" icon={ChevronRight} iconOnly onClick={() => page(1)} />
        </span>
      )}
    </div>
  );
}
