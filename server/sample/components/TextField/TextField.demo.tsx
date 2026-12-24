import { useEffect, useState } from "react";
import { Link, Mail, Search, Tag } from "lucide-react";
import { TextField, type Props } from "./TextField";

const ICONS = { link: Link, mail: Mail, search: Search, tag: Tag };

type DemoProps = Omit<Props, "icon" | "label"> & {
  label?: string;
  icon?: keyof typeof ICONS;
};

export default function Demo({
  value: seed = "",
  icon,
  label = "Price",
  help = "Customers see this at checkout.",
  prefix = "$",
  suffix = "USD",
  placeholder = "0.00",
  inputMode = "decimal",
  ...props
}: DemoProps) {
  const [value, setValue] = useState(seed);
  useEffect(() => setValue(seed), [seed]);

  return (
    <div className="ds-text-field-demo">
      <TextField
        label={label}
        help={help || undefined}
        prefix={prefix || undefined}
        suffix={suffix || undefined}
        placeholder={placeholder}
        inputMode={inputMode}
        icon={icon ? ICONS[icon] : undefined}
        {...props}
        value={value}
        onValueChange={setValue}
      />
    </div>
  );
}
