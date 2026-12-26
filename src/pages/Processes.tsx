import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  CircleX,
  Clock,
  Cpu,
  FolderOpen,
  Info,
  ListTree,
  Lock,
  MemoryStick,
  RefreshCw,
  Search,
  ShieldCheck,
  ShieldAlert,
  UserRound,
} from "lucide-react";
import { api, toAppError } from "../lib/api";
import { useApp } from "../lib/app-context";
import { useI18n } from "../lib/i18n";
import {
  formatBytes,
  formatDateTime,
  formatNumber,
  formatUptime,
} from "../lib/format";
import type { ProcessInfo } from "../types";
import {
  Badge,
  Button,
  EmptyState,
  IconButton,
  InfoRow,
  Modal,
  PageHeader,
  ProgressBar,
  Segmented,
  Switch,
  cn,
} from "../components/ui";
import { useToast } from "../components/Toast";
import { useConfirm } from "../components/ConfirmDialog";

type FilterKey = "all" | "user" | "protected";
type SortKey = "name" | "pid" | "cpu" | "memory" | "status" | "user";
type SortDir = "asc" | "desc";

function SortableHeader({
  label,
  sortKey,
  sort,
  onSort,
  className,
}: {
  label: string;
  sortKey: SortKey;
  sort: { key: SortKey; dir: SortDir };
  onSort: (key: SortKey) => void;
  className?: string;
}) {
  const active = sort.key === sortKey;
  return (
    <th className={cn("px-4 py-3 text-left", className)}>
      <button
        type="button"
        onClick={() => onSort(sortKey)}
        className={cn(
          "inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-[0.12em] transition-colors hover:text-ink",
          active ? "text-accent" : "text-faint",
        )}
      >
        {label}
        {active ? (
          sort.dir === "asc" ? (
            <ArrowUp size={11} />
          ) : (
            <ArrowDown size={11} />
          )
        ) : (
          <ArrowUpDown size={11} className="opacity-50" />
        )}
      </button>
    </th>
  );
}

