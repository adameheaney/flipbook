import { useEffect, useId, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { ChevronDown, SearchX } from "lucide-react";
import { Menu, type MenuSection } from "@ds/Menu/Menu";
import "./Combobox.css";

export type ComboboxOption = { value: string; label: string };

export type Props = {
  /** Names the field, as a noun. */
  label: string;
  options: ComboboxOption[];
  value?: string | null;
  defaultValue?: string | null;
  onValueChange?: (value: string | null) => void;
  /** Says what to type. */
  placeholder?: string;
  help?: string;
  error?: string;
  disabled?: boolean;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Text already typed when the field first shows. */
  defaultQuery?: string;
  /** Shown before the typed text when nothing matches. */
  emptyMessage?: string;
};

const EMPTY = "__ds-combobox-empty";
type Edge = "first" | "last";

export function Combobox({
  label,
  options,
  value,
  defaultValue = null,
  onValueChange,
  placeholder = "Search",
  help,
  error,
  disabled = false,
  open,
  defaultOpen = false,
  onOpenChange,
  defaultQuery,
  emptyMessage = "Nothing matches",
}: Props) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const inputId = `ds-combobox-${uid}`;
  const noteId = `${inputId}-note`;
  // One anchor name per instance, so each list hangs from its own field and never from another's.
  const anchorStyle = { "--_anchor": `--ds-combobox-anchor-${uid}` } as CSSProperties;

  const [innerValue, setInnerValue] = useState<string | null>(defaultValue);
  const current = value !== undefined ? value : innerValue;
  const selected = options.find((o) => o.value === current) ?? null;

  const [query, setQuery] = useState(defaultQuery ?? selected?.label ?? "");
  const [typing, setTyping] = useState(defaultQuery !== undefined);
  const [innerOpen, setInnerOpen] = useState(defaultOpen);
  const isOpen = !disabled && (open ?? innerOpen);

  const needle = typing ? query.trim().toLowerCase() : "";
  const matches = useMemo(
    () => (needle ? options.filter((o) => o.label.toLowerCase().includes(needle)) : options),
    [options, needle]
  );

  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const wellRef = useRef<HTMLSpanElement>(null);
  const pressedField = useRef(false);
  const fromWell = useRef(false);
  const pendingRow = useRef<Edge | null>(null);
  const wasOpen = useRef(isOpen);

  const wellButton = () => wellRef.current?.querySelector<HTMLButtonElement>("button") ?? null;
  const rows = () =>
    Array.from(
      rootRef.current?.querySelectorAll<HTMLElement>('[data-menu-item]:not([aria-disabled="true"])') ?? []
    );

  useEffect(() => {
    if (!typing) setQuery(selected?.label ?? "");
  }, [selected?.label, typing]);

  // Menu's trigger is the chevron well: one Tab stop for the whole field, and the field's disabled state.
  useEffect(() => {
    const b = wellButton();
    if (b) {
      b.tabIndex = -1;
      b.disabled = disabled;
    }
    const input = inputRef.current;
    const menuId = rootRef.current?.querySelector('[role="menu"]')?.id;
    if (!input) return;
    if (isOpen && menuId) input.setAttribute("aria-controls", menuId);
    else input.removeAttribute("aria-controls");
  });

  // Focus stays with the field: into a row only when asked with an arrow key, back to the input after a pick.
  useEffect(() => {
    const input = inputRef.current;
    if (isOpen) {
      if (pendingRow.current) {
        const list = rows();
        (pendingRow.current === "last" ? list[list.length - 1] : list[0])?.focus();
        pendingRow.current = null;
      } else if (fromWell.current) {
        input?.focus({ preventScroll: true });
      }
      fromWell.current = false;
    } else if (wasOpen.current && document.activeElement === wellButton()) {
      input?.focus({ preventScroll: true });
    }
    wasOpen.current = isOpen;
  }, [isOpen]);

  const setOpen = (next: boolean) => {
    if (open === undefined) setInnerOpen(next);
    onOpenChange?.(next);
  };

  const openList = () => {
    if (disabled || isOpen) return;
    setOpen(true);
  };

  const dismiss = () => {
    setTyping(false);
    setQuery(selected?.label ?? "");
    if (isOpen) setOpen(false);
  };

  const commit = (o: ComboboxOption) => {
    if (value === undefined) setInnerValue(o.value);
    onValueChange?.(o.value);
    setTyping(false);
    setQuery(o.label);
    setOpen(false);
  };

  const onMenuOpenChange = (next: boolean) => {
    if (next) {
      fromWell.current = true;
      return openList();
    }
    // A press in the field itself keeps the list open; the field handles it.
    if (pressedField.current) return;
    dismiss();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const edge: Edge = e.key === "ArrowDown" ? "first" : "last";
      if (isOpen) {
        const list = rows();
        (edge === "last" ? list[list.length - 1] : list[0])?.focus();
      } else {
        pendingRow.current = matches.length ? edge : null;
        openList();
      }
    } else if (e.key === "Enter" && isOpen && typing && matches[0]) {
      e.preventDefault();
      commit(matches[0]);
    } else if (e.key === "Escape" && (isOpen || typing)) {
      e.preventDefault();
      dismiss();
    }
  };

  // Typing while a row has focus goes back to the field, so the filter never stops.
  const onKeyDownCapture = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!(e.target as HTMLElement).closest('[role="menu"]')) return;
    const printable = e.key.length === 1 && e.key !== " " && !e.ctrlKey && !e.metaKey && !e.altKey;
    if (!printable && e.key !== "Backspace") return;
    e.stopPropagation();
    inputRef.current?.focus({ preventScroll: true });
  };

  const sections: MenuSection[] = [
    {
      id: "options",
      items: matches.length
        ? matches.map((o) => ({ id: o.value, label: o.label }))
        : [{ id: EMPTY, label: `${emptyMessage} “${query.trim()}”`, icon: SearchX, disabled: true }],
    },
  ];

  return (
    <div
      ref={rootRef}
      className="ds-combobox"
      data-part="root"
      data-open={isOpen || undefined}
      data-invalid={error ? "" : undefined}
      data-disabled={disabled || undefined}
      onKeyDownCapture={onKeyDownCapture}
      style={anchorStyle}
    >
      <label htmlFor={inputId} className="ds-combobox__label" data-part="label">
        {label}
      </label>
      <div
        className="ds-combobox__field"
        data-part="field"
        onPointerDownCapture={(e) => {
          if (wellRef.current?.contains(e.target as Node)) return;
          if ((e.target as HTMLElement).closest('[role="menu"]')) return;
          pressedField.current = true;
          setTimeout(() => {
            pressedField.current = false;
          }, 0);
        }}
        onClick={(e) => {
          if (disabled || wellRef.current?.contains(e.target as Node)) return;
          if ((e.target as HTMLElement).closest('[role="menu"]')) return;
          inputRef.current?.focus();
          openList();
        }}
      >
        <input
          ref={inputRef}
          id={inputId}
          className="ds-combobox__input"
          data-part="input"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={isOpen}
          aria-invalid={error ? true : undefined}
          aria-describedby={error || help ? noteId : undefined}
          value={query}
          placeholder={placeholder}
          disabled={disabled}
          autoComplete="off"
          spellCheck={false}
          onChange={(e) => {
            setQuery(e.target.value);
            setTyping(true);
            if (!isOpen) setOpen(true);
          }}
          onKeyDown={onKeyDown}
          onBlur={(e) => {
            if (!rootRef.current?.contains(e.relatedTarget as Node | null)) dismiss();
          }}
        />
        <span ref={wellRef} className="ds-combobox__well" data-part="well">
          <Menu
            sections={sections}
            triggerLabel={isOpen ? "Hide options" : "Show options"}
            triggerIcon={ChevronDown}
            iconOnlyTrigger
            selection="single"
            value={current ? [current] : []}
            onValueChange={(next) => {
              const o = options.find((x) => x.value === next[0]);
              if (o) commit(o);
            }}
            open={isOpen}
            onOpenChange={onMenuOpenChange}
            label={label}
          />
        </span>
      </div>
      {(error || help) && (
        <p id={noteId} className="ds-combobox__note" data-part={error ? "error" : "help"}>
          {error || help}
        </p>
      )}
    </div>
  );
}
