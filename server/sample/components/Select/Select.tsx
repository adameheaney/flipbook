import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { motion, AnimatePresence, useReducedMotion } from "motion/react";
import { ChevronDown, CircleAlert, type LucideIcon } from "lucide-react";
import { Menu, type MenuSection } from "@ds/Menu/Menu";
import { motionTokens } from "@tokens";
import "./Select.css";

export type SelectOption = {
  value: string;
  label: string;
  icon?: LucideIcon;
  description?: string;
  disabled?: boolean;
};

export type Props = {
  /** Names the value. Always visible above the field. */
  label: string;
  /** The fixed list to pick from. */
  options: SelectOption[];
  /** Controlled value; null when nothing is chosen. */
  value?: string | null;
  /** Starting value when uncontrolled. */
  defaultValue?: string | null;
  onValueChange?: (value: string) => void;
  /** Shown in the field until something is chosen. */
  placeholder?: string;
  /** One short line that helps the person choose. */
  help?: string;
  /** Replaces the help with an error and marks the field invalid. */
  error?: string;
  /** Leading icon from lucide-react. */
  icon?: LucideIcon;
  size?: "sm" | "md" | "lg";
  disabled?: boolean;
  readOnly?: boolean;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Shown in the list when there are no options. */
  emptyText?: string;
  /** Form field name; adds a hidden input with the value. */
  name?: string;
  id?: string;
};

export function Select({
  label,
  options,
  value,
  defaultValue = null,
  onValueChange,
  placeholder = "Choose one",
  help,
  error,
  icon,
  size = "md",
  disabled = false,
  readOnly = false,
  open,
  defaultOpen = false,
  onOpenChange,
  emptyText = "Nothing to choose from",
  name,
  id,
}: Props) {
  const reduce = useReducedMotion();
  const autoId = useId();
  const labelId = `${autoId}-label`;
  const triggerId = id ?? `${autoId}-trigger`;
  const messageId = `${autoId}-message`;
  const rootRef = useRef<HTMLDivElement>(null);
  const [innerValue, setInnerValue] = useState<string | null>(defaultValue);
  const [innerOpen, setInnerOpen] = useState(defaultOpen);
  const current = value !== undefined ? value : innerValue;
  const chosen = options.find((o) => o.value === current) ?? null;
  const locked = disabled || readOnly;
  const isOpen = !locked && (open ?? innerOpen);
  const invalid = !!error;
  const message = error || help;
  const t = { duration: motionTokens.duration.move, ease: motionTokens.easing.move };

  const trigger = () => rootRef.current?.querySelector<HTMLButtonElement>(".ds-menu__trigger button") ?? null;

  const setOpen = (next: boolean) => {
    if (next && locked) return;
    if (open === undefined) setInnerOpen(next);
    onOpenChange?.(next);
  };

  const choose = (next: string) => {
    if (value === undefined) setInnerValue(next);
    onValueChange?.(next);
  };

  const sections: MenuSection[] = [
    {
      id: "options",
      items: options.length
        ? options.map((o) => ({ id: o.value, label: o.label, icon: o.icon, description: o.description, disabled: o.disabled }))
        : [{ id: "__empty", label: emptyText, disabled: true }],
    },
  ];

  // The Menu's trigger is the field: give it the field's name, description and validity.
  useEffect(() => {
    const b = trigger();
    if (!b) return;
    b.id = triggerId;
    b.setAttribute("aria-labelledby", `${labelId} ${triggerId}`);
    if (message) b.setAttribute("aria-describedby", messageId);
    else b.removeAttribute("aria-describedby");
    if (invalid) b.setAttribute("aria-invalid", "true");
    else b.removeAttribute("aria-invalid");
  });

  // Keep the chosen option in view when the list opens.
  useEffect(() => {
    if (!isOpen) return;
    const frame = requestAnimationFrame(() => {
      const list = rootRef.current?.querySelector<HTMLElement>(".ds-menu__list");
      const item = list?.querySelector<HTMLElement>('[aria-checked="true"]');
      if (list && item && list.scrollHeight > list.clientHeight) {
        list.scrollTop = item.offsetTop - (list.clientHeight - item.offsetHeight) / 2;
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [isOpen, current]);

  // Type-ahead while closed, as a native select does.
  const onKeyDown = (e: KeyboardEvent<HTMLFieldSetElement>) => {
    if (locked || isOpen) return;
    if (!(e.target as HTMLElement).closest(".ds-menu__trigger")) return;
    if (e.key.length !== 1 || !/\S/.test(e.key) || e.ctrlKey || e.metaKey || e.altKey) return;
    const pool = options.filter((o) => !o.disabled);
    const i = pool.findIndex((o) => o.value === current);
    const order = [...pool.slice(i + 1), ...pool.slice(0, i + 1)];
    const hit = order.find((o) => o.label.toLowerCase().startsWith(e.key.toLowerCase()));
    if (hit) {
      e.preventDefault();
      choose(hit.value);
    }
  };

  return (
    <div
      ref={rootRef}
      className="ds-select"
      data-part="root"
      data-size={size}
      data-invalid={invalid || undefined}
      data-disabled={disabled || undefined}
      data-readonly={readOnly || undefined}
      data-open={isOpen || undefined}
      data-empty={!chosen || undefined}
    >
      <span id={labelId} className="ds-select__label" data-part="label" onClick={() => trigger()?.focus()}>
        {label}
      </span>
      <fieldset className="ds-select__control" data-part="control" disabled={disabled} onKeyDown={onKeyDown}>
        <Menu
          sections={sections}
          triggerLabel={chosen?.label ?? placeholder}
          triggerIcon={icon}
          selection="single"
          value={current ? [current] : []}
          onValueChange={(v) => v[0] && choose(v[0])}
          open={isOpen}
          onOpenChange={setOpen}
          label={label}
        />
        <span className="ds-select__well" data-part="indicator" aria-hidden="true">
          <ChevronDown />
        </span>
      </fieldset>
      {name && <input type="hidden" name={name} value={current ?? ""} />}
      <div className="ds-select__message-slot" aria-live="polite">
        <AnimatePresence mode="wait" initial={false}>
          {message && (
            <motion.p
              key={invalid ? "error" : "help"}
              id={messageId}
              className="ds-select__message"
              data-part={invalid ? "error" : "help"}
              data-tone={invalid ? "error" : "help"}
              initial={{ opacity: 0, y: reduce ? 0 : -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: reduce ? 0 : -4 }}
              transition={t}
            >
              {invalid && <CircleAlert className="ds-select__message-icon" aria-hidden="true" />}
              <span className="ds-select__message-text">{message}</span>
            </motion.p>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
