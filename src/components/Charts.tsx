import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { ThemePalette } from "../lib/themes";
import { formatRate } from "../lib/format";

export interface PerfPoint {
  t: number;
  time: string;
  cpu: number;
  ram: number;
  gpu: number;
}

export interface NetPoint {
  t: number;
  time: string;
  rx: number;
  tx: number;
}

function tooltipBox(palette: ThemePalette) {
  return {
    background: palette.tooltipBg,
    border: `1px solid ${palette.tooltipBorder}`,
    borderRadius: 12,
    padding: "8px 12px",
    boxShadow: "0 18px 40px -18px rgba(0,0,0,0.6)",
    backdropFilter: "blur(12px)",
  } as const;
}

export function PerformanceChart({
  data,
  palette,
  visible,
}: {
  data: PerfPoint[];
  palette: ThemePalette;
  visible: { cpu: boolean; ram: boolean; gpu: boolean };
}) {
  return (
    <div className="h-[270px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 8, left: -14, bottom: 0 }}>
          <defs>
            <linearGradient id="perf-cpu-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={palette.accent} stopOpacity={0.38} />
              <stop offset="100%" stopColor={palette.accent} stopOpacity={0.02} />
            </linearGradient>
            <linearGradient id="perf-ram-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={palette.accent2} stopOpacity={0.32} />
              <stop offset="100%" stopColor={palette.accent2} stopOpacity={0.02} />
            </linearGradient>
            <linearGradient id="perf-gpu-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={palette.good} stopOpacity={0.28} />
              <stop offset="100%" stopColor={palette.good} stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 6" stroke={palette.grid} vertical={false} />
          <XAxis
            dataKey="time"
            tick={{ fill: palette.axis, fontSize: 11 }}
            tickLine={false}
            axisLine={false}
            minTickGap={52}
            interval="preserveStartEnd"
            tickMargin={8}
          />
          <YAxis
            domain={[0, 100]}
            ticks={[0, 25, 50, 75, 100]}
            tickFormatter={(value: number) => `${value}%`}
            tick={{ fill: palette.axis, fontSize: 11 }}
            tickLine={false}
            axisLine={false}
            width={52}
          />
          <Tooltip
            cursor={{ stroke: palette.axis, strokeOpacity: 0.35, strokeDasharray: "4 4" }}
            content={({ active, payload, label }) => {
              if (!active || !payload || payload.length === 0) return null;
              return (
                <div style={tooltipBox(palette)}>
                  <div className="mb-1.5 text-[11px] font-medium text-faint">{label}</div>
                  <div className="space-y-1">
                    {payload.map((entry) => (
                      <div
                        key={String(entry.dataKey)}
                        className="flex items-center justify-between gap-5 text-xs"
                      >
                        <span className="flex items-center gap-1.5 text-muted">
                          <span
                            className="inline-block h-2 w-2 rounded-full"
                            style={{ background: entry.color }}
                          />
                          {entry.name}
                        </span>
                        <span className="font-mono font-medium text-ink">
                          {Number(entry.value ?? 0).toFixed(1)}%
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              );
            }}
          />
          {visible.ram && (
            <Area
              type="monotone"
              dataKey="ram"
              name="RAM"
              stroke={palette.accent2}
              strokeWidth={2}
              fill="url(#perf-ram-fill)"
              activeDot={{ r: 4, strokeWidth: 0 }}
              isAnimationActive={false}
            />
          )}
          {visible.cpu && (
            <Area
              type="monotone"
              dataKey="cpu"
              name="CPU"
              stroke={palette.accent}
              strokeWidth={2.2}
              fill="url(#perf-cpu-fill)"
              activeDot={{ r: 4, strokeWidth: 0 }}
              isAnimationActive={false}
            />
          )}
          {visible.gpu && (
            <Area
              type="monotone"
              dataKey="gpu"
              name="GPU"
              stroke={palette.good}
              strokeWidth={2}
              fill="url(#perf-gpu-fill)"
              activeDot={{ r: 4, strokeWidth: 0 }}
              isAnimationActive={false}
            />
          )}
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function NetworkChart({
  data,
  palette,
}: {
  data: NetPoint[];
  palette: ThemePalette;
}) {
  return (
    <div className="h-[128px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 6, right: 4, left: -6, bottom: 0 }}>
          <defs>
            <linearGradient id="net-rx-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={palette.accent} stopOpacity={0.42} />
              <stop offset="100%" stopColor={palette.accent} stopOpacity={0.02} />
            </linearGradient>
            <linearGradient id="net-tx-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={palette.accent2} stopOpacity={0.38} />
              <stop offset="100%" stopColor={palette.accent2} stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 6" stroke={palette.grid} vertical={false} />
          <XAxis dataKey="time" hide />
          <YAxis
            tickFormatter={(value: number) => formatRate(value * 1024)}
            tick={{ fill: palette.axis, fontSize: 10 }}
            tickLine={false}
            axisLine={false}
            width={78}
            tickCount={3}
          />
          <Tooltip
            cursor={{ stroke: palette.axis, strokeOpacity: 0.35, strokeDasharray: "4 4" }}
            content={({ active, payload, label }) => {
              if (!active || !payload || payload.length === 0) return null;
              return (
                <div style={tooltipBox(palette)}>
                  <div className="mb-1.5 text-[11px] font-medium text-faint">{label}</div>
                  <div className="space-y-1">
                    {payload.map((entry) => (
                      <div
                        key={String(entry.dataKey)}
                        className="flex items-center justify-between gap-5 text-xs"
                      >
                        <span className="flex items-center gap-1.5 text-muted">
                          <span
                            className="inline-block h-2 w-2 rounded-full"
                            style={{ background: entry.color }}
                          />
                          {entry.name === "rx" ? "↓" : "↑"}
                        </span>
                        <span className="font-mono font-medium text-ink">
                          {formatRate(Number(entry.value ?? 0) * 1024)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              );
            }}
          />
          <Area
            type="monotone"
            dataKey="tx"
            name="tx"
            stroke={palette.accent2}
            strokeWidth={1.8}
            fill="url(#net-tx-fill)"
            activeDot={{ r: 3, strokeWidth: 0 }}
            isAnimationActive={false}
          />
          <Area
            type="monotone"
            dataKey="rx"
            name="rx"
            stroke={palette.accent}
            strokeWidth={1.8}
            fill="url(#net-rx-fill)"
            activeDot={{ r: 3, strokeWidth: 0 }}
            isAnimationActive={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
