import { Badge } from "./Badge";
import type { Props, BadgeTone } from "./Badge";

const LABELS: Record<BadgeTone, string> = {
  neutral: "Archived",
  info: "Scheduled",
  success: "Paid",
  warning: "Pending",
  danger: "Payment failed",
};

export default function Demo(props: Partial<Props>) {
  const tone = props.tone ?? "neutral";
  return <Badge {...props} tone={tone} label={props.label ?? LABELS[tone]} />;
}
