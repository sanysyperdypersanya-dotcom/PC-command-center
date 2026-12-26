import { useCallback, useEffect, useState, type ReactNode } from "react";
import {
  Activity,
  CircuitBoard,
  Clock,
  Copy,
  Cpu,
  Database,
  Gauge,
  Globe,
  HardDrive,
  Layers,
  MemoryStick,
  Microchip,
  Monitor,
  RefreshCw,
  ShieldCheck,
  Thermometer,
  UserRound,
  Zap,
} from "lucide-react";
import { api, toAppError } from "../lib/api";
import { useApp } from "../lib/app-context";
import { useI18n } from "../lib/i18n";
import type { TranslationKey } from "../lib/i18n";
import { useToast } from "../components/Toast";
import { getTheme } from "../lib/themes";
import {
  formatBytes,
  formatDate,
  formatDateTime,
  formatMHz,
  formatRate,
  formatUptime,
} from "../lib/format";
import type { GpuStats, PhysicalDisk, SystemInfo } from "../types";
import {
  Badge,
  Button,
  EmptyState,
  PageHeader,
  ProgressBar,
  SectionCard,
  Skeleton,
  cn,
  type BadgeTone,
} from "../components/ui";
import { GaugeRing, MetricBar } from "../components/Gauge";

const DISK_HEALTH: Record<string, { tone: BadgeTone; key: TranslationKey }> = {
  healthy: { tone: "good", key: "hw.diskHealth.healthy" },
  warning: { tone: "warn", key: "hw.diskHealth.warning" },
  unhealthy: { tone: "bad", key: "hw.diskHealth.unhealthy" },
  unknown: { tone: "neutral", key: "hw.diskHealth.unknown" },
};

function driveLetterForMount(mountPoint: string): string | null {
  const match = /^([A-Za-z]):[\\/]?/.exec(mountPoint.trim());
  return match ? `${match[1].toUpperCase()}:` : null;
}

/** Finds the physical drive that hosts the volume mounted at `mountPoint`. */
function physicalDiskForMount(
  physicalDisks: PhysicalDisk[] | undefined,
  mountPoint: string,
): PhysicalDisk | undefined {
  const letter = driveLetterForMount(mountPoint);
  if (!letter) return undefined;
  return (physicalDisks ?? []).find((disk) => disk.volumes.includes(letter));
}

function Fact({
  label,
  value,
  icon,
  mono = false,
}: {
  label: string;
  value: ReactNode;
  icon?: ReactNode;
  mono?: boolean;
}) {
  return (
    <div className="rounded-xl border border-line/50 bg-base/30 px-3.5 py-3">
      <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-faint">
        {icon}
        <span className="truncate">{label}</span>
      </div>
      <div
        className={cn(
          "mt-1.5 text-[13px] font-medium leading-snug text-ink break-anywhere",
          mono && "font-mono text-xs",
        )}
      >
        {value}
      </div>
    </div>
  );
}

