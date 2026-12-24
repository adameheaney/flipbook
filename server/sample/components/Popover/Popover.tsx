import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from "react";
import { AnimatePresence, usePresence } from "motion/react";
import "./Popover.css";

export type PopoverPlacement = "bottom" | "top" | "start" | "end";
export type PopoverAlign = "start" | "center" | "end";

export type Props = {
  /** The control that opens and closes the popover, usually a Button. */
  trigger: ReactNode;
  /** Main content: a short note, a list or a few controls. */
  children?: ReactNode;
  /** Optional title. It also names the panel for screen readers. */
  title?: string;
  /** Optional row of actions, usually one or two Buttons. */
  footer?: ReactNode;
  /** Accessible name of the panel when it has no title. */
  label?: string;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Side of the trigger the panel opens on. */
  placement?: PopoverPlacement;
  /** Which edge of the trigger the panel lines up with. */
  align?: PopoverAlign;
  /** Shows a small ink arrow pointing at the trigger. */
  arrow?: boolean;
};

const FOCUSABLE =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

type PanelProps = {
  id: string;
  titleId: string;
  title?: string;
  label?: string;
  footer?: ReactNode;
  children?: ReactNode;
  arrow: boolean;
  instant: boolean;
  panelRef: RefObject<HTMLDivElement | null>;
};

function Panel({ id, titleId, title, label, footer, children, arrow, instant, panelRef }: PanelProps) {
  const [isPresent, safeToRemove] = usePresence();
  const [held] = useState(instant);
  const bodyRef = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState({ scroll: false, start: false, end: false });

  const read = useCallback(() => {
    const b = bodyRef.current;
    if (!b) return;
    const max = b.scrollHeight - b.clientHeight;
    setMore({ scroll: max > 1, start: b.scrollTop > 1, end: b.scrollTop < max - 1 });
  }, []);

  useLayoutEffect(() => {
    read();
    const b = bodyRef.current;
    if (!b) return;
    const ro = new ResizeObserver(read);
    ro.observe(b);
    if (b.firstElementChild) ro.observe(b.firstElementChild);
    return () => ro.disconnect();
  }, [read, children]);

  return (
    <div
      ref={panelRef}
      id={id}
      role="dialog"
      aria-labelledby={title ? titleId : undefined}
      aria-label={title ? undefined : label}
      tabIndex={-1}
      className="ds-popover__panel"
      data-part="panel"
      data-state={isPresent ? "open" : "closed"}
      data-titled={title ? "" : undefined}
      data-has-footer={footer ? "" : undefined}
      data-instant={held || undefined}
      onAnimationEnd={(e) => {
        if (!isPresent && e.target === e.currentTarget) safeToRemove?.();
      }}
    >
      {arrow && <span className="ds-popover__arrow" data-part="arrow" aria-hidden="true" />}
      {title && (
        <div className="ds-popover__header" data-part="header">
          <h2 id={titleId} className="ds-popover__title" data-part="title">
            {title}
          </h2>
        </div>
      )}
      <div
        ref={bodyRef}
        className="ds-popover__body"
        data-part="body"
        tabIndex={more.scroll ? 0 : undefined}
        data-more-start={more.start || undefined}
        data-more-end={more.end || undefined}
        onScroll={read}
      >
        {children}
      </div>
      {footer && (
        <div className="ds-popover__footer" data-part="footer">
          {footer}
        </div>
      )}
    </div>
  );
}

export function Popover({
  trigger,
  children,
  title,
  footer,
  label,
  open,
  defaultOpen = false,
  onOpenChange,
  placement = "bottom",
  align = "start",
  arrow = false,
}: Props) {
  const uid = useId();
  const panelId = `ds-popover-${uid.replace(/:/g, "")}`;
  const titleId = `${panelId}-title`;
  const [inner, setInner] = useState(defaultOpen);
  const isOpen = open ?? inner;
  const axis = placement === "start" || placement === "end" ? "inline" : "block";

  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLSpanElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const returnFocus = useRef(true);
  const wasOpen = useRef(isOpen);
  const mounted = useRef(false);
  const [size, setSize] = useState({ w: 0, h: 0 });

  const getTrigger = useCallback(
    () => triggerRef.current?.querySelector<HTMLElement>(FOCUSABLE) ?? null,
    []
  );

  const setOpen = useCallback(
    (next: boolean, refocus = true) => {
      returnFocus.current = refocus;
      if (open === undefined) setInner(next);
      onOpenChange?.(next);
    },
    [open, onOpenChange]
  );

  useEffect(() => {
    mounted.current = true;
  }, []);

  // Measures the trigger so the arrow lands on its center.
  useLayoutEffect(() => {
    const el = triggerRef.current;
    if (!el) return;
    const measure = () => setSize({ w: el.offsetWidth, h: el.offsetHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // The trigger is passed in, so its ARIA is set on the element itself.
  useEffect(() => {
    const el = getTrigger();
    if (!el) return;
    el.setAttribute("aria-haspopup", "dialog");
    el.setAttribute("aria-expanded", String(isOpen));
    if (isOpen) el.setAttribute("aria-controls", panelId);
    else el.removeAttribute("aria-controls");
  }, [isOpen, panelId, getTrigger, trigger]);

  // Escape and a click outside close it.
  useEffect(() => {
    if (!isOpen) return;
    const onDown = (e: PointerEvent) => {
      const root = rootRef.current;
      if (root && !root.contains(e.target as Node)) setOpen(false, false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setOpen(false, true);
      }
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [isOpen, setOpen]);

  // Focus moves in on open and back to the trigger on close.
  useEffect(() => {
    if (isOpen && !wasOpen.current) {
      const panel = panelRef.current;
      const first = panel?.querySelector<HTMLElement>(FOCUSABLE);
      (first ?? panel)?.focus({ preventScroll: true });
    } else if (!isOpen && wasOpen.current) {
      if (returnFocus.current) getTrigger()?.focus({ preventScroll: true });
      returnFocus.current = true;
    }
    wasOpen.current = isOpen;
  }, [isOpen, getTrigger]);

  return (
    <div
      ref={rootRef}
      className="ds-popover"
      data-part="root"
      data-placement={placement}
      data-align={align}
      data-axis={axis}
      data-arrow={arrow || undefined}
      data-open={isOpen || undefined}
      style={{ "--_tw": `${size.w}px`, "--_th": `${size.h}px` } as CSSProperties}
      onBlur={(e) => {
        const next = e.relatedTarget as Node | null;
        if (isOpen && next && !rootRef.current?.contains(next)) setOpen(false, false);
      }}
    >
      <span
        ref={triggerRef}
        className="ds-popover__trigger"
        data-part="trigger"
        onClick={() => setOpen(!isOpen)}
      >
        {trigger}
      </span>
      <div className="ds-popover__positioner" data-part="positioner">
        <AnimatePresence initial={false}>
          {isOpen && (
            <Panel
              key="panel"
              id={panelId}
              titleId={titleId}
              title={title}
              label={label}
              footer={footer}
              arrow={arrow}
              instant={!mounted.current}
              panelRef={panelRef}
            >
              {children}
            </Panel>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
