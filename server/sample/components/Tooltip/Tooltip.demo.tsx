import { useEffect, useState } from "react";
import { Archive, Send } from "lucide-react";
import { Button } from "@ds/Button/Button";
import { Tooltip, type Props } from "./Tooltip";

type DemoProps = Partial<Omit<Props, "children">> & {
  triggerLabel?: string;
  demoLeave?: boolean;
};

export default function Demo({
  label,
  purpose = "name",
  shortcut,
  open = true,
  animateIn = false,
  demoLeave = false,
  triggerLabel,
  ...props
}: DemoProps) {
  const [isOpen, setIsOpen] = useState<boolean>(open);

  useEffect(() => setIsOpen(open), [open]);
  useEffect(() => {
    if (!demoLeave) return;
    const id = requestAnimationFrame(() => setIsOpen(false));
    return () => cancelAnimationFrame(id);
  }, [demoLeave]);

  const isName = purpose === "name";
  const text = label ?? (isName ? "Archive order" : "Goes live on every sales channel at once");
  const keys = shortcut ?? (isName ? ["Shift", "E"] : undefined);

  return (
    <span
      className="ds-tooltip-demo"
      data-part="demo-row"
      data-pose={animateIn ? "entering" : undefined}
    >
      <Tooltip
        {...props}
        label={text}
        purpose={purpose}
        shortcut={keys}
        animateIn={animateIn}
        open={isOpen}
        onOpenChange={setIsOpen}
      >
        {isName ? (
          <Button label={text} icon={Archive} iconOnly kind="secondary" />
        ) : (
          <Button label={triggerLabel ?? "Publish"} icon={Send} />
        )}
      </Tooltip>
    </span>
  );
}
