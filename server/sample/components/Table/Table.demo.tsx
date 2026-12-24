import { useState } from "react";
import { Copy, ExternalLink, Printer, RotateCcw } from "lucide-react";
import { Badge, type BadgeTone } from "@ds/Badge/Badge";
import { Table, type TableColumn, type TableSort, type Props as TableProps } from "./Table";

type Order = {
  id: string;
  number: number;
  customer: string;
  date: string;
  status: "Paid" | "Pending" | "Refunded" | "Failed";
  total: number;
};

const TONE: Record<Order["status"], BadgeTone> = {
  Paid: "success",
  Pending: "warning",
  Refunded: "neutral",
  Failed: "danger",
};

const BASE: Order[] = [
  { id: "1048", number: 1048, customer: "Ada Lovelace", date: "2026-12-12", status: "Paid", total: 1284 },
  { id: "1047", number: 1047, customer: "Grace Hopper", date: "2026-12-12", status: "Pending", total: 86.5 },
  { id: "1046", number: 1046, customer: "Northwind Traders", date: "2026-12-11", status: "Refunded", total: 420 },
  { id: "1045", number: 1045, customer: "Katherine Johnson", date: "2026-12-10", status: "Paid", total: 2310.75 },
  { id: "1044", number: 1044, customer: "Alan Turing", date: "2026-12-09", status: "Failed", total: 59.99 },
  { id: "1043", number: 1043, customer: "Hedy Lamarr", date: "2026-12-08", status: "Paid", total: 745.2 },
];

const MORE: Order[] = [
  { id: "1042", number: 1042, customer: "Margaret Hamilton", date: "2026-12-07", status: "Paid", total: 312.4 },
  { id: "1041", number: 1041, customer: "Barbara Liskov", date: "2026-12-06", status: "Pending", total: 1499 },
  { id: "1040", number: 1040, customer: "Lynn Conway", date: "2026-12-05", status: "Paid", total: 88 },
  { id: "1039", number: 1039, customer: "Radia Perlman", date: "2026-12-04", status: "Refunded", total: 230.1 },
  { id: "1038", number: 1038, customer: "Frances Allen", date: "2026-12-03", status: "Paid", total: 640 },
  { id: "1037", number: 1037, customer: "Annie Easley", date: "2026-12-02", status: "Failed", total: 19.5 },
];

const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const day = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

const COLUMNS: TableColumn<Order>[] = [
  { id: "order", label: "Order", meta: true, sortable: true, sortValue: (o) => o.number, cell: (o) => `#${o.number}` },
  { id: "customer", label: "Customer", primary: true, sortable: true, sortValue: (o) => o.customer, cell: (o) => o.customer },
  { id: "date", label: "Date", meta: true, sortable: true, hideBelow: "sm", sortValue: (o) => o.date, cell: (o) => day.format(new Date(o.date)) },
  { id: "status", label: "Status", hideBelow: "md", cell: (o) => <Badge label={o.status} tone={TONE[o.status]} size="sm" /> },
  { id: "total", label: "Total", align: "end", sortable: true, sortValue: (o) => o.total, cell: (o) => money.format(o.total) },
];

const ACTIONS = () => [
  {
    id: "main",
    items: [
      { id: "open", label: "Open order", icon: ExternalLink },
      { id: "duplicate", label: "Duplicate", icon: Copy },
      { id: "print", label: "Print packing slip", icon: Printer },
    ],
  },
  { id: "danger", items: [{ id: "refund", label: "Refund", icon: RotateCcw, destructive: true }] },
];

type DemoProps = Partial<Omit<TableProps<Order>, "columns" | "rows" | "rowLabel" | "label">> & {
  actions?: boolean;
  longValues?: boolean;
  manyRows?: boolean;
  empty?: boolean;
};

export default function Demo({
  actions = true,
  longValues = false,
  manyRows = false,
  empty = false,
  sort: seedSort = { column: "date", direction: "descending" },
  selectedIds: seedSelected = [],
  ...props
}: DemoProps) {
  const [sort, setSort] = useState<TableSort | null>(seedSort ?? null);
  const [selectedIds, setSelectedIds] = useState<string[]>(seedSelected);

  let rows = manyRows ? [...BASE, ...MORE] : BASE;
  if (longValues) {
    rows = rows.map((o, i) => (i === 0 ? { ...o, customer: "Northwind Trading Company International Holdings", total: 128400.5 } : o));
  }
  if (empty) rows = [];

  return (
    <div className="ds-table-frame">
      <Table<Order>
        label="Orders"
        columns={COLUMNS}
        rows={rows}
        rowLabel={(o) => `order #${o.number}`}
        rowActions={actions ? ACTIONS : undefined}
        emptyMessage="No orders match these filters."
        {...props}
        sort={sort}
        onSortChange={setSort}
        selectedIds={selectedIds}
        onSelectedIdsChange={setSelectedIds}
      />
    </div>
  );
}