export default function Processes() {
  const { snapshot } = useApp();
  const { t, lang } = useI18n();
  const toast = useToast();
  const confirm = useConfirm();

  const [processes, setProcesses] = useState<ProcessInfo[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<FilterKey>("all");
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [sort, setSort] = useState<{ key: SortKey; dir: SortDir }>({
    key: "cpu",
    dir: "desc",
  });
  const [selected, setSelected] = useState<ProcessInfo | null>(null);
  const [actionBusy, setActionBusy] = useState<"graceful" | "force" | null>(null);

  const load = useCallback(
    async (manual: boolean) => {
      if (manual) setRefreshing(true);
      try {
        const list = await api.getProcesses();
        setProcesses(list);
        setError(null);
      } catch (err) {
        const appError = toAppError(err);
        setError(appError.message);
        if (manual) toast.error(`${t("proc.loadFailed")}: ${appError.message}`);
      } finally {
        setRefreshing(false);
      }
    },
    [t, toast],
  );

  useEffect(() => {
    void load(false);
  }, [load]);

  useEffect(() => {
    if (!autoRefresh) return;
    const id = window.setInterval(() => {
      void load(false);
    }, 2000);
    return () => window.clearInterval(id);
  }, [autoRefresh, load]);

  // Keep the open details modal in sync with fresh process data.
  useEffect(() => {
    if (!selected || !processes) return;
    const fresh = processes.find((process) => process.pid === selected.pid);
    if (fresh && fresh !== selected) {
      const changed =
        fresh.cpuPercent !== selected.cpuPercent ||
        fresh.memoryBytes !== selected.memoryBytes ||
        fresh.status !== selected.status;
      if (changed) setSelected(fresh);
    }
  }, [processes, selected]);

  const currentUser = snapshot?.system.userName?.toLowerCase() ?? "";

  const stats = useMemo(() => {
    const list = processes ?? [];
    return {
      count: list.length,
      memory: list.reduce((sum, process) => sum + process.memoryBytes, 0),
      cpu: list.reduce((sum, process) => sum + process.cpuPercent, 0),
    };
  }, [processes]);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    const list = (processes ?? []).filter((process) => {
      if (
        filter === "user" &&
        !(process.user && currentUser && process.user.toLowerCase() === currentUser)
      ) {
        return false;
      }
      if (filter === "protected" && !process.protected) return false;
      if (!query) return true;
      return (
        process.name.toLowerCase().includes(query) ||
        String(process.pid).includes(query) ||
        (process.exe ?? "").toLowerCase().includes(query) ||
        (process.cmd ?? "").toLowerCase().includes(query) ||
        (process.user ?? "").toLowerCase().includes(query)
      );
    });

    const direction = sort.dir === "asc" ? 1 : -1;
    return [...list].sort((a, b) => {
      let result = 0;
      switch (sort.key) {
        case "name":
          result = a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
          break;
        case "pid":
          result = a.pid - b.pid;
          break;
        case "cpu":
          result = a.cpuPercent - b.cpuPercent || a.memoryBytes - b.memoryBytes;
          break;
        case "memory":
          result = a.memoryBytes - b.memoryBytes;
          break;
        case "status":
          result = a.status.localeCompare(b.status);
          break;
        case "user":
          result = (a.user ?? "").localeCompare(b.user ?? "");
          break;
      }
      return result * direction;
    });
  }, [processes, search, filter, sort, currentUser]);

  const handleSort = (key: SortKey) => {
    setSort((current) =>
      current.key === key
        ? { key, dir: current.dir === "asc" ? "desc" : "asc" }
        : { key, dir: key === "cpu" || key === "memory" ? "desc" : "asc" },
    );
  };

  const requestTerminate = async (process: ProcessInfo, force: boolean) => {
    if (process.protected) return;
    const confirmed = await confirm({
      title: force
        ? t("proc.terminateConfirmForceTitle")
        : t("proc.terminateConfirmTitleGraceful"),
      message: force
        ? t("proc.terminateConfirmForce", { name: process.name, pid: process.pid })
        : t("proc.terminateConfirmGraceful", { name: process.name, pid: process.pid }),
      details: [force ? t("proc.terminateDetailForce") : t("proc.terminateDetailGraceful")],
      confirmLabel: force ? t("proc.forceKill") : t("proc.closeGraceful"),
      cancelLabel: t("common.cancel"),
      tone: force ? "danger" : "default",
    });
    if (!confirmed) return;

    setActionBusy(force ? "force" : "graceful");
    try {
      await api.terminateProcess(process.pid, force);
      toast.success(
        force
          ? t("proc.terminated", { name: process.name })
          : t("proc.closeRequested", { name: process.name }),
      );
      setSelected(null);
      window.setTimeout(() => void load(false), 500);
    } catch (err) {
      toast.error(`${t("proc.actionFailed")}: ${toAppError(err).message}`);
    } finally {
      setActionBusy(null);
    }
  };

  const openLocation = async (process: ProcessInfo) => {
    if (!process.exe) return;
    try {
      await api.revealInExplorer(process.exe);
    } catch (err) {
      toast.error(toAppError(err).message);
    }
  };

  const totalMemory = snapshot?.memory.totalBytes ?? 0;

  return (
    <div>
      <PageHeader
        icon={<ListTree size={22} />}
        title={t("proc.title")}
        subtitle={t("proc.subtitle")}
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

      {/* Stats */}
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <div className="card flex items-center gap-3.5 px-4 py-3.5 animate-fade-up stagger-1">
          <div className="icon-tile">
            <ListTree size={17} />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-muted">{t("proc.total")}</p>
            <p className="mt-0.5 font-mono text-xl font-semibold leading-none text-ink">
              {processes ? formatNumber(stats.count, lang) : "—"}
            </p>
          </div>
        </div>
        <div className="card flex items-center gap-3.5 px-4 py-3.5 animate-fade-up stagger-2">
          <div className="icon-tile text-accent2">
            <MemoryStick size={17} />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-muted">{t("proc.totalMemory")}</p>
            <p className="mt-0.5 font-mono text-xl font-semibold leading-none text-ink">
              {processes ? formatBytes(stats.memory) : "—"}
            </p>
          </div>
        </div>
        <div className="card flex items-center gap-3.5 px-4 py-3.5 animate-fade-up stagger-3">
          <div className="icon-tile text-good">
            <Cpu size={17} />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-muted">{t("proc.totalCpu")}</p>
            <p className="mt-0.5 font-mono text-xl font-semibold leading-none text-ink">
              {processes ? `${stats.cpu.toFixed(1)}%` : "—"}
            </p>
          </div>
        </div>
      </div>

      <div className="card overflow-hidden animate-fade-up stagger-4">
        {/* Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 pb-4 pt-4 sm:px-5">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2.5">
            <div className="relative w-full max-w-xs">
              <Search
                size={15}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint"
              />
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder={t("proc.searchPlaceholder")}
                className="input h-10 py-2 pl-9 pr-3 text-[13px]"
                spellCheck={false}
              />
            </div>
            <Segmented<FilterKey>
              value={filter}
              onChange={setFilter}
              options={[
                { value: "all", label: t("proc.filterAll") },
                { value: "user", label: t("proc.filterUser") },
                { value: "protected", label: t("proc.filterProtected") },
              ]}
            />
          </div>
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2 text-xs text-muted">
              <span>{t("proc.autoRefresh")}</span>
              <Switch
                checked={autoRefresh}
                onChange={setAutoRefresh}
                label={t("proc.autoRefresh")}
              />
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-line/50 bg-base/25 px-5 py-2.5 text-[11px] text-muted">
          <span>
            {t("proc.showing", {
              shown: formatNumber(filtered.length, lang),
              total: formatNumber(processes?.length ?? 0, lang),
            })}
          </span>
          <span className="hidden items-center gap-1.5 sm:flex">
            <Info size={12} className="text-faint" />
            {t("proc.cpuHint")}
          </span>
        </div>

        {error && !processes ? (
          <EmptyState
            icon={<CircleX size={24} />}
            title={t("proc.loadFailed")}
            text={error}
            action={
              <Button variant="primary" onClick={() => void load(true)} icon={<RefreshCw size={15} />}>
                {t("common.retry")}
              </Button>
            }
          />
        ) : !processes ? (
          <div className="space-y-2.5 px-5 py-6">
            {Array.from({ length: 8 }).map((_, index) => (
              <div key={index} className="flex items-center gap-4">
                <div className="skeleton h-9 w-9 rounded-xl" />
                <div className="skeleton h-3 w-44" />
                <div className="skeleton h-3 w-16" />
                <div className="ml-auto skeleton h-3 w-40" />
              </div>
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={<Search size={24} />}
            title={t("proc.empty")}
            text={t("proc.emptyHint")}
          />
        ) : (
          <div className="scroll-area max-h-[calc(100vh-372px)] min-h-[300px] overflow-auto">
            <table className="w-full min-w-[900px] border-collapse text-left text-[13px]">
              <thead className="sticky top-0 z-10 bg-[color:var(--card-bg-strong)] backdrop-blur-xl">
                <tr className="border-b border-line/60">
                  <SortableHeader
                    label={t("proc.colName")}
                    sortKey="name"
                    sort={sort}
                    onSort={handleSort}
                  />
                  <SortableHeader
                    label={t("proc.colPid")}
                    sortKey="pid"
                    sort={sort}
                    onSort={handleSort}
                    className="w-[86px]"
                  />
                  <SortableHeader
                    label={t("proc.colCpu")}
                    sortKey="cpu"
                    sort={sort}
                    onSort={handleSort}
                    className="w-[120px]"
                  />
                  <SortableHeader
                    label={t("proc.colMemory")}
                    sortKey="memory"
                    sort={sort}
                    onSort={handleSort}
                    className="w-[130px]"
                  />
                  <SortableHeader
                    label={t("proc.colStatus")}
                    sortKey="status"
                    sort={sort}
                    onSort={handleSort}
                    className="w-[110px]"
                  />
                  <SortableHeader
                    label={t("proc.colUser")}
                    sortKey="user"
                    sort={sort}
                    onSort={handleSort}
                    className="w-[150px]"
                  />
                  <th className="w-[92px] px-4 py-3 text-right text-[10px] font-semibold uppercase tracking-[0.12em] text-faint">
                    {t("proc.colActions")}
                  </th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((process) => {
                  const memPercent =
                    totalMemory > 0 ? (process.memoryBytes / totalMemory) * 100 : 0;
                  return (
                    <tr
                      key={process.pid}
                      onClick={() => setSelected(process)}
                      className="cursor-pointer border-b border-line/35 transition-colors last:border-b-0 hover:bg-elevated/55"
                    >
                      <td className="px-4 py-2.5">
                        <div className="flex min-w-0 items-center gap-3">
                          <div
                            className={cn(
                              "flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border text-xs font-semibold uppercase",
                              process.protected
                                ? "border-warn/25 bg-warn/10 text-warn"
                                : "border-line/60 bg-elevated/60 text-accent",
                            )}
                          >
                            {process.protected ? (
                              <ShieldCheck size={16} />
                            ) : (
                              process.name.slice(0, 1) || "?"
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="max-w-[260px] truncate font-medium text-ink">
                                {process.name}
                              </span>
                              {process.protected && (
                                <span title={t("proc.protectedHint")} className="shrink-0 text-warn">
                                  <Lock size={12} />
                                </span>
                              )}
                            </div>
                            <p
                              className="mt-0.5 max-w-[320px] truncate font-mono text-[10px] text-faint"
                              title={process.exe ?? process.cmd ?? process.name}
                            >
                              {process.exe ?? process.cmd ?? "—"}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-2.5 font-mono text-xs text-muted">{process.pid}</td>
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-2">
                          <span className="w-11 shrink-0 text-right font-mono text-xs text-ink">
                            {process.cpuPercent.toFixed(1)}%
                          </span>
                          <ProgressBar
                            value={Math.min(process.cpuPercent, 100)}
                            size="sm"
                            tone="accent"
                            className="w-10"
                          />
                        </div>
                      </td>
                      <td className="px-4 py-2.5">
                        <p className="font-mono text-xs text-ink">{formatBytes(process.memoryBytes)}</p>
                        <p className="mt-0.5 font-mono text-[10px] text-faint">
                          {memPercent >= 0.1 ? `${memPercent.toFixed(1)}%` : "<0.1%"}
                        </p>
                      </td>
                      <td className="px-4 py-2.5">
                        <Badge tone={process.status.toLowerCase().includes("run") ? "good" : "neutral"}>
                          {process.status}
                        </Badge>
                      </td>
                      <td className="px-4 py-2.5">
                        <span className="block max-w-[140px] truncate text-xs text-muted" title={process.user ?? undefined}>
                          {process.user ?? "—"}
                        </span>
                      </td>
                      <td className="px-4 py-2.5">
                        <div
                          className="flex items-center justify-end gap-0.5"
                          onClick={(event) => event.stopPropagation()}
                        >
                          <IconButton
                            label={t("proc.details")}
                            size="sm"
                            onClick={() => setSelected(process)}
                          >
                            <Info size={15} />
                          </IconButton>
                          <IconButton
                            label={process.protected ? t("proc.protectedHint") : t("proc.terminate")}
                            size="sm"
                            tone="danger"
                            disabled={process.protected}
                            onClick={() => setSelected(process)}
                          >
                            {process.protected ? <Lock size={14} /> : <CircleX size={15} />}
                          </IconButton>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Details modal */}
      <Modal
        open={Boolean(selected)}
        onClose={() => {
          if (!actionBusy) setSelected(null);
        }}
        title={selected ? t("proc.detailsTitle", { name: selected.name }) : ""}
        subtitle={selected ? `PID ${selected.pid}` : undefined}
        icon={<Activity size={18} />}
        size="md"
        footer={
          selected ? (
            <>
              <Button
                variant="ghost"
                icon={<FolderOpen size={15} />}
                disabled={!selected.exe || Boolean(actionBusy)}
                onClick={() => void openLocation(selected)}
                className="mr-auto"
              >
                {t("proc.openLocation")}
              </Button>
              <Button
                variant="secondary"
                disabled={selected.protected || Boolean(actionBusy)}
                loading={actionBusy === "graceful"}
                onClick={() => void requestTerminate(selected, false)}
              >
                {t("proc.closeGraceful")}
              </Button>
              <Button
                variant="danger"
                disabled={selected.protected || Boolean(actionBusy)}
                loading={actionBusy === "force"}
                onClick={() => void requestTerminate(selected, true)}
              >
                {t("proc.forceKill")}
              </Button>
            </>
          ) : null
        }
      >
        {selected && (
          <div>
            <div className="mb-4 flex flex-wrap items-center gap-2">
              <Badge tone={selected.status.toLowerCase().includes("run") ? "good" : "neutral"}>
                {selected.status}
              </Badge>
              {selected.protected && (
                <Badge tone="warn" icon={<Lock size={11} />}>
                  {t("proc.protected")}
                </Badge>
              )}
              {selected.user && (
                <Badge tone="accent" icon={<UserRound size={11} />}>
                  {selected.user}
                </Badge>
              )}
            </div>

            {selected.protected && (
              <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-warn/30 bg-warn/10 px-3.5 py-3 text-xs leading-relaxed text-warn">
                <ShieldAlert size={16} className="mt-0.5 shrink-0" />
                <span>{t("proc.protectedNotice")}</span>
              </div>
            )}

            <div className="rounded-xl border border-line/60 bg-base/30 px-4 py-1">
              <InfoRow label={t("proc.colPid")} value={selected.pid} mono />
              <InfoRow
                label={t("proc.parentPid")}
                value={selected.parentPid ?? "—"}
                mono
              />
              <InfoRow label={t("proc.statusLabel")} value={selected.status} />
              <InfoRow label={t("proc.userLabel")} value={selected.user ?? "—"} />
              <InfoRow
                label={t("proc.started")}
                value={formatDateTime(selected.startTime > 0 ? selected.startTime * 1000 : null, lang)}
              />
              <InfoRow
                label={t("proc.runTime")}
                value={
                  <span className="inline-flex items-center gap-1.5">
                    <Clock size={12} className="text-faint" />
                    {formatUptime(selected.runTimeSecs, lang)}
                  </span>
                }
              />
              <InfoRow
                label={t("proc.privateMemory")}
                value={formatBytes(selected.memoryBytes)}
                mono
              />
              <InfoRow
                label={t("proc.virtualMemory")}
                value={formatBytes(selected.virtualMemoryBytes)}
                mono
              />
              <InfoRow label={t("proc.colCpu")} value={`${selected.cpuPercent.toFixed(1)}%`} mono />
              <InfoRow label={t("proc.exePath")} value={selected.exe ?? "—"} mono />
            </div>

            <div className="mt-3 rounded-xl border border-line/60 bg-base/30 px-4 py-3">
              <p className="label mb-1.5">{t("proc.cmdLine")}</p>
              <p className="max-h-24 overflow-y-auto font-mono text-[11px] leading-relaxed text-muted break-anywhere scroll-area">
                {selected.cmd ?? "—"}
              </p>
            </div>

            {!selected.protected && (
              <div className="mt-4 grid gap-2 sm:grid-cols-2">
                <div className="rounded-xl border border-line/60 bg-base/25 px-3.5 py-3 text-[11px] leading-relaxed text-muted">
                  <p className="mb-1 flex items-center gap-1.5 font-semibold text-ink">
                    <ShieldCheck size={13} className="text-good" />
                    {t("proc.closeGraceful")}
                  </p>
                  {t("proc.gracefulHint")}
                </div>
                <div className="rounded-xl border border-line/60 bg-base/25 px-3.5 py-3 text-[11px] leading-relaxed text-muted">
                  <p className="mb-1 flex items-center gap-1.5 font-semibold text-ink">
                    <CircleX size={13} className="text-bad" />
                    {t("proc.forceKill")}
                  </p>
                  {t("proc.forceHint")}
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
