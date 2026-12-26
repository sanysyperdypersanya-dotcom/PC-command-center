import { useId, type ReactNode } from "react";
import { clamp } from "../lib/format";

export function GaugeRing({
  value,
  size = 148,
  stroke = 10,
  from,
  to,
  children,
  className,
}: {
  value: number | null;
  size?: number;
  stroke?: number;
  from: string;
  to: string;
  children?: ReactNode;
  className?: string;
}) {
  const gradientId = `gauge-${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const center = size / 2;
  const radius = (size - stroke) / 2 - 2;
  const arc = 75; // 270 degrees out of 100 path units
  const pct = value === null || !Number.isFinite(value) ? 0 : clamp(value);

  return (
    <div className={className} style={{ width: size, height: size, position: "relative" }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <defs>
          <linearGradient id={gradientId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={from} />
            <stop offset="100%" stopColor={to} />
          </linearGradient>
        </defs>
        <g transform={`rotate(135 ${center} ${center})`}>
          <circle
            cx={center}
            cy={center}
            r={radius}
            fill="none"
            stroke="rgb(var(--c-line) / 0.65)"
            strokeWidth={stroke}
            pathLength={100}
            strokeDasharray={`${arc} 100`}
            strokeLinecap="round"
          />
          <circle
            cx={center}
            cy={center}
            r={radius}
            fill="none"
            stroke={`url(#${gradientId})`}
            strokeWidth={stroke}
            pathLength={100}
            strokeDasharray={`${(arc * pct) / 100} ${100 - (arc * pct) / 100}`}
            strokeLinecap="round"
            style={{
              transition: "stroke-dasharray 700ms cubic-bezier(0.22, 1, 0.36, 1)",
              filter: "drop-shadow(0 0 8px rgb(var(--c-accent) / 0.35))",
            }}
          />
        </g>
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">{children}</div>
    </div>
  );
}

/** Small horizontal metric bar with label and value, used for per-core load. */
export function MetricBar({
  label,
  value,
  valueText,
  tone = "accent",
}: {
  label: string;
  value: number;
  valueText?: string;
  tone?: "accent" | "good" | "warn" | "bad";
}) {
  const safe = clamp(value);
  const colors: Record<string, string> = {
    accent: "linear-gradient(90deg, rgb(var(--c-accent)), rgb(var(--c-accent2)))",
    good: "linear-gradient(90deg, rgb(var(--c-good)), rgb(var(--c-good) / 0.7))",
    warn: "linear-gradient(90deg, rgb(var(--c-warn)), rgb(var(--c-warn) / 0.7))",
    bad: "linear-gradient(90deg, rgb(var(--c-bad)), rgb(var(--c-bad) / 0.7))",
  };
  return (
    <div className="rounded-xl border border-line/50 bg-base/35 px-3 py-2.5">
      <div className="mb-2 flex items-center justify-between text-[11px]">
        <span className="font-medium text-muted">{label}</span>
        <span className="font-mono text-ink">{valueText ?? `${safe.toFixed(0)}%`}</span>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-elevated">
        <div
          className="h-full rounded-full transition-[width] duration-700 ease-out"
          style={{ width: `${safe}%`, background: colors[tone] }}
        />
      </div>
    </div>
  );
}
