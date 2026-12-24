import { useId } from "react";
import { motion, AnimatePresence, useReducedMotion } from "motion/react";
import { Check, Loader2 } from "lucide-react";
import { motionTokens } from "@tokens";
import "./Toggle.css";

export type Props = {
  /** Names the setting. Always required, even when hidden. */
  label: string;
  /** One line that explains what turning it on does. */
  description?: string;
  checked?: boolean;
  onCheckedChange?: (checked: boolean) => void;
  size?: "sm" | "md";
  disabled?: boolean;
  /** The change is being saved; input is ignored until it settles. */
  loading?: boolean;
  /** Says the current value beside the switch, for settings pages people read back. */
  showState?: boolean;
  /** Word shown beside the switch when on (with showState). */
  onText?: string;
  /** Word shown beside the switch when off (with showState). */
  offText?: string;
  /** Keeps the label for assistive tech but hides it, for table rows that already name the setting. */
  hideLabel?: boolean;
  id?: string;
};

export function Toggle({
  label,
  description,
  checked = false,
  onCheckedChange,
  size = "md",
  disabled = false,
  loading = false,
  showState = false,
  onText = "On",
  offText = "Off",
  hideLabel = false,
  id,
}: Props) {
  const autoId = useId();
  const controlId = id ?? `ds-toggle-${autoId}`;
  const descId = `${controlId}-desc`;
  const reduce = useReducedMotion();
  const fade = { duration: motionTokens.duration.hover, ease: motionTokens.easing.hover };
  const from = { opacity: 0, scale: reduce ? 1 : 0.5 };
  const active = loading ? "saving" : checked ? "on" : "off";
  const words = [
    { key: "off", text: offText },
    { key: "on", text: onText },
    { key: "saving", text: "Saving" },
  ];

  return (
    <div
      className="ds-toggle"
      data-part="root"
      data-size={size}
      data-disabled={disabled || undefined}
      data-hide-label={hideLabel || undefined}
    >
      <span className="ds-toggle__text" data-part="text">
        <label htmlFor={controlId} className="ds-toggle__label" data-part="label">
          {label}
        </label>
        {description && (
          <span id={descId} className="ds-toggle__description" data-part="description">
            {description}
          </span>
        )}
      </span>
      <button
        id={controlId}
        type="button"
        role="switch"
        className="ds-toggle__control"
        data-part="control"
        data-state={checked ? "on" : "off"}
        data-loading={loading || undefined}
        data-show-state={showState || undefined}
        aria-checked={checked}
        aria-busy={loading || undefined}
        aria-describedby={description ? descId : undefined}
        aria-disabled={loading || undefined}
        disabled={disabled}
        onClick={() => {
          if (loading) return;
          onCheckedChange?.(!checked);
        }}
      >
        {showState && (
          <span className="ds-toggle__state" data-part="state" aria-hidden="true">
            {words.map((w) => (
              <span
                key={w.key}
                className="ds-toggle__word"
                data-word={w.key}
                data-active={w.key === active || undefined}
              >
                {w.text}
              </span>
            ))}
          </span>
        )}
        <span className="ds-toggle__track" data-part="track">
          <span className="ds-toggle__thumb" data-part="thumb">
            <Check className="ds-toggle__icon ds-toggle__check" strokeWidth={3} aria-hidden="true" />
            <AnimatePresence initial={false}>
              {loading && (
                <motion.span
                  key="loading"
                  className="ds-toggle__glyph"
                  initial={from}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={from}
                  transition={fade}
                >
                  <Loader2 className="ds-toggle__icon ds-toggle__spinner" aria-hidden="true" />
                </motion.span>
              )}
            </AnimatePresence>
          </span>
        </span>
      </button>
    </div>
  );
}
