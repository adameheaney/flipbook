import { useEffect, useState, type ReactNode } from "react";
import { motionTokens } from "@tokens";
import { Button } from "@ds/Button/Button";
import { TextField } from "@ds/TextField/TextField";
import { Dialog, type Props } from "./Dialog";

type Content = "confirm" | "delete" | "form" | "long";
type DemoProps = Partial<Props> & { content?: Content; leaving?: boolean };

const LONG_TERMS = [
  "These terms apply to every product you list through the storefront and any connected sales channel, starting with your next payout.",
  "Payouts now settle every two business days instead of weekly. Orders flagged by fraud review are held until the review closes, and you will see the hold on the order page.",
  "Refunds issued more than 60 days after an order are drawn from your next payout. If the balance cannot cover them, the remainder is charged to the card on file.",
  "Product listings must describe the item as shipped. Listings that are reported and confirmed as misleading are unpublished, and repeated reports can pause your storefront.",
  "We keep order and customer records for seven years to meet tax requirements. You can export them at any time from Settings.",
  "You can accept these terms now or within 30 days. After that, publishing new products is paused until they are accepted.",
];

const PRESETS: Record<Content, { trigger: string; title: string; description?: string; primaryLabel: string; body?: ReactNode; form?: boolean }> = {
  confirm: {
    trigger: "Publish",
    title: "Publish 12 products?",
    description: "They go live on your storefront and every connected sales channel right away.",
    primaryLabel: "Publish",
  },
  delete: {
    trigger: "Delete product",
    title: "Delete “Linen apron”?",
    description: "The product, its 4 variants and its sales history are removed for good. This can’t be undone.",
    primaryLabel: "Delete product",
  },
  form: {
    trigger: "Add collection",
    title: "Add collection",
    description: "Collections group products on your storefront.",
    primaryLabel: "Create collection",
    form: true,
    body: (
      <>
        <TextField label="Collection name" defaultValue="Summer linen" required />
        <TextField label="URL handle" prefix="/collections/" defaultValue="summer-linen" help="Shown in the address bar of the collection page." />
      </>
    ),
  },
  long: {
    trigger: "Review terms",
    title: "Review the updated seller terms",
    primaryLabel: "Accept terms",
    body: (
      <>
        {LONG_TERMS.map((p) => (
          <p key={p}>{p}</p>
        ))}
      </>
    ),
  },
};

export default function Demo({
  open: openProp = true,
  leaving = false,
  content = "confirm",
  animateIn = false,
  ...props
}: DemoProps) {
  const preset = PRESETS[content];
  const [open, setOpen] = useState(openProp);
  const [animate, setAnimate] = useState(animateIn);

  useEffect(() => setOpen(openProp), [openProp]);
  useEffect(() => setAnimate(animateIn), [animateIn]);
  useEffect(() => {
    if (!leaving) return;
    const timer = window.setTimeout(() => setOpen(false), motionTokens.duration.slow * 1000);
    return () => window.clearTimeout(timer);
  }, [leaving]);

  return (
    <div className="ds-dialog-demo">
      <Button
        label={preset.trigger}
        kind={content === "delete" ? "destructive" : "secondary"}
        onClick={() => {
          setAnimate(true);
          setOpen(true);
        }}
      />
      <div className="ds-dialog-demo__stage">
        <Dialog
          title={preset.title}
          description={preset.description}
          primaryLabel={preset.primaryLabel}
          onPrimary={() => setOpen(false)}
          onSubmit={preset.form ? () => setOpen(false) : undefined}
          {...props}
          open={open}
          animateIn={animate}
          onClose={() => setOpen(false)}
        >
          {preset.body}
        </Dialog>
      </div>
    </div>
  );
}
