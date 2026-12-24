import { useEffect, useState } from "react";
import { Slider } from "./Slider";
import type { Props } from "./Slider";

export default function Demo(props: Partial<Props>) {
  const {
    label = "Discount",
    value: seeded = 15,
    min = 0,
    max = 50,
    step = 5,
    suffix = "%",
    onValueChange,
    ...rest
  } = props;
  const [value, setValue] = useState(seeded);
  useEffect(() => setValue(seeded), [seeded]);

  return (
    <div
      style={{
        inlineSize: "calc(var(--space-16) * 5)",
        maxInlineSize: "100%",
        minInlineSize: 0,
      }}
    >
      <Slider
        label={label}
        min={min}
        max={max}
        step={step}
        suffix={suffix}
        {...rest}
        value={value}
        onValueChange={(next) => {
          setValue(next);
          onValueChange?.(next);
        }}
      />
    </div>
  );
}