function GpuCard({
  gpu,
  palette,
}: {
  gpu: GpuStats;
  palette: ReturnType<typeof getTheme>;
}) {
  const { t } = useI18n();
  const vramPercent =
    gpu.vramTotalBytes > 0 ? (gpu.vramUsedBytes / gpu.vramTotalBytes) * 100 : 0;
  const util = gpu.utilizationPercent ?? 0;

  return (
    <div className="rounded-2xl border border-line/60 bg-base/25 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-good/25 bg-good/10 text-good">
            <Zap size={20} />
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-ink" title={gpu.name}>
              {gpu.name}
            </p>
            <p className="mt-0.5 font-mono text-[11px] text-muted">
              PCI {gpu.pciBusId ?? "—"}
              {gpu.driverVersion ? ` · Driver ${gpu.driverVersion}` : ""}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {gpu.temperatureC !== null && (
            <Badge tone="good" icon={<Thermometer size={11} />}>
              {Math.round(gpu.temperatureC)}°C
            </Badge>
          )}
          {gpu.powerWatts !== null && (
            <Badge tone="warn" icon={<Activity size={11} />}>
              {Math.round(gpu.powerWatts)} W
              {gpu.powerLimitWatts !== null ? ` / ${Math.round(gpu.powerLimitWatts)} W` : ""}
            </Badge>
          )}
        </div>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-line/50 bg-base/30 px-3.5 py-3">
          <div className="flex items-center justify-between text-xs">
            <span className="text-muted">{t("hw.gpuUtil")}</span>
            <span className="font-mono font-semibold text-ink">
              {gpu.utilizationPercent !== null ? `${Math.round(util)}%` : "—"}
            </span>
          </div>
          <ProgressBar
            value={util}
            size="sm"
            tone="accent"
            className="mt-2"
          />
          <div className="mt-3 flex items-center justify-between text-xs">
            <span className="text-muted">{t("hw.gpuMemUtil")}</span>
            <span className="font-mono text-ink">
              {gpu.memoryUtilizationPercent !== null
                ? `${Math.round(gpu.memoryUtilizationPercent)}%`
                : "—"}
            </span>
          </div>
          <ProgressBar
            value={gpu.memoryUtilizationPercent ?? 0}
            size="sm"
            tone="accent"
            className="mt-2"
          />
        </div>

        <div className="rounded-xl border border-line/50 bg-base/30 px-3.5 py-3">
          <div className="flex items-center justify-between text-xs">
            <span className="text-muted">{t("hw.gpuVram")}</span>
            <span className="font-mono text-ink">
              {formatBytes(gpu.vramUsedBytes)} / {formatBytes(gpu.vramTotalBytes)}
            </span>
          </div>
          <div className="mt-2 flex items-center gap-3">
            <ProgressBar
              value={vramPercent}
              size="md"
              tone={vramPercent >= 90 ? "bad" : vramPercent >= 75 ? "warn" : "accent"}
              className="flex-1"
            />
            <span className="w-10 text-right font-mono text-xs font-semibold text-ink">
              {vramPercent.toFixed(0)}%
            </span>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-3 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-muted">
                <Gauge size={12} className="text-faint" />
                {t("hw.gpuClock")}
              </span>
              <span className="font-mono text-ink">
                {gpu.clockMhz !== null ? `${gpu.clockMhz} MHz` : "—"}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-muted">
                <Layers size={12} className="text-faint" />
                {t("hw.gpuMemClock")}
              </span>
              <span className="font-mono text-ink">
                {gpu.memoryClockMhz !== null ? `${gpu.memoryClockMhz} MHz` : "—"}
              </span>
            </div>
          </div>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap gap-2 text-[11px] text-muted">
        <span className="chip">
          <Thermometer size={12} className="text-good" />
          {t("hw.gpuTemp")}: {gpu.temperatureC !== null ? `${Math.round(gpu.temperatureC)}°C` : "—"}
        </span>
        <span className="chip">
          <Activity size={12} className="text-accent" />
          {t("hw.gpuFan")}: {gpu.fanPercent !== null ? `${Math.round(gpu.fanPercent)}%` : "—"}
        </span>
        <span className="chip">
          <Zap size={12} className="text-warn" />
          {t("hw.gpuPower")}: {gpu.powerWatts !== null ? `${Math.round(gpu.powerWatts)} W` : "—"}
        </span>
        <span className="chip">
          <Microchip size={12} className="text-faint" />
          {t("hw.gpuDriver")}: {gpu.driverVersion ?? "—"}
        </span>
        <span
          className="chip"
          style={{ borderColor: `${palette.accent}44`, color: palette.accent }}
        >
          GPU #{gpu.index}
        </span>
      </div>
    </div>
  );
}

