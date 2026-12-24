import { ProgressBar, type ProgressBarProps } from "./ProgressBar";

type DemoProps = Partial<ProgressBarProps> & { frame?: "default" | "narrow" };

export default function Demo({ frame = "default", ...props }: DemoProps) {
  return (
    <div className="ds-progress-bar-demo" data-frame={frame}>
      <ProgressBar
        label="Importing orders"
        value={1240}
        max={2400}
        unit="orders"
        detail="About 2 minutes left"
        {...props}
      />
    </div>
  );
}
