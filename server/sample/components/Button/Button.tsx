import type { MouseEventHandler } from "react";
import { motion, AnimatePresence, useReducedMotion } from "motion/react";
import { Loader2, type LucideIcon } from "lucide-react";
import { motionTokens } from "@tokens";
import "./Button.css";

export type Props = {
  /** What the action does. Also the accessible name when iconOnly. */
  label: string;
  kind?: "primary" | "secondary" | "plain" | "destructive";
  size?: "sm" | "md" | "lg";
  /** Leading icon from lucide-react. */
  icon?: LucideIcon;
  /** Shows only the icon; the label becomes the accessible name. */
  iconOnly?: boolean;
  disabled?: boolean;
  /** The action is running; keeps its width and ignores clicks. */
  loading?: boolean;
  /** Fills its container, for forms and narrow screens. */
  fullWidth?: boolean;
  type?: "button" | "submit" | "reset";
  onClick?: MouseEventHandler<HTMLButtonElement>;
};

export function Button({
  label,
  kind = "primary",
  size = "md",
  icon: Icon,
  iconOnly = false,
  disabled = false,
  loading = false,
  fullWidth = false,
  type = "button",
  onClick,
}: Props) {
  const reduce = useReducedMotion();
  const t = { duration: motionTokens.duration.hover, ease: motionTokens.easing.hover };
  const from = { opacity: 0, scale: reduce ? 1 : 0.6 };
  const showIconOnly = iconOnly && !!Icon;

  return (
    <button
      type={type}
      className="ds-button"
      data-part="root"
      data-kind={kind}
      data-size={size}
      data-icon-only={showIconOnly || undefined}
      data-has-icon={(Icon && !showIconOnly) || undefined}
      data-full-width={fullWidth || undefined}
      data-loading={loading || undefined}
      aria-busy={loading || undefined}
      aria-disabled={loading || undefined}
      aria-label={showIconOnly ? label : undefined}
      title={showIconOnly ? label : undefined}
      disabled={disabled}
      onClick={(e) => {
        if (loading) return;
        onClick?.(e);
      }}
    >
      <motion.span
        className="ds-button__content"
        data-part="content"
        initial={false}
        animate={{ opacity: loading ? 0 : 1 }}
        transition={t}
      >
        {Icon && <Icon className="ds-button__icon" data-part="icon" aria-hidden="true" />}
        {!showIconOnly && (
          <span className="ds-button__label" data-part="label">
            {label}
          </span>
        )}
      </motion.span>
      <AnimatePresence initial={false}>
        {loading && (
          <motion.span
            key="spinner"
            className="ds-button__spinner"
            data-part="spinner"
            initial={from}
            animate={{ opacity: 1, scale: 1 }}
            exit={from}
            transition={t}
          >
            <Loader2 className="ds-button__icon ds-button__spin" aria-hidden="true" />
          </motion.span>
        )}
      </AnimatePresence>
    </button>
  );
}
