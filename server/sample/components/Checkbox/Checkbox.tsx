import { useEffect, useId, useRef } from "react";
import { motion, AnimatePresence, useReducedMotion } from "motion/react";
import { Check, Minus, CircleAlert } from "lucide-react";
import { motionTokens } from "@tokens";
import "./Checkbox.css";

export type Props = {
  /** What is being chosen or agreed to. */
  label: string;
  /** One line that explains the choice. */
  description?: string;
  checked?: boolean;
  /** Some, not all, of the items it controls are chosen. */
  indeterminate?: boolean;
  onCheckedChange?: (checked: boolean) => void;
  disabled?: boolean;
  /** The choice failed validation, for example a required agreement. */
  invalid?: boolean;
  /** Says what is wrong and how to fix it; shown when invalid. */
  errorMessage?: string;
  required?: boolean;
  name?: string;
  value?: string;
  id?: string;
};

export function Checkbox({
  label,
  description,
  checked = false,
  indeterminate = false,
  onCheckedChange,
  disabled = false,
  invalid = false,
  errorMessage,
  required = false,
  name,
  value,
  id,
}: Props) {
  const autoId = useId();
  const inputId = id ?? `ds-checkbox-${autoId}`;
  const descId = `${inputId}-desc`;
  const errId = `${inputId}-err`;
  const ref = useRef<HTMLInputElement>(null);
  const reduce = useReducedMotion();
  const state = indeterminate ? "mixed" : checked ? "checked" : "unchecked";
  const showError = invalid && !!errorMessage;
  const t = { duration: motionTokens.duration.hover, ease: motionTokens.easing.hover };
  const from = { opacity: 0, scale: reduce ? 1 : 0.4 };

  useEffect(() => {
    if (ref.current) ref.current.indeterminate = indeterminate;
  }, [indeterminate]);

  const describedBy = [description ? descId : "", showError ? errId : ""].filter(Boolean).join(" ");

  return (
    <label
      htmlFor={inputId}
      className="ds-checkbox"
      data-part="root"
      data-state={state}
      data-disabled={disabled || undefined}
      data-invalid={invalid || undefined}
    >
      <span className="ds-checkbox__control" data-part="control">
        <input
          ref={ref}
          id={inputId}
          type="checkbox"
          className="ds-checkbox__input"
          checked={checked}
          disabled={disabled}
          required={required}
          name={name}
          value={value}
          aria-invalid={invalid || undefined}
          aria-describedby={describedBy || undefined}
          onChange={(e) => onCheckedChange?.(e.target.checked)}
        />
        <span className="ds-checkbox__box" data-part="box" aria-hidden="true">
          <AnimatePresence initial={false} mode="popLayout">
            {state !== "unchecked" && (
              <motion.span
                key={state}
                className="ds-checkbox__glyph"
                initial={from}
                animate={{ opacity: 1, scale: 1 }}
                exit={from}
                transition={t}
              >
                {state === "mixed" ? (
                  <Minus className="ds-checkbox__icon" strokeWidth={3.5} />
                ) : (
                  <Check className="ds-checkbox__icon" strokeWidth={3.5} />
                )}
              </motion.span>
            )}
          </AnimatePresence>
        </span>
      </span>
      <span className="ds-checkbox__text" data-part="text">
        <span className="ds-checkbox__label" data-part="label">
          {label}
        </span>
        {description && (
          <span id={descId} className="ds-checkbox__description" data-part="description">
            {description}
          </span>
        )}
        <AnimatePresence initial={false}>
          {showError && (
            <motion.span
              key="error"
              id={errId}
              className="ds-checkbox__error"
              data-part="error"
              initial={{ opacity: 0, y: reduce ? 0 : -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: reduce ? 0 : -4 }}
              transition={t}
            >
              <CircleAlert className="ds-checkbox__error-icon" aria-hidden="true" />
              <span>{errorMessage}</span>
            </motion.span>
          )}
        </AnimatePresence>
      </span>
    </label>
  );
}
