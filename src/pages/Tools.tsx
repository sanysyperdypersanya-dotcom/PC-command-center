import { useCallback, useEffect, useMemo, useState, type ComponentType } from "react";
import {
  Activity,
  BatteryCharging,
  CalendarClock,
  ChartLine,
  CircleX,
  Cpu,
  Database,
  FolderOpen,
  Gauge,
  HardDrive,
  Info,
  Laptop,
  ListChecks,
  MonitorPlay,
  Network,
  Package,
  RefreshCw,
  ScrollText,
  Settings,
  Settings2,
  ShieldCheck,
  Sliders,
  SlidersHorizontal,
  Sparkles,
  SquareTerminal,
  Trash2,
  Wrench,
  Zap,
} from "lucide-react";
import { api, toAppError } from "../lib/api";
import { useI18n } from "../lib/i18n";
import type { TranslationKey } from "../lib/i18n";
import type { ToolInfo } from "../types";
import {
  Badge,
  Button,
  EmptyState,
  PageHeader,
  Spinner,
  cn,
} from "../components/ui";
import { useToast } from "../components/Toast";

type IconComponent = ComponentType<{ size?: number; className?: string; strokeWidth?: number }>;

const TOOL_ICONS: Record<string, IconComponent> = {
  activity: Activity,
  cpu: Cpu,
  "settings-2": Settings2,
  wrench: Wrench,
  "scroll-text": ScrollText,
  "line-chart": ChartLine,
  gauge: Gauge,
  info: Info,
  "monitor-play": MonitorPlay,
  "hard-drive": HardDrive,
  "calendar-clock": CalendarClock,
  database: Database,
  "sliders-horizontal": SlidersHorizontal,
  settings: Settings,
  laptop: Laptop,
  "refresh-cw": RefreshCw,
  package: Package,
  "list-checks": ListChecks,
  "battery-charging": BatteryCharging,
  network: Network,
  shield: ShieldCheck,
  "folder-open": FolderOpen,
  "trash-2": Trash2,
  terminal: SquareTerminal,
  "square-terminal": SquareTerminal,
  "terminal-square": SquareTerminal,
  zap: Zap,
  sliders: Sliders,
};

const CATEGORY_ORDER = ["system", "diagnostics", "storage", "network", "hardware", "developer"];

const CATEGORY_KEYS: Record<string, TranslationKey> = {
  system: "tools.cat.system",
  diagnostics: "tools.cat.diagnostics",
  storage: "tools.cat.storage",
  network: "tools.cat.network",
  hardware: "tools.cat.hardware",
  developer: "tools.cat.developer",
};

function iconFor(name: string): IconComponent {
  return TOOL_ICONS[name] ?? Wrench;
}

