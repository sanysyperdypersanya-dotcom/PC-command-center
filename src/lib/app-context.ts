import { createContext, useContext } from "react";
import type { HistoryPoint, PageId, Settings, Snapshot } from "../types";

export interface AppContextValue {
  settings: Settings;
  snapshot: Snapshot | null;
  history: HistoryPoint[];
  lastUpdatedAt: number | null;
  snapshotError: string | null;
  refreshNow: () => void;
  updateSettings: (patch: Partial<Settings>) => Promise<boolean>;
  navigate: (page: PageId) => void;
}

export const DEFAULT_SETTINGS: Settings = {
  theme: "midnight",
  language: "uk",
  refreshMs: 1000,
  startWithWindows: false,
  minimizeToTray: false,
  trayEnabled: true,
};

export const AppContext = createContext<AppContextValue | null>(null);

export function useApp(): AppContextValue {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error("useApp must be used within AppContext.Provider");
  }
  return context;
}
