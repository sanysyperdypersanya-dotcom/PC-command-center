import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Cpu, TriangleAlert } from "lucide-react";
import { api, isTauri, toAppError } from "./lib/api";
import {
  AppContext,
  DEFAULT_SETTINGS,
  useApp,
  type AppContextValue,
} from "./lib/app-context";
import { I18nProvider, useI18n } from "./lib/i18n";
import type { TranslationKey } from "./lib/i18n";
import { applyTheme } from "./lib/themes";
import type { HistoryPoint, PageId, Settings, Snapshot } from "./types";
import { ToastProvider, useToast } from "./components/Toast";
import { ConfirmProvider } from "./components/ConfirmDialog";
import { TitleBar } from "./components/TitleBar";
import { Sidebar } from "./components/Sidebar";
import Dashboard from "./pages/Dashboard";
import Hardware from "./pages/Hardware";
import Processes from "./pages/Processes";
import Startup from "./pages/Startup";
import Storage from "./pages/Storage";
import Cleaner from "./pages/Cleaner";
import Tools from "./pages/Tools";
import SettingsPage from "./pages/Settings";

function BrowserFallback() {
  const { t } = useI18n();
  return (
    <div className="app-backdrop flex h-screen w-screen items-center justify-center p-8">
      <div className="card-strong w-full max-w-lg p-8 text-center animate-scale-in">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-accent to-accent2 text-white shadow-glow">
          <Cpu size={30} />
        </div>
        <h1 className="mt-5 text-xl font-semibold text-ink">{t("app.browserTitle")}</h1>
        <p className="mt-2 text-sm leading-relaxed text-muted">{t("app.browserText")}</p>
      </div>
    </div>
  );
}

function Splash() {
  const { t } = useI18n();
  return (
    <div className="app-backdrop flex h-screen w-screen items-center justify-center">
      <div className="card-strong flex w-[360px] max-w-[calc(100vw-2rem)] flex-col items-center gap-4 px-8 py-10 text-center animate-scale-in">
        <div className="relative flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-accent to-accent2 text-white shadow-glow">
          <Cpu size={30} />
        </div>
        <div>
          <p className="text-lg font-semibold text-ink">{t("app.loadingTitle")}</p>
          <p className="mt-1 text-xs text-muted">{t("app.loadingSubtitle")}</p>
        </div>
        <div className="h-1 w-40 overflow-hidden rounded-full bg-elevated">
          <div className="h-full w-1/2 animate-pulse-soft rounded-full bg-gradient-to-r from-accent to-accent2" />
        </div>
      </div>
    </div>
  );
}

function AppShell({
  page,
  onNavigate,
}: {
  page: PageId;
  onNavigate: (page: PageId) => void;
}) {
  const { snapshot, snapshotError } = useApp();
  const { t } = useI18n();
  const mainRef = useRef<HTMLElement | null>(null);

  const pageTitle = t(`nav.${page}` as TranslationKey);

  useEffect(() => {
    mainRef.current?.scrollTo({ top: 0 });
  }, [page]);

  useEffect(() => {
    document.title = `PC Command Center — ${pageTitle}`;
  }, [pageTitle]);

  const renderPage = () => {
    switch (page) {
      case "dashboard":
        return <Dashboard />;
      case "hardware":
        return <Hardware />;
      case "processes":
        return <Processes />;
      case "startup":
        return <Startup />;
      case "storage":
        return <Storage />;
      case "cleaner":
        return <Cleaner />;
      case "tools":
        return <Tools />;
      case "settings":
        return <SettingsPage />;
    }
  };

  return (
    <div className="app-backdrop flex h-screen w-screen flex-col overflow-hidden text-ink">
      <TitleBar pageTitle={pageTitle} />
      <div className="flex min-h-0 flex-1">
        <Sidebar currentPage={page} onNavigate={onNavigate} />
        <main ref={mainRef} className="scroll-area relative min-w-0 flex-1 overflow-y-auto">
          {snapshotError && (
            <div className="mx-5 mt-4 flex items-start gap-2.5 rounded-xl border border-warn/30 bg-warn/10 px-4 py-2.5 text-xs leading-relaxed text-warn xl:mx-7">
              <TriangleAlert size={14} className="mt-0.5 shrink-0" />
              <span className="break-anywhere">
                {t("app.snapshotError")}{" "}
                <span className="font-mono opacity-80">{snapshotError}</span>
              </span>
            </div>
          )}
          <div
            key={page}
            className="mx-auto w-full max-w-[1560px] px-5 py-6 animate-fade-in xl:px-7"
          >
            {renderPage()}
          </div>
          {!snapshot && !snapshotError && (
            <div className="pointer-events-none fixed bottom-4 right-5 z-30 flex items-center gap-2 rounded-full border border-line/60 bg-[color:var(--card-bg-strong)] px-3 py-1.5 text-[11px] text-muted shadow-card backdrop-blur-xl animate-fade-in">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-accent" />
              {t("app.loadingSubtitle")}
            </div>
          )}
        </main>
      </div>
    </div>
  );
}

