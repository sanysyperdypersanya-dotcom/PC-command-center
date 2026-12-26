import { useCallback, useEffect, useState, type ReactNode } from "react";
import {
  Check,
  Copy,
  Database,
  FolderOpen,
  Gauge,
  Info,
  Languages,
  Monitor,
  Palette,
  Power,
  RefreshCw,
  Settings as SettingsIcon,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import { api, toAppError } from "../lib/api";
import { useApp } from "../lib/app-context";
import { useI18n } from "../lib/i18n";
import type { TranslationKey } from "../lib/i18n";
import { THEMES } from "../lib/themes";
import type { SystemInfo } from "../types";
import {
  Badge,
  Button,
  IconButton,
  InfoRow,
  PageHeader,
  SectionCard,
  Segmented,
  Skeleton,
  Switch,
  cn,
} from "../components/ui";
import { useToast } from "../components/Toast";

const REFRESH_OPTIONS = [500, 1000, 2000, 3000, 5000];

function SwitchRow({
  icon,
  title,
  hint,
  checked,
  disabled,
  onChange,
}: {
  icon: ReactNode;
  title: string;
  hint: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <div
      className={cn(
        "flex items-start justify-between gap-4 px-5 py-4 transition-colors",
        disabled && "opacity-55",
      )}
    >
      <div className="flex min-w-0 items-start gap-3.5">
        <div className="icon-tile mt-0.5">{icon}</div>
        <div className="min-w-0">
          <p className="text-[13px] font-semibold text-ink">{title}</p>
          <p className="mt-1 text-xs leading-relaxed text-muted break-anywhere">{hint}</p>
        </div>
      </div>
      <div className="pt-1">
        <Switch checked={checked} onChange={onChange} disabled={disabled} label={title} />
      </div>
    </div>
  );
}

export default function Settings() {
  const { settings, snapshot, updateSettings } = useApp();
  const { t, lang } = useI18n();
  const toast = useToast();

  const [info, setInfo] = useState<SystemInfo | null>(null);
  const [infoLoading, setInfoLoading] = useState(true);

  const loadInfo = useCallback(async () => {
    setInfoLoading(true);
    try {
      const data = await api.getSystemInfo();
      setInfo(data);
    } catch {
      // The About section degrades gracefully to the live snapshot data.
    } finally {
      setInfoLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadInfo();
  }, [loadInfo]);

  const copyText = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      toast.success(t("common.copied"));
    } catch {
      toast.error(t("hw.copyFailed"));
    }
  };

  const openDataDir = async () => {
    if (!info?.dataDir) return;
    try {
      await api.revealInExplorer(info.dataDir);
    } catch (err) {
      toast.error(toAppError(err).message);
    }
  };

  const refreshOptions = REFRESH_OPTIONS.map((value) => ({
    value,
    label: t("settings.ms", { value }),
  }));

  const isElevated = snapshot?.system.isElevated ?? info?.isElevated ?? false;
  const dataDir = info?.dataDir ?? null;
  const dbPath = info?.dbPath ?? null;
  const appVersion = info?.appVersion ?? null;

  return (
    <div>
      <PageHeader
        icon={<SettingsIcon size={22} />}
        title={t("settings.title")}
        subtitle={t("settings.subtitle")}
      />

      {/* Appearance */}
      <SectionCard
        icon={<Palette size={17} />}
        title={t("settings.appearance")}
        subtitle={t("settings.appearanceSubtitle")}
        className="animate-fade-up stagger-1"
      >
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {THEMES.map((theme) => {
            const active = settings.theme === theme.id;
            return (
              <button
                key={theme.id}
                type="button"
                onClick={() => void updateSettings({ theme: theme.id })}
                aria-pressed={active}
                className={cn(
                  "group relative overflow-hidden rounded-2xl border p-3.5 text-left transition-all duration-300",
                  active
                    ? "border-accent/60 bg-accent/[0.07] shadow-[0_0_0_3px_rgb(var(--c-accent)/0.12)]"
                    : "border-line/70 bg-base/30 hover:-translate-y-0.5 hover:border-accent/35",
                )}
              >
                {/* Preview thumbnail */}
                <div
                  className="relative flex h-[92px] items-end gap-2 overflow-hidden rounded-xl border border-white/5 p-2.5"
                  style={{
                    background: `linear-gradient(135deg, ${theme.preview[0]} 0%, ${theme.preview[1]} 58%, ${theme.preview[0]} 100%)`,
                  }}
                >
                  <div
                    className="absolute -right-6 -top-8 h-24 w-24 rounded-full blur-2xl"
                    style={{ background: theme.preview[2], opacity: 0.4 }}
                  />
                  {/* Mini sidebar */}
                  <div className="relative flex h-full w-[22%] flex-col gap-1.5 rounded-lg border border-white/5 bg-black/20 p-1.5">
                    <div
                      className="h-2 w-2 rounded-full"
                      style={{ background: theme.preview[2] }}
                    />
                    <div className="h-1 w-full rounded-full bg-white/20" />
                    <div
                      className="h-1 w-full rounded-full"
                      style={{ background: theme.preview[2], opacity: 0.75 }}
                    />
                    <div className="h-1 w-2/3 rounded-full bg-white/15" />
                  </div>
                  {/* Mini content */}
                  <div className="relative flex h-full flex-1 flex-col justify-between">
                    <div className="flex gap-1.5">
                      <div className="h-6 flex-1 rounded-md border border-white/5 bg-white/10" />
                      <div className="h-6 flex-1 rounded-md border border-white/5 bg-white/10" />
                    </div>
                    <div
                      className="relative h-5 overflow-hidden rounded-md"
                      style={{
                        background: `linear-gradient(90deg, ${theme.preview[2]}, ${theme.accent2})`,
                        clipPath: "polygon(0 70%, 18% 52%, 36% 66%, 54% 34%, 72% 48%, 100% 14%, 100% 100%, 0 100%)",
                        opacity: 0.9,
                      }}
                    />
                    <div className="flex gap-1">
                      <div
                        className="h-1.5 w-1/2 rounded-full"
                        style={{ background: theme.accent }}
                      />
                      <div className="h-1.5 w-1/3 rounded-full bg-white/20" />
                    </div>
                  </div>
                  {active && (
                    <span className="absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-full bg-white text-slate-900 shadow-lg animate-scale-in">
                      <Check size={14} strokeWidth={3} />
                    </span>
                  )}
                </div>

                <div className="mt-3 flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[13px] font-semibold text-ink">
                      {t(`settings.theme.${theme.id}` as TranslationKey)}
                    </p>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-muted">
                      {t(`settings.theme.${theme.id}.desc` as TranslationKey)}
                    </p>
                  </div>
                </div>

                <div className="mt-2.5 flex items-center gap-1.5">
                  {[theme.accent, theme.accent2, theme.good, theme.warn, theme.bad].map((color) => (
                    <span
                      key={color}
                      className="h-3 w-3 rounded-full ring-2 ring-black/10"
                      style={{ background: color }}
                    />
                  ))}
                </div>
              </button>
            );
          })}
        </div>
      </SectionCard>

      <div className="mt-4 grid gap-4 xl:grid-cols-2">
        {/* Language */}
        <SectionCard
          icon={<Languages size={17} />}
          title={t("settings.language")}
          subtitle={t("settings.languageSubtitle")}
          className="animate-fade-up stagger-2"
        >
          <Segmented<string>
            value={lang}
            onChange={(value) => void updateSettings({ language: value })}
            options={[
              { value: "uk", label: t("settings.langUk") },
              { value: "en", label: t("settings.langEn") },
            ]}
            className="w-full [&>button]:flex-1 [&>button]:justify-center"
          />
          <p className="mt-3 text-[11px] leading-relaxed text-faint">
            {t("settings.languageHint")}
          </p>
        </SectionCard>

        {/* Monitoring */}
        <SectionCard
          icon={<Gauge size={17} />}
          title={t("settings.monitoring")}
          subtitle={t("settings.monitoringSubtitle")}
          className="animate-fade-up stagger-3"
        >
          <p className="label mb-2">{t("settings.refreshRate")}</p>
          <Segmented<number>
            value={settings.refreshMs}
            onChange={(value) => void updateSettings({ refreshMs: value })}
            options={refreshOptions}
            className="w-full [&>button]:flex-1 [&>button]:justify-center"
          />
          <p className="mt-3 text-[11px] leading-relaxed text-faint">
            {t("settings.refreshHint")}
          </p>
        </SectionCard>
      </div>

      {/* System & tray */}
      <SectionCard
        icon={<Monitor size={17} />}
        title={t("settings.system")}
        subtitle={t("settings.systemSubtitle")}
        className="mt-4 animate-fade-up stagger-4"
        bodyClassName="p-0 divide-y divide-line/40"
      >
        <SwitchRow
          icon={<Power size={17} />}
          title={t("settings.autostart")}
          hint={t("settings.autostartHint")}
          checked={settings.startWithWindows}
          onChange={(next) => void updateSettings({ startWithWindows: next })}
        />
        <SwitchRow
          icon={<Monitor size={17} />}
          title={t("settings.tray")}
          hint={t("settings.trayHint")}
          checked={settings.trayEnabled}
          onChange={(next) => void updateSettings({ trayEnabled: next })}
        />
        <SwitchRow
          icon={<SettingsIcon size={17} />}
          title={t("settings.trayMinimize")}
          hint={
            settings.trayEnabled ? t("settings.trayMinimizeHint") : t("settings.trayDisabledHint")
          }
          checked={settings.minimizeToTray && settings.trayEnabled}
          disabled={!settings.trayEnabled}
          onChange={(next) => void updateSettings({ minimizeToTray: next })}
        />
      </SectionCard>

      {/* About */}
      <SectionCard
        icon={<Info size={17} />}
        title={t("settings.about")}
        subtitle={t("settings.aboutSubtitle")}
        className="mt-4 animate-fade-up stagger-5"
        actions={
          <Button
            size="sm"
            variant="secondary"
            icon={<FolderOpen size={14} />}
            disabled={!dataDir}
            onClick={() => void openDataDir()}
          >
            {t("settings.openDataDir")}
          </Button>
        }
      >
        <div className="rounded-xl border border-line/60 bg-base/30 px-4 py-1">
          <InfoRow
            label={t("settings.version")}
            value={
              appVersion ? (
                <span className="font-mono">PC Command Center {appVersion}</span>
              ) : infoLoading ? (
                <Skeleton className="h-3.5 w-28" />
              ) : (
                "—"
              )
            }
          />
          <InfoRow
            label={t("settings.dataDir")}
            value={
              dataDir ? (
                <span className="flex items-center justify-end gap-1.5">
                  <span className="min-w-0 font-mono text-xs break-anywhere">{dataDir}</span>
                  <IconButton
                    label={t("common.copy")}
                    size="sm"
                    onClick={() => void copyText(dataDir)}
                  >
                    <Copy size={13} />
                  </IconButton>
                </span>
              ) : infoLoading ? (
                <Skeleton className="h-3.5 w-44" />
              ) : (
                "—"
              )
            }
          />
          <InfoRow
            label={t("settings.dbPath")}
            value={
              dbPath ? (
                <span className="flex items-center justify-end gap-1.5">
                  <span className="min-w-0 font-mono text-xs break-anywhere">{dbPath}</span>
                  <IconButton
                    label={t("common.copy")}
                    size="sm"
                    onClick={() => void copyText(dbPath)}
                  >
                    <Copy size={13} />
                  </IconButton>
                </span>
              ) : infoLoading ? (
                <Skeleton className="h-3.5 w-44" />
              ) : (
                "—"
              )
            }
          />
          <InfoRow
            label={t("settings.adminRights")}
            value={
              <Badge
                tone={isElevated ? "good" : "neutral"}
                icon={isElevated ? <ShieldCheck size={11} /> : <UserRound size={11} />}
              >
                {isElevated ? t("settings.adminYes") : t("settings.adminNo")}
              </Badge>
            }
          />
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-[11px] text-faint">
          <span className="inline-flex items-center gap-1.5">
            <Database size={12} />
            SQLite · {t("settings.aboutSubtitle")}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <RefreshCw size={12} />
            {t("settings.ms", { value: settings.refreshMs })}
          </span>
        </div>
      </SectionCard>
    </div>
  );
}
