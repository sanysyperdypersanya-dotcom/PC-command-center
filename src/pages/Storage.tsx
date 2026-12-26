import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CircleX,
  ExternalLink,
  FileSearch,
  FileText,
  FolderOpen,
  HardDrive,
  RefreshCw,
  Search,
  StopCircle,
  TriangleAlert,
} from "lucide-react";
import { api, onScanProgress, toAppError } from "../lib/api";
import { useApp } from "../lib/app-context";
import { useI18n } from "../lib/i18n";
import {
  fileBaseName,
  formatBytes,
  formatDateTime,
  formatNumber,
  truncateMiddle,
} from "../lib/format";
import type { DiskStats, ScanProgress, ScanResult } from "../types";
import {
  Badge,
  Button,
  EmptyState,
  PageHeader,
  ProgressBar,
  Segmented,
  SectionCard,
  cn,
} from "../components/ui";
import { useToast } from "../components/Toast";

const MIN_SIZE_OPTIONS = [100, 500, 1000, 5000];
const LIMIT_OPTIONS = [50, 100, 250, 500];

function driveLabel(mountPoint: string): string {
  return mountPoint.replace(/[\\/]+$/, "") || mountPoint;
}

function formatElapsed(ms: number, lang: string): string {
  const seconds = ms / 1000;
  if (seconds < 1) return `${Math.round(ms)} ${lang === "en" ? "ms" : "мс"}`;
  if (seconds < 60) return `${seconds.toFixed(1)} ${lang === "en" ? "s" : "с"}`;
  const minutes = Math.floor(seconds / 60);
  const rest = Math.round(seconds % 60);
  return `${minutes} ${lang === "en" ? "min" : "хв"} ${rest} ${lang === "en" ? "s" : "с"}`;
}

