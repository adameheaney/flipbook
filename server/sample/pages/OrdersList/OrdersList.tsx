import { useEffect, useId, useRef, useState } from "react";
import { motion, AnimatePresence, useReducedMotion } from "motion/react";
import { Archive, Download, Eye, PackageCheck, Plus, Printer, RotateCcw, X, type LucideIcon } from "lucide-react";
import { motionTokens } from "@tokens";
import { Table, type TableColumn, type TableSort } from "@ds/Table/Table";
import { Tabs } from "@ds/Tabs/Tabs";
import { Badge, type BadgeTone } from "@ds/Badge/Badge";
import { Button } from "@ds/Button/Button";
import { Banner } from "@ds/Banner/Banner";
import type { MenuSection } from "@ds/Menu/Menu";
import "./OrdersList.css";

export type Payment = "paid" | "pending" | "refunded" | "failed";
export type Fulfillment = "fulfilled" | "unfulfilled" | "partial";

export type Order = {
  id: string;
  number: string;
  customer: string;
  /** ISO date */
  date: string;
  payment: Payment;
  fulfillment: Fulfillment;
  total: number;
  archived?: boolean;
};

export type OrdersView = "all" | "unfulfilled" | "unpaid" | "archived";
export type BulkAction = "fulfill" | "print" | "archive";

export type Props = {
  orders: Order[];
  /** What the page can show right now. */
  state?: "ready" | "loading" | "empty" | "error";
  view?: OrdersView;
  defaultView?: OrdersView;
  onViewChange?: (view: OrdersView) => void;
  selectedIds?: string[];
  defaultSelectedIds?: string[];
  onSelectedIdsChange?: (ids: string[]) => void;
  density?: "comfortable" | "compact";
  onCreate?: () => void;
  onExport?: () => void;
  onRetry?: () => void;
  onBulkAction?: (action: BulkAction, ids: string[]) => void;
  onRowAction?: (orderId: string, action: string) => void;
};

const VIEWS: { id: OrdersView; label: string; test: (o: Order) => boolean; empty: string }[] = [
  { id: "all", label: "All", test: (o) => !o.archived, empty: "No orders here. Clear a filter or create one with Create order." },
  {
    id: "unfulfilled",
    label: "Unfulfilled",
    test: (o) => !o.archived && o.fulfillment !== "fulfilled" && o.payment !== "refunded",
    empty: "Everything has shipped. New orders that need packing land here.",
  },
  {
    id: "unpaid",
    label: "Unpaid",
    test: (o) => !o.archived && (o.payment === "pending" || o.payment === "failed"),
    empty: "Every order is paid. Pending and failed payments show up here.",
  },
  { id: "archived", label: "Archived", test: (o) => !!o.archived, empty: "No archived orders. Archive fulfilled orders to move them here." },
];

const PAYMENT: Record<Payment, { label: string; tone: BadgeTone }> = {
  paid: { label: "Paid", tone: "success" },
  pending: { label: "Pending", tone: "warning" },
  refunded: { label: "Refunded", tone: "neutral" },
  failed: { label: "Failed", tone: "danger" },
};

const FULFILL: Record<Fulfillment, { label: string; tone: BadgeTone }> = {
  fulfilled: { label: "Fulfilled", tone: "neutral" },
  unfulfilled: { label: "Unfulfilled", tone: "warning" },
  partial: { label: "Partial", tone: "info" },
};

const BULK: { id: BulkAction; label: string; icon: LucideIcon }[] = [
  { id: "fulfill", label: "Mark as fulfilled", icon: PackageCheck },
  { id: "print", label: "Print packing slips", icon: Printer },
  { id: "archive", label: "Archive", icon: Archive },
];

const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const day = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

const COLUMNS: TableColumn<Order>[] = [
  { id: "order", label: "Order", cell: (o) => o.number, sortable: true, sortValue: (o) => o.number, meta: true },
  { id: "customer", label: "Customer", cell: (o) => o.customer, sortable: true, sortValue: (o) => o.customer, primary: true },
  { id: "date", label: "Date", cell: (o) => day.format(new Date(o.date)), sortable: true, sortValue: (o) => o.date, meta: true, hideBelow: "md" },
  { id: "payment", label: "Payment", cell: (o) => <Badge label={PAYMENT[o.payment].label} tone={PAYMENT[o.payment].tone} size="sm" /> },
  {
    id: "fulfillment",
    label: "Fulfillment",
    cell: (o) => <Badge label={FULFILL[o.fulfillment].label} tone={FULFILL[o.fulfillment].tone} marker="dot" size="sm" />,
    hideBelow: "sm",
  },
  { id: "total", label: "Total", cell: (o) => money.format(o.total), sortable: true, sortValue: (o) => o.total, align: "end" },
];

/** While loading, headers are labels, not disabled sort buttons, so they stay readable. */
const LOADING_COLUMNS: TableColumn<Order>[] = COLUMNS.map((c) => ({ ...c, sortable: false }));

