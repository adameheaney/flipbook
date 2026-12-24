import { useId, type HTMLAttributes } from "react";
import { motion, AnimatePresence, useReducedMotion } from "motion/react";
import { CircleAlert, type LucideIcon } from "lucide-react";
import { motionTokens } from "@tokens";
import "./TextField.css";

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
  /** Short fixed text before the value, such as a currency sign. */
  prefix?: string;
  /** Short fixed text after the value, such as a unit. */
  suffix?: string;
  /** Leading icon from lucide-react. */
  icon?: LucideIcon;
  size?: "sm" | "md" | "lg";
  disabled?: boolean;
  readOnly?: boolean;
  required?: boolean;
  type?: "text" | "email" | "url" | "tel" | "search" | "password";
  inputMode?: HTMLAttributes<HTMLInputElement>["inputMode"];
  name?: string;
  id?: string;
  autoComplete?: string;
};

export function TextField({
  label,
  value,
  defaultValue,
  onValueChange,
  placeholder,
  help,
  error,
  prefix,
  suffix,
  icon: Icon,
  size = "md",
  disabled = false,
  readOnly = false,
  required = false,
  type = "text",
  inputMode,
  name,
  id,
  autoComplete,
}: Props) {
  const reduce = useReducedMotion();
  const autoId = useId();
  const inputId = id ?? `${autoId}-input`;
  const messageId = `${autoId}-message`;
  const invalid = !!error;
  const message = error || help;
  const leading = Icon ? "icon" : prefix ? "well" : "text";
  const trailing = suffix ? "well" : "text";
  const t = { duration: motionTokens.duration.move, ease: motionTokens.easing.move };
  const valueProps = value !== undefined ? { value } : { defaultValue };

  return (
    <div
      className="ds-text-field"
      data-part="root"
      data-size={size}
      data-invalid={invalid || undefined}
      data-disabled={disabled || undefined}
      data-readonly={readOnly || undefined}
    >
      <label className="ds-text-field__label" htmlFor={inputId} data-part="label">
        {label}
      </label>
      <div className="ds-text-field__control" data-part="control" data-leading={leading} data-trailing={trailing}>
        {Icon && <Icon className="ds-text-field__icon" data-part="icon" aria-hidden="true" />}
        {prefix && (
          <span className="ds-text-field__affix" data-part="prefix" aria-hidden="true">
            {prefix}
          </span>
        )}
        <input
          id={inputId}
          className="ds-text-field__input"
          data-part="input"
          type={type}
          name={name}
          inputMode={inputMode}
          autoComplete={autoComplete}
          placeholder={placeholder}
          disabled={disabled}
          readOnly={readOnly}
          required={required}
          aria-invalid={invalid || undefined}
          aria-describedby={message ? messageId : undefined}
          onChange={(e) => onValueChange?.(e.target.value)}
          {...valueProps}
        />
        {suffix && (
          <span className="ds-text-field__affix" data-part="suffix" aria-hidden="true">
            {suffix}
          </span>
        )}
      </div>
      <div className="ds-text-field__message-slot" aria-live="polite">
        <AnimatePresence mode="wait" initial={false}>
          {message && (
            <motion.p
              key={invalid ? "error" : "help"}
              id={messageId}
              className="ds-text-field__message"
              data-part={invalid ? "error" : "help"}
              data-tone={invalid ? "error" : "help"}
              initial={{ opacity: 0, y: reduce ? 0 : -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: reduce ? 0 : -4 }}
              transition={t}
            >
              {invalid && <CircleAlert className="ds-text-field__message-icon" aria-hidden="true" />}
              <span className="ds-text-field__message-text">{message}</span>
            </motion.p>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
