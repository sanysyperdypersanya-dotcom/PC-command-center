import { useEffect, useMemo, useState } from "react";
import {
  Activity,
  ArrowDown,
  ArrowUp,
  Clock,
  Cpu,
  Gauge,
  Globe,
  HardDrive,
  ListTree,
  MemoryStick,
  Monitor,
  RefreshCw,
  ShieldCheck,
  Thermometer,
  UserRound,
  Zap,
} from "lucide-react";
import { api } from "../lib/api";
import { useApp } from "../lib/app-context";
import { useI18n } from "../lib/i18n";
import { getTheme } from "../lib/themes";
import {
  formatBytes,
  formatMHz,
  formatNumber,
  formatRate,
  formatTime,
  formatUptime,
} from "../lib/format";
import type { ProcessInfo } from "../types";
import { Badge, Button, IconButton, PageHeader, ProgressBar, SectionCard, cn } from "../components/ui";
import { GaugeRing } from "../components/Gauge";
import { NetworkChart, PerformanceChart, type NetPoint, type PerfPoint } from "../components/Charts";

function driveLetter(mountPoint: string): string {
  const trimmed = mountPoint.replace(/[\\/]+$/, "");
  return trimmed || mountPoint;
}

export default function Dashboard() {
  const { snapshot, history, settings, lastUpdatedAt, refreshNow, navigate } = useApp();
  const { t, lang } = useI18n();
  const palette = getTheme(settings.theme);

  const [now, setNow] = useState(() => Date.now());
  const [spinning, setSpinning] = useState(false);
  const [topProcesses, setTopProcesses] = useState<ProcessInfo[] | null>(null);
  const [visible, setVisible] = useState({ cpu: true, ram: true, gpu: true });

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    let cancelled = false;
    let timer: number | undefined;
    const load = async () => {
      try {
        const list = await api.getProcesses();
        if (!cancelled) {
          const sorted = [...list].sort(
            (a, b) => b.cpuPercent - a.cpuPercent || b.memoryBytes - a.memoryBytes,
          );
          setTopProcesses(sorted.slice(0, 6));
        }
      } catch {
        // Keep the previous list; the dashboard remains usable.
      } finally {
        if (!cancelled) timer = window.setTimeout(load, 4000);
      }
    };
    load();
    return () => {
      cancelled = true;
      if (timer) window.clearTimeout(timer);
    };
  }, []);

  const perfData = useMemo<PerfPoint[]>(
    () =>
      history.slice(-90).map((point) => ({
        t: point.t,
        time: formatTime(point.t, lang),
        cpu: Number(point.cpu.toFixed(1)),
        ram: Number(point.ram.toFixed(1)),
        gpu: Number(point.gpu.toFixed(1)),
      })),
    [history, lang],
  );

  const netData = useMemo<NetPoint[]>(
    () =>
      history.slice(-60).map((point) => ({
        t: point.t,
        time: formatTime(point.t, lang),
        rx: point.netRx / 1024,
        tx: point.netTx / 1024,
      })),
    [history, lang],
  );

  const handleRefresh = () => {
    refreshNow();
    setSpinning(true);
    window.setTimeout(() => setSpinning(false), 750);
  };

  const updatedLabel = (() => {
    if (!lastUpdatedAt) return t("common.loading");
    const age = Math.max(0, Math.round((now - lastUpdatedAt) / 1000));
    return age <= 1 ? t("dash.updatedNow") : t("dash.updatedAgo", { seconds: age });
  })();

  if (!snapshot) {
    return (
      <div>
        <PageHeader
          icon={<Gauge size={22} />}
          title={t("dash.title")}
          subtitle={t("dash.subtitle")}
        />
        <div className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(220px,1fr))]">
          {[0, 1, 2, 3].map((index) => (
            <div key={index} className="card flex h-[290px] flex-col items-center justify-center gap-4 p-5">
              <div className="skeleton h-[140px] w-[140px] rounded-full" />
              <div className="skeleton h-3 w-24" />
              <div className="skeleton h-2.5 w-32" />
            </div>
          ))}
        </div>
        <div className="mt-4 card flex h-[380px] items-center justify-center">
          <div className="flex flex-col items-center gap-3 text-muted">
            <RefreshCw size={22} className="animate-spin text-accent" />
            <span className="text-sm">{t("dash.collecting")}</span>
          </div>
        </div>
      </div>
    );
  }

  const { cpu, memory, gpus, gpuError, disks, network, system } = snapshot;
  const primaryGpu = gpus[0] ?? null;
  const hasGpu = Boolean(primaryGpu);
  const gpuValue = primaryGpu?.utilizationPercent ?? null;
  const cpuTemp = cpu.temperatureC;
  const gpuTemp = primaryGpu?.temperatureC ?? null;

  const toggleSeries = (key: "cpu" | "ram" | "gpu") => {
    if (key === "gpu" && !hasGpu) return;
    setVisible((current) => ({ ...current, [key]: !current[key] }));
  };

  const seriesLegend: Array<{
    key: "cpu" | "ram" | "gpu";
    label: string;
    color: string;
    value: string;
    disabled?: boolean;
  }> = [
    {
      key: "cpu",
      label: "CPU",
      color: palette.accent,
      value: `${cpu.usagePercent.toFixed(0)}%`,
    },
    {
      key: "ram",
      label: "RAM",
      color: palette.accent2,
      value: `${memory.usagePercent.toFixed(0)}%`,
    },
    {
      key: "gpu",
      label: "GPU",
      color: palette.good,
      value: hasGpu && gpuValue !== null ? `${gpuValue.toFixed(0)}%` : "—",
      disabled: !hasGpu,
    },
  ];

  return (
    <div>
      <PageHeader
        icon={<Gauge size={22} />}
        title={t("dash.title")}
        subtitle={t("dash.subtitle")}
        meta={
          <Badge tone="good" icon={<span className="relative flex h-1.5 w-1.5"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-good opacity-70" /><span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-good" /></span>}>
            {t("dash.live")}
          </Badge>
        }
        actions={
          <>
            <div className="chip">
              <span className="h-1.5 w-1.5 rounded-full bg-good" />
              {t("common.updated")}: {updatedLabel}
            </div>
            <IconButton label={t("common.refresh")} onClick={handleRefresh} tone="accent">
              <RefreshCw size={16} className={cn(spinning && "animate-spin")} />
            </IconButton>
          </>
        }
      />

      {/* KPI row */}
      <div className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(220px,1fr))]">
        {/* CPU */}
        <section className="card card-interactive relative overflow-hidden p-5 animate-fade-up stagger-1">
          <div className="pointer-events-none absolute -right-10 -top-10 h-32 w-32 rounded-full bg-accent/10 blur-2xl" />
          <div className="flex items-start justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="icon-tile">
                <Cpu size={17} />
              </div>
              <div className="min-w-0">
                <p className="text-[13px] font-semibold text-ink">{t("dash.cpu")}</p>
                <p className="truncate text-[11px] text-muted" title={cpu.brand}>
                  {cpu.brand}
                </p>
              </div>
            </div>
          </div>
          <div className="mt-4 flex justify-center">
            <GaugeRing value={cpu.usagePercent} size={142} from={palette.accent} to={palette.accent2}>
              <span className="text-[30px] font-semibold leading-none tracking-tight text-ink tabular-nums">
                {Math.round(cpu.usagePercent)}
                <span className="ml-0.5 text-sm font-medium text-muted">%</span>
              </span>
              <span className="mt-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-faint">
                CPU
              </span>
            </GaugeRing>
          </div>
          <div className="mt-4 grid grid-cols-3 gap-2 border-t border-line/50 pt-3 text-center">
            <div>
              <p className="text-[10px] uppercase tracking-wider text-faint">{t("dash.freq")}</p>
              <p className="mt-0.5 truncate font-mono text-xs text-ink">
                {formatMHz(cpu.frequencyMhz)}
              </p>
            </div>
            <div>
              <p className="text-[10px] uppercase tracking-wider text-faint">{t("dash.temp")}</p>
              <p className="mt-0.5 truncate font-mono text-xs text-ink">
                {cpuTemp !== null ? `${Math.round(cpuTemp)}°C` : "—"}
              </p>
            </div>
            <div>
              <p className="text-[10px] uppercase tracking-wider text-faint">
                {t("dash.seriesCpu")}
              </p>
              <p className="mt-0.5 truncate font-mono text-xs text-ink">
                {cpu.physicalCores}C / {cpu.logicalCores}T
              </p>
            </div>
          </div>
        </section>

        {/* RAM */}
        <section className="card card-interactive relative overflow-hidden p-5 animate-fade-up stagger-2">
          <div className="pointer-events-none absolute -right-10 -top-10 h-32 w-32 rounded-full bg-accent2/10 blur-2xl" />
          <div className="flex items-start justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="icon-tile text-accent2">
                <MemoryStick size={17} />
              </div>
              <div className="min-w-0">
                <p className="text-[13px] font-semibold text-ink">{t("dash.ram")}</p>
                <p className="truncate text-[11px] text-muted">
                  {t("dash.usedOf", {
                    used: formatBytes(memory.usedBytes),
                    total: formatBytes(memory.totalBytes),
                  })}
                </p>
              </div>
            </div>
          </div>
          <div className="mt-4 flex justify-center">
            <GaugeRing value={memory.usagePercent} size={142} from={palette.accent2} to={palette.accent}>
              <span className="text-[30px] font-semibold leading-none tracking-tight text-ink tabular-nums">
                {Math.round(memory.usagePercent)}
                <span className="ml-0.5 text-sm font-medium text-muted">%</span>
              </span>
              <span className="mt-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-faint">
                RAM
              </span>
            </GaugeRing>
          </div>
          <div className="mt-4 grid grid-cols-3 gap-2 border-t border-line/50 pt-3 text-center">
            <div>
              <p className="text-[10px] uppercase tracking-wider text-faint">{t("common.total")}</p>
              <p className="mt-0.5 truncate font-mono text-xs text-ink">
                {formatBytes(memory.totalBytes)}
              </p>
            </div>
            <div>
              <p className="text-[10px] uppercase tracking-wider text-faint">
                {t("dash.seriesRam")}
              </p>
              <p className="mt-0.5 truncate font-mono text-xs text-ink">
                {formatBytes(memory.usedBytes)}
              </p>
            </div>
            <div>
              <p className="text-[10px] uppercase tracking-wider text-faint">
                {t("dash.swap")}
              </p>
              <p className="mt-0.5 truncate font-mono text-xs text-ink">
                {memory.swapTotalBytes > 0 ? formatBytes(memory.swapUsedBytes) : "—"}
              </p>
            </div>
          </div>
        </section>

        {/* GPU */}
        <section className="card card-interactive relative overflow-hidden p-5 animate-fade-up stagger-3">
          <div className="pointer-events-none absolute -right-10 -top-10 h-32 w-32 rounded-full bg-good/10 blur-2xl" />
          <div className="flex items-start justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="icon-tile text-good">
                <Zap size={17} />
              </div>
              <div className="min-w-0">
                <p className="text-[13px] font-semibold text-ink">{t("dash.gpu")}</p>
                <p
                  className="truncate text-[11px] text-muted"
                  title={primaryGpu?.name ?? gpuError ?? undefined}
                >
                  {primaryGpu ? primaryGpu.name : t("dash.noGpuShort")}
                </p>
              </div>
            </div>
            {hasGpu && gpuTemp !== null && (
              <span className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-line/60 bg-base/40 px-1.5 py-0.5 font-mono text-[10px] text-muted">
                <Thermometer size={11} className="text-good" />
                {Math.round(gpuTemp)}°C
              </span>
            )}
          </div>
          <div className="mt-4 flex justify-center">
            <GaugeRing value={gpuValue} size={142} from={palette.good} to={palette.accent} stroke={10}>
              {hasGpu && gpuValue !== null ? (
                <>
                  <span className="text-[30px] font-semibold leading-none tracking-tight text-ink tabular-nums">
                    {Math.round(gpuValue)}
                    <span className="ml-0.5 text-sm font-medium text-muted">%</span>
                  </span>
                  <span className="mt-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-faint">
                    GPU
                  </span>
                </>
              ) : (
                <>
                  <span className="text-[28px] font-semibold leading-none text-faint">—</span>
                  <span className="mt-1.5 max-w-[100px] text-center text-[10px] leading-tight text-faint">
                    {t("dash.gpuUnavailable")}
                  </span>
                </>
              )}
            </GaugeRing>
          </div>
          {hasGpu && primaryGpu ? (
            <div className="mt-4 grid grid-cols-3 gap-2 border-t border-line/50 pt-3 text-center">
              <div>
                <p className="text-[10px] uppercase tracking-wider text-faint">
                  {t("dash.vram")}
                </p>
                <p className="mt-0.5 truncate font-mono text-xs text-ink">
                  {formatBytes(primaryGpu.vramUsedBytes)}
                </p>
              </div>
              <div>
                <p className="text-[10px] uppercase tracking-wider text-faint">
                  {t("common.total")}
                </p>
                <p className="mt-0.5 truncate font-mono text-xs text-ink">
                  {formatBytes(primaryGpu.vramTotalBytes)}
                </p>
              </div>
              <div>
                <p className="text-[10px] uppercase tracking-wider text-faint">Power</p>
                <p className="mt-0.5 truncate font-mono text-xs text-ink">
                  {primaryGpu.powerWatts !== null
                    ? `${Math.round(primaryGpu.powerWatts)} W`
                    : "—"}
                </p>
              </div>
            </div>
          ) : (
            <div className="mt-4 rounded-xl border border-line/50 bg-base/35 px-3 py-2.5 text-center text-[11px] leading-relaxed text-muted">
              {t("dash.noGpuText")}
            </div>
          )}
        </section>

        {/* System */}
        <section className="card card-interactive relative overflow-hidden p-5 animate-fade-up stagger-4">
          <div className="pointer-events-none absolute -right-10 -top-10 h-32 w-32 rounded-full bg-accent/10 blur-2xl" />
          <div className="flex items-center gap-2.5">
            <div className="icon-tile">
              <Monitor size={17} />
            </div>
            <div className="min-w-0">
              <p className="text-[13px] font-semibold text-ink">{t("dash.system")}</p>
              <p className="truncate text-[11px] text-muted">{system.hostname}</p>
            </div>
          </div>
          <div className="mt-4">
            <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-faint">
              {t("dash.uptime")}
            </p>
            <p className="mt-1 text-[26px] font-semibold leading-tight tracking-tight text-ink tabular-nums">
              {formatUptime(system.uptimeSecs, lang)}
            </p>
          </div>
          <div className="mt-3 space-y-0.5 border-t border-line/50 pt-2">
            <div className="flex items-center justify-between gap-3 py-1.5 text-xs">
              <span className="flex items-center gap-2 text-muted">
                <ListTree size={13} className="text-faint" />
                {t("dash.processes")}
              </span>
              <span className="font-mono text-ink">
                {formatNumber(system.processCount, lang)}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3 py-1.5 text-xs">
              <span className="flex items-center gap-2 text-muted">
                <Monitor size={13} className="text-faint" />
                {t("dash.os")}
              </span>
              <span className="max-w-[150px] truncate text-right text-ink" title={system.osName}>
                {system.osName}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3 py-1.5 text-xs">
              <span className="flex items-center gap-2 text-muted">
                <UserRound size={13} className="text-faint" />
                {t("dash.user")}
              </span>
              <span className="truncate text-ink">{system.userName}</span>
            </div>
            <div className="flex items-center justify-between gap-3 py-1.5 text-xs">
              <span className="flex items-center gap-2 text-muted">
                {system.isElevated ? (
                  <ShieldCheck size={13} className="text-good" />
                ) : (
                  <UserRound size={13} className="text-faint" />
                )}
                {t("dash.privileges")}
              </span>
              <Badge tone={system.isElevated ? "good" : "neutral"}>
                {system.isElevated ? t("dash.admin") : t("dash.userRights")}
              </Badge>
            </div>
          </div>
          <div className="mt-2 flex items-center justify-between border-t border-line/50 pt-3 text-[11px] text-faint">
            <span className="flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 rounded-full bg-good" />
              {updatedLabel}
            </span>
            <span className="font-mono">{formatTime(snapshot.timestampMs, lang)}</span>
          </div>
        </section>
      </div>

      {/* Charts row */}
      <div className="mt-4 grid gap-4 xl:grid-cols-12">
        <SectionCard
          className="animate-fade-up stagger-5 xl:col-span-8"
          icon={<Activity size={17} />}
          title={t("dash.performance")}
          subtitle={t("dash.performanceSubtitle", { seconds: Math.min(history.length, 90) || 90 })}
          actions={
            <div className="flex flex-wrap items-center gap-1.5">
              {seriesLegend.map((series) => (
                <button
                  key={series.key}
                  type="button"
                  disabled={series.disabled}
                  onClick={() => toggleSeries(series.key)}
                  title={series.disabled ? t("dash.gpuUnavailable") : undefined}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-all",
                    visible[series.key] && !series.disabled
                      ? "border-line/80 bg-elevated/70 text-ink"
                      : "border-transparent bg-transparent text-faint opacity-60 hover:opacity-90",
                    series.disabled && "cursor-not-allowed",
                  )}
                >
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ background: series.color }}
                  />
                  {series.label}
                  <span className="font-mono text-[10px] text-muted">{series.value}</span>
                </button>
              ))}
            </div>
          }
          bodyClassName="px-3 pb-3 pt-1"
        >
          {perfData.length < 2 ? (
            <div className="flex h-[270px] flex-col items-center justify-center gap-3 text-muted">
              <RefreshCw size={20} className="animate-spin text-accent" />
              <span className="text-xs">{t("dash.collecting")}</span>
            </div>
          ) : (
            <PerformanceChart
              data={perfData}
              palette={palette}
              visible={{ cpu: visible.cpu, ram: visible.ram, gpu: visible.gpu && hasGpu }}
            />
          )}
        </SectionCard>

        <SectionCard
          className="animate-fade-up stagger-6 xl:col-span-4"
          icon={<Globe size={17} />}
          title={t("dash.network")}
          subtitle={t("dash.networkSubtitle")}
          bodyClassName="px-4 pb-4 pt-2"
        >
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl border border-line/60 bg-base/35 px-3 py-2.5">
              <div className="flex items-center gap-1.5 text-[11px] text-muted">
                <ArrowDown size={13} className="text-good" />
                {t("dash.receive")}
              </div>
              <p className="mt-1 truncate font-mono text-[15px] font-semibold text-ink">
                {formatRate(network.receivedPerSec)}
              </p>
            </div>
            <div className="rounded-xl border border-line/60 bg-base/35 px-3 py-2.5">
              <div className="flex items-center gap-1.5 text-[11px] text-muted">
                <ArrowUp size={13} className="text-accent2" />
                {t("dash.transmit")}
              </div>
              <p className="mt-1 truncate font-mono text-[15px] font-semibold text-ink">
                {formatRate(network.transmittedPerSec)}
              </p>
            </div>
          </div>
          <div className="mt-2">
            {netData.length >= 2 ? (
              <NetworkChart data={netData} palette={palette} />
            ) : (
              <div className="flex h-[128px] items-center justify-center text-xs text-faint">
                {t("dash.collecting")}
              </div>
            )}
          </div>
          <div className="mt-2 grid grid-cols-2 gap-3 border-t border-line/50 pt-3 text-[11px]">
            <div>
              <p className="text-faint">{t("dash.totalReceived")}</p>
              <p className="mt-0.5 truncate font-mono text-xs text-ink">
                {formatBytes(network.totalReceivedBytes)}
              </p>
            </div>
            <div>
              <p className="text-faint">{t("dash.totalTransmitted")}</p>
              <p className="mt-0.5 truncate font-mono text-xs text-ink">
                {formatBytes(network.totalTransmittedBytes)}
              </p>
            </div>
          </div>
          {network.interfaces.length === 0 && (
            <p className="mt-2 text-[11px] text-faint">{t("dash.noNetwork")}</p>
          )}
        </SectionCard>
      </div>

      {/* Disks + processes */}
      <div className="mt-4 grid gap-4 xl:grid-cols-12">
        <SectionCard
          className="animate-fade-up stagger-7 xl:col-span-7"
          icon={<HardDrive size={17} />}
          title={t("dash.disks")}
          subtitle={t("dash.disksSubtitle")}
          actions={
            <Button size="sm" variant="ghost" onClick={() => navigate("storage")}>
              {t("nav.storage")}
            </Button>
          }
          bodyClassName="px-5 pb-4 pt-2"
        >
          {disks.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted">{t("dash.noDisks")}</p>
          ) : (
            <div className="max-h-[300px] space-y-1 overflow-y-auto pr-1 scroll-area">
              {disks.map((disk, index) => {
                const tone =
                  disk.usagePercent >= 90 ? "bad" : disk.usagePercent >= 75 ? "warn" : "accent";
                return (
                  <div
                    key={disk.mountPoint}
                    className={cn(
                      "rounded-xl border border-transparent px-2.5 py-3 row-hover",
                      index > 0 && "border-t-line/40",
                    )}
                  >
                    <div className="flex items-center gap-3">
                      <div className="icon-tile h-10 w-10 font-mono text-[13px] font-semibold">
                        {driveLetter(disk.mountPoint)}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="truncate text-[13px] font-medium text-ink">
                            {disk.name}
                          </span>
                          {disk.isSystem && <Badge tone="accent">{t("storage.diskSystem")}</Badge>}
                          {disk.isRemovable && (
                            <Badge tone="violet">{t("storage.diskRemovable")}</Badge>
                          )}
                          {disk.fileSystem && (
                            <span className="text-[11px] text-faint">{disk.fileSystem}</span>
                          )}
                        </div>
                        <p className="mt-1 text-[11px] text-muted">
                          {t("dash.of", {
                            used: formatBytes(disk.usedBytes),
                            total: formatBytes(disk.totalBytes),
                          })}
                          <span className="mx-1.5 text-faint">·</span>
                          {t("dash.free", { value: formatBytes(disk.availableBytes) })}
                        </p>
                      </div>
                      <div className="w-[76px] shrink-0 text-right">
                        <p
                          className={cn(
                            "font-mono text-sm font-semibold",
                            tone === "bad"
                              ? "text-bad"
                              : tone === "warn"
                                ? "text-warn"
                                : "text-ink",
                          )}
                        >
                          {disk.usagePercent.toFixed(0)}%
                        </p>
                      </div>
                    </div>
                    <ProgressBar value={disk.usagePercent} tone={tone} size="sm" className="mt-2.5" />
                  </div>
                );
              })}
            </div>
          )}
        </SectionCard>

        <SectionCard
          className="animate-fade-up stagger-8 xl:col-span-5"
          icon={<ListTree size={17} />}
          title={t("dash.topProcesses")}
          subtitle={t("dash.topProcessesSubtitle")}
          actions={
            <Button size="sm" variant="ghost" onClick={() => navigate("processes")}>
              {t("dash.showAllProcesses")}
            </Button>
          }
          bodyClassName="px-3 pb-3 pt-2"
        >
          {topProcesses === null ? (
            <div className="space-y-3 px-2 py-3">
              {[0, 1, 2, 3, 4, 5].map((index) => (
                <div key={index} className="flex items-center gap-3">
                  <div className="skeleton h-9 w-9 rounded-xl" />
                  <div className="flex-1 space-y-1.5">
                    <div className="skeleton h-3 w-1/2" />
                    <div className="skeleton h-2.5 w-1/3" />
                  </div>
                  <div className="skeleton h-3 w-12" />
                </div>
              ))}
            </div>
          ) : topProcesses.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted">{t("dash.noProcesses")}</p>
          ) : (
            <div className="space-y-0.5">
              {topProcesses.map((process, index) => (
                <button
                  key={process.pid}
                  type="button"
                  onClick={() => navigate("processes")}
                  className="flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left row-hover"
                >
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-line/60 bg-elevated/60 text-accent">
                    <Activity size={15} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-[13px] font-medium text-ink">
                        {process.name}
                      </span>
                      <span className="font-mono text-[10px] text-faint">#{index + 1}</span>
                    </div>
                    <p className="mt-0.5 truncate font-mono text-[10px] text-faint">
                      PID {process.pid}
                      {process.user ? ` · ${process.user}` : ""}
                    </p>
                  </div>
                  <div className="w-[104px] shrink-0">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-faint">CPU</span>
                      <span className="font-mono text-ink">{process.cpuPercent.toFixed(1)}%</span>
                    </div>
                    <ProgressBar
                      value={Math.min(process.cpuPercent, 100)}
                      size="sm"
                      tone="accent"
                      className="mt-1.5"
                    />
                    <p className="mt-1 text-right font-mono text-[10px] text-muted">
                      {formatBytes(process.memoryBytes)}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </SectionCard>
      </div>

      <div className="mt-4 flex items-center justify-center gap-2 text-[11px] text-faint">
        <Clock size={12} />
        {system.osName} · {system.kernelVersion}
      </div>
    </div>
  );
}
