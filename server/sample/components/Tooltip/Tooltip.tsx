import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { motion, AnimatePresence } from "motion/react";
import { motionTokens } from "@tokens";
import "./Tooltip.css";

export type Props = {
  /** The hint itself: a name for an icon-only control, or one short line about any control. */
  label: string;
  /** Keys that run the same action, shown after the label, e.g. ["Shift", "E"]. */
  shortcut?: string[];
  placement?: "top" | "bottom" | "start" | "end";
  /** "name" gives an icon-only trigger its accessible name; "describe" adds a description. */
  purpose?: "name" | "describe";
  /** Milliseconds the pointer rests before the tooltip shows. Keyboard focus shows it at once. */
  delay?: number;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Plays the entrance when the tooltip is mounted already open. */
  animateIn?: boolean;
  /** The one control the tooltip belongs to. */
  children: ReactNode;
};

const FOCUSABLE = "button, a[href], input, select, textarea, [tabindex]";

export function Tooltip({
  label,
  shortcut,
  placement = "top",
  purpose = "name",
  delay = 500,
  open,
  defaultOpen = false,
  onOpenChange,
  animateIn = false,
  children,
}: Props) {
  const [inner, setInner] = useState(defaultOpen);
  const isOpen = open ?? inner;
  const [instant, setInstant] = useState(() => isOpen && !animateIn);
  const wrapRef = useRef<HTMLSpanElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const keyboard = useRef(false);
  const textId = useId();
  const hasKeys = !!shortcut && shortcut.length > 0;

  const setOpen = (next: boolean) => {
    if (open === undefined) setInner(next);
    onOpenChange?.(next);
  };
  const clear = () => {
    if (timer.current) clearTimeout(timer.current);
  };

  useEffect(() => clear, []);
  useEffect(() => {
    if (!isOpen) setInstant(false);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  });

  useEffect(() => {
    const trigger = wrapRef.current?.querySelector<HTMLElement>(FOCUSABLE);
    if (!trigger) return;
    const attr = purpose === "name" ? "aria-labelledby" : "aria-describedby";
    trigger.setAttribute(attr, textId);
    const title = trigger.getAttribute("title");
    if (title !== null) trigger.removeAttribute("title");
    return () => {
      trigger.removeAttribute(attr);
      if (title !== null) trigger.setAttribute("title", title);
    };
  }, [purpose, textId, label]);

  const spoken =
    purpose === "describe" && hasKeys ? `${label}. Shortcut: ${shortcut!.join(" ")}` : label;

  return (
    <span
      ref={wrapRef}
      className="ds-tooltip"
      data-part="root"
      data-placement={placement}
      onPointerEnter={(e) => {
        if (e.pointerType === "touch") return;
        clear();
        timer.current = setTimeout(() => setOpen(true), delay);
      }}
      onPointerLeave={() => {
        clear();
        if (!keyboard.current) setOpen(false);
      }}
      onFocus={(e) => {
        const t = e.target as HTMLElement;
        if (t.matches(":focus-visible")) {
          keyboard.current = true;
          clear();
          setOpen(true);
        }
      }}
      onBlur={() => {
        keyboard.current = false;
        clear();
        setOpen(false);
      }}
    >
      {children}
      <span id={textId} role="tooltip" hidden>
        {spoken}
      </span>
      <AnimatePresence>
        {isOpen && (
          <motion.span
            key="bubble"
            className="ds-tooltip__bubble"
            data-part="bubble"
            data-instant={instant || undefined}
            aria-hidden="true"
            initial={instant ? false : { opacity: 0 }}
            animate={{
              opacity: 1,
              transition: { duration: motionTokens.duration.enter, ease: motionTokens.easing.enter },
            }}
            exit={{
              opacity: 0,
              transition: { duration: motionTokens.duration.exit, ease: motionTokens.easing.exit },
            }}
          >
            <span className="ds-tooltip__label" data-part="label">
              {label}
            </span>
            {hasKeys && (
              <span className="ds-tooltip__keys" data-part="shortcut">
                {shortcut!.map((k, i) => (
                  <kbd key={i} className="ds-tooltip__key">
                    {k}
                  </kbd>
                ))}
              </span>
            )}
            <span className="ds-tooltip__arrow" data-part="arrow" />
          </motion.span>
        )}
      </AnimatePresence>
    </span>
  );
}
