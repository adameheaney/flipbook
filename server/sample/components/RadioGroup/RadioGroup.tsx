import { useId } from "react";
import { motion, AnimatePresence, useReducedMotion } from "motion/react";
import { AlertCircle } from "lucide-react";
import { motionTokens } from "@tokens";
import "./RadioGroup.css";

export type RadioOption = {
  value: string;
  label: string;
  /** One line that says what picking this option means. */
  description?: string;
  disabled?: boolean;
};

export type Props = {
  /** Names the choice, as a question or a noun. */
  legend: string;
  options: RadioOption[];
  /** The chosen value; null when nothing is chosen yet. */
  value?: string | null;
  onValueChange?: (value: string) => void;
  name?: string;
  size?: "sm" | "md";
  /** Disables the whole group. */
  disabled?: boolean;
  /** Group error shown under the options after validation. */
  error?: string;
};

export function RadioGroup({
  legend,
  options,
  value = null,
  onValueChange,
  name,
  size = "md",
  disabled = false,
  error,
}: Props) {
  const autoId = useId();
  const groupName = name ?? `ds-radio-group-${autoId}`;
  const errorId = `${groupName}-error`;
  const reduce = useReducedMotion();
  const t = { duration: motionTokens.duration.move, ease: motionTokens.easing.move };

  return (
    <fieldset
      className="ds-radio-group"
      data-part="root"
      data-size={size}
      data-invalid={error ? true : undefined}
      disabled={disabled}
    >
      <legend className="ds-radio-group__legend" data-part="legend">
        {legend}
      </legend>
      <div className="ds-radio-group__options" data-part="options">
        {options.map((opt) => {
          const id = `${groupName}-${opt.value}`;
          const descId = `${id}-desc`;
          const checked = value === opt.value;
          const describedBy = [opt.description ? descId : null, error ? errorId : null]
            .filter(Boolean)
            .join(" ");
          return (
            <label
              key={opt.value}
              htmlFor={id}
              className="ds-radio-group__option"
              data-part="option"
              data-checked={checked || undefined}
              data-disabled={opt.disabled || disabled || undefined}
            >
              <input
                id={id}
                type="radio"
                className="ds-radio-group__input"
                name={groupName}
                value={opt.value}
                checked={checked}
                disabled={opt.disabled}
                aria-invalid={error ? true : undefined}
                aria-describedby={describedBy || undefined}
                onChange={() => onValueChange?.(opt.value)}
              />
              <span className="ds-radio-group__mark" data-part="mark" aria-hidden="true">
                <span className="ds-radio-group__dot" />
              </span>
              <span className="ds-radio-group__text" data-part="text">
                <span className="ds-radio-group__label" data-part="label">
                  {opt.label}
                </span>
                {opt.description && (
                  <span id={descId} className="ds-radio-group__description" data-part="description">
                    {opt.description}
                  </span>
                )}
              </span>
            </label>
          );
        })}
      </div>
      <AnimatePresence initial={false}>
        {error && (
          <motion.p
            key="error"
            id={errorId}
            className="ds-radio-group__error"
            data-part="error"
            initial={{ opacity: 0, y: reduce ? 0 : -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: reduce ? 0 : -4 }}
            transition={t}
          >
            <AlertCircle className="ds-radio-group__error-icon" aria-hidden="true" />
            <span>{error}</span>
          </motion.p>
        )}
      </AnimatePresence>
    </fieldset>
  );
}