export default function Tools() {
  const { t, tOr } = useI18n();
  const toast = useToast();

  const [tools, setTools] = useState<ToolInfo[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [category, setCategory] = useState<string>("all");
  const [launchingId, setLaunchingId] = useState<string | null>(null);

  const load = useCallback(
    async (manual: boolean) => {
      if (manual) setRefreshing(true);
      try {
        const list = await api.getTools();
        setTools(list);
        setError(null);
      } catch (err) {
        const appError = toAppError(err);
        setError(appError.message);
        if (manual) toast.error(`${t("tools.loadFailed")}: ${appError.message}`);
      } finally {
        setRefreshing(false);
      }
    },
    [t, toast],
  );

  useEffect(() => {
    void load(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const categories = useMemo(() => {
    const present = new Set((tools ?? []).map((tool) => tool.category));
    const ordered = CATEGORY_ORDER.filter((id) => present.has(id));
    for (const id of present) {
      if (!ordered.includes(id)) ordered.push(id);
    }
    return ordered;
  }, [tools]);

  const counts = useMemo(() => {
    const map = new Map<string, number>();
    for (const tool of tools ?? []) {
      map.set(tool.category, (map.get(tool.category) ?? 0) + 1);
    }
    return map;
  }, [tools]);

  const visible = useMemo(() => {
    if (!tools) return [];
    return category === "all" ? tools : tools.filter((tool) => tool.category === category);
  }, [tools, category]);

  const availableCount = useMemo(
    () => (tools ?? []).filter((tool) => tool.available).length,
    [tools],
  );

  const categoryLabel = (id: string) =>
    id === "all" ? t("tools.all") : tOr(`tools.cat.${id}`, id);

  const handleLaunch = async (tool: ToolInfo) => {
    if (!tool.available || launchingId) return;
    setLaunchingId(tool.id);
    try {
      await api.launchTool(tool.id);
      toast.success(t("tools.launched", { name: tool.name }));
    } catch (err) {
      toast.error(`${t("tools.launchFailed")}: ${toAppError(err).message}`);
    } finally {
      window.setTimeout(() => {
        setLaunchingId((current) => (current === tool.id ? null : current));
      }, 350);
    }
  };

  return (
    <div>
      <PageHeader
        icon={<Wrench size={22} />}
        title={t("tools.title")}
        subtitle={t("tools.subtitle")}
        meta={
          tools ? (
            <Badge tone="accent">
              {t("tools.countAvailable", {
                available: availableCount,
                total: tools.length,
              })}
            </Badge>
          ) : undefined
        }
        actions={
          <Button
            variant="primary"
            icon={<RefreshCw size={15} />}
            loading={refreshing}
            onClick={() => void load(true)}
          >
            {t("common.refresh")}
          </Button>
        }
      />

      {/* Category chips */}
      {tools && categories.length > 0 && (
        <div className="mb-4 flex flex-wrap items-center gap-2 animate-fade-up stagger-1">
          {["all", ...categories].map((id) => {
            const active = category === id;
            const count = id === "all" ? tools.length : counts.get(id) ?? 0;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setCategory(id)}
                className={cn(
                  "inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-[13px] font-medium transition-all duration-200",
                  active
                    ? "border-accent/40 bg-accent/15 text-ink shadow-[inset_0_1px_0_rgb(255_255_255/0.06)]"
                    : "border-line/70 bg-[color:var(--card-bg)] text-muted hover:border-accent/30 hover:text-ink",
                )}
              >
                {categoryLabel(id)}
                <span
                  className={cn(
                    "rounded-md border px-1.5 py-0.5 font-mono text-[10px] leading-none",
                    active
                      ? "border-accent/30 bg-accent/10 text-accent"
                      : "border-line/60 bg-elevated/60 text-faint",
                  )}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Safe note */}
      <div className="card mb-4 flex items-start gap-3.5 px-5 py-4 animate-fade-up stagger-2">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-good/25 bg-good/10 text-good">
          <ShieldCheck size={18} />
        </div>
        <div className="min-w-0">
          <p className="text-[13px] font-semibold text-ink">{t("tools.safeNoteTitle")}</p>
          <p className="mt-1 text-xs leading-relaxed text-muted">{t("tools.safeNote")}</p>
        </div>
      </div>

      {error && !tools ? (
        <div className="card">
          <EmptyState
            icon={<CircleX size={24} />}
            title={t("tools.loadFailed")}
            text={error}
            action={
              <Button variant="primary" icon={<RefreshCw size={15} />} onClick={() => void load(true)}>
                {t("common.retry")}
              </Button>
            }
          />
        </div>
      ) : !tools ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 9 }).map((_, index) => (
            <div key={index} className="card flex flex-col gap-4 p-5">
              <div className="flex items-center gap-3">
                <div className="skeleton h-11 w-11 rounded-xl" />
                <div className="flex-1 space-y-2">
                  <div className="skeleton h-3 w-2/3" />
                  <div className="skeleton h-2.5 w-1/3" />
                </div>
              </div>
              <div className="space-y-1.5">
                <div className="skeleton h-2.5 w-full" />
                <div className="skeleton h-2.5 w-4/5" />
              </div>
              <div className="skeleton h-9 w-full rounded-xl" />
            </div>
          ))}
        </div>
      ) : visible.length === 0 ? (
        <div className="card">
          <EmptyState icon={<Wrench size={24} />} title={t("tools.empty")} />
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {visible.map((tool, index) => {
            const Icon = iconFor(tool.icon);
            const busy = launchingId === tool.id;
            const delayClass =
              index % 8 === 0
                ? "stagger-1"
                : index % 8 === 1
                  ? "stagger-2"
                  : index % 8 === 2
                    ? "stagger-3"
                    : index % 8 === 3
                      ? "stagger-4"
                      : index % 8 === 4
                        ? "stagger-5"
                        : index % 8 === 5
                          ? "stagger-6"
                          : index % 8 === 6
                            ? "stagger-7"
                            : "stagger-8";
            return (
              <article
                key={tool.id}
                className={cn(
                  "card card-interactive flex flex-col p-4 animate-fade-up",
                  delayClass,
                  !tool.available && "opacity-70",
                )}
              >
                <div className="flex items-start gap-3">
                  <div
                    className={cn(
                      "flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border",
                      tool.available
                        ? "border-accent/25 bg-gradient-to-br from-accent/20 via-accent/5 to-accent2/15 text-accent"
                        : "border-line/70 bg-elevated/60 text-faint",
                    )}
                  >
                    <Icon size={20} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <h3 className="text-[14px] font-semibold leading-snug text-ink break-anywhere">
                      {tool.name}
                    </h3>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      <span className="chip">
                        <Sparkles size={10} />
                        {categoryLabel(tool.category)}
                      </span>
                      {tool.requiresAdmin && (
                        <span title={t("tools.adminHint")}>
                          <Badge tone="warn" icon={<ShieldCheck size={10} />}>
                            {t("tools.admin")}
                          </Badge>
                        </span>
                      )}
                      {!tool.available && (
                        <span title={t("tools.unavailableHint")}>
                          <Badge tone="neutral">{t("tools.unavailable")}</Badge>
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <p className="mt-3 flex-1 text-xs leading-relaxed text-muted break-anywhere">
                  {tool.description}
                </p>

                <div className="mt-4 flex items-center justify-between gap-2 border-t border-line/50 pt-3.5">
                  <span
                    className={cn(
                      "truncate font-mono text-[10px]",
                      tool.available ? "text-faint" : "text-bad/80",
                    )}
                    title={tool.available ? tool.pathHint ?? undefined : t("tools.unavailableHint")}
                  >
                    {!tool.available
                      ? t("tools.unavailableHint")
                      : tool.pathHint
                        ? tool.pathHint
                        : "Windows"}
                  </span>
                  {busy ? (
                    <span className="inline-flex items-center gap-2 text-xs text-accent">
                      <Spinner size={14} />
                      {t("tools.opening")}
                    </span>
                  ) : (
                    <Button
                      size="sm"
                      variant={tool.available ? "subtle" : "secondary"}
                      disabled={!tool.available || Boolean(launchingId)}
                      onClick={() => void handleLaunch(tool)}
                    >
                      {tool.available ? t("tools.open") : t("tools.unavailable")}
                    </Button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
