import type { PhysicalDisk, Snapshot, SystemInfo } from "../types";
import { formatBytes, formatDateTime, formatMHz, formatRate, formatUptime } from "./format";

/**
 * Structured system report. The same document feeds both the clipboard copy
 * and the PDF export rendered by the Rust backend.
 */
export interface ReportRow {
  label: string;
  value: string;
  mono?: boolean;
}

export interface ReportBlock {
  title?: string;
  subtitle?: string;
  rows: ReportRow[];
}

export interface ReportSection {
  title: string;
  blocks: ReportBlock[];
}

export interface ReportDocument {
  title: string;
  subtitle: string;
  generatedAt: string;
  generatedIso: string;
  appVersion: string;
  sections: ReportSection[];
  footer: string;
}

export function driveLetterForMount(mountPoint: string): string | null {
  const match = /^([A-Za-z]):[\\/]?/.exec(mountPoint.trim());
  return match ? `${match[1].toUpperCase()}:` : null;
}

/** Finds the physical drive that hosts the volume mounted at `mountPoint`. */
export function physicalDiskForMount(
  physicalDisks: PhysicalDisk[] | undefined,
  mountPoint: string,
): PhysicalDisk | undefined {
  const letter = driveLetterForMount(mountPoint);
  if (!letter) return undefined;
  return (physicalDisks ?? []).find((disk) => disk.volumes.includes(letter));
}

function row(label: string, value: string, mono = false): ReportRow {
  return { label, value, mono };
}

function healthLabel(health: string): string {
  switch (health) {
    case "healthy":
      return "Healthy";
    case "warning":
      return "Warning";
    case "unhealthy":
      return "Unhealthy";
    default:
      return "Unknown";
  }
}

function moduleBlock(slot: string, subtitle: string, rows: ReportRow[]): ReportBlock {
  return { title: slot, subtitle, rows };
}

