export function clamp(value: number, min = 0, max = 100): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

export function formatBytes(bytes: number, decimals = 1): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB", "PB"];
  const index = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const value = bytes / Math.pow(1024, index);
  const digits = index === 0 ? 0 : value >= 100 ? 0 : decimals;
  return `${value.toFixed(digits)} ${units[index]}`;
}

export function formatRate(bytesPerSecond: number): string {
  if (!Number.isFinite(bytesPerSecond) || bytesPerSecond <= 0) return "0 B/s";
  return `${formatBytes(bytesPerSecond, 1)}/s`;
}

export function formatPercent(value: number, decimals = 0): string {
  if (!Number.isFinite(value)) return "—";
  return `${value.toFixed(decimals)}%`;
}

export function formatNumber(value: number, lang = "uk"): string {
  if (!Number.isFinite(value)) return "—";
  return new Intl.NumberFormat(lang === "uk" ? "uk-UA" : "en-US").format(value);
}

export function formatMHz(mhz: number | null | undefined): string {
  if (!mhz || !Number.isFinite(mhz) || mhz <= 0) return "—";
  if (mhz >= 1000) return `${(mhz / 1000).toFixed(2)} GHz`;
  return `${Math.round(mhz)} MHz`;
}

export function formatUptime(totalSeconds: number, lang = "uk"): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds < 0) return "—";
  const seconds = Math.floor(totalSeconds);
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;
  if (lang === "en") {
    if (days > 0) return `${days}d ${hours}h ${minutes}m`;
    if (hours > 0) return `${hours}h ${minutes}m`;
    if (minutes > 0) return `${minutes}m ${secs}s`;
    return `${secs}s`;
  }
  if (days > 0) return `${days}д ${hours}г ${minutes}хв`;
  if (hours > 0) return `${hours}г ${minutes}хв`;
  if (minutes > 0) return `${minutes}хв ${secs}с`;
  return `${secs}с`;
}

export function formatDateTime(ms: number | null | undefined, lang = "uk"): string {
  if (!ms || !Number.isFinite(ms) || ms <= 0) return "—";
  try {
    return new Intl.DateTimeFormat(lang === "uk" ? "uk-UA" : "en-US", {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(ms));
  } catch {
    return "—";
  }
}

export function formatDate(ms: number | null | undefined, lang = "uk"): string {
  if (!ms || !Number.isFinite(ms) || ms <= 0) return "—";
  try {
    return new Intl.DateTimeFormat(lang === "uk" ? "uk-UA" : "en-US", {
      dateStyle: "medium",
    }).format(new Date(ms));
  } catch {
    return "—";
  }
}

export function formatTime(ms: number, lang = "uk"): string {
  try {
    return new Intl.DateTimeFormat(lang === "uk" ? "uk-UA" : "en-US", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    }).format(new Date(ms));
  } catch {
    return "";
  }
}

export function formatClockTime(ms: number, lang = "uk"): string {
  try {
    return new Intl.DateTimeFormat(lang === "uk" ? "uk-UA" : "en-US", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(new Date(ms));
  } catch {
    return "";
  }
}

export function formatSecondsAgo(ms: number, lang = "uk"): string {
  const seconds = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (lang === "en") {
    if (seconds < 5) return "just now";
    if (seconds < 60) return `${seconds}s ago`;
    return `${Math.floor(seconds / 60)}m ago`;
  }
  if (seconds < 5) return "щойно";
  if (seconds < 60) return `${seconds} с тому`;
  return `${Math.floor(seconds / 60)} хв тому`;
}

export function truncateMiddle(value: string, max = 48): string {
  if (value.length <= max) return value;
  const head = Math.ceil((max - 1) / 2);
  const tail = Math.floor((max - 1) / 2);
  return `${value.slice(0, head)}…${value.slice(-tail)}`;
}

export function fileBaseName(path: string): string {
  const parts = path.split(/[\\/]/);
  return parts[parts.length - 1] || path;
}
