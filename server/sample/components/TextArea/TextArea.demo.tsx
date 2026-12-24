import { useState } from "react";
import { TextArea, type Props } from "./TextArea";

export default function Demo({ value, defaultValue, onValueChange, ...props }: Partial<Props>) {
  const [v, setV] = useState(value ?? defaultValue ?? "");
  return (
    <div className="ds-text-area-demo">
      <TextArea
        label="Order note"
        placeholder="Add a note about this order"
        help="Only your team sees this."
        {...props}
        value={v}
        onValueChange={(next) => {
          setV(next);
          onValueChange?.(next);
        }}
      />
    </div>
  );
}