const ROW_ACTIONS = (): MenuSection[] => [
  {
    id: "order",
    items: [
      { id: "view", label: "View order", icon: Eye },
      { id: "fulfill", label: "Mark as fulfilled", icon: PackageCheck },
    ],
  },
  { id: "money", items: [{ id: "refund", label: "Refund", icon: RotateCcw }] },
];

/** A number that rolls to its next value instead of jumping. */
function Rolling({ value }: { value: number }) {
  const reduce = useReducedMotion();
  return (
    <span className="ds-orders-list__roll" data-part="rolling-number">
      <AnimatePresence initial={false} mode="popLayout">
        <motion.span
          key={value}
          className="ds-orders-list__roll-digit"
          initial={reduce ? { opacity: 0 } : { opacity: 0, y: "60%" }}
          animate={{ opacity: 1, y: "0%", transition: { duration: motionTokens.duration.enter, ease: motionTokens.easing.enter } }}
          exit={reduce ? { opacity: 0 } : { opacity: 0, y: "-60%", transition: { duration: motionTokens.duration.exit, ease: motionTokens.easing.exit } }}
        >
          {value.toLocaleString("en-US")}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}

export function OrdersList({
  orders,
  state = "ready",
  view,
  defaultView = "all",
  onViewChange,
  selectedIds,
  defaultSelectedIds = [],
  onSelectedIdsChange,
  density = "comfortable",
  onCreate,
  onExport,
  onRetry,
  onBulkAction,
  onRowAction,
}: Props) {
  const reduce = useReducedMotion();
  const panelId = useId();
  const viewsRef = useRef<HTMLDivElement>(null);
  const [innerView, setInnerView] = useState<OrdersView>(defaultView);
  const [innerSel, setInnerSel] = useState<string[]>(defaultSelectedIds);
  const [sort, setSort] = useState<TableSort>({ column: "date", direction: "descending" });

  const currentView = view ?? innerView;
  const selected = selectedIds ?? innerSel;
  const ready = state === "ready";
  const source = state === "empty" ? [] : orders;
  const viewDef = VIEWS.find((v) => v.id === currentView) ?? VIEWS[0];
  const rows = source.filter(viewDef.test);
  const visibleSelected = selected.filter((id) => rows.some((r) => r.id === id));
  const selecting = ready && visibleSelected.length > 0;

  // Keep the selected view tab in view when the tab strip scrolls or clips.
  useEffect(() => {
    if (selecting) return;
    const tab = viewsRef.current?.querySelector<HTMLElement>('[aria-selected="true"]');
    tab?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [currentView, selecting]);

  const setSelected = (ids: string[]) => {
    if (selectedIds === undefined) setInnerSel(ids);
    onSelectedIdsChange?.(ids);
  };
  const setView = (id: string) => {
    const next = id as OrdersView;
    if (view === undefined) setInnerView(next);
    onViewChange?.(next);
    setSelected([]);
  };

  const t = motionTokens;
  const lift = reduce ? 0 : 8;
  const stagger = {
    hidden: {},
    shown: { transition: { staggerChildren: t.duration.hover / 2 } },
  };
  const rise = {
    hidden: { opacity: 0, y: lift },
    shown: { opacity: 1, y: 0, transition: { duration: t.duration.enter, ease: t.easing.enter } },
  };

  const meta =
    state === "loading" ? "Loading orders…" : state === "error" ? "Orders are unavailable right now" : state === "empty" ? "No orders yet" : null;

  return (
    <div className="ds-orders-list" data-part="root" data-state={state}>
      <motion.div className="ds-orders-list__page" variants={stagger} initial="hidden" animate="shown">
        <motion.header className="ds-orders-list__header" data-part="header" variants={rise}>
          <div className="ds-orders-list__heading">
            <h1 className="ds-orders-list__title">Orders</h1>
            <p className="ds-orders-list__meta" data-part="meta" aria-live="polite">
              {meta ?? (
                <>
                  <Rolling value={rows.length} /> {rows.length === 1 ? "order" : "orders"} in {viewDef.label}
                </>
              )}
            </p>
          </div>
          <div className="ds-orders-list__actions" data-part="page-actions">
            <span className="ds-orders-list__wide">
              <Button label="Export" kind="secondary" icon={Download} onClick={() => onExport?.()} disabled={!ready} />
            </span>
            <span className="ds-orders-list__narrow">
              <Button label="Export" kind="secondary" icon={Download} iconOnly onClick={() => onExport?.()} disabled={!ready} />
            </span>
            <Button label="Create order" kind="primary" icon={Plus} onClick={() => onCreate?.()} />
          </div>
        </motion.header>

        <motion.section className="ds-orders-list__work" data-part="work" variants={rise} aria-label="Order list">
          <div className="ds-orders-list__slot" data-part="toolbar-slot" data-selecting={selecting || undefined}>
            <AnimatePresence initial={false}>
              {selecting ? (
                <motion.div
                  key="bar"
                  className="ds-orders-list__bar"
                  data-part="bulk-bar"
                  role="toolbar"
                  aria-label="Actions for selected orders"
                  initial={reduce ? { opacity: 0 } : { opacity: 0, clipPath: "inset(0% 100% 0% 0%)" }}
                  animate={{
                    opacity: 1,
                    clipPath: "inset(0% 0% 0% 0%)",
                    transition: { duration: t.duration.slow, ease: t.easing.emphasized },
                  }}
                  exit={
                    reduce
                      ? { opacity: 0, transition: { duration: t.duration.exit, ease: t.easing.exit } }
                      : { opacity: 0, clipPath: "inset(0% 100% 0% 0%)", transition: { duration: t.duration.exit, ease: t.easing.exit } }
                  }
                >
                  <motion.span
                    className="ds-orders-list__count"
                    data-part="selected-count"
                    aria-live="polite"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1, transition: { duration: t.duration.hover, ease: t.easing.enter, delay: t.duration.hover } }}
                  >
                    <Rolling value={visibleSelected.length} /> selected
                  </motion.span>
                  <motion.div
                    className="ds-orders-list__bulk"
                    data-part="bulk-actions"
                    initial={{ opacity: 0, x: reduce ? 0 : -lift }}
                    animate={{ opacity: 1, x: 0, transition: { duration: t.duration.enter, ease: t.easing.enter, delay: t.duration.hover * 1.5 } }}
                  >
                    {BULK.map((a) => (
                      <span key={a.id} className="ds-orders-list__wide">
                        <Button label={a.label} kind="secondary" size="sm" icon={a.icon} onClick={() => onBulkAction?.(a.id, visibleSelected)} />
                      </span>
                    ))}
                    {BULK.map((a) => (
                      <span key={`${a.id}-icon`} className="ds-orders-list__narrow">
                        <Button label={a.label} kind="secondary" size="sm" icon={a.icon} iconOnly onClick={() => onBulkAction?.(a.id, visibleSelected)} />
                      </span>
                    ))}
                    <span className="ds-orders-list__clear" data-part="clear-selection">
                      <Button label="Clear selection" kind="plain" size="sm" icon={X} iconOnly onClick={() => setSelected([])} />
                    </span>
                  </motion.div>
                </motion.div>
              ) : (
                <motion.div
                  key="tabs"
                  ref={viewsRef}
                  className="ds-orders-list__views"
                  data-part="views"
                  initial={{ opacity: 0, x: reduce ? 0 : lift }}
                  animate={{ opacity: 1, x: 0, transition: { duration: t.duration.enter, ease: t.easing.enter } }}
                  exit={{ opacity: 0, x: reduce ? 0 : -lift, transition: { duration: t.duration.exit, ease: t.easing.exit } }}
                >
                  <Tabs
                    label="Order views"
                    value={currentView}
                    onValueChange={setView}
                    showCounts={ready || state === "empty"}
                    items={VIEWS.map((v) => ({ id: v.id, label: v.label, count: source.filter(v.test).length, controls: panelId }))}
                  />
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          <div id={panelId} className="ds-orders-list__panel" data-part="table-region" role="tabpanel" aria-label={`${viewDef.label} orders`}>
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={state === "error" ? "error" : `${state === "loading" ? "loading" : "data"}-${currentView}`}
                className="ds-orders-list__panel-inner"
                initial={{ opacity: 0, y: lift }}
                animate={{ opacity: 1, y: 0, transition: { duration: t.duration.enter, ease: t.easing.enter } }}
                exit={{ opacity: 0, y: reduce ? 0 : -lift / 2, transition: { duration: t.duration.exit, ease: t.easing.exit } }}
              >
                {state === "error" ? (
                  <div className="ds-orders-list__error" data-part="error">
                    <Banner
                      tone="critical"
                      title="Orders couldn't load"
                      body="The connection to your store timed out. Your view and sort are kept, so try again in a moment."
                      actionLabel="Try again"
                      onAction={() => onRetry?.()}
                    />
                  </div>
                ) : (
                  <Table<Order>
                    label="Orders"
                    columns={state === "loading" ? LOADING_COLUMNS : COLUMNS}
                    rows={rows}
                    rowLabel={(o) => `order ${o.number}, ${o.customer}`}
                    sort={sort}
                    onSortChange={setSort}
                    selectable
                    selectedIds={visibleSelected}
                    onSelectedIdsChange={setSelected}
                    rowActions={ROW_ACTIONS}
                    onRowAction={(id, action) => onRowAction?.(id, action)}
                    loading={state === "loading"}
                    emptyMessage={
                      state === "empty"
                        ? "No orders yet. When customers check out, their orders appear here. Add one by hand with Create order."
                        : viewDef.empty
                    }
                    density={density}
                  />
                )}
              </motion.div>
            </AnimatePresence>
          </div>
        </motion.section>
      </motion.div>
    </div>
  );
}
