import { useEffect, useState } from "react";
import { Checkbox, type Props } from "./Checkbox";

export default function Demo(props: Partial<Props>) {
  const [checked, setChecked] = useState(props.checked ?? false);
  const [mixed, setMixed] = useState(props.indeterminate ?? false);

  useEffect(() => setChecked(props.checked ?? false), [props.checked]);
  useEffect(() => setMixed(props.indeterminate ?? false), [props.indeterminate]);

  return (
    <Checkbox
      label="Email me when an order ships"
      {...props}
      checked={checked}
      indeterminate={mixed}
      onCheckedChange={(next) => {
        setChecked(next);
        setMixed(false);
        props.onCheckedChange?.(next);
      }}
    />
  );
}
