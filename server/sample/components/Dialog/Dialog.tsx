import { useEffect, useId, useRef, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import { motion, AnimatePresence, useReducedMotion } from "motion/react";
import { TriangleAlert, X } from "lucide-react";
import { motionTokens } from "@tokens";
import { Button } from "@ds/Button/Button";
import "./Dialog.css";

export type Props = {
  /** Whether the dialog is shown. */
  open: boolean;
  /** Called on Escape, the close button and Cancel. Ignored while busy. */
  onClose: () => void;
  /** Names the decision or task. Labels the dialog. */
  title: string;
  /** One sentence on what happens. Describes the dialog. */
  description?: string;
  /** Body content, such as form fields. */
  children?: ReactNode;
  /** danger marks a destructive confirmation. */
  tone?: "neutral" | "danger";
  /** The verb of the primary action. */
  primaryLabel: string;
  onPrimary?: () => void;
  /** When set, the dialog is a form and the primary action submits it. */
  onSubmit?: (event: FormEvent<HTMLFormElement>) => void;
  cancelLabel?: string;
  /** Shows a close button in the header. */
  showClose?: boolean;
  closeLabel?: string;
  /** The primary action is running: it shows a spinner, the rest is disabled. */
  busy?: boolean;
  size?: "sm" | "md" | "lg";
  /** Plays the enter animation when the dialog opens. */
  animateIn?: boolean;
};

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  tone = "neutral",
  primaryLabel,
  onPrimary,
  onSubmit,
  cancelLabel = "Cancel",
  showClose = false,
  closeLabel = "Close",
  busy = false,
  size = "md",
  animateIn = true,
}: Props) {
  const reduce = useReducedMotion();
  const uid = useId();
  const titleId = `${uid}-title`;
  const descId = `${uid}-desc`;
  const bodyId = `${uid}-body`;
  const panelRef = useRef<HTMLDivElement>(null);
  const returnRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return;
    returnRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    panelRef.current?.focus({ preventScroll: true });
    return () => {
      const el = returnRef.current;
      if (el && el.isConnected) el.focus({ preventScroll: true });
    };
  }, [open]);

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      if (!busy) onClose();
      return;
    }
    if (e.key !== "Tab" || !panelRef.current) return;
    const items = Array.from(panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE));
    if (items.length === 0) {
      e.preventDefault();
      return;
    }
    const first = items[0];
    const last = items[items.length - 1];
    const active = document.activeElement;
    if (e.shiftKey && (active === first || active === panelRef.current)) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && active === last) {
      e.preventDefault();
      first.focus();
    }
  };

  const enter = { duration: motionTokens.duration.enter, ease: motionTokens.easing.enter };
  const leave = { duration: motionTokens.duration.exit, ease: motionTokens.easing.exit };
  const hidden = reduce ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.98 };
  const shown = { opacity: 1, y: 0, scale: 1 };

  const content = (
    <>
      <header className="ds-dialog__well" data-part="header">
        {tone === "danger" && (
          <span className="ds-dialog__disc" data-part="tone-disc">
            <TriangleAlert className="ds-dialog__disc-icon" aria-hidden="true" />
          </span>
        )}
        <div className="ds-dialog__heading" data-part="heading">
          <h2 id={titleId} className="ds-dialog__title" data-part="title">
            {title}
          </h2>
          {description && (
            <p id={descId} className="ds-dialog__description" data-part="description">
              {description}
            </p>
          )}
        </div>
        {showClose && (
          <span className="ds-dialog__close" data-part="close">
            <Button label={closeLabel} kind="secondary" size="sm" icon={X} iconOnly disabled={busy} onClick={() => onClose()} />
          </span>
        )}
      </header>
      {children && (
        <div id={bodyId} className="ds-dialog__body" data-part="body">
          {children}
        </div>
      )}
      <footer className="ds-dialog__footer" data-part="footer">
        <Button label={cancelLabel} kind="secondary" disabled={busy} onClick={() => onClose()} />
        <Button
          label={primaryLabel}
          kind={tone === "danger" ? "destructive" : "primary"}
          type={onSubmit ? "submit" : "button"}
          loading={busy}
          onClick={onSubmit ? undefined : () => onPrimary?.()}
        />
      </footer>
    </>
  );

  return (
    <AnimatePresence>
      {open && (
        <div key="dialog" className="ds-dialog" data-part="root" data-size={size} data-tone={tone}>
          <motion.div
            className="ds-dialog__scrim"
            data-part="scrim"
            aria-hidden="true"
            initial={animateIn ? { opacity: 0 } : false}
            animate={{ opacity: 1, transition: enter }}
            exit={{ opacity: 0, transition: leave }}
          />
          <motion.div
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            aria-describedby={description ? descId : children ? bodyId : undefined}
            aria-busy={busy || undefined}
            tabIndex={-1}
            className="ds-dialog__panel"
            data-part="panel"
            onKeyDown={handleKeyDown}
            initial={animateIn ? hidden : false}
            animate={{ ...shown, transition: enter }}
            exit={{ ...hidden, transition: leave }}
          >
            {onSubmit ? (
              <form
                className="ds-dialog__frame"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!busy) onSubmit(e);
                }}
              >
                {content}
              </form>
            ) : (
              <div className="ds-dialog__frame">{content}</div>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
