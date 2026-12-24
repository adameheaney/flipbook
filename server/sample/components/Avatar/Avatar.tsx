import { useEffect, useState } from "react";
import { motion, AnimatePresence, useReducedMotion } from "motion/react";
import { User, Building2 } from "lucide-react";
import { motionTokens } from "@tokens";
import "./Avatar.css";

export type AvatarStatus = "none" | "online" | "away" | "busy" | "offline";
export type AvatarImageStatus = "loading" | "loaded" | "error";

export type Props = {
  /** Full name of the person or organization. Gives the initials, the color and the accessible name. */
  name?: string;
  /** Picture URL. When missing or failing, the avatar falls back to initials, then to an icon. */
  src?: string | null;
  kind?: "person" | "organization";
  size?: "xs" | "sm" | "md" | "lg";
  /** Presence, for people only. */
  status?: AvatarStatus;
  /** Overrides the tracked image status, for previews and server rendering. */
  imageStatus?: AvatarImageStatus;
  className?: string;
};

const TONES = ["info", "success", "warning", "danger", "neutral"] as const;
const STATUS_WORDS: Record<Exclude<AvatarStatus, "none">, string> = {
  online: "online",
  away: "away",
  busy: "busy",
  offline: "offline",
};

function initialsOf(name: string) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "";
  const first = Array.from(words[0])[0] ?? "";
  const last = words.length > 1 ? Array.from(words[words.length - 1])[0] ?? "" : "";
  return (first + last).toUpperCase();
}

function toneOf(name: string) {
  let hash = 0;
  for (const ch of name.trim().toLowerCase()) hash = (hash * 31 + ch.codePointAt(0)!) >>> 0;
  return TONES[hash % TONES.length];
}

export function Avatar({
  name = "",
  src,
  kind = "person",
  size = "md",
  status = "none",
  imageStatus,
  className,
}: Props) {
  const reduce = useReducedMotion();
  const [tracked, setTracked] = useState<AvatarImageStatus>(src ? "loading" : "error");

  useEffect(() => {
    setTracked(src ? "loading" : "error");
  }, [src]);

  const image: AvatarImageStatus | "none" = !src ? "none" : imageStatus ?? tracked;
  const initials = initialsOf(name);
  const shownStatus = kind === "person" && status !== "none" ? status : null;
  const Icon = kind === "organization" ? Building2 : User;
  const who = name.trim() || (kind === "organization" ? "Unknown organization" : "Unknown person");
  const label = shownStatus ? `${who}, ${STATUS_WORDS[shownStatus]}` : who;

  return (
    <span
      className={["ds-avatar", className].filter(Boolean).join(" ")}
      role="img"
      aria-label={label}
      data-kind={kind}
      data-size={size}
      data-tone={toneOf(name)}
      data-image={image}
      data-has-status={shownStatus ? "" : undefined}
    >
      <span className="ds-avatar__face" data-part="face">
        {image !== "loaded" && image !== "loading" &&
          (initials ? (
            <span className="ds-avatar__initials" data-part="initials" aria-hidden="true">
              {initials}
            </span>
          ) : (
            <Icon className="ds-avatar__icon" data-part="icon" aria-hidden="true" />
          ))}
        {src && image !== "error" && (
          <img
            className="ds-avatar__image"
            data-part="image"
            src={src}
            alt=""
            draggable={false}
            ref={(el) => {
              if (el && el.complete && el.naturalWidth > 0 && !imageStatus) setTracked("loaded");
            }}
            onLoad={() => setTracked("loaded")}
            onError={() => setTracked("error")}
          />
        )}
      </span>
      <AnimatePresence initial={false}>
        {shownStatus && (
          <motion.span
            key="status"
            className="ds-avatar__status"
            data-part="status"
            data-status={shownStatus}
            aria-hidden="true"
            initial={reduce ? { opacity: 0 } : { scale: 0, opacity: 0 }}
            animate={reduce ? { opacity: 1 } : { scale: 1, opacity: 1 }}
            exit={reduce ? { opacity: 0 } : { scale: 0, opacity: 0 }}
            transition={{ duration: motionTokens.duration.hover, ease: motionTokens.easing.hover }}
          />
        )}
      </AnimatePresence>
    </span>
  );
}
