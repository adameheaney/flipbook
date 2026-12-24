import { useCallback, useId, useLayoutEffect, useRef, useState } from "react";
import { motion, AnimatePresence, useReducedMotion } from "motion/react";
import { CircleAlert } from "lucide-react";
import { motionTokens } from "@tokens";
import "./TextArea.css";

export type Props = {
  /** Names the value. Always visible above the field. */
  label: string;
  /** Controlled value. */
  value?: string;
  /** Starting value when uncontrolled. */
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  placeholder?: string;
  /** One short line that helps the person fill the field in. */
  help?: string;
  /** Replaces the help with an error and marks the field invalid. */
  error?: string;
  /** Fixed row count, or the minimum when autoGrow is on. */
  rows?: number;
  /** Grow with the text from rows up to maxRows, then scroll. */
  autoGrow?: boolean;
  /** Most rows an auto-growing field reaches before it scrolls. */
  maxRows?: number;
  /** Character limit. Shows the counter; typing past it is allowed and flagged. */
  limit?: number;
  size?: "sm" | "md" | "lg";
  disabled?: boolean;
  readOnly?: boolean;
  required?: boolean;
  name?: string;
  id?: string;
};

export function TextArea({
  label,
  value,
  defaultValue,
  onValueChange,
  placeholder,
  help,
  error,
  rows = 3,
  autoGrow = false,
  maxRows = 8,
  limit,
  size = "md",
  disabled = false,
  readOnly = false,
  required = false,
  name,
  id,
}: Props) {
  const reduce = useReducedMotion();
  const autoId = useId();
  const inputId = id ?? `${autoId}-input`;
  const messageId = `${autoId}-message`;
  const counterId = `${autoId}-counter`;
  const ref = useRef<HTMLTextAreaElement>(null);
  const [inner, setInner] = useState(defaultValue ?? "");
  const current = value ?? inner;
  const count = current.length;
  const hasLimit = typeof limit === "number" && limit > 0;
  const over = hasLimit && count > (limit as number);
  const invalid = !!error;
  const message = error || help;
  const t = { duration: motionTokens.duration.move, ease: motionTokens.easing.move };
  const valueProps = value !== undefined ? { value } : { defaultValue };
  const describedBy = [message ? messageId : null, hasLimit ? counterId : null].filter(Boolean).join(" ") || undefined;

  const fit = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    if (!autoGrow) {
      el.style.blockSize = "";
      el.style.overflowY = "";
      return;
    }
    const cs = getComputedStyle(el);
    const lh = parseFloat(cs.lineHeight);
    const pad = parseFloat(cs.paddingBlockStart) + parseFloat(cs.paddingBlockEnd);
    el.style.blockSize = "auto";
    const min = rows * lh + pad;
    const max = maxRows * lh + pad;
    const h = Math.min(Math.max(el.scrollHeight, min), max);
    el.style.blockSize = `${h}px`;
    el.style.overflowY = el.scrollHeight > max + 1 ? "auto" : "hidden";
  }, [autoGrow, rows, maxRows]);

  useLayoutEffect(fit, [fit, current, size]);

  return (
    <div
      className="ds-text-area"
      data-part="root"
      data-size={size}
      data-invalid={invalid || undefined}
      data-over={over || undefined}
      data-disabled={disabled || undefined}
      data-readonly={readOnly || undefined}
    >
      <label className="ds-text-area__label" htmlFor={inputId} data-part="label">
        {label}
      </label>
      <div className="ds-text-area__control" data-part="control" onClick={() => ref.current?.focus()}>
        <textarea
          ref={ref}
          id={inputId}
          className="ds-text-area__input"
          data-part="input"
          rows={rows}
          name={name}
          placeholder={placeholder}
          disabled={disabled}
          readOnly={readOnly}
          required={required}
          aria-invalid={invalid || over || undefined}
          aria-describedby={describedBy}
          onChange={(e) => {
            if (value === undefined) setInner(e.target.value);
            onValueChange?.(e.target.value);
          }}
          {...valueProps}
        />
        {hasLimit && (
          <div className="ds-text-area__footer" data-part="footer">
            <span id={counterId} className="ds-text-area__counter" data-part="counter">
              {count} / {limit}
              <span className="ds-text-area__sr"> characters{over ? `, ${count - (limit as number)} over the limit` : ""}</span>
            </span>
          </div>
        )}
      </div>
      <div className="ds-text-area__message-slot" aria-live="polite">
        <AnimatePresence mode="wait" initial={false}>
          {message && (
            <motion.p
              key={invalid ? "error" : "help"}
              id={messageId}
              className="ds-text-area__message"
              data-part={invalid ? "error" : "help"}
              data-tone={invalid ? "error" : "help"}
              initial={{ opacity: 0, y: reduce ? 0 : -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: reduce ? 0 : -4 }}
              transition={t}
            >
              {invalid && <CircleAlert className="ds-text-area__message-icon" aria-hidden="true" />}
              <span className="ds-text-area__message-text">{message}</span>
            </motion.p>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
