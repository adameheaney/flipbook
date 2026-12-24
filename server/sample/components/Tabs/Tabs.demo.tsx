import { useEffect, useState } from "react";
import { Tabs, type Props, type TabItem } from "./Tabs";
import "./Tabs.css";

const PRESETS: Record<"orders" | "many" | "long", TabItem[]> = {
  orders: [
    { id: "all", label: "All", count: 248 },
    { id: "open", label: "Open", count: 12 },
    { id: "unfulfilled", label: "Unfulfilled", count: 7 },
    { id: "archived", label: "Archived", count: 1032 },
  ],
  many: [
    { id: "all", label: "All", count: 248 },
    { id: "open", label: "Open", count: 12 },
    { id: "unfulfilled", label: "Unfulfilled", count: 7 },
    { id: "unpaid", label: "Unpaid", count: 4 },
    { id: "partially-paid", label: "Partially paid", count: 2 },
    { id: "ready", label: "Ready to ship", count: 9 },
    { id: "shipped", label: "Shipped", count: 31 },
    { id: "delivered", label: "Delivered", count: 164 },
    { id: "returned", label: "Returned", count: 3 },
    { id: "refunded", label: "Refunded", count: 5 },
    { id: "archived", label: "Archived", count: 1032 },
  ],
  long: [
    { id: "all", label: "All", count: 248 },
    { id: "waiting", label: "Waiting for the customer to confirm a delivery address", count: 3 },
    { id: "archived", label: "Archived", count: 1032 },
  ],
};

type DemoProps = Partial<Props> & {
  preset?: "orders" | "many" | "long";
  disabledIds?: string[];
};

export default function Demo({
  preset = "orders",
  disabledIds = [],
  items,
  value,
  onValueChange,
  label = "Order views",
  ...props
}: DemoProps) {
  const list = (items ?? PRESETS[preset]).map((i) => ({ ...i, disabled: disabledIds.includes(i.id) }));
  const [current, setCurrent] = useState(value ?? list[0].id);
  useEffect(() => {
    if (value !== undefined) setCurrent(value);
  }, [value]);

  return (
    <div className="ds-tabs-demo">
      <Tabs
        {...props}
        label={label}
        items={list}
        value={current}
        onValueChange={(id) => {
          setCurrent(id);
          onValueChange?.(id);
        }}
      />
    </div>
  );
}
