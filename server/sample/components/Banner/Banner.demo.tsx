import { useEffect, useState } from "react";
import { Banner, type Props } from "./Banner";
import "./Banner.css";

export default function Demo({ open: openProp = true, onDismiss, title, animateIn = false, ...props }: Partial<Props>) {
  const [open, setOpen] = useState(openProp);
  useEffect(() => setOpen(openProp), [openProp]);

  return (
    <div className="ds-banner-demo" data-pose={animateIn ? "entering" : undefined}>
      <Banner
        title={title ?? "Your next payout is scheduled for Friday"}
        {...props}
        animateIn={animateIn}
        open={open}
        onDismiss={() => {
          setOpen(false);
          onDismiss?.();
        }}
      />
    </div>
  );
}
