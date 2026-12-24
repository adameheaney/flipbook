import { useEffect, useState, type ReactNode } from "react";
import { CalendarClock, Link2, Truck } from "lucide-react";
import { Button } from "@ds/Button/Button";
import { Popover, type Props as PopoverProps } from "./Popover";

type Content = "plain" | "titled" | "long";

export type DemoProps = Partial<Omit<PopoverProps, "trigger" | "children">> & {
  content?: Content;
  pose?: "entering" | "leaving";
};

const ZONES: [string, string][] = [
  ["United States", "$6.00"],
  ["Canada", "$9.50"],
  ["Mexico", "$11.00"],
  ["United Kingdom", "$14.00"],
  ["Ireland", "$14.00"],
  ["France", "$15.50"],
  ["Germany", "$15.50"],
  ["Netherlands", "$15.50"],
  ["Spain", "$16.00"],
  ["Italy", "$16.00"],
  ["Japan", "$18.00"],
  ["Australia", "$19.00"],
  ["New Zealand", "$21.00"],
];

export default function Demo({ content = "plain", pose, open: openProp = true, onOpenChange, ...props }: DemoProps) {
  const [open, setOpen] = useState(openProp || pose !== undefined);

  useEffect(() => {
    setOpen(openProp || pose !== undefined);
  }, [openProp, pose]);

  const change = (next: boolean) => {
    setOpen(next);
    onOpenChange?.(next);
  };
  const close = () => change(false);

  let trigger: ReactNode;
  let body: ReactNode;
  let title: string | undefined;
  let footer: ReactNode;
  let label: string | undefined;

  if (content === "titled") {
    trigger = <Button label="Share preview" kind="secondary" icon={Link2} />;
    title = "Share a preview link";
    body = "Anyone with the link can browse the unpublished Summer Collection until Friday. They can't place orders.";
    footer = (
      <>
        <Button label="Cancel" kind="secondary" size="sm" onClick={close} />
        <Button label="Copy link" size="sm" onClick={close} />
      </>
    );
  } else if (content === "long") {
    trigger = <Button label="Shipping rates" kind="secondary" icon={Truck} />;
    title = "Shipping rates by zone";
    body = (
      <ul className="ds-popover-demo__zones">
        {ZONES.map(([name, rate]) => (
          <li key={name} className="ds-popover-demo__zone">
            <span className="ds-popover-demo__name">{name}</span>
            <span className="ds-popover-demo__rate">{rate}</span>
          </li>
        ))}
      </ul>
    );
    footer = <Button label="Edit rates" kind="secondary" size="sm" onClick={close} />;
  } else {
    trigger = <Button label="Payout schedule" kind="secondary" icon={CalendarClock} />;
    label = "Payout schedule";
    body = "Payouts go out every Friday for orders paid by 5 pm Thursday. A bank holiday moves it to the next business day.";
  }

  return (
    <div className="ds-popover-demo" data-part="demo" data-pose={pose}>
      <Popover
        trigger={trigger}
        title={title}
        footer={footer}
        label={label}
        open={open}
        onOpenChange={change}
        {...props}
      >
        {body}
      </Popover>
    </div>
  );
}
