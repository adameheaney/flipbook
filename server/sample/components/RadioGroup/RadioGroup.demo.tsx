import { useEffect, useState } from "react";
import { RadioGroup, type Props, type RadioOption } from "./RadioGroup";

const OPTIONS: RadioOption[] = [
  { value: "standard", label: "Standard", description: "3 to 5 business days. Free over $50." },
  { value: "express", label: "Express", description: "1 to 2 business days, tracked." },
  { value: "pickup", label: "Local pickup", description: "Ready at the Main Street store tomorrow." },
];

export default function Demo({
  legend = "Shipping method",
  options = OPTIONS,
  value = null,
  onValueChange,
  ...props
}: Partial<Props>) {
  const [current, setCurrent] = useState<string | null>(value);
  useEffect(() => setCurrent(value), [value]);

  return (
    <div className="ds-radio-group-demo">
      <RadioGroup
        legend={legend}
        options={options}
        value={current}
        onValueChange={(v) => {
          setCurrent(v);
          onValueChange?.(v);
        }}
        {...props}
      />
    </div>
  );
}
