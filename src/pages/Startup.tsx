import { useCallback, useEffect, useMemo, useState } from "react";
import {
  CircleX,
  Database,
  FolderOpen,
  Info,
  Lock,
  MapPin,
  Power,
  RefreshCw,
  Rocket,
  Search,
  ShieldCheck,
  TriangleAlert,
} from "lucide-react";
import { api, toAppError } from "../lib/api";
import { useI18n } from "../lib/i18n";
import type { StartupEntry } from "../types";
import {
  Badge,
  Button,
  EmptyState,
  PageHeader,
  Segmented,
  Spinner,
  Switch,
  cn,
} from "../components/ui";
import { useToast } from "../components/Toast";
import { useConfirm } from "../components/ConfirmDialog";

type TabKey = "enabled" | "disabled";

export default function Startup() {
  const { t } = useI18n();
  const toast = useToast();
  const confirm = useConfirm();

  const [entries, setEntries] = useState<StartupEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [tab, setTab] = useState<TabKey>("enabled");
  const [search, setSearch] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(
    async (manual: boolean) => {
      if (manual) setRefreshing(true);
      try {
        const list = await api.getStartupEntries();
        setEntries(list);
        setError(null);
      } catch (err) {
        const appError = toAppError(err);
        setError(appError.message);
        if (manual) toast.error(`${t("startup.loadFailed")}: ${appError.message}`);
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

  const enabled = useMemo(() => (entries ?? []).filter((entry) => entry.enabled), [entries]);
  const disabled = useMemo(() => (entries ?? []).filter((entry) => !entry.enabled), [entries]);

  const visible = useMemo(() => {
    const source = tab === "enabled" ? enabled : disabled;
    const query = search.trim().toLowerCase();
    if (!query) return source;
    return source.filter(
      (entry) =>
        entry.name.toLowerCase().includes(query) ||
        entry.command.toLowerCase().includes(query) ||
        entry.location.toLowerCase().includes(query),
    );
  }, [tab, enabled, disabled, search]);

  const handleToggle = async (entry: StartupEntry, next: boolean) => {
    if (!entry.canToggle) return;
    if (!next) {
      const confirmed = await confirm({
        title: t("startup.confirmDisableTitle"),
        message: t("startup.confirmDisable", { name: entry.name }),
        details: [t("startup.confirmDisableDetail")],
        confirmLabel: t("startup.disable"),
        cancelLabel: t("common.cancel"),
        tone: "danger",
      });
      if (!confirmed) return;
    }
    setBusyId(entry.id);
    try {
      const updated = await api.setStartupEnabled(entry.id, next);
      setEntries(updated);
      toast.success(
        next
          ? t("startup.enabledToast", { name: entry.name })
          : t("startup.disabledToast", { name: entry.name }),
      );
    } catch (err) {
      toast.error(`${t("startup.actionFailed")}: ${toAppError(err).message}`);
    } finally {
      setBusyId(null);
    }
  };

  const systemCount = enabled.filter((entry) => entry.scope === "system").length;

  return (
    <div>
      <PageHeader
        icon={<Rocket size={22} />}
        title={t("startup.title")}
        subtitle={t("startup.subtitle")}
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

      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <div className="card flex items-center gap-3.5 px-4 py-3.5 animate-fade-up stagger-1">
          <div className="icon-tile text-good">
            <Rocket size={17} />
          </div>
          <div>
            <p className="text-[11px] font-medium text-muted">{t("startup.enabledTab")}</p>
            <p className="mt-0.5 font-mono text-xl font-semibold leading-none text-ink">
              {entries ? enabled.length : "—"}
            </p>
          </div>
        </div>
        <div className="card flex items-center gap-3.5 px-4 py-3.5 animate-fade-up stagger-2">
          <div className="icon-tile text-faint">
            <Power size={17} />
          </div>
          <div>
            <p className="text-[11px] font-medium text-muted">{t("startup.disabledTab")}</p>
            <p className="mt-0.5 font-mono text-xl font-semibold leading-none text-ink">
              {entries ? disabled.length : "—"}
            </p>
          </div>
        </div>
        <div className="card flex items-center gap-3.5 px-4 py-3.5 animate-fade-up stagger-3">
          <div className="icon-tile text-accent2">
            <ShieldCheck size={17} />
          </div>
          <div>
            <p className="text-[11px] font-medium text-muted">{t("startup.scopeSystem")}</p>
            <p className="mt-0.5 font-mono text-xl font-semibold leading-none text-ink">
              {entries ? systemCount : "—"}
            </p>
          </div>
        </div>
      </div>

      <div className="card mb-4 flex items-start gap-3.5 px-5 py-4 animate-fade-up stagger-4">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-accent/25 bg-accent/10 text-accent">
          <Info size={18} />
        </div>
        <div className="min-w-0">
          <p className="text-[13px] font-semibold text-ink">{t("startup.backupNoteTitle")}</p>
          <p className="mt-1 text-xs leading-relaxed text-muted">{t("startup.backupNote")}</p>
        </div>
      </div>

      <div className="card overflow-hidden animate-fade-up stagger-5">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 pb-4 pt-4 sm:px-5">
          <Segmented<TabKey>
            value={tab}
            onChange={setTab}
            options={[
              {
                value: "enabled",
                label: (
                  <span className="inline-flex items-center gap-1.5">
                    {t("startup.enabledTab")}
                    <span className="rounded-md border border-line/60 bg-base/60 px-1.5 py-0.5 font-mono text-[10px] leading-none">
                      {entries ? enabled.length : "—"}
                    </span>
                  </span>
                ),
              },
              {
                value: "disabled",
                label: (
                  <span className="inline-flex items-center gap-1.5">
                    {t("startup.disabledTab")}
                    <span className="rounded-md border border-line/60 bg-base/60 px-1.5 py-0.5 font-mono text-[10px] leading-none">
                      {entries ? disabled.length : "—"}
                    </span>
                  </span>
                ),
              },
            ]}
          />
          <div className="relative w-full max-w-[260px]">
            <Search
              size={15}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint"
            />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={`${t("common.search")}…`}
              className="input h-9 py-1.5 pl-9 pr-3 text-[13px]"
              spellCheck={false}
            />
          </div>
        </div>

        <div className="divider" />

        {error && !entries ? (
          <EmptyState
            icon={<CircleX size={24} />}
            title={t("startup.loadFailed")}
            text={error}
            action={
              <Button variant="primary" icon={<RefreshCw size={15} />} onClick={() => void load(true)}>
                {t("common.retry")}
              </Button>
            }
          />
        ) : !entries ? (
          <div className="space-y-4 px-5 py-6">
            {[0, 1, 2, 3].map((index) => (
              <div key={index} className="flex items-center gap-4">
                <div className="skeleton h-10 w-10 rounded-xl" />
                <div className="flex-1 space-y-2">
                  <div className="skeleton h-3 w-1/3" />
                  <div className="skeleton h-2.5 w-2/3" />
                </div>
                <div className="skeleton h-6 w-11 rounded-full" />
              </div>
            ))}
          </div>
        ) : visible.length === 0 ? (
          <EmptyState
            icon={<Rocket size={24} />}
            title={tab === "enabled" ? t("startup.emptyEnabled") : t("startup.emptyDisabled")}
          />
        ) : (
          <div className="divide-y divide-line/40">
            {visible.map((entry) => {
              const busy = busyId === entry.id;
              return (
                <div
                  key={entry.id}
                  className={cn(
                    "flex flex-wrap items-center gap-4 px-4 py-4 transition-colors hover:bg-elevated/40 sm:flex-nowrap sm:px-5",
                    !entry.enabled && "opacity-90",
                  )}
                >
                  <div
                    className={cn(
                      "flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border",
                      entry.source === "registry"
                        ? "border-accent/25 bg-accent/10 text-accent"
                        : "border-accent2/25 bg-accent2/10 text-accent2",
                    )}
                  >
                    {entry.source === "registry" ? (
                      <Database size={19} />
                    ) : (
                      <FolderOpen size={19} />
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[13px] font-semibold text-ink break-anywhere">
                        {entry.name}
                      </span>
                      <Badge tone={entry.scope === "user" ? "accent" : "violet"}>
                        {entry.scope === "user"
                          ? t("startup.scopeUser")
                          : t("startup.scopeSystem")}
                      </Badge>
                      <Badge tone="neutral">
                        {entry.source === "registry"
                          ? t("startup.sourceRegistry")
                          : t("startup.sourceFolder")}
                      </Badge>
                      {entry.fileExists === false && (
                        <span title={t("startup.missingFileHint")}>
                          <Badge tone="warn" icon={<TriangleAlert size={11} />}>
                            {t("startup.missingFile")}
                          </Badge>
                        </span>
                      )}
                    </div>
                    <p
                      className="mt-1.5 truncate font-mono text-[11px] text-muted"
                      title={`${t("startup.commandHint")}: ${entry.command}`}
                    >
                      {entry.command}
                    </p>
                    <p className="mt-1 flex items-center gap-1.5 text-[11px] text-faint">
                      <MapPin size={11} className="shrink-0" />
                      <span className="truncate" title={entry.location}>
                        {entry.location}
                      </span>
                    </p>
                  </div>

                  <div className="ml-auto flex shrink-0 items-center gap-2.5">
                    {!entry.canToggle && (
                      <span title={t("startup.lockedHint")} className="text-faint">
                        <Lock size={14} />
                      </span>
                    )}
                    {busy ? (
                      <div className="flex h-6 w-11 items-center justify-center">
                        <Spinner size={16} />
                      </div>
                    ) : (
                      <span title={entry.canToggle ? undefined : t("startup.lockedHint")}>
                        <Switch
                          checked={entry.enabled}
                          disabled={!entry.canToggle}
                          onChange={(next) => void handleToggle(entry, next)}
                          label={entry.enabled ? t("startup.disable") : t("startup.enable")}
                        />
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