function AppRoot() {
  const toast = useToast();
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const [page, setPage] = useState<PageId>("dashboard");
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [history, setHistory] = useState<HistoryPoint[]>([]);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<number | null>(null);
  const [snapshotError, setSnapshotError] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);

  // Load persisted settings once on startup.
  useEffect(() => {
    let cancelled = false;
    api
      .getSettings()
      .then((loaded) => {
        if (!cancelled) setSettings(loaded);
      })
      .catch(() => {
        // Fall back to defaults if the settings store is unreachable.
      })
      .finally(() => {
        if (!cancelled) setSettingsLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    applyTheme(settings.theme);
  }, [settings.theme]);

  useEffect(() => {
    document.documentElement.lang = settings.language === "en" ? "en" : "uk";
  }, [settings.language]);

  // Poll the backend snapshot + history on a chained timeout.
  useEffect(() => {
    if (!settingsLoaded) return;
    let cancelled = false;
    let timer: number | undefined;

    const poll = async () => {
      try {
        const [snap, hist] = await Promise.all([api.getSnapshot(), api.getHistory()]);
        if (cancelled) return;
        setSnapshot(snap);
        setHistory(hist);
        setLastUpdatedAt(Date.now());
        setSnapshotError(null);
      } catch (err) {
        if (cancelled) return;
        setSnapshotError(toAppError(err).message);
      } finally {
        if (!cancelled) {
          timer = window.setTimeout(poll, Math.max(250, settings.refreshMs));
        }
      }
    };

    void poll();
    return () => {
      cancelled = true;
      if (timer) window.clearTimeout(timer);
    };
  }, [settingsLoaded, settings.refreshMs, refreshTick]);

  const refreshNow = useCallback(() => {
    setRefreshTick((tick) => tick + 1);
  }, []);

  const navigate = useCallback((next: PageId) => {
    setPage(next);
  }, []);

  const updateSettings = useCallback(
    async (patch: Partial<Settings>): Promise<boolean> => {
      const next: Settings = {
        ...settings,
        ...patch,
      };
      if (patch.trayEnabled === false && patch.minimizeToTray === undefined) {
        next.minimizeToTray = false;
      }
      const english = settings.language === "en";
      try {
        const saved = await api.updateSettings(next);
        setSettings(saved);
        if (
          patch.startWithWindows !== undefined ||
          patch.trayEnabled !== undefined ||
          patch.minimizeToTray !== undefined
        ) {
          toast.success(english ? "Settings saved" : "Налаштування збережено");
        }
        return true;
      } catch (err) {
        toast.error(
          `${english ? "Failed to save settings" : "Не вдалося зберегти налаштування"}: ${
            toAppError(err).message
          }`,
        );
        return false;
      }
    },
    [settings, toast],
  );

  const value = useMemo<AppContextValue>(
    () => ({
      settings,
      snapshot,
      history,
      lastUpdatedAt,
      snapshotError,
      refreshNow,
      updateSettings,
      navigate,
    }),
    [
      settings,
      snapshot,
      history,
      lastUpdatedAt,
      snapshotError,
      refreshNow,
      updateSettings,
      navigate,
    ],
  );

  return (
    <I18nProvider language={settings.language}>
      <AppContext.Provider value={value}>
        {!settingsLoaded ? (
          <Splash />
        ) : (
          <ConfirmProvider>
            <AppShell page={page} onNavigate={navigate} />
          </ConfirmProvider>
        )}
      </AppContext.Provider>
    </I18nProvider>
  );
}

export default function App() {
  if (!isTauri()) {
    return (
      <I18nProvider language="uk">
        <BrowserFallback />
      </I18nProvider>
    );
  }
  return (
    <ToastProvider>
      <AppRoot />
    </ToastProvider>
  );
}
