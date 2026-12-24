import { Fragment, useCallback, useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { motion, AnimatePresence, useReducedMotion } from "motion/react";
import { Check, type LucideIcon } from "lucide-react";
import { Button } from "@ds/Button/Button";
import { motionTokens } from "@tokens";
import "./Menu.css";

export type MenuItem = {
  id: string;
  label: string;
  icon?: LucideIcon;
  /** Keys separated by spaces, e.g. "⌘ E" */
  shortcut?: string;
  description?: string;
  disabled?: boolean;
  destructive?: boolean;
};

export type MenuSection = { id: string; label?: string; items: MenuItem[] };

export type Props = {
  sections: MenuSection[];
  triggerLabel: string;
  triggerIcon?: LucideIcon;
  iconOnlyTrigger?: boolean;
  selection?: "none" | "single" | "multiple";
  value?: string[];
  defaultValue?: string[];
  onValueChange?: (value: string[]) => void;
  onAction?: (id: string) => void;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  align?: "start" | "end";
  label?: string;
};

type Edge = "first" | "last";

export function Menu({
  sections,
  triggerLabel,
  triggerIcon,
  iconOnlyTrigger = false,
  selection = "none",
  value,
  defaultValue = [],
  onValueChange,
  onAction,
  open,
  defaultOpen = false,
  onOpenChange,
  align = "start",
  label,
}: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const pendingFocus = useRef<Edge | null>(null);
  const menuId = useId();
  const reduce = useReducedMotion();
  const [innerOpen, setInnerOpen] = useState(defaultOpen);
  const [innerValue, setInnerValue] = useState<string[]>(defaultValue);
  const isOpen = open ?? innerOpen;
  const selected = value ?? innerValue;

  const trigger = () => rootRef.current?.querySelector<HTMLButtonElement>('[data-part="trigger"] button') ?? null;
  const enabled = () =>
    Array.from(panelRef.current?.querySelectorAll<HTMLElement>('[data-menu-item]:not([aria-disabled="true"])') ?? []);
  const focusInitial = (edge: Edge) => {
    const items = enabled();
    const checked = items.find((el) => el.getAttribute("aria-checked") === "true");
    (edge === "last" ? items[items.length - 1] : checked ?? items[0])?.focus();
  };

  const setOpen = useCallback(
    (next: boolean, focus: Edge | null = null, restore = false) => {
      if (next && isOpen && focus) {
        focusInitial(focus);
        return;
      }
      pendingFocus.current = next ? focus : null;
      if (open === undefined) setInnerOpen(next);
      onOpenChange?.(next);
      if (!next && restore) trigger()?.focus();
    },
    [isOpen, open, onOpenChange],
  );

  useEffect(() => {
    if (isOpen && pendingFocus.current) {
      focusInitial(pendingFocus.current);
      pendingFocus.current = null;
    }
  }, [isOpen]);

  useEffect(() => {
    const b = trigger();
    if (!b) return;
    b.setAttribute("aria-haspopup", "menu");
    b.setAttribute("aria-expanded", String(isOpen));
    if (isOpen) b.setAttribute("aria-controls", menuId);
    else b.removeAttribute("aria-controls");
  });

  useEffect(() => {
    if (!isOpen) return;
    const onDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [isOpen, setOpen]);

  const activate = (item: MenuItem) => {
    if (item.disabled) return;
    if (selection === "multiple") {
      const next = selected.includes(item.id) ? selected.filter((v) => v !== item.id) : [...selected, item.id];
      if (value === undefined) setInnerValue(next);
      onValueChange?.(next);
      return;
    }
    if (selection === "single") {
      if (value === undefined) setInnerValue([item.id]);
      onValueChange?.([item.id]);
    } else {
      onAction?.(item.id);
    }
    setOpen(false, null, true);
  };

  const onTriggerKeyDown = (e: KeyboardEvent<HTMLSpanElement>) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setOpen(true, e.key === "ArrowDown" ? "first" : "last");
    }
  };

  const onMenuKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const items = enabled();
    const i = items.indexOf(document.activeElement as HTMLElement);
    const move = (n: number) => {
      e.preventDefault();
      items[(n + items.length) % items.length]?.focus();
    };
    switch (e.key) {
      case "ArrowDown": return move(i + 1);
      case "ArrowUp": return move(i < 0 ? items.length - 1 : i - 1);
      case "Home": return move(0);
      case "End": return move(items.length - 1);
      case "Escape": e.preventDefault(); return setOpen(false, null, true);
      case "Tab": return setOpen(false);
    }
    if (e.key.length === 1 && /\S/.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const k = e.key.toLowerCase();
      const order = [...items.slice(i + 1), ...items.slice(0, i + 1)];
      const hit = order.find((el) => (el.dataset.label ?? "").toLowerCase().startsWith(k));
      if (hit) {
        e.preventDefault();
        hit.focus();
      }
    }
  };

  const role = selection === "single" ? "menuitemradio" : selection === "multiple" ? "menuitemcheckbox" : "menuitem";

  const renderItem = (item: MenuItem) => {
    const Icon = item.icon;
    const checked = selected.includes(item.id);
    const base = `${menuId}-${item.id}`;
    return (
      <button
        key={item.id}
        type="button"
        role={role}
        tabIndex={-1}
        className="ds-menu__item"
        data-part="item"
        data-menu-item=""
        data-label={item.label}
        data-destructive={item.destructive || undefined}
        aria-disabled={item.disabled || undefined}
        aria-checked={selection === "none" ? undefined : checked}
        aria-labelledby={`${base}-l`}
        aria-describedby={item.description ? `${base}-d` : undefined}
        onClick={() => activate(item)}
        onPointerMove={(e) => {
          if (!item.disabled && document.activeElement !== e.currentTarget) e.currentTarget.focus({ preventScroll: true });
        }}
      >
        {Icon && (
          <span className="ds-menu__icon" data-part="item-icon">
            <Icon aria-hidden="true" />
          </span>
        )}
        <span className="ds-menu__text" data-part="item-text">
          <span id={`${base}-l`} className="ds-menu__label">{item.label}</span>
          {item.description && (
            <span id={`${base}-d`} className="ds-menu__description" data-part="item-description">
              {item.description}
            </span>
          )}
        </span>
        {item.shortcut && (
          <span className="ds-menu__shortcut" data-part="item-shortcut" aria-hidden="true">
            {item.shortcut.split(" ").join("")}
          </span>
        )}
        {selection !== "none" && (
          <span className="ds-menu__mark" data-part="item-mark" data-kind={selection} data-checked={checked || undefined} aria-hidden="true">
            {checked && <Check />}
          </span>
        )}
      </button>
    );
  };

  return (
    <div ref={rootRef} className="ds-menu" data-part="root" data-open={isOpen || undefined}>
      <span className="ds-menu__trigger" data-part="trigger" onKeyDown={onTriggerKeyDown}>
        <Button
          label={triggerLabel}
          kind="secondary"
          icon={triggerIcon}
          iconOnly={iconOnlyTrigger}
          onClick={() => setOpen(!isOpen, isOpen ? null : "first")}
        />
      </span>
      <AnimatePresence initial={false}>
        {isOpen && (
          <motion.div
            key="panel"
            ref={panelRef}
            id={menuId}
            role="menu"
            aria-label={label ?? triggerLabel}
            aria-orientation="vertical"
            className="ds-menu__panel"
            data-part="panel"
            data-align={align}
            onKeyDown={onMenuKeyDown}
            initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: -4 }}
            animate={{ opacity: 1, scale: 1, y: 0, transition: { duration: motionTokens.duration.enter, ease: motionTokens.easing.enter } }}
            exit={{ opacity: 0, ...(reduce ? {} : { scale: 0.98 }), transition: { duration: motionTokens.duration.exit, ease: motionTokens.easing.exit } }}
          >
            <div className="ds-menu__list" data-part="list">
              {sections.map((s, si) => (
                <Fragment key={s.id}>
                  {si > 0 && <div role="separator" className="ds-menu__divider" data-part="divider" />}
                  <div
                    role="group"
                    className="ds-menu__group"
                    data-part="group"
                    aria-labelledby={s.label ? `${menuId}-${s.id}-g` : undefined}
                  >
                    {s.label && (
                      <div id={`${menuId}-${s.id}-g`} role="presentation" className="ds-menu__group-label" data-part="group-label">
                        {s.label}
                      </div>
                    )}
                    {s.items.map(renderItem)}
                  </div>
                </Fragment>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
