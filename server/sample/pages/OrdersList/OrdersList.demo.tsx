import { useEffect, useState } from "react";
import { OrdersList, type Order, type OrdersView, type Props } from "./OrdersList";

const ORDERS: Order[] = [
  { id: "o-1048", number: "#1048", customer: "Ada Lovelace", date: "2026-12-12", payment: "paid", fulfillment: "unfulfilled", total: 1284 },
  { id: "o-1047", number: "#1047", customer: "Grace Hopper", date: "2026-12-12", payment: "pending", fulfillment: "unfulfilled", total: 86.5 },
  { id: "o-1046", number: "#1046", customer: "Northwind Traders", date: "2026-12-11", payment: "paid", fulfillment: "partial", total: 420 },
  { id: "o-1045", number: "#1045", customer: "Katherine Johnson", date: "2026-12-10", payment: "paid", fulfillment: "fulfilled", total: 2310.75 },
  { id: "o-1044", number: "#1044", customer: "Alan Turing", date: "2026-12-09", payment: "failed", fulfillment: "unfulfilled", total: 59.99 },
  { id: "o-1043", number: "#1043", customer: "Hedy Lamarr", date: "2026-12-08", payment: "paid", fulfillment: "unfulfilled", total: 745.2 },
  { id: "o-1042", number: "#1042", customer: "Margaret Hamilton", date: "2026-12-07", payment: "refunded", fulfillment: "fulfilled", total: 312.4 },
  { id: "o-1041", number: "#1041", customer: "Barbara Liskov", date: "2026-12-06", payment: "paid", fulfillment: "fulfilled", total: 1499 },
];

const LONG: Order[] = ORDERS.map((o, i) =>
  i === 0 ? { ...o, customer: "Northwind Trading Company International Wholesale Division", total: 128400.5 } : o,
);

type DemoProps = Partial<Props> & { sample?: "standard" | "long" };

export default function Demo({ sample = "standard", view, selectedIds, ...props }: DemoProps) {
  const [currentView, setView] = useState<OrdersView>(view ?? "all");
  const [selected, setSelected] = useState<string[]>(selectedIds ?? []);

  useEffect(() => setView(view ?? "all"), [view]);
  useEffect(() => setSelected(selectedIds ?? []), [selectedIds]);

  return (
    <OrdersList
      orders={sample === "long" ? LONG : ORDERS}
      {...props}
      view={currentView}
      onViewChange={setView}
      selectedIds={selected}
      onSelectedIdsChange={setSelected}
      onBulkAction={() => setSelected([])}
    />
  );
}
