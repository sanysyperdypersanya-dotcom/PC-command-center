import { useEffect, useState } from "react";
import { Copy, Cpu, Minus, Square, X } from "lucide-react";
import { windowApi } from "../lib/api";
import { useI18n } from "../lib/i18n";

export function TitleBar({ pageTitle }: { pageTitle: string }) {
  const { t } = useI18n();
  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | undefined;

    windowApi
      .isMaximized()
      .then((value) => {
        if (!disposed) setMaximized(value);
      })
      .catch(() => undefined);

    windowApi
      .onResized(() => {
        windowApi
          .isMaximized()
          .then((value) => {
            if (!disposed) setMaximized(value);
          })
          .catch(() => undefined);
      })
      .then((fn) => {
        if (disposed) {
          fn();
        } else {
          unlisten = fn;
        }
      })
      .catch(() => undefined);

    return () => {
      disposed = true;
      unlisten?.();
    };
  }, []);

  const toggleMaximize = () => {
    windowApi.toggleMaximize().catch(() => undefined);
  };

  return (
    <header className="titlebar relative z-40 flex h-10 shrink-0 select-none items-stretch border-b border-line/50">
      <div
        data-tauri-drag-region
        onDoubleClick={toggleMaximize}
        className="flex min-w-0 flex-1 items-center gap-2.5 px-3.5"
      >
        <div
          data-tauri-drag-region
          className="flex h-5 w-5 items-center justify-center rounded-md bg-gradient-to-br from-accent to-accent2 text-white shadow-[0_4px_12px_-4px_rgb(var(--c-accent))]"
        >
          <Cpu size={12} strokeWidth={2.4} />
        </div>
        <span
          data-tauri-drag-region
          className="whitespace-nowrap text-xs font-semibold tracking-tight text-ink"
        >
          PC Command Center
        </span>
        <span data-tauri-drag-region className="h-3.5 w-px bg-line/80" />
        <span data-tauri-drag-region className="truncate text-xs text-muted">
          {pageTitle}
        </span>
      </div>

      <div className="flex items-stretch">
        <button
          type="button"
          aria-label={t("titlebar.minimize")}
          title={t("titlebar.minimize")}
          onClick={() => windowApi.minimize().catch(() => undefined)}
          className="flex w-[46px] items-center justify-center text-muted transition-colors hover:bg-elevated/80 hover:text-ink"
        >
          <Minus size={15} />
        </button>
        <button
          type="button"
          aria-label={maximized ? t("titlebar.restore") : t("titlebar.maximize")}
          title={maximized ? t("titlebar.restore") : t("titlebar.maximize")}
          onClick={toggleMaximize}
          className="flex w-[46px] items-center justify-center text-muted transition-colors hover:bg-elevated/80 hover:text-ink"
        >
          {maximized ? <Copy size={13} /> : <Square size={12} />}
        </button>
        <button
          type="button"
          aria-label={t("titlebar.close")}
          title={t("titlebar.close")}
          onClick={() => windowApi.close().catch(() => undefined)}
          className="flex w-[46px] items-center justify-center text-muted transition-colors hover:bg-[#e81123] hover:text-white"
        >
          <X size={16} />
        </button>
      </div>
    </header>
  );
}
