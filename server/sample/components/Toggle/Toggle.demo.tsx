import { useEffect, useState } from "react";
import { Toggle, type Props } from "./Toggle";

export default function Demo(props: Partial<Props>) {
  const [checked, setChecked] = useState(props.checked ?? false);
  useEffect(() => setChecked(props.checked ?? false), [props.checked]);

  return (
    <div className="ds-toggle-demo">
      <Toggle
        label="Email notifications"
        {...props}
        checked={checked}
        onCheckedChange={(next) => {
          setChecked(next);
          props.onCheckedChange?.(next);
        }}
      />
    </div>
  );
}