export default function Hardware() {
  const { snapshot, settings, refreshNow } = useApp();
  const { t, lang } = useI18n();
  const toast = useToast();
  const palette = getTheme(settings.theme);

  const [info, setInfo] = useState<SystemInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    async (manual: boolean) => {
      if (manual) setRefreshing(true);
      else setLoading(true);
      try {
        const data = await api.getSystemInfo();
        setInfo(data);
        setError(null);
        if (manual) refreshNow();
      } catch (err) {
        const appError = toAppError(err);
        setError(appError.message);
        if (manual) toast.error(`${t("hw.loadFailed")}: ${appError.message}`);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [refreshNow, t, toast],
  );

  useEffect(() => {
    void load(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const copyReport = async () => {
    if (!info) return;
    const lines = [
      "PC Command Center — System Report",
      `Date: ${new Date().toISOString()}`,
      `App version: ${info.appVersion}`,
      "",
      `Hostname: ${info.hostname}`,
      `User: ${info.userName}`,
      `OS: ${info.osName} ${info.osVersion} (build ${info.osBuild}, ${info.osEdition})`,
      `Kernel: ${info.kernelVersion} ${info.architecture}`,
      `Uptime: ${formatUptime(info.uptimeSecs, "en")}`,
      `Elevated: ${info.isElevated ? "yes" : "no"}`,
      "",
      `CPU: ${info.cpu.brand} (${info.cpu.vendor})`,
      `Cores: ${info.cpu.physicalCores} physical / ${info.cpu.logicalCores} logical`,
      `Frequency: base ${info.cpu.baseFrequencyMhz} MHz, current ${info.cpu.currentFrequencyMhz} MHz`,
      `CPU temperature: ${info.cpu.temperatureC !== null ? `${info.cpu.temperatureC}°C` : "n/a"}`,
      "",
      `Memory: ${formatBytes(info.memory.usedBytes)} / ${formatBytes(info.memory.totalBytes)} used`,
      `Page file: ${formatBytes(info.memory.swapUsedBytes)} / ${formatBytes(info.memory.swapTotalBytes)}`,
      ...info.memoryModules.map(
        (module) =>
          `  ${module.slot}: ${formatBytes(module.capacityBytes)} ${module.memoryType} ${module.configuredSpeedMhz || module.speedMhz} MHz ${module.manufacturer} ${module.partNumber}`,
      ),
      "",
      ...info.disks.map((disk) => {
        const hardware = physicalDiskForMount(info.physicalDisks, disk.mountPoint);
        const usage = `${formatBytes(disk.usedBytes)} / ${formatBytes(disk.totalBytes)} used (${disk.usagePercent.toFixed(0)}%)`;
        if (!hardware) {
          return `Disk ${disk.mountPoint} (${disk.name}): ${usage} · ${disk.fileSystem} · ${disk.kind}`;
        }
        const details = [
          hardware.model,
          hardware.manufacturer ? `manufacturer ${hardware.manufacturer}` : null,
          hardware.mediaType !== "Unspecified" ? hardware.mediaType : null,
          hardware.busType !== "Unknown" ? hardware.busType : null,
          `health ${hardware.health}`,
          hardware.operationalStatus.length > 0 ? hardware.operationalStatus.join("/") : null,
          hardware.firmwareVersion ? `firmware ${hardware.firmwareVersion}` : null,
          hardware.serialNumber ? `S/N ${hardware.serialNumber}` : null,
        ].filter(Boolean);
        return `Disk ${disk.mountPoint} (${disk.name}): ${usage} · ${disk.fileSystem} · ${details.join(" · ")}`;
      }),
      "",
      ...(info.gpus.length > 0
        ? info.gpus.map(
            (gpu) =>
              `GPU ${gpu.index}: ${gpu.name} | temp ${gpu.temperatureC ?? "n/a"}°C | util ${gpu.utilizationPercent ?? "n/a"}% | VRAM ${formatBytes(gpu.vramUsedBytes)}/${formatBytes(gpu.vramTotalBytes)} | power ${gpu.powerWatts ?? "n/a"} W | driver ${gpu.driverVersion ?? "n/a"}`,
          )
        : [`GPU: ${info.gpuError ?? "not available"}`]),
      "",
      ...(info.motherboard
        ? [`Motherboard: ${info.motherboard.manufacturer} ${info.motherboard.product} ${info.motherboard.version}`]
        : []),
      ...(info.bios
        ? [`BIOS: ${info.bios.vendor} ${info.bios.version} (${info.bios.releaseDate})`]
        : []),
    ];

    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      toast.success(t("hw.reportCopied"));
    } catch {
      toast.error(t("hw.copyFailed"));
    }
  };

  const header = (
    <PageHeader
      icon={<Cpu size={22} />}
      title={t("hw.title")}
      subtitle={t("hw.subtitle")}
      actions={
        <>
          <Button
            variant="secondary"
            icon={<Copy size={15} />}
            onClick={copyReport}
            disabled={!info}
          >
            {t("hw.copyReport")}
          </Button>
          <Button
            variant="primary"
            icon={<RefreshCw size={15} />}
            loading={refreshing}
            onClick={() => void load(true)}
          >
            {t("common.refresh")}
          </Button>
        </>
      }
    />
  );

  if (loading && !info) {
    return (
      <div>
        {header}
        <div className="card flex flex-col items-center justify-center gap-4 py-24 text-muted animate-fade-in">
          <RefreshCw size={24} className="animate-spin text-accent" />
          <p className="text-sm">{t("hw.loading")}</p>
        </div>
      </div>
    );
  }

  if (!info) {
    return (
      <div>
        {header}
        <div className="card">
          <EmptyState
            icon={<Cpu size={24} />}
            title={t("hw.loadFailed")}
            text={error ?? undefined}
            action={
              <Button variant="primary" onClick={() => void load(true)} icon={<RefreshCw size={15} />}>
                {t("common.retry")}
              </Button>
            }
          />
        </div>
      </div>
    );
  }

  const cpu = snapshot?.cpu ?? null;
  const memory = snapshot?.memory ?? info.memory;
  const gpus = snapshot && snapshot.gpus.length > 0 ? snapshot.gpus : info.gpus;
  const gpuError = (snapshot && snapshot.gpus.length > 0 ? snapshot.gpuError : info.gpuError) ?? info.gpuError;
  const network = snapshot?.network ?? info.network;

  const cpuUsage = cpu?.usagePercent ?? info.cpu.usagePercent;
  const cpuPerCore = cpu?.perCore ?? info.cpu.perCore;
  const cpuFreq = cpu?.frequencyMhz || info.cpu.currentFrequencyMhz;
  const cpuTemp = cpu?.temperatureC ?? info.cpu.temperatureC;

  return (
    <div>
      {header}

      {/* OS summary */}
      <SectionCard
        icon={<Monitor size={17} />}
        title={t("hw.osSection")}
        subtitle={`${info.osName} ${info.osVersion}`}
        className="animate-fade-up stagger-1"
        actions={
          <Badge tone={info.isElevated ? "good" : "neutral"} icon={<ShieldCheck size={11} />}>
            {info.isElevated ? t("dash.admin") : t("dash.userRights")}
          </Badge>
        }
      >
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
          <Fact label={t("hw.hostname")} value={info.hostname} icon={<Monitor size={11} />} />
          <Fact label={t("hw.currentUser")} value={info.userName} icon={<UserRound size={11} />} />
          <Fact
            label={t("hw.osName")}
            value={`${info.osName}${info.osEdition ? ` · ${info.osEdition}` : ""}`}
            icon={<Layers size={11} />}
          />
          <Fact label={t("hw.osVersion")} value={info.osVersion || "—"} />
          <Fact label={t("hw.osBuild")} value={info.osBuild || "—"} mono />
          <Fact label={t("hw.kernel")} value={info.kernelVersion || "—"} mono />
          <Fact label={t("hw.architecture")} value={info.architecture} mono />
          <Fact
            label={t("hw.uptime")}
            value={formatUptime(snapshot?.system.uptimeSecs ?? info.uptimeSecs, lang)}
            icon={<Clock size={11} />}
          />
          <Fact
            label={t("hw.bootTime")}
            value={formatDateTime(info.bootTime > 0 ? info.bootTime * 1000 : null, lang)}
          />
          <Fact
            label={t("hw.processes")}
            value={`${info.processCount} / ${info.threadCount ?? "—"} / ${info.handleCount ?? "—"}`}
            mono
          />
          <Fact
            label={t("hw.elevation")}
            value={
              <Badge tone={info.isElevated ? "good" : "neutral"}>
                {info.isElevated ? t("dash.admin") : t("dash.userRights")}
              </Badge>
            }
          />
          <Fact label={t("hw.appVersion")} value={`PC Command Center ${info.appVersion}`} mono />
        </div>
      </SectionCard>

      {/* CPU */}
      <SectionCard
        icon={<Cpu size={17} />}
        title={t("hw.cpuSection")}
        subtitle={info.cpu.brand}
        className="mt-4 animate-fade-up stagger-2"
        actions={
          <Badge tone={cpuTemp !== null ? "accent" : "neutral"} icon={<Thermometer size={11} />}>
            {cpuTemp !== null ? `${Math.round(cpuTemp)}°C` : t("hw.tempUnavailable")}
          </Badge>
        }
      >
        <div className="grid gap-5 lg:grid-cols-[auto_1fr] lg:items-center">
          <div className="flex items-center justify-center gap-5">
            <GaugeRing value={cpuUsage} size={150} from={palette.accent} to={palette.accent2}>
              <span className="text-[32px] font-semibold leading-none tracking-tight text-ink tabular-nums">
                {Math.round(cpuUsage)}
                <span className="ml-0.5 text-sm font-medium text-muted">%</span>
              </span>
              <span className="mt-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-faint">
                CPU
              </span>
            </GaugeRing>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            <Fact label={t("hw.vendor")} value={info.cpu.vendor || "—"} mono />
            <Fact label={t("hw.physicalCores")} value={info.cpu.physicalCores} />
            <Fact label={t("hw.logicalCores")} value={info.cpu.logicalCores} />
            <Fact label={t("hw.baseFreq")} value={formatMHz(info.cpu.baseFrequencyMhz)} />
            <Fact label={t("hw.currentFreq")} value={formatMHz(cpuFreq)} />
            <Fact
              label={t("hw.temperature")}
              value={cpuTemp !== null ? `${cpuTemp.toFixed(1)}°C` : t("common.na")}
            />
          </div>
        </div>

        {cpuPerCore.length > 0 && (
          <div className="mt-5">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-[13px] font-semibold text-ink">{t("hw.perCore")}</h3>
              <span className="font-mono text-[11px] text-faint">
                {t("hw.perCoreSummary", { count: cpuPerCore.length })}
              </span>
            </div>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {cpuPerCore.map((value, index) => (
                <MetricBar
                  key={index}
                  label={`CPU ${index}`}
                  value={value}
                  tone={value >= 90 ? "bad" : value >= 75 ? "warn" : "accent"}
                />
              ))}
            </div>
          </div>
        )}
      </SectionCard>

      {/* Memory */}
      <SectionCard
        icon={<MemoryStick size={17} />}
        title={t("hw.memorySection")}
        subtitle={t("dash.usedOf", {
          used: formatBytes(memory.usedBytes),
          total: formatBytes(memory.totalBytes),
        })}
        className="mt-4 animate-fade-up stagger-3"
      >
        <div className="grid gap-5 lg:grid-cols-[auto_1fr] lg:items-center">
          <div className="flex justify-center">
            <GaugeRing value={memory.usagePercent} size={150} from={palette.accent2} to={palette.accent}>
              <span className="text-[32px] font-semibold leading-none tracking-tight text-ink tabular-nums">
                {Math.round(memory.usagePercent)}
                <span className="ml-0.5 text-sm font-medium text-muted">%</span>
              </span>
              <span className="mt-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-faint">
                RAM
              </span>
            </GaugeRing>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Fact label={t("dash.ram")} value={formatBytes(memory.totalBytes)} />
            <Fact label={t("common.used")} value={formatBytes(memory.usedBytes)} />
            <Fact label={t("common.available")} value={formatBytes(memory.availableBytes)} />
            <Fact
              label={t("hw.virtualMemory")}
              value={
                memory.swapTotalBytes > 0
                  ? `${formatBytes(memory.swapUsedBytes)} / ${formatBytes(memory.swapTotalBytes)}`
                  : t("common.na")
              }
            />
          </div>
        </div>

        <div className="mt-5">
          <h3 className="mb-3 text-[13px] font-semibold text-ink">{t("hw.modules")}</h3>
          {info.memoryModules.length === 0 ? (
            <div className="rounded-xl border border-dashed border-line/70 bg-base/25 px-4 py-6 text-center text-xs text-muted">
              {t("hw.noModules")}
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-line/60">
              <table className="w-full min-w-[680px] text-left text-xs">
                <thead className="bg-elevated/50 text-[10px] uppercase tracking-wider text-faint">
                  <tr>
                    <th className="px-3.5 py-2.5 font-semibold">{t("hw.moduleSlot")}</th>
                    <th className="px-3.5 py-2.5 font-semibold">{t("hw.moduleCapacity")}</th>
                    <th className="px-3.5 py-2.5 font-semibold">{t("hw.moduleType")}</th>
                    <th className="px-3.5 py-2.5 font-semibold">{t("hw.moduleSpeed")}</th>
                    <th className="px-3.5 py-2.5 font-semibold">{t("hw.moduleConfigured")}</th>
                    <th className="px-3.5 py-2.5 font-semibold">{t("hw.moduleManufacturer")}</th>
                    <th className="px-3.5 py-2.5 font-semibold">{t("hw.modulePart")}</th>
                  </tr>
                </thead>
                <tbody>
                  {info.memoryModules.map((module, index) => (
                    <tr
                      key={`${module.slot}-${index}`}
                      className="border-t border-line/40 text-ink"
                    >
                      <td className="px-3.5 py-2.5 font-medium">{module.slot}</td>
                      <td className="px-3.5 py-2.5 font-mono">{formatBytes(module.capacityBytes)}</td>
                      <td className="px-3.5 py-2.5">
                        <Badge tone="accent">{module.memoryType}</Badge>
                      </td>
                      <td className="px-3.5 py-2.5 font-mono">
                        {module.speedMhz > 0 ? `${module.speedMhz} MHz` : "—"}
                      </td>
                      <td className="px-3.5 py-2.5 font-mono">
                        {module.configuredSpeedMhz > 0 ? `${module.configuredSpeedMhz} MHz` : "—"}
                      </td>
                      <td className="px-3.5 py-2.5">{module.manufacturer || "—"}</td>
                      <td className="px-3.5 py-2.5 font-mono text-[11px]">
                        {module.partNumber || "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </SectionCard>

      {/* GPU */}
      <SectionCard
        icon={<Zap size={17} />}
        title={t("hw.gpuSection")}
        subtitle={gpus.length > 0 ? `${gpus.length} × NVIDIA` : t("dash.noGpuShort")}
        className="mt-4 animate-fade-up stagger-4"
        actions={
          <Badge tone={gpus.length > 0 ? "good" : "neutral"} icon={<Zap size={11} />}>
            NVML
          </Badge>
        }
      >
        {gpus.length === 0 ? (
          <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-line/70 bg-base/25 px-5 py-10 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-line/70 bg-elevated/60 text-faint">
              <Zap size={22} />
            </div>
            <p className="max-w-lg text-sm text-muted">{t("hw.noGpuText")}</p>
            {gpuError && <p className="font-mono text-[11px] text-faint">{gpuError}</p>}
          </div>
        ) : (
          <div className="space-y-3">
            {gpus.map((gpu) => (
              <GpuCard key={gpu.index} gpu={gpu} palette={palette} />
            ))}
          </div>
        )}
      </SectionCard>

      {/* Motherboard + BIOS */}
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <SectionCard
          icon={<CircuitBoard size={17} />}
          title={t("hw.boardSection")}
          className="animate-fade-up stagger-5"
        >
          {info.motherboard ? (
            <div className="space-y-0.5">
              <Fact
                label={t("hw.manufacturer")}
                value={info.motherboard.manufacturer || "—"}
              />
              <div className="h-3" />
              <Fact label={t("hw.product")} value={info.motherboard.product || "—"} />
              <div className="h-3" />
              <Fact label={t("hw.version")} value={info.motherboard.version || "—"} mono />
            </div>
          ) : (
            <p className="py-4 text-center text-xs text-muted">{t("common.na")}</p>
          )}
        </SectionCard>
        <SectionCard
          icon={<Database size={17} />}
          title={t("hw.biosSection")}
          className="animate-fade-up stagger-6"
        >
          {info.bios ? (
            <div className="space-y-0.5">
              <Fact label={t("hw.biosVendor")} value={info.bios.vendor || "—"} />
              <div className="h-3" />
              <Fact label={t("hw.biosVersion")} value={info.bios.version || "—"} mono />
              <div className="h-3" />
              <Fact label={t("hw.biosDate")} value={info.bios.releaseDate || "—"} mono />
            </div>
          ) : (
            <p className="py-4 text-center text-xs text-muted">{t("common.na")}</p>
          )}
        </SectionCard>
      </div>

      {/* Disks + network */}
      <div className="mt-4 grid gap-4 xl:grid-cols-2">
        <SectionCard
          icon={<HardDrive size={17} />}
          title={t("dash.disks")}
          subtitle={t("hw.disksSubtitle")}
          className="animate-fade-up stagger-7"
          bodyClassName="px-5 pb-4 pt-2"
        >
          {info.disks.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted">{t("dash.noDisks")}</p>
          ) : (
            <div className="space-y-1">
              {info.disks.map((disk) => {
                const hardware = physicalDiskForMount(info.physicalDisks, disk.mountPoint);
                const health = hardware ? (DISK_HEALTH[hardware.health] ?? DISK_HEALTH.unknown) : null;
                const mediaType =
                  hardware && hardware.mediaType !== "Unspecified"
                    ? hardware.mediaType
                    : disk.kind;
                const metaParts = [
                  disk.fileSystem,
                  mediaType,
                  hardware && hardware.busType !== "Unknown" ? hardware.busType : null,
                ].filter(Boolean);
                const healthTitle =
                  hardware && health
                    ? `${t("hw.diskHealthTitle")}: ${t(health.key)}${
                        hardware.operationalStatus.length > 0
                          ? ` (${hardware.operationalStatus.join(", ")})`
                          : ""
                      }`
                    : undefined;
                return (
                  <div key={disk.mountPoint} className="rounded-xl px-2 py-2.5 row-hover">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-3">
                        <div className="icon-tile h-9 w-9 font-mono text-xs font-semibold">
                          {disk.mountPoint.replace(/[\\/]+$/, "")}
                        </div>
                        <div className="min-w-0">
                          <p className="flex min-w-0 items-center gap-1.5 text-[13px] font-medium text-ink">
                            <span className="truncate">{disk.name}</span>
                            {hardware?.isSystem && (
                              <span className="shrink-0 rounded-md border border-accent/30 bg-accent/10 px-1.5 py-0.5 text-[10px] font-medium leading-none text-accent">
                                {t("storage.diskSystem")}
                              </span>
                            )}
                          </p>
                          <p className="mt-0.5 truncate text-[11px] text-muted">
                            {metaParts.join(" · ")}
                          </p>
                        </div>
                      </div>
                      <div className="shrink-0 text-right">
                        <div className="flex items-center justify-end gap-2">
                          {hardware && health && (
                            <span title={healthTitle}>
                              <Badge
                                tone={health.tone}
                                icon={<span className="h-1.5 w-1.5 rounded-full bg-current" />}
                              >
                                {t(health.key)}
                              </Badge>
                            </span>
                          )}
                          <p className="font-mono text-sm font-semibold text-ink">
                            {disk.usagePercent.toFixed(0)}%
                          </p>
                        </div>
                        <p className="mt-1 text-[10px] text-faint">
                          {t("dash.free", { value: formatBytes(disk.availableBytes) })}
                        </p>
                      </div>
                    </div>
                    <ProgressBar
                      value={disk.usagePercent}
                      size="sm"
                      tone={disk.usagePercent >= 90 ? "bad" : disk.usagePercent >= 75 ? "warn" : "accent"}
                      className="mt-2"
                    />
                    {hardware && (
                      <div className="mt-3 grid grid-cols-[minmax(0,0.85fr)_minmax(0,1.55fr)_minmax(0,0.8fr)] gap-x-3 border-t border-line/40 pt-2.5">
                        <div className="min-w-0">
                          <p className="text-[10px] uppercase tracking-wider text-faint">
                            {t("hw.manufacturer")}
                          </p>
                          <p
                            className="mt-0.5 truncate text-[11px] font-medium text-ink"
                            title={hardware.manufacturer || undefined}
                          >
                            {hardware.manufacturer || "—"}
                          </p>
                        </div>
                        <div className="min-w-0">
                          <p className="text-[10px] uppercase tracking-wider text-faint">
                            {t("hw.diskModel")}
                          </p>
                          <p
                            className="mt-0.5 truncate font-mono text-[11px] text-ink"
                            title={
                              hardware.serialNumber
                                ? `${hardware.model} · ${t("hw.diskSerial")}: ${hardware.serialNumber}`
                                : hardware.model
                            }
                          >
                            {hardware.model || "—"}
                          </p>
                        </div>
                        <div className="min-w-0">
                          <p className="text-[10px] uppercase tracking-wider text-faint">
                            {t("hw.diskFirmware")}
                          </p>
                          <p
                            className="mt-0.5 truncate font-mono text-[11px] text-ink"
                            title={hardware.firmwareVersion || undefined}
                          >
                            {hardware.firmwareVersion || "—"}
                          </p>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </SectionCard>

        <SectionCard
          icon={<Globe size={17} />}
          title={t("hw.networkSection")}
          subtitle={`${network.interfaces.length} × interfaces`}
          className="animate-fade-up stagger-8"
          bodyClassName="px-5 pb-4 pt-2"
        >
          {network.interfaces.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted">{t("hw.noNetwork")}</p>
          ) : (
            <div className="space-y-2">
              {network.interfaces.map((iface) => (
                <div
                  key={iface.name}
                  className="rounded-xl border border-line/50 bg-base/30 px-3.5 py-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="truncate text-[13px] font-medium text-ink">{iface.name}</p>
                    <span className="font-mono text-[10px] text-faint">{iface.macAddress}</span>
                  </div>
                  <div className="mt-2 grid grid-cols-2 gap-3 text-[11px] sm:grid-cols-4">
                    <div>
                      <p className="text-faint">↓ {t("hw.rxRate")}</p>
                      <p className="mt-0.5 truncate font-mono text-xs text-ink">
                        {formatRate(iface.receivedPerSec)}
                      </p>
                    </div>
                    <div>
                      <p className="text-faint">↑ {t("hw.txRate")}</p>
                      <p className="mt-0.5 truncate font-mono text-xs text-ink">
                        {formatRate(iface.transmittedPerSec)}
                      </p>
                    </div>
                    <div>
                      <p className="text-faint">{t("hw.rxTotal")}</p>
                      <p className="mt-0.5 truncate font-mono text-xs text-ink">
                        {formatBytes(iface.totalReceivedBytes)}
                      </p>
                    </div>
                    <div>
                      <p className="text-faint">{t("hw.txTotal")}</p>
                      <p className="mt-0.5 truncate font-mono text-xs text-ink">
                        {formatBytes(iface.totalTransmittedBytes)}
                      </p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </SectionCard>
      </div>

      <p className="mt-5 text-center font-mono text-[10px] text-faint">
        {formatDate(info.bootTime > 0 ? info.bootTime * 1000 : null, lang)} · {info.hostname} ·{" "}
        {info.architecture}
      </p>
    </div>
  );
}
