import { useCallback, useEffect, useMemo, useState, type ComponentType } from "react";
import {
  Bug,
  CircleCheck,
  CircleX,
  FileText,
  Image,
  Info,
  Monitor,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  TriangleAlert,
  Check,
} from "lucide-react";
import { api, toAppError } from "../lib/api";
import { useI18n } from "../lib/i18n";
import {
  formatBytes,
  formatDateTime,
  formatNumber,
} from "../lib/format";
import type { CleanResult, CleanerCategory, CleanerScan } from "../types";
import {
  Badge,
  Button,
  EmptyState,
  Modal,
  PageHeader,
  SectionCard,
  Skeleton,
  cn,
} from "../components/ui";
import { useToast } from "../components/Toast";
import { useConfirm } from "../components/ConfirmDialog";

const CATEGORY_ICONS: Record<string, ComponentType<{ size?: number; className?: string }>> = {
  user_temp: FileText,
  windows_temp: Monitor,
  crash_dumps: Bug,
  thumb_cache: Image,
  recycle_bin: Trash2,
};

function categoryIcon(id: string) {
  return CATEGORY_ICONS[id] ?? Sparkles;
}

export default function Cleaner() {
  const { t, tOr, lang } = useI18n();
  const toast = useToast();
  const confirm = useConfirm();

  const [scan, setScan] = useState<CleanerScan | null>(null);
  const [scanning, setScanning] = useState(false);
  const [cleaning, setCleaning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [result, setResult] = useState<CleanResult | null>(null);
  const [resultOpen, setResultOpen] = useState(false);

  const labelFor = useCallback(
    (category: CleanerCategory) => tOr(`cleaner.cat.${category.id}.label`, category.label),
    [tOr],
  );
  const descriptionFor = useCallback(
    (category: CleanerCategory) =>
      tOr(`cleaner.cat.${category.id}.description`, category.description),
    [tOr],
  );
  const noteFor = useCallback(
    (category: CleanerCategory) => tOr(`cleaner.cat.${category.id}.note`, category.note ?? ""),
    [tOr],
  );

  const selectable = useCallback(
    (category: CleanerCategory) => category.available && category.fileCount > 0,
    [],
  );

  const runScan = useCallback(
    async (announceError: boolean) => {
      setScanning(true);
      setError(null);
      try {
        const data = await api.scanCleaner();
        setScan(data);
        setSelected(
          new Set(
            data.categories
              .filter((category) => category.available && category.fileCount > 0)
              .map((category) => category.id),
          ),
        );
      } catch (err) {
        const appError = toAppError(err);
        setError(appError.message);
        if (announceError) toast.error(`${t("cleaner.scanFailed")}: ${appError.message}`);
      } finally {
        setScanning(false);
      }
    },
    [t, toast],
  );

  useEffect(() => {
    void runScan(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const categories = scan?.categories ?? [];

  const selectedCategories = useMemo(
    () => categories.filter((category) => selected.has(category.id)),
    [categories, selected],
  );

  const selectedBytes = useMemo(
    () => selectedCategories.reduce((sum, category) => sum + category.totalBytes, 0),
    [selectedCategories],
  );

  const allSelected = useMemo(() => {
    const eligible = categories.filter(selectable);
    return eligible.length > 0 && eligible.every((category) => selected.has(category.id));
  }, [categories, selected, selectable]);

  const toggleCategory = (category: CleanerCategory) => {
    if (!selectable(category) || cleaning) return;
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(category.id)) next.delete(category.id);
      else next.add(category.id);
      return next;
    });
  };

  const selectAll = () => {
    if (cleaning) return;
    setSelected(
      new Set(categories.filter(selectable).map((category) => category.id)),
    );
  };

  const clearSelection = () => {
    if (cleaning) return;
    setSelected(new Set());
  };

  const handleClean = async () => {
    if (cleaning || scanning) return;
    const targets = categories.filter(
      (category) => selected.has(category.id) && selectable(category),
    );
    if (targets.length === 0) {
      toast.info(t("cleaner.nothingToClean"));
      return;
    }

    const includesRecycle = targets.some((category) => category.id === "recycle_bin");

    const confirmed = await confirm({
      title: t("cleaner.confirmTitle"),
      message: t("cleaner.confirmIntro", {
        size: formatBytes(selectedBytes),
        count: targets.length,
      }),
      details: [
        ...targets.map(
          (category) =>
            `${labelFor(category)} — ${formatBytes(category.totalBytes)} · ${t("cleaner.files", {
              count: formatNumber(category.fileCount, lang),
            })}`,
        ),
        ...(includesRecycle ? [t("cleaner.confirmRecycle")] : []),
        t("cleaner.confirmIrreversible"),
      ],
      confirmLabel: t("cleaner.confirmButton"),
      cancelLabel: t("common.cancel"),
      tone: "danger",
      icon: <Trash2 size={18} className="text-bad" />,
    });
    if (!confirmed) return;

    setCleaning(true);
    try {
      const cleanResult = await api.cleanItems(targets.map((category) => category.id));
      setResult(cleanResult);
      setResultOpen(true);
      toast.success(
        t("cleaner.resultSummary", {
          size: formatBytes(cleanResult.freedBytes),
          files: formatNumber(cleanResult.deletedFiles, lang),
          skipped: formatNumber(cleanResult.skippedFiles, lang),
        }),
      );
      await runScan(false);
    } catch (err) {
      toast.error(`${t("cleaner.cleanFailed")}: ${toAppError(err).message}`);
    } finally {
      setCleaning(false);
    }
  };

  const busy = scanning || cleaning;

  return (
    <div>
      <PageHeader
        icon={<Sparkles size={22} />}
        title={t("cleaner.title")}
        subtitle={t("cleaner.subtitle")}
        actions={
          <Button
            variant="primary"
            icon={<RefreshCw size={15} />}
            loading={scanning}
            disabled={cleaning}
            onClick={() => void runScan(true)}
          >
            {scan ? t("cleaner.rescan") : t("cleaner.scan")}
          </Button>
        }
      />

      {/* Stats */}
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="card relative overflow-hidden px-4 py-4 animate-fade-up stagger-1">
          <div className="pointer-events-none absolute -right-8 -top-8 h-24 w-24 rounded-full bg-accent/10 blur-2xl" />
          <div className="flex items-center gap-3.5">
            <div className="icon-tile h-11 w-11">
              <Sparkles size={19} />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-medium text-muted">{t("cleaner.reclaimable")}</p>
              <p className="mt-0.5 truncate font-mono text-xl font-semibold leading-tight text-ink">
                {scan ? formatBytes(scan.totalBytes) : scanning ? "…" : "—"}
              </p>
            </div>
          </div>
        </div>
        <div className="card relative overflow-hidden px-4 py-4 animate-fade-up stagger-2">
          <div className="pointer-events-none absolute -right-8 -top-8 h-24 w-24 rounded-full bg-accent2/10 blur-2xl" />
          <div className="flex items-center gap-3.5">
            <div className="icon-tile h-11 w-11 text-accent2">
              <FileText size={19} />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-medium text-muted">{t("cleaner.filesFound")}</p>
              <p className="mt-0.5 font-mono text-xl font-semibold leading-tight text-ink">
                {scan ? formatNumber(scan.totalFiles, lang) : scanning ? "…" : "—"}
              </p>
            </div>
          </div>
        </div>
        <div className="card relative overflow-hidden px-4 py-4 animate-fade-up stagger-3">
          <div className="pointer-events-none absolute -right-8 -top-8 h-24 w-24 rounded-full bg-good/10 blur-2xl" />
          <div className="flex items-center gap-3.5">
            <div className="icon-tile h-11 w-11 text-good">
              <ShieldCheck size={19} />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-medium text-muted">
                {t("cleaner.lastScan").split("{")[0].replace(/[:\s]+$/, "")}
              </p>
              <p className="mt-0.5 truncate text-[13px] font-semibold leading-tight text-ink">
                {scan ? formatDateTime(scan.scannedAtMs, lang) : t("cleaner.notScanned")}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Safety note */}
      <div className="card mt-4 flex items-start gap-3.5 px-5 py-4 animate-fade-up stagger-4">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-good/25 bg-good/10 text-good">
          <ShieldCheck size={18} />
        </div>
        <div className="min-w-0">
          <p className="text-[13px] font-semibold text-ink">{t("cleaner.safetyTitle")}</p>
          <p className="mt-1 text-xs leading-relaxed text-muted">{t("cleaner.safetyText")}</p>
        </div>
      </div>

      {error && !scan && (
        <div className="card mt-4 animate-fade-in">
          <EmptyState
            icon={<CircleX size={24} />}
            title={t("cleaner.scanFailed")}
            text={error}
            action={
              <Button
                variant="primary"
                icon={<RefreshCw size={15} />}
                onClick={() => void runScan(true)}
              >
                {t("common.retry")}
              </Button>
            }
          />
        </div>
      )}

      {/* Categories */}
      <SectionCard
        className="mt-4 animate-fade-up stagger-5"
        icon={<Sparkles size={17} />}
        title={t("cleaner.categories")}
        actions={
          scan ? (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                variant="ghost"
                disabled={busy || allSelected}
                onClick={selectAll}
              >
                {t("cleaner.selectAll")}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                disabled={busy || selected.size === 0}
                onClick={clearSelection}
              >
                {t("cleaner.clearSelection")}
              </Button>
            </div>
          ) : undefined
        }
        bodyClassName="p-0"
      >
        {!scan ? (
          scanning ? (
            <div className="space-y-3 p-5">
              {[0, 1, 2, 3, 4].map((index) => (
                <div
                  key={index}
                  className="flex items-center gap-4 rounded-2xl border border-line/50 px-4 py-4"
                >
                  <Skeleton className="h-5 w-5 rounded-md" />
                  <Skeleton className="h-10 w-10 rounded-xl" />
                  <div className="flex-1 space-y-2">
                    <Skeleton className="h-3 w-1/3" />
                    <Skeleton className="h-2.5 w-2/3" />
                  </div>
                  <Skeleton className="h-4 w-16" />
                </div>
              ))}
            </div>
          ) : (
            <EmptyState
              icon={<Sparkles size={24} />}
              title={t("cleaner.emptyTitle")}
              text={t("cleaner.emptyText")}
              action={
                <Button
                  variant="primary"
                  icon={<RefreshCw size={15} />}
                  onClick={() => void runScan(true)}
                >
                  {t("cleaner.scan")}
                </Button>
              }
            />
          )
        ) : (
          <div className={cn("divide-y divide-line/40", scanning && "opacity-60")}>
            {scan.categories.map((category) => {
              const Icon = categoryIcon(category.id);
              const canSelect = selectable(category);
              const isSelected = selected.has(category.id) && canSelect;
              const note = noteFor(category);

              return (
                <button
                  key={category.id}
                  type="button"
                  disabled={!canSelect || busy}
                  onClick={() => toggleCategory(category)}
                  className={cn(
                    "flex w-full items-start gap-4 px-5 py-4 text-left transition-colors",
                    canSelect ? "hover:bg-elevated/45" : "cursor-not-allowed opacity-60",
                    isSelected && "bg-accent/[0.045]",
                  )}
                >
                  <span
                    className={cn(
                      "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-all",
                      isSelected
                        ? "border-transparent bg-gradient-to-br from-accent to-accent2 text-white shadow-[0_4px_12px_-4px_rgb(var(--c-accent)/0.9)]"
                        : "border-line/90 bg-base/40 text-transparent",
                    )}
                  >
                    <Check size={13} strokeWidth={3} />
                  </span>

                  <span
                    className={cn(
                      "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border",
                      category.id === "recycle_bin"
                        ? "border-bad/25 bg-bad/10 text-bad"
                        : "border-accent/20 bg-accent/10 text-accent",
                    )}
                  >
                    <Icon size={18} />
                  </span>

                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="text-[13px] font-semibold text-ink break-anywhere">
                        {labelFor(category)}
                      </span>
                      {category.requiresAdmin && (
                        <Badge tone="warn">{t("cleaner.admin")}</Badge>
                      )}
                      {!category.available && (
                        <Badge tone="bad">{t("cleaner.unavailable")}</Badge>
                      )}
                    </span>
                    <span className="mt-1 block text-xs leading-relaxed text-muted break-anywhere">
                      {descriptionFor(category)}
                    </span>
                    {note && (
                      <span className="mt-1.5 flex items-start gap-1.5 text-[11px] leading-relaxed text-warn/90">
                        <Info size={12} className="mt-0.5 shrink-0" />
                        <span className="break-anywhere">{note}</span>
                      </span>
                    )}
                  </span>

                  <span className="shrink-0 text-right">
                    <span
                      className={cn(
                        "block font-mono text-sm font-semibold",
                        category.totalBytes > 0 ? "text-ink" : "text-faint",
                      )}
                    >
                      {formatBytes(category.totalBytes)}
                    </span>
                    <span className="mt-1 block text-[11px] text-muted">
                      {t("cleaner.files", { count: formatNumber(category.fileCount, lang) })}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </SectionCard>

      {/* Action bar */}
      {scan && (
        <div className="card-strong mt-4 flex flex-wrap items-center justify-between gap-3 px-5 py-4 animate-fade-up stagger-6">
          <div className="flex items-center gap-2.5 text-[13px]">
            <Info size={15} className="text-accent" />
            <span className="text-muted">
              {t("cleaner.selectedSummary", {
                count: selectedCategories.length,
                size: formatBytes(
                  selectedCategories.reduce((sum, category) => sum + category.totalBytes, 0),
                ),
              })}
            </span>
          </div>
          <Button
            variant="primary"
            icon={<Trash2 size={15} />}
            loading={cleaning}
            disabled={busy || selectedCategories.length === 0}
            onClick={() => void handleClean()}
          >
            {cleaning ? t("cleaner.cleaning") : t("cleaner.cleanSelected")}
          </Button>
        </div>
      )}

      {/* Result modal */}
      <Modal
        open={resultOpen && Boolean(result)}
        onClose={() => setResultOpen(false)}
        title={t("cleaner.resultTitle")}
        icon={<CircleCheck size={18} className="text-good" />}
        size="md"
        footer={
          <Button variant="primary" onClick={() => setResultOpen(false)}>
            {t("common.close")}
          </Button>
        }
      >
        {result && (
          <div>
            <div className="rounded-2xl border border-good/25 bg-good/[0.07] px-4 py-4">
              <p className="text-[13px] font-semibold text-ink">
                {t("cleaner.resultSummary", {
                  size: formatBytes(result.freedBytes),
                  files: formatNumber(result.deletedFiles, lang),
                  skipped: formatNumber(result.skippedFiles, lang),
                })}
              </p>
            </div>

            {result.categories.length > 0 && (
              <div className="mt-4 overflow-hidden rounded-xl border border-line/60">
                {result.categories.map((item) => {
                  const category = categories.find((entry) => entry.id === item.id);
                  return (
                    <div
                      key={item.id}
                      className="flex flex-wrap items-center justify-between gap-3 border-b border-line/40 px-4 py-3 last:border-b-0"
                    >
                      <div className="min-w-0">
                        <p className="text-[13px] font-medium text-ink">
                          {category
                            ? labelFor(category)
                            : tOr(`cleaner.cat.${item.id}.label`, item.id)}
                        </p>
                        <p className="mt-0.5 text-[11px] text-muted">
                          {t("cleaner.resultSummary", {
                            size: formatBytes(item.freedBytes),
                            files: formatNumber(item.deletedFiles, lang),
                            skipped: formatNumber(item.skippedFiles, lang),
                          })}
                        </p>
                      </div>
                      {item.error ? (
                        <Badge tone="warn" icon={<TriangleAlert size={11} />}>
                          {item.error}
                        </Badge>
                      ) : (
                        <Badge tone="good" icon={<Check size={11} />}>
                          {formatBytes(item.freedBytes)}
                        </Badge>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {result.errors.length > 0 && (
              <div className="mt-4">
                <p className="label mb-2">{t("cleaner.resultErrors")}</p>
                <ul className="max-h-40 space-y-1.5 overflow-y-auto rounded-xl border border-warn/25 bg-warn/[0.06] p-3 text-[11px] leading-relaxed text-warn scroll-area">
                  {result.errors.map((message, index) => (
                    <li key={index} className="flex items-start gap-2">
                      <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-warn" />
                      <span className="break-anywhere">{message}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </Modal>

      {scanning && scan && (
        <div className="pointer-events-none fixed bottom-5 left-1/2 z-40 -translate-x-1/2 rounded-full border border-accent/30 bg-[color:var(--card-bg-strong)] px-4 py-2 text-xs text-muted shadow-pop backdrop-blur-xl animate-fade-in">
          <span className="flex items-center gap-2">
            <RefreshCw size={13} className="animate-spin text-accent" />
            {t("cleaner.scanning")}
          </span>
        </div>
      )}
    </div>
  );
}
