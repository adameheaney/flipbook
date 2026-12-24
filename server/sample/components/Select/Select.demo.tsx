import { useState } from "react";
import { Truck } from "lucide-react";
import { Select, type Props, type SelectOption } from "./Select";

const CARRIERS: SelectOption[] = [
  { value: "ups", label: "UPS Ground" },
  { value: "fedex", label: "FedEx Express" },
  { value: "usps", label: "USPS Priority Mail" },
  { value: "dhl", label: "DHL eCommerce" },
  { value: "usps-intl", label: "USPS Priority Mail Express International, Flat Rate Envelope" },
];

const COUNTRIES: SelectOption[] = [
  "Australia", "Austria", "Belgium", "Brazil", "Canada", "Denmark", "Finland", "France", "Germany", "Ireland",
  "Italy", "Japan", "Mexico", "Netherlands", "New Zealand", "Norway", "Portugal", "Spain", "Sweden",
  "Switzerland", "United Kingdom", "United States",
].map((n) => ({ value: n.toLowerCase().replace(/\s+/g, "-"), label: n }));

type DemoProps = Partial<Omit<Props, "options" | "icon">> & {
  list?: "carriers" | "countries" | "none";
  withIcon?: boolean;
};

export default function Demo({
  list = "carriers",
  withIcon = false,
  value: seedValue,
  open: seedOpen,
  onValueChange,
  onOpenChange,
  ...props
}: DemoProps) {
  const [value, setValue] = useState<string | null>(seedValue ?? null);
  const [open, setOpen] = useState(seedOpen ?? false);
  const options = list === "countries" ? COUNTRIES : list === "none" ? [] : CARRIERS;
  return (
    <div className="ds-select-demo">
      <Select
        label="Shipping carrier"
        placeholder="Choose a carrier"
        help="Used for new orders unless you change it."
        name="carrier"
        options={options}
        icon={withIcon ? Truck : undefined}
        {...props}
        value={value}
        onValueChange={(v) => {
          setValue(v);
          onValueChange?.(v);
        }}
        open={open}
        onOpenChange={(o) => {
          setOpen(o);
          onOpenChange?.(o);
        }}
      />
    </div>
  );
}
