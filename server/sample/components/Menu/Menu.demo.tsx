import { useState } from "react";
import {
  Pencil, Copy, FolderInput, Link, Download, Archive, Trash2, MoreHorizontal,
  Eye, Globe, Users, Lock, ListFilter, Folder,
} from "lucide-react";
import { Menu, type MenuSection, type Props } from "./Menu";

type Preset = "actions" | "destructive" | "pick-one" | "pick-many" | "long-label" | "many-items";
type DemoProps = Partial<Props> & { preset?: Preset; disabledItem?: boolean };

const ACTIONS: MenuSection[] = [
  {
    id: "edit",
    items: [
      { id: "edit", label: "Edit", icon: Pencil, shortcut: "⌘ E" },
      { id: "duplicate", label: "Duplicate", icon: Copy, shortcut: "⌘ D" },
      { id: "move", label: "Move to folder", icon: FolderInput },
    ],
  },
  {
    id: "share",
    items: [
      { id: "copy-link", label: "Copy link", icon: Link, shortcut: "⌘ L" },
      { id: "export", label: "Export as CSV", icon: Download },
    ],
  },
];

const DESTRUCTIVE: MenuSection[] = [
  {
    id: "row",
    items: [
      { id: "edit", label: "Edit order", icon: Pencil },
      { id: "duplicate", label: "Duplicate", icon: Copy },
      { id: "archive", label: "Archive", icon: Archive },
    ],
  },
  {
    id: "danger",
    items: [{ id: "delete", label: "Delete order", icon: Trash2, description: "This can't be undone", destructive: true }],
  },
];

const VISIBILITY: MenuSection[] = [
  {
    id: "visibility",
    items: [
      { id: "public", label: "Public", icon: Globe, description: "Anyone with the link can view" },
      { id: "team", label: "Team", icon: Users, description: "Everyone at Northwind" },
      { id: "private", label: "Private", icon: Lock, description: "Only you and people you invite" },
    ],
  },
];

const FILTERS: MenuSection[] = [
  {
    id: "payment",
    label: "Payment",
    items: [
      { id: "paid", label: "Paid" },
      { id: "pending", label: "Pending" },
      { id: "refunded", label: "Refunded" },
    ],
  },
  {
    id: "fulfillment",
    label: "Fulfillment",
    items: [
      { id: "unfulfilled", label: "Unfulfilled" },
      { id: "shipped", label: "Shipped" },
      { id: "delivered", label: "Delivered" },
    ],
  },
];

const FOLDERS = [
  "Inbox", "Drafts", "Invoices 2026", "Invoices 2025", "Suppliers", "Wholesale", "Returns", "Marketing",
  "Photography", "Shipping labels", "Contracts", "Tax documents", "Payroll", "Archive 2024", "Shared with me", "Templates",
];

const LONG: MenuSection[] = [
  {
    ...ACTIONS[0],
    items: ACTIONS[0].items.map((it) =>
      it.id === "move" ? { ...it, label: "Move to a different workspace and notify everyone who has access" } : it,
    ),
  },
  ACTIONS[1],
];

function withDisabled(sections: MenuSection[]): MenuSection[] {
  return sections.map((s, si) =>
    si !== 0 ? s : { ...s, items: s.items.map((it, ii) => (ii === 1 ? { ...it, disabled: true } : it)) },
  );
}

function build(preset: Preset) {
  switch (preset) {
    case "destructive":
      return { sections: DESTRUCTIVE, triggerLabel: "More actions for order #10482", triggerIcon: MoreHorizontal, iconOnlyTrigger: true, selection: "none" as const, initial: [] as string[] };
    case "pick-one":
      return { sections: VISIBILITY, triggerLabel: "Visibility", triggerIcon: Eye, selection: "single" as const, initial: ["team"] };
    case "pick-many":
      return { sections: FILTERS, triggerLabel: "Filter", triggerIcon: ListFilter, selection: "multiple" as const, initial: ["paid", "pending"] };
    case "long-label":
      return { sections: LONG, triggerLabel: "Actions", triggerIcon: MoreHorizontal, selection: "none" as const, initial: [] };
    case "many-items":
      return {
        sections: [{ id: "folders", items: FOLDERS.map((f) => ({ id: f.toLowerCase().replace(/\s+/g, "-"), label: f, icon: Folder })) }],
        triggerLabel: "Move to",
        triggerIcon: FolderInput,
        selection: "none" as const,
        initial: [],
      };
    default:
      return { sections: ACTIONS, triggerLabel: "Actions", triggerIcon: MoreHorizontal, selection: "none" as const, initial: [] };
  }
}

export default function Demo({ preset = "actions", disabledItem = false, open: openProp = true, ...props }: DemoProps) {
  const c = build(preset);
  const [open, setOpen] = useState(openProp);
  const [value, setValue] = useState<string[]>(c.initial);
  const sections = disabledItem ? withDisabled(c.sections) : c.sections;
  const current = c.sections[0].items.find((it) => it.id === value[0]);
  const triggerLabel = preset === "pick-one" && current ? `Visibility: ${current.label}` : c.triggerLabel;

  return (
    <Menu
      sections={sections}
      triggerLabel={triggerLabel}
      triggerIcon={c.triggerIcon}
      iconOnlyTrigger={c.iconOnlyTrigger}
      selection={c.selection}
      label={c.triggerLabel}
      {...props}
      open={open}
      onOpenChange={setOpen}
      value={value}
      onValueChange={setValue}
    />
  );
}
