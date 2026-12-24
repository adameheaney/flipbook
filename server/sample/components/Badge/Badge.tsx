import { Calendar, Check, Hourglass, Minus, X } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import "./Badge.css";

export type BadgeTone = "neutral" | "info" | "success" | "warning" | "danger";

export type Props = {
  /** Short status text, such as Paid or Overdue. */
  label: string;
  tone?: BadgeTone;
  emphasis?: "soft" | "strong";
  marker?: "none" | "dot" | "icon";
  size?: "sm" | "md";
  className?: string;
};

const ICONS: Record<BadgeTone, LucideIcon> = {
  neutral: Minus,
  info: Calendar,
  success: Check,
  warning: Hourglass,
  danger: X,
};

export function Badge({
  label,
  tone = "neutral",
  emphasis = "soft",
  marker = "none",
  size = "md",
  className,
}: Props) {
  const Icon = ICONS[tone];
  return (
    <span
      className={["ds-badge", className].filter(Boolean).join(" ")}
      data-part="root"
      data-tone={tone}
      data-emphasis={emphasis}
      data-size={size}
      data-marker={marker}
      title={label}
    >
      {marker === "dot" && <span className="ds-badge__dot" data-part="dot" aria-hidden="true" />}
      {marker === "icon" && (
        <span className="ds-badge__disc" data-part="disc" aria-hidden="true">
          <Icon className="ds-badge__icon" strokeWidth={3} />
        </span>
      )}
      <span className="ds-badge__label" data-part="label">
        {label}
      </span>
    </span>
  );
}
