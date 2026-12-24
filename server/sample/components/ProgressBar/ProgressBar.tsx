import { useId, type CSSProperties } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { AlertTriangle, Check, Pause } from "lucide-react";
import { motionTokens } from "@tokens";
import "./ProgressBar.css";

export type ProgressStatus = "running" | "paused" | "complete" | "failed";

export type ProgressBarProps = {
  /** The task as it runs, such as "Importing orders". */
  label: string;
  value?: number;
  min?: number;
  max?: number;
  /** Running, but the amount of work is not known. */
  indeterminate?: boolean;
  status?: ProgressStatus;
  /** Show the percent, or the count such as "1,240 of 2,400 orders". */
  display?: "percent" | "count";
  /** What is counted, such as "orders". Used with display="count". */
  unit?: string;
  /** What is left, or what went wrong. */
  detail?: string;
  size?: "sm" | "md";
};

const nf = new Intl.NumberFormat("en-US");
const WORDS = { running: "In progress", paused: "Paused", complete: "Done", failed: "Failed" } as const;
const ICONS = { paused: Pause, complete: Check, failed: AlertTriangle } as const;

export function ProgressBar({
  label,
  value = 0,
  min = 0,
  max = 100,
  indeterminate = false,
  status = "running",
  display = "percent",
  unit = "",
  detail,
  size = "md",
}: ProgressBarProps) {
  const labelId = useId();
  const detailId = useId();
  const reduce = useReducedMotion();

  const span = max > min ? max - min : 1;
  const current = status === "complete" ? max : Math.min(max, Math.max(min, value));
  const pct = Math.round(((current - min) / span) * 100);
  const unknown = indeterminate && status !== "complete" && status !== "failed";
  const fillPct = indeterminate && !unknown ? 100 : pct;
  const total = `${nf.format(max)}${unit ? ` ${unit}` : ""}`;
  const amount = display === "count" ? `${nf.format(current)} of ${total}` : `${pct}%`;
  const valueText = indeterminate
    ? WORDS[status]
    : status === "running"
      ? amount
      : `${amount}, ${WORDS[status].toLowerCase()}`;
  const Icon = status === "running" ? null : ICONS[status];

  return (
    <div
      className="ds-progress-bar"
      data-size={size}
      data-status={status}
      data-indeterminate={unknown || undefined}
      style={{ "--_pct": fillPct } as CSSProperties}
    >
      <div className="ds-progress-bar__top" data-part="header">
        <div className="ds-progress-bar__heading">
          <span className="ds-progress-bar__label" id={labelId} data-part="label">
            {label}
          </span>
          <span className="ds-progress-bar__status" data-part="status" aria-live="polite">
            <AnimatePresence initial={false} mode="wait">
              {Icon && (
                <motion.span
                  key={status}
                  className="ds-progress-bar__status-inner"
                  initial={{ opacity: 0, scale: reduce ? 1 : 0.85 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: motionTokens.duration.enter, ease: motionTokens.easing.enter }}
                >
                  <Icon className="ds-progress-bar__icon" aria-hidden="true" />
                  {WORDS[status]}
                </motion.span>
              )}
            </AnimatePresence>
          </span>
        </div>
        {!indeterminate && (
          <div className="ds-progress-bar__figure" data-part="figure" data-display={display} aria-hidden="true">
            <span className="ds-progress-bar__number">{display === "count" ? nf.format(current) : pct}</span>
            <span className="ds-progress-bar__suffix">{display === "count" ? `of ${total}` : "%"}</span>
          </div>
        )}
      </div>

      <div
        className="ds-progress-bar__track"
        data-part="track"
        role="progressbar"
        aria-labelledby={labelId}
        aria-describedby={detail ? detailId : undefined}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={indeterminate ? undefined : current}
        aria-valuetext={valueText}
      >
        <div className="ds-progress-bar__fill" data-part="fill" />
      </div>

      {detail && (
        <p className="ds-progress-bar__detail" id={detailId} data-part="detail">
          {detail}
        </p>
      )}
    </div>
  );
}
