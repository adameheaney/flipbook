import { motion, AnimatePresence, useReducedMotion } from "motion/react";
import { Calendar, Check, Hourglass, X, type LucideIcon } from "lucide-react";
import { motionTokens } from "@tokens";
import { Button } from "@ds/Button/Button";
import "./Banner.css";

export type BannerTone = "info" | "success" | "warning" | "critical";

export type Props = {
  /** Says what happened or what needs doing, in one line. */
  title: string;
  /** Optional detail: why it matters and what to do next. */
  body?: string;
  tone?: BannerTone;
  /** Label of the one action the banner offers. Shown only when set. */
  actionLabel?: string;
  onAction?: () => void;
  /** Shows a dismiss button. */
  dismissible?: boolean;
  onDismiss?: () => void;
  /** Whether the banner is on the page. Setting it to false plays the leave animation. */
  open?: boolean;
  /** Plays the enter animation when the banner first mounts. */
  animateIn?: boolean;
};

/* Same icons as Badge, so a tone means the same thing in both. */
const ICONS: Record<BannerTone, LucideIcon> = {
  info: Calendar,
  success: Check,
  warning: Hourglass,
  critical: X,
};

const TONE_WORD: Record<BannerTone, string> = {
  info: "Info",
  success: "Success",
  warning: "Warning",
  critical: "Critical",
};

export function Banner({
  title,
  body,
  tone = "info",
  actionLabel,
  onAction,
  dismissible = false,
  onDismiss,
  open = true,
  animateIn = false,
}: Props) {
  const reduce = useReducedMotion();
  const Icon = ICONS[tone];
  const hidden = reduce ? { opacity: 0 } : { opacity: 0, height: 0 };
  const shown = reduce ? { opacity: 1 } : { opacity: 1, height: "auto" };

  return (
    <AnimatePresence initial={animateIn}>
      {open && (
        <motion.div
          key="banner"
          className="ds-banner"
          data-part="root"
          data-tone={tone}
          initial={hidden}
          animate={shown}
          exit={{
            ...hidden,
            transition: { duration: motionTokens.duration.exit, ease: motionTokens.easing.exit },
          }}
          transition={{ duration: motionTokens.duration.move, ease: motionTokens.easing.move }}
        >
          <div
            className="ds-banner__box"
            data-part="box"
            role={tone === "critical" ? "alert" : "status"}
            data-has-action={actionLabel ? "" : undefined}
            data-dismissible={dismissible ? "" : undefined}
          >
            <span className="ds-banner__disc" data-part="disc" aria-hidden="true">
              <Icon className="ds-banner__icon" strokeWidth={3} />
            </span>
            <div className="ds-banner__content" data-part="content">
              <p className="ds-banner__title" data-part="title">
                <span className="ds-banner__sr">{TONE_WORD[tone]}: </span>
                {title}
              </p>
              {body && (
                <p className="ds-banner__body" data-part="body">
                  {body}
                </p>
              )}
            </div>
            {actionLabel && (
              <div className="ds-banner__action" data-part="action">
                <Button label={actionLabel} kind="plain" size="md" onClick={() => onAction?.()} />
              </div>
            )}
            {dismissible && (
              <div className="ds-banner__dismiss" data-part="dismiss">
                <Button label="Dismiss" kind="plain" size="sm" icon={X} iconOnly onClick={() => onDismiss?.()} />
              </div>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
