import type { ComponentType } from "react";
import {
  Clock,
  Cpu,
  HardDrive,
  LayoutDashboard,
  ListTree,
  Rocket,
  Settings,
  ShieldCheck,
  Sparkles,
  UserRound,
  Wrench,
} from "lucide-react";
import { useApp } from "../lib/app-context";
import { useI18n } from "../lib/i18n";
import type { TranslationKey } from "../lib/i18n";
import { formatNumber, formatUptime } from "../lib/format";
import type { PageId } from "../types";
import { cn } from "./ui";

interface NavItem {
  page: PageId;
  labelKey: TranslationKey;
  icon: ComponentType<{ size?: number; className?: string; strokeWidth?: number }>;
}

interface NavGroup {
  titleKey: TranslationKey;
  items: NavItem[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    titleKey: "nav.overview",
    items: [
      { page: "dashboard", labelKey: "nav.dashboard", icon: LayoutDashboard },
      { page: "hardware", labelKey: "nav.hardware", icon: Cpu },
    ],
  },
  {
    titleKey: "nav.system",
    items: [
      { page: "processes", labelKey: "nav.processes", icon: ListTree },
      { page: "startup", labelKey: "nav.startup", icon: Rocket },
      { page: "storage", labelKey: "nav.storage", icon: HardDrive },
      { page: "cleaner", labelKey: "nav.cleaner", icon: Sparkles },
    ],
  },
  {
    titleKey: "nav.utilities",
    items: [
      { page: "tools", labelKey: "nav.tools", icon: Wrench },
      { page: "settings", labelKey: "nav.settings", icon: Settings },
    ],
  },
];

export function Sidebar({
  currentPage,
  onNavigate,
}: {
  currentPage: PageId;
  onNavigate: (page: PageId) => void;
}) {
  const { snapshot } = useApp();
  const { t, lang } = useI18n();

  return (
    <aside className="sidebar-surface flex w-[236px] shrink-0 flex-col border-r border-line/60 xl:w-[252px]">
      <div className="flex items-center gap-3 px-5 pb-4 pt-5">
        <div className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-line/70 bg-elevated text-accent">
          <Cpu size={20} strokeWidth={1.8} />
          <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-surface bg-good" />
        </div>
        <div className="min-w-0">
          <p className="truncate text-[14px] font-medium leading-tight text-ink">
            PC Command Center
          </p>
          <p className="mt-0.5 text-[11px] text-faint">{t("brand.subtitle")}</p>
        </div>
      </div>

      <nav className="scroll-area min-h-0 flex-1 space-y-5 overflow-y-auto px-3 pb-4 pt-2">
        {NAV_GROUPS.map((group) => (
          <div key={group.titleKey}>
            <p className="mb-2 px-3 text-[11px] font-medium text-faint">
              {t(group.titleKey)}
            </p>
            <div className="space-y-1">
              {group.items.map((item) => {
                const active = item.page === currentPage;
                const Icon = item.icon;
                const showProcessBadge =
                  item.page === "processes" && snapshot && snapshot.system.processCount > 0;
                return (
                  <button
                    key={item.page}
                    type="button"
                    onClick={() => onNavigate(item.page)}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "group relative flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-[13px] font-medium transition-colors duration-150",
                      active
                        ? "border-line/70 bg-elevated/80 text-ink"
                        : "border-transparent text-muted hover:bg-elevated/60 hover:text-ink",
                    )}
                  >
                    {active && (
                      <span className="absolute -left-px top-1/2 h-5 w-[2px] -translate-y-1/2 rounded-full bg-accent" />
                    )}
                    <Icon
                      size={18}
                      strokeWidth={1.8}
                      className={cn(
                        "shrink-0 transition-colors",
                        active ? "text-accent" : "text-faint group-hover:text-ink",
                      )}
                    />
                    <span className="flex-1 truncate text-left">{t(item.labelKey)}</span>
                    {showProcessBadge && (
                      <span
                        className={cn(
                          "rounded-md border px-1.5 py-0.5 font-mono text-[10px] leading-none",
                          active
                            ? "border-accent/30 bg-accent/10 text-accent"
                            : "border-line/60 bg-elevated/70 text-muted",
                        )}
                      >
                        {formatNumber(snapshot.system.processCount, lang)}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="border-t border-line/50 p-3">
        <div className="rounded-2xl border border-line/60 bg-elevated/40 p-3.5">
          {snapshot ? (
            <>
              <div className="flex items-center gap-2">
                <span className="h-2 w-2 shrink-0 rounded-full bg-good" />
                <span className="truncate text-[13px] font-medium text-ink">
                  {snapshot.system.hostname}
                </span>
              </div>
              <p
                className="mt-1 truncate text-[11px] text-muted"
                title={snapshot.system.osName}
              >
                {snapshot.system.osName}
              </p>
              <div className="mt-3 space-y-1.5 border-t border-line/50 pt-3 text-[11px]">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-muted">
                    <Clock size={12} className="text-faint" />
                    {t("nav.uptime")}
                  </span>
                  <span className="font-mono text-ink">
                    {formatUptime(snapshot.system.uptimeSecs, lang)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-muted">
                    {snapshot.system.isElevated ? (
                      <ShieldCheck size={12} className="text-good" />
                    ) : (
                      <UserRound size={12} className="text-faint" />
                    )}
                    {t("dash.privileges")}
                  </span>
                  <span
                    className={cn(
                      "truncate text-[10px] font-medium",
                      snapshot.system.isElevated ? "text-good" : "text-muted",
                    )}
                  >
                    {snapshot.system.isElevated ? t("nav.admin") : t("nav.standardUser")}
                  </span>
                </div>
              </div>
            </>
          ) : (
            <div className="space-y-2">
              <div className="skeleton h-3 w-2/3" />
              <div className="skeleton h-2.5 w-full" />
              <div className="skeleton h-2.5 w-1/2" />
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}
