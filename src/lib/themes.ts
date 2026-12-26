export type ThemeId = "midnight" | "violet" | "emerald" | "daylight";

export interface ThemePalette {
  id: ThemeId;
  accent: string;
  accent2: string;
  good: string;
  warn: string;
  bad: string;
  grid: string;
  axis: string;
  tooltipBg: string;
  tooltipBorder: string;
  preview: [string, string, string];
}

export const THEMES: ThemePalette[] = [
  {
    id: "midnight",
    accent: "#5884ff",
    accent2: "#a06cff",
    good: "#34d399",
    warn: "#fbbf24",
    bad: "#f87171",
    grid: "rgba(148, 163, 184, 0.10)",
    axis: "#7c8aa8",
    tooltipBg: "rgba(12, 15, 25, 0.96)",
    tooltipBorder: "rgba(88, 132, 255, 0.35)",
    preview: ["#070910", "#0c0f19", "#5884ff"],
  },
  {
    id: "violet",
    accent: "#b06cff",
    accent2: "#ff6cb5",
    good: "#4ade80",
    warn: "#fbbf24",
    bad: "#fb7185",
    grid: "rgba(196, 181, 253, 0.10)",
    axis: "#9a8fb8",
    tooltipBg: "rgba(18, 13, 32, 0.96)",
    tooltipBorder: "rgba(176, 108, 255, 0.35)",
    preview: ["#0b0814", "#120d20", "#b06cff"],
  },
  {
    id: "emerald",
    accent: "#2dd4bf",
    accent2: "#60a5fa",
    good: "#34d399",
    warn: "#fbbf24",
    bad: "#fb7185",
    grid: "rgba(148, 163, 184, 0.10)",
    axis: "#7da6a0",
    tooltipBg: "rgba(6, 14, 14, 0.96)",
    tooltipBorder: "rgba(45, 212, 191, 0.35)",
    preview: ["#060e0e", "#0a1616", "#2dd4bf"],
  },
  {
    id: "daylight",
    accent: "#2563eb",
    accent2: "#7c3aed",
    good: "#059669",
    warn: "#d97706",
    bad: "#dc2626",
    grid: "rgba(100, 116, 139, 0.14)",
    axis: "#64748b",
    tooltipBg: "rgba(255, 255, 255, 0.97)",
    tooltipBorder: "rgba(37, 99, 235, 0.25)",
    preview: ["#f1f5f9", "#ffffff", "#2563eb"],
  },
];

export function getTheme(id: string | undefined): ThemePalette {
  return THEMES.find((theme) => theme.id === id) ?? THEMES[0];
}

export function applyTheme(id: string): void {
  const theme = getTheme(id);
  document.documentElement.dataset.theme = theme.id;
  document.documentElement.style.colorScheme = theme.id === "daylight" ? "light" : "dark";
}
