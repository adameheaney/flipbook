import { useState } from "react";
import { Plus, Trash2, Download, MoreHorizontal, type LucideIcon } from "lucide-react";
import { Button, type Props } from "./Button";

const ICONS: Record<string, LucideIcon> = {
  plus: Plus,
  trash: Trash2,
  download: Download,
  more: MoreHorizontal,
};

type DemoProps = Omit<Partial<Props>, "icon"> & { icon?: string };

export default function Demo({ icon, label = "Save product", loading, onClick, ...props }: DemoProps) {
  const [busy, setBusy] = useState(!!loading);
  return (
    <div className="ds-button-demo-frame">
      <Button
        label={label}
        icon={icon ? ICONS[icon] : undefined}
        loading={busy}
        onClick={(e) => {
          onClick?.(e);
          if (!loading) return;
          setBusy(true);
        }}
        {...props}
      />
    </div>
  );
}
