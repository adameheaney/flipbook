import { useCallback, useEffect, useId, useRef, useState } from "react";
import type { KeyboardEvent, PointerEvent } from "react";
import { animate, motion, useMotionValue, useReducedMotion, useTransform } from "motion/react";
import type { AnimationPlaybackControls } from "motion/react";
import { motionTokens } from "@tokens";
import "./Slider.css";

export type Props = {
  /** Names the quantity, shown above the track. */
  label: string;
  /** Controlled value. */
  value?: number;
  /** Starting value when uncontrolled. */
  defaultValue?: number;
  /** Fires whenever the stepped value changes, including mid-drag. */
  onValueChange?: (value: number) => void;
  /** Fires once when a drag or key press settles on a value. */
  onValueCommit?: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  /** Written right after the number, such as "%" or " GB". */
  suffix?: string;
  /** Shows the minimum and maximum under the track. */
  showRange?: boolean;
  size?: "sm" | "md";
  disabled?: boolean;
  name?: string;
  id?: string;
};

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

export function Slider({
  label,
  value,
  defaultValue,
  onValueChange,
  onValueCommit,
  min = 0,
  max = 100,
  step = 1,
  suffix = "",
  showRange = false,
  size = "md",
  disabled = false,
  name,
  id,
}: Props) {
  const autoId = useId();
  const thumbId = id ?? `${autoId}-thumb`;
  const labelId = `${autoId}-label`;
  const reduceMotion = useReducedMotion();

  const [inner, setInner] = useState(() => clamp(defaultValue ?? min, min, max));
  const current = clamp(value ?? inner, min, max);
  const currentRef = useRef(current);
  currentRef.current = current;

  const span = max - min || 1;
  const decimals = (String(step).split(".")[1] ?? "").length;
  const toFraction = useCallback((v: number) => (v - min) / span, [min, span]);

  // The pill moves continuously; the value is the whole step it has passed,
  // the digits before the decimal, so what you read is what is saved.
  const floorToStep = useCallback(
    (raw: number) => {
      const stepped = Math.floor((raw - min) / step + 1e-9) * step + min;
      return clamp(Number(stepped.toFixed(decimals)), min, max);
    },
    [min, max, step, decimals],
  );
  const roundToStep = useCallback(
    (raw: number) => {
      const stepped = Math.round((raw - min) / step) * step + min;
      return clamp(Number(stepped.toFixed(decimals)), min, max);
    },
    [min, max, step, decimals],
  );

  const format = (v: number) =>
    `${v.toLocaleString("en-US", {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    })}${suffix}`;

  // One motion value (0 to 1) carries the position. The pill's start and its
  // own shift both read from it, so the pill stays inside the track at both ends.
  const position = useMotionValue(toFraction(current));
  const thumbLeft = useTransform(position, (p) => `${clamp(p, 0, 1) * 100}%`);
  const thumbShift = useTransform(position, (p) => `${clamp(p, 0, 1) * -100}%`);
  const fillClip = useTransform(
    position,
    (p) => `inset(0 ${(1 - clamp(p, 0, 1)) * 100}% 0 0 round var(--radius-full))`,
  );

  const controls = useRef<AnimationPlaybackControls | null>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const thumbRef = useRef<HTMLDivElement>(null);
  const draggingRef = useRef(false);
  const grabOffset = useRef(0);
  const [dragging, setDragging] = useState(false);

  // A firm ease with no overshoot: the pill lands and stops.
  const glideTo = useCallback(
    (fraction: number) => {
      controls.current?.stop();
      if (reduceMotion) {
        position.set(fraction);
        return;
      }
      controls.current = animate(position, fraction, {
        duration: motionTokens.duration.hover,
        ease: motionTokens.easing.hover,
      });
    },
    [position, reduceMotion],
  );

  const setValue = (next: number) => {
    if (next === currentRef.current) return;
    currentRef.current = next;
    if (value === undefined) setInner(next);
    onValueChange?.(next);
  };

  // Changes that do not come from the pointer (keys, a parent) ease into place.
  useEffect(() => {
    if (!draggingRef.current) glideTo(toFraction(current));
  }, [current, glideTo, toFraction]);

  // Maps a pointer to a position so the pill's center sits under it.
  const fractionAt = (clientX: number) => {
    const rect = trackRef.current?.getBoundingClientRect();
    const pill = thumbRef.current?.offsetWidth ?? 0;
    if (!rect) return 0;
    const travel = rect.width - pill;
    if (travel <= 0) return 0;
    return clamp((clientX - rect.left - pill / 2) / travel, 0, 1);
  };

  const pillCenter = () => {
    const rect = thumbRef.current?.getBoundingClientRect();
    return rect ? rect.left + rect.width / 2 : 0;
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (disabled || event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    thumbRef.current?.focus({ preventScroll: true });
    draggingRef.current = true;
    setDragging(true);
    const onPill = thumbRef.current?.contains(event.target as Node) ?? false;
    if (onPill) {
      // Grabbing the pill keeps it where it is under the finger.
      grabOffset.current = event.clientX - pillCenter();
      controls.current?.stop();
    } else {
      grabOffset.current = 0;
      glideTo(fractionAt(event.clientX));
      setValue(floorToStep(min + fractionAt(event.clientX) * span));
    }
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    const fraction = fractionAt(event.clientX - grabOffset.current);
    controls.current?.stop();
    position.set(fraction);
    setValue(floorToStep(min + fraction * span));
  };

  const endDrag = (event: PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    draggingRef.current = false;
    setDragging(false);
    const settled = currentRef.current;
    glideTo(toFraction(settled));
    onValueCommit?.(settled);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (disabled) return;
    const big = Math.max(step, step * 10);
    const by: Record<string, number | "min" | "max"> = {
      ArrowRight: event.shiftKey ? big : step,
      ArrowUp: event.shiftKey ? big : step,
      ArrowLeft: event.shiftKey ? -big : -step,
      ArrowDown: event.shiftKey ? -big : -step,
      PageUp: big,
      PageDown: -big,
      Home: "min",
      End: "max",
    };
    const move = by[event.key];
    if (move === undefined) return;
    event.preventDefault();
    const next =
      move === "min" ? min : move === "max" ? max : roundToStep(currentRef.current + move);
    setValue(next);
    onValueCommit?.(next);
  };

  return (
    <div
      className="ds-slider"
      data-size={size}
      data-dragging={dragging || undefined}
      data-disabled={disabled || undefined}
    >
      <div className="ds-slider__header" data-part="header">
        <span className="ds-slider__label" id={labelId}>
          {label}
        </span>
      </div>

      <div
        className="ds-slider__control"
        data-part="control"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
      >
        <div className="ds-slider__track" ref={trackRef} data-part="track">
          <span className="ds-slider__rail" aria-hidden="true" />
          <motion.span
            className="ds-slider__fill"
            aria-hidden="true"
            style={{ clipPath: fillClip }}
          />
          <div className="ds-slider__mover">
            <motion.div
              ref={thumbRef}
              id={thumbId}
              className="ds-slider__thumb"
              data-part="thumb"
              role="slider"
              tabIndex={disabled ? -1 : 0}
              aria-labelledby={labelId}
              aria-valuemin={min}
              aria-valuemax={max}
              aria-valuenow={current}
              aria-valuetext={format(current)}
              aria-orientation="horizontal"
              aria-disabled={disabled || undefined}
              onKeyDown={onKeyDown}
              style={{ left: thumbLeft, x: thumbShift, y: "-50%" }}
            >
              <span className="ds-slider__value">{format(current)}</span>
            </motion.div>
          </div>
        </div>
      </div>

      {showRange && (
        <div className="ds-slider__range" data-part="range" aria-hidden="true">
          <span>{format(min)}</span>
          <span>{format(max)}</span>
        </div>
      )}

      {name && <input type="hidden" name={name} value={current} />}
    </div>
  );
}