export function buildReportDocument(
  info: SystemInfo,
  snapshot: Snapshot | null,
  nowMs: number = Date.now(),
): ReportDocument {
  const generated = new Date(nowMs);
  const generatedAt = new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  })
    .format(generated)
    .replace(",", " ·");

  const memory = snapshot?.memory ?? info.memory;
  const cpu = snapshot?.cpu ?? null;
  const gpus = snapshot && snapshot.gpus.length > 0 ? snapshot.gpus : info.gpus;
  const network = snapshot?.network ?? info.network;
  const uptime = snapshot?.system.uptimeSecs ?? info.uptimeSecs;
  const cpuUsage = cpu?.usagePercent ?? info.cpu.usagePercent;
  const cpuTemp = cpu?.temperatureC ?? info.cpu.temperatureC;
  const cpuFreq = cpu?.frequencyMhz || info.cpu.currentFrequencyMhz;

  /* ------------------------------- System ------------------------------- */
  const systemRows: ReportRow[] = [
    row("Hostname", info.hostname || "—"),
    row("User", info.userName || "—"),
    row(
      "Operating system",
      `${info.osName} ${info.osVersion} (build ${info.osBuild}${info.osEdition ? `, ${info.osEdition}` : ""})`,
    ),
    row("Kernel", `${info.kernelVersion} ${info.architecture}`),
    row("Uptime", formatUptime(uptime, "en")),
    row("Boot time", formatDateTime(info.bootTime > 0 ? info.bootTime * 1000 : null, "en")),
    row("Privileges", info.isElevated ? "Administrator" : "Standard user"),
    row(
      "Processes",
      `${info.processCount} processes · ${info.threadCount ?? "—"} threads · ${info.handleCount ?? "—"} handles`,
    ),
    row("App version", `PC Command Center ${info.appVersion}`),
  ];

  /* ------------------------------ Processor ----------------------------- */
  const processorRows: ReportRow[] = [
    row("CPU", `${info.cpu.brand}${info.cpu.vendor ? ` (${info.cpu.vendor})` : ""}`),
    row(
      "Cores",
      `${info.cpu.physicalCores} physical cores / ${info.cpu.logicalCores} logical threads`,
    ),
    row(
      "Frequency",
      `base ${formatMHz(info.cpu.baseFrequencyMhz)}, current ${formatMHz(cpuFreq)}`,
    ),
    row("Utilization", `${cpuUsage.toFixed(1)}%`),
    row(
      "Temperature",
      cpuTemp !== null ? `${cpuTemp.toFixed(1)}°C` : "n/a (sensor unavailable)",
    ),
  ];

  /* ------------------------------- Memory ------------------------------- */
  const memoryRows: ReportRow[] = [
    row(
      "Memory",
      `${formatBytes(memory.usedBytes)} / ${formatBytes(memory.totalBytes)} used (${memory.usagePercent.toFixed(0)}%)`,
    ),
    row("Available", formatBytes(memory.availableBytes)),
    row(
      "Page file",
      memory.swapTotalBytes > 0
        ? `${formatBytes(memory.swapUsedBytes)} / ${formatBytes(memory.swapTotalBytes)}`
        : "not configured",
    ),
  ];
  const memoryBlocks: ReportBlock[] = [{ rows: memoryRows }];
  for (const module of info.memoryModules) {
    const speed = module.configuredSpeedMhz || module.speedMhz;
    memoryBlocks.push(
      moduleBlock(
        module.slot || "DIMM",
        `${module.memoryType}${speed > 0 ? ` · ${speed} MHz` : ""}`,
        [
          row("Capacity", formatBytes(module.capacityBytes)),
          row("Speed", module.speedMhz > 0 ? `${module.speedMhz} MHz` : "—"),
          row(
            "Configured speed",
            module.configuredSpeedMhz > 0 ? `${module.configuredSpeedMhz} MHz` : "—",
          ),
          row("Manufacturer", module.manufacturer || "—"),
          row("Part number", module.partNumber || "—", true),
        ],
      ),
    );
  }
  if (info.memoryModules.length === 0) {
    memoryRows.push(row("Memory modules", "no data from WMI"));
  }

  /* ------------------------------ Graphics ------------------------------ */
  const graphicsBlocks: ReportBlock[] = [];
  if (gpus.length === 0) {
    graphicsBlocks.push({
      rows: [row("Status", info.gpuError || "No NVIDIA GPU detected")],
    });
  } else {
    for (const gpu of gpus) {
      const subtitleParts = [`GPU #${gpu.index}`];
      if (gpu.pciBusId) subtitleParts.push(`PCI ${gpu.pciBusId}`);
      if (gpu.driverVersion) subtitleParts.push(`Driver ${gpu.driverVersion}`);
      graphicsBlocks.push({
        title: gpu.name,
        subtitle: subtitleParts.join(" · "),
        rows: [
          row(
            "Temperature",
            gpu.temperatureC !== null ? `${Math.round(gpu.temperatureC)}°C` : "n/a",
          ),
          row(
            "GPU utilization",
            gpu.utilizationPercent !== null ? `${Math.round(gpu.utilizationPercent)}%` : "n/a",
          ),
          row(
            "Memory bus utilization",
            gpu.memoryUtilizationPercent !== null
              ? `${Math.round(gpu.memoryUtilizationPercent)}%`
              : "n/a",
          ),
          row(
            "Video memory",
            `${formatBytes(gpu.vramUsedBytes)} / ${formatBytes(gpu.vramTotalBytes)}`,
          ),
          row("Core clock", gpu.clockMhz !== null ? `${gpu.clockMhz} MHz` : "n/a"),
          row("Memory clock", gpu.memoryClockMhz !== null ? `${gpu.memoryClockMhz} MHz` : "n/a"),
          row(
            "Power draw",
            gpu.powerWatts !== null
              ? `${Math.round(gpu.powerWatts)} W${
                  gpu.powerLimitWatts !== null ? ` / ${Math.round(gpu.powerLimitWatts)} W limit` : ""
                }`
              : "n/a",
          ),
          row("Fan", gpu.fanPercent !== null ? `${Math.round(gpu.fanPercent)}%` : "n/a"),
        ],
      });
    }
  }

  /* -------------------------- Motherboard & BIOS ------------------------ */
  const boardRows: ReportRow[] = [];
  if (info.motherboard) {
    boardRows.push(
      row(
        "Motherboard",
        `${info.motherboard.manufacturer} ${info.motherboard.product}`.trim() +
          (info.motherboard.version ? ` (${info.motherboard.version})` : ""),
      ),
    );
  }
  if (info.bios) {
    boardRows.push(
      row(
        "BIOS / UEFI",
        `${info.bios.vendor} ${info.bios.version}`.trim() +
          (info.bios.releaseDate ? ` (${info.bios.releaseDate})` : ""),
      ),
    );
  }
  if (boardRows.length === 0) {
    boardRows.push(row("Motherboard / BIOS", "n/a"));
  }

  /* ------------------------------- Storage ------------------------------ */
  const storageBlocks: ReportBlock[] = info.disks.map((disk) => {
    const hardware = physicalDiskForMount(info.physicalDisks, disk.mountPoint);
    const media =
      hardware && hardware.mediaType !== "Unspecified" ? hardware.mediaType : disk.kind;
    const subtitleParts = [
      hardware?.isSystem || disk.isSystem ? "System volume" : null,
      disk.fileSystem,
      media,
      hardware && hardware.busType !== "Unknown" ? hardware.busType : null,
    ].filter((part): part is string => Boolean(part));
    const title =
      disk.name && disk.name !== disk.mountPoint
        ? `Disk ${disk.mountPoint} — ${disk.name}`
        : `Disk ${disk.mountPoint}`;
    const rows: ReportRow[] = [
      row(
        "Usage",
        `${formatBytes(disk.usedBytes)} / ${formatBytes(disk.totalBytes)} used (${disk.usagePercent.toFixed(0)}%) · ${formatBytes(disk.availableBytes)} free`,
      ),
    ];
    if (hardware) {
      rows.push(
        row("Manufacturer", hardware.manufacturer || "—"),
        row("Model", hardware.model || "—", true),
        row(
          "Health",
          `${healthLabel(hardware.health)}${
            hardware.operationalStatus.length > 0
              ? ` (${hardware.operationalStatus.join(", ")})`
              : ""
          }`,
        ),
        row("Firmware", hardware.firmwareVersion || "—", true),
        row("Serial number", hardware.serialNumber || "—", true),
      );
    } else {
      rows.push(row("File system", disk.fileSystem || "—"), row("Type", disk.kind || "—"));
    }
    return { title, subtitle: subtitleParts.join(" · "), rows };
  });
  if (storageBlocks.length === 0) {
    storageBlocks.push({ rows: [row("Storage", "no volumes detected")] });
  }

  /* ------------------------------- Network ------------------------------ */
  const networkBlocks: ReportBlock[] = network.interfaces.map((iface) => ({
    title: iface.name,
    subtitle: iface.macAddress,
    rows: [
      row("Download rate", formatRate(iface.receivedPerSec)),
      row("Upload rate", formatRate(iface.transmittedPerSec)),
      row("Total received", formatBytes(iface.totalReceivedBytes)),
      row("Total sent", formatBytes(iface.totalTransmittedBytes)),
    ],
  }));
  if (networkBlocks.length === 0) {
    networkBlocks.push({ rows: [row("Interfaces", "none found")] });
  }

  return {
    title: "System Report",
    subtitle: `${info.osName} ${info.osVersion} · ${info.hostname} · ${info.architecture}`,
    generatedAt,
    generatedIso: generated.toISOString(),
    appVersion: info.appVersion,
    footer: `PC Command Center ${info.appVersion} · System Report`,
    sections: [
      { title: "System", blocks: [{ rows: systemRows }] },
      { title: "Processor", blocks: [{ rows: processorRows }] },
      { title: "Memory", blocks: memoryBlocks },
      { title: "Graphics", blocks: graphicsBlocks },
      { title: "Motherboard & BIOS", blocks: [{ rows: boardRows }] },
      { title: "Storage", blocks: storageBlocks },
      { title: "Network", blocks: networkBlocks },
    ],
  };
}

/** Plain-text rendering of the report used for "Copy report". */
export function reportToText(doc: ReportDocument): string {
  const lines: string[] = [doc.title];
  if (doc.subtitle) lines.push(doc.subtitle);
  lines.push(`Generated: ${doc.generatedAt}${doc.generatedIso ? ` (${doc.generatedIso})` : ""}`);
  if (doc.appVersion) lines.push(`App version: ${doc.appVersion}`);

  for (const section of doc.sections) {
    lines.push("", section.title.toUpperCase());
    for (const block of section.blocks) {
      const heading = [block.title, block.subtitle].filter(Boolean).join(" — ");
      if (heading) lines.push(heading);
      for (const item of block.rows) {
        lines.push(`${item.label}: ${item.value}`);
      }
    }
  }
  if (doc.footer) lines.push("", doc.footer);
  return lines.join("\n");
}

/** Suggested file name for the PDF export dialog. */
export function defaultReportFileName(now: Date = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `PC-Command-Center-Report-${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(
    now.getDate(),
  )}.pdf`;
}