export default function Storage() {
  const { snapshot, refreshNow } = useApp();
  const { t, lang } = useI18n();
  const toast = useToast();

  const [disks, setDisks] = useState<DiskStats[] | null>(snapshot?.disks ?? null);
  const [disksRefreshing, setDisksRefreshing] = useState(false);

  const [root, setRoot] = useState("C:\\");
  const [minSizeMb, setMinSizeMb] = useState(500);
  const [limit, setLimit] = useState(100);

  const [scanning, setScanning] = useState(false);
  const [progress, setProgress] = useState<ScanProgress | null>(null);
  const [result, setResult] = useState<ScanResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const scanningRef = useRef(false);
  scanningRef.current = scanning;

  const loadDisks = useCallback(
    async (manual: boolean) => {
      if (manual) setDisksRefreshing(true);
      try {
        const list = await api.getDisks();
        setDisks(list);
        if (manual) refreshNow();
      } catch (err) {
        if (manual) toast.error(toAppError(err).message);
      } finally {
        setDisksRefreshing(false);
      }
    },
    [refreshNow, toast],
  );

  useEffect(() => {
    void loadDisks(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep disk usage fresh while the page is open (uses the live snapshot).
  useEffect(() => {
    if (snapshot?.disks) setDisks(snapshot.disks);
  }, [snapshot?.disks]);

  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | undefined;
    onScanProgress((payload) => {
      if (disposed) return;
      if (scanningRef.current || !payload.done) {
        setProgress(payload);
      }
    })
      .then((fn) => {
        if (disposed) fn();
        else unlisten = fn;
      })
      .catch(() => undefined);
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, []);

  const startScan = async () => {
    const trimmed = root.trim();
    if (!trimmed) {
      toast.warning(t("storage.rootRequired"));
      return;
    }
    setError(null);
    setResult(null);
    setProgress({ scanned: 0, matched: 0, currentPath: trimmed, done: false, cancelled: false });
    setScanning(true);
    scanningRef.current = true;
    try {
      const scan = await api.scanLargeFiles(trimmed, minSizeMb, limit);
      setResult(scan);
      if (scan.cancelled) {
        toast.info(t("storage.cancelled"));
      }
    } catch (err) {
      const appError = toAppError(err);
      setError(appError.message);
      toast.error(`${t("storage.scanFailed")}: ${appError.message}`);
    } finally {
      setScanning(false);
      scanningRef.current = false;
      setProgress(null);
    }
  };

  const cancelScan = async () => {
    try {
      await api.cancelLargeFileScan();
    } catch {
      // The scan may have just finished; the pending promise will settle on its own.
    }
  };

  const reveal = async (path: string) => {
    try {
      await api.revealInExplorer(path);
    } catch (err) {
      toast.error(`${t("storage.revealFailed")}: ${toAppError(err).message}`);
    }
  };

  const minSizeOptions = useMemo(
    () =>
      MIN_SIZE_OPTIONS.map((value) => ({
        value,
        label: formatBytes(value * 1024 * 1024, 0),
      })),
    [],
  );

  const limitOptions = useMemo(
    () =>
      LIMIT_OPTIONS.map((value) => ({
        value,
        label: t("storage.limitOption", { n: value }),
      })),
    [t],
  );

  const errorCount = result?.errors ?? 0;

  return (
    <div>
      <PageHeader
        icon={<HardDrive size={22} />}
        title={t("storage.title")}
        subtitle={t("storage.subtitle")}
        actions={
          <Button
            variant="primary"
            icon={<RefreshCw size={15} />}
            loading={disksRefreshing}
            onClick={() => void loadDisks(true)}
          >
            {t("common.refresh")}
          </Button>
        }
      />

      {/* Disks */}
      <SectionCard
        icon={<HardDrive size={17} />}
        title={t("storage.disksSection")}
        subtitle={t("storage.rootHint")}
        className="animate-fade-up stagger-1"
      >
        {!disks ? (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {[0, 1, 2].map((index) => (
              <div key={index} className="h-[164px] rounded-2xl border border-line/60 p-4">
                <div className="skeleton h-10 w-10 rounded-xl" />
                <div className="mt-3 skeleton h-3 w-2/3" />
                <div className="mt-2 skeleton h-2.5 w-1/2" />
                <div className="mt-5 skeleton h-2 w-full" />
              </div>
            ))}
          </div>
        ) : disks.length === 0 ? (
          <EmptyState icon={<HardDrive size={24} />} title={t("storage.noDisks")} />
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {disks.map((disk) => {
              const letter = driveLabel(disk.mountPoint);
              const selected =
                root.trim().toLowerCase().replace(/[\\/]+$/, "") ===
                letter.toLowerCase();
              const tone =
                disk.usagePercent >= 90 ? "bad" : disk.usagePercent >= 75 ? "warn" : "accent";
              return (
                <div
                  key={disk.mountPoint}
                  className={cn(
                    "rounded-2xl border bg-base/30 p-4 transition-all duration-200",
                    selected
                      ? "border-accent/50 bg-accent/[0.06] shadow-[0_0_0_3px_rgb(var(--c-accent)/0.10)]"
                      : "border-line/60 hover:border-accent/30",
                  )}
                >
                  <div className="flex items-start justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => setRoot(disk.mountPoint)}
                      className="flex min-w-0 flex-1 items-center gap-3 text-left"
                      title={t("storage.rootHint")}
                    >
                      <div className="icon-tile h-11 w-11 font-mono text-sm font-semibold">
                        {letter}
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-[13px] font-semibold text-ink" title={disk.name}>
                          {disk.name}
                        </p>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                          {disk.isSystem && <Badge tone="accent">{t("storage.diskSystem")}</Badge>}
                          {disk.isRemovable && (
                            <Badge tone="violet">{t("storage.diskRemovable")}</Badge>
                          )}
                          {disk.fileSystem && (
                            <span className="text-[11px] text-faint">{disk.fileSystem}</span>
                          )}
                        </div>
                      </div>
                    </button>
                    <span
                      className={cn(
                        "shrink-0 font-mono text-lg font-semibold",
                        tone === "bad" ? "text-bad" : tone === "warn" ? "text-warn" : "text-ink",
                      )}
                    >
                      {disk.usagePercent.toFixed(0)}%
                    </span>
                  </div>

                  <ProgressBar value={disk.usagePercent} tone={tone} size="sm" className="mt-3.5" />

                  <div className="mt-3 flex items-center justify-between gap-2 text-[11px]">
                    <div className="min-w-0 text-muted">
                      <p className="truncate">
                        {t("storage.diskOf", {
                          used: formatBytes(disk.usedBytes),
                          total: formatBytes(disk.totalBytes),
                        })}
                      </p>
                      <p className="mt-0.5 truncate text-faint">
                        {t("storage.diskFree", { value: formatBytes(disk.availableBytes) })}
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant={selected ? "subtle" : "secondary"}
                      icon={<Search size={13} />}
                      onClick={() => setRoot(disk.mountPoint)}
                    >
                      {t("storage.scanDisk")}
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </SectionCard>

      {/* Scanner */}
      <SectionCard
        className="mt-4 animate-fade-up stagger-2"
        icon={<FileSearch size={17} />}
        title={t("storage.scannerSection")}
        subtitle={t("storage.scannerSubtitle")}
      >
        <div className="grid gap-4 xl:grid-cols-12">
          <div className="xl:col-span-5">
            <label className="label mb-1.5 block" htmlFor="storage-root">
              {t("storage.rootLabel")}
            </label>
            <div className="relative">
              <FolderOpen
                size={15}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint"
              />
              <input
                id="storage-root"
                value={root}
                onChange={(event) => setRoot(event.target.value)}
                placeholder={t("storage.rootPlaceholder")}
                className="input pl-9 font-mono text-[13px]"
                spellCheck={false}
                disabled={scanning}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !scanning) void startScan();
                }}
              />
            </div>
            {disks && disks.length > 0 && (
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {disks.map((disk) => (
                  <button
                    key={disk.mountPoint}
                    type="button"
                    disabled={scanning}
                    onClick={() => setRoot(disk.mountPoint)}
                    className={cn(
                      "chip transition-colors hover:border-accent/40 hover:text-ink disabled:opacity-50",
                      root.trim() === disk.mountPoint && "border-accent/45 bg-accent/10 text-accent",
                    )}
                  >
                    <HardDrive size={11} />
                    {driveLabel(disk.mountPoint)}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="xl:col-span-4">
            <span className="label mb-1.5 block">{t("storage.minSizeLabel")}</span>
            <Segmented<number>
              options={minSizeOptions}
              value={minSizeMb}
              onChange={setMinSizeMb}
              size="sm"
              className={cn(scanning && "pointer-events-none opacity-60")}
            />
          </div>

          <div className="xl:col-span-3">
            <span className="label mb-1.5 block">{t("storage.limitLabel")}</span>
            <Segmented<number>
              options={limitOptions}
              value={limit}
              onChange={setLimit}
              size="sm"
              className={cn(scanning && "pointer-events-none opacity-60")}
            />
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-line/50 pt-4">
          {scanning ? (
            <Button
              variant="danger"
              icon={<StopCircle size={15} />}
              onClick={() => void cancelScan()}
            >
              {t("storage.scanCancel")}
            </Button>
          ) : (
            <Button
              variant="primary"
              icon={<Search size={15} />}
              onClick={() => void startScan()}
            >
              {t("storage.scanStart")}
            </Button>
          )}
          <span className="text-[11px] text-faint">{t("storage.resultsSorted")}</span>
        </div>

        {scanning && progress && (
          <div className="mt-4 rounded-2xl border border-accent/25 bg-accent/[0.05] p-4 animate-fade-in">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="flex items-center gap-2 text-[13px] font-semibold text-ink">
                <RefreshCw size={14} className="animate-spin text-accent" />
                {t("storage.scanRunning")}
              </span>
              <span className="font-mono text-[11px] text-muted">
                {truncateMiddle(root.trim(), 42)}
              </span>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-3">
              <div className="rounded-xl border border-line/60 bg-base/40 px-3.5 py-2.5">
                <p className="text-[10px] uppercase tracking-wider text-faint">
                  {t("storage.scanned")}
                </p>
                <p className="mt-0.5 font-mono text-lg font-semibold leading-tight text-ink">
                  {formatNumber(progress.scanned, lang)}
                </p>
              </div>
              <div className="rounded-xl border border-line/60 bg-base/40 px-3.5 py-2.5">
                <p className="text-[10px] uppercase tracking-wider text-faint">
                  {t("storage.matched")}
                </p>
                <p className="mt-0.5 font-mono text-lg font-semibold leading-tight text-ink">
                  {formatNumber(progress.matched, lang)}
                </p>
              </div>
            </div>
            <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-elevated">
              <div className="h-full w-1/3 animate-pulse-soft rounded-full bg-gradient-to-r from-accent to-accent2" />
            </div>
            <p className="mt-2.5 flex items-center gap-1.5 text-[11px] text-faint">
              <span className="shrink-0">{t("storage.currentPath")}:</span>
              <span className="min-w-0 truncate font-mono" title={progress.currentPath}>
                {truncateMiddle(progress.currentPath || root.trim(), 72)}
              </span>
            </p>
          </div>
        )}

        {error && (
          <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-bad/30 bg-bad/10 px-3.5 py-3 text-xs leading-relaxed text-bad animate-fade-in">
            <CircleX size={15} className="mt-0.5 shrink-0" />
            <span className="break-anywhere">{error}</span>
          </div>
        )}
      </SectionCard>

      {/* Results */}
      <SectionCard
        className="mt-4 animate-fade-up stagger-3"
        icon={<FileText size={17} />}
        title={t("storage.resultsTitle")}
        subtitle={
          result
            ? t("storage.resultsSummary", {
                matched: formatNumber(result.files.length, lang),
                size: formatBytes(result.minSizeBytes, 0),
                scanned: formatNumber(result.scannedFiles, lang),
                time: formatElapsed(result.elapsedMs, lang),
              })
            : undefined
        }
        actions={
          result ? (
            <div className="flex flex-wrap items-center gap-2">
              {result.cancelled && (
                <Badge tone="warn" icon={<TriangleAlert size={11} />}>
                  {t("storage.cancelled")}
                </Badge>
              )}
              {errorCount > 0 && (
                <Badge tone="neutral">{t("storage.errorsCount", { count: errorCount })}</Badge>
              )}
              <Badge tone="accent">{truncateMiddle(result.root, 28)}</Badge>
            </div>
          ) : undefined
        }
        bodyClassName={result && result.files.length > 0 ? "p-0" : "p-5"}
      >
        {!result ? (
          <EmptyState
            icon={<FileSearch size={24} />}
            title={t("storage.idleTitle")}
            text={t("storage.idleText")}
          />
        ) : result.files.length === 0 ? (
          <EmptyState
            icon={<Search size={24} />}
            title={t("storage.resultEmpty")}
            text={t("storage.resultEmptyHint")}
          />
        ) : (
          <div className="scroll-area max-h-[560px] overflow-auto">
            <table className="w-full min-w-[820px] border-collapse text-left text-[13px]">
              <thead className="sticky top-0 z-10 bg-[color:var(--card-bg-strong)] backdrop-blur-xl">
                <tr className="border-b border-line/60 text-[10px] font-semibold uppercase tracking-[0.12em] text-faint">
                  <th className="px-5 py-3 font-semibold">{t("storage.colName")}</th>
                  <th className="w-[110px] px-4 py-3 font-semibold">{t("storage.colSize")}</th>
                  <th className="w-[150px] px-4 py-3 font-semibold">{t("storage.colModified")}</th>
                  <th className="px-4 py-3 font-semibold">{t("storage.colPath")}</th>
                  <th className="w-[72px] px-4 py-3 text-right font-semibold">
                    {t("storage.colActions")}
                  </th>
                </tr>
              </thead>
              <tbody>
                {result.files.map((file, index) => (
                  <tr
                    key={`${file.path}-${index}`}
                    className="border-b border-line/35 transition-colors last:border-b-0 hover:bg-elevated/55"
                  >
                    <td className="px-5 py-3">
                      <div className="flex min-w-0 items-center gap-3">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-accent/20 bg-accent/10 font-mono text-[10px] font-semibold text-accent">
                          {index + 1}
                        </div>
                        <div className="min-w-0">
                          <p
                            className="max-w-[280px] truncate font-medium text-ink"
                            title={file.name}
                          >
                            {fileBaseName(file.name)}
                          </p>
                          <p className="mt-0.5 text-[10px] text-faint">
                            {t("storage.resultsSorted")}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <span className="font-mono text-xs font-semibold text-ink">
                        {formatBytes(file.sizeBytes)}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs text-muted">
                      {formatDateTime(file.modifiedMs, lang)}
                    </td>
                    <td className="px-4 py-3">
                      <p
                        className="max-w-[340px] truncate font-mono text-[11px] text-muted"
                        title={file.path}
                      >
                        {truncateMiddle(file.path, 64)}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end">
                        <button
                          type="button"
                          title={t("storage.reveal")}
                          aria-label={t("storage.reveal")}
                          onClick={() => void reveal(file.path)}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted transition hover:bg-accent/15 hover:text-accent"
                        >
                          <ExternalLink size={15} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>
    </div>
  );
}
