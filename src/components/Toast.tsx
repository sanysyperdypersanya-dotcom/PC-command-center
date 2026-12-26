import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { CircleCheck, CircleX, Info, TriangleAlert, X } from "lucide-react";
import type { ToastKind } from "../types";

interface ToastItem {
  id: number;
  kind: ToastKind;
  message: string;
}

interface ToastApi {
  success: (message: string) => void;
  error: (message: string) => void;
  info: (message: string) => void;
  warning: (message: string) => void;
}

const ToastContext = createContext<ToastApi | null>(null);

const toastStyles: Record<ToastKind, { icon: ReactNode; ring: string }> = {
  success: {
    icon: <CircleCheck size={18} className="text-good" />,
    ring: "border-good/30",
  },
  error: {
    icon: <CircleX size={18} className="text-bad" />,
    ring: "border-bad/35",
  },
  info: {
    icon: <Info size={18} className="text-accent" />,
    ring: "border-accent/30",
  },
  warning: {
    icon: <TriangleAlert size={18} className="text-warn" />,
    ring: "border-warn/35",
  },
};

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const counter = useRef(0);
  const timers = useRef(new Map<number, number>());

  const dismiss = useCallback((id: number) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
    const timer = timers.current.get(id);
    if (timer) {
      window.clearTimeout(timer);
      timers.current.delete(id);
    }
  }, []);

  const push = useCallback(
    (kind: ToastKind, message: string) => {
      counter.current += 1;
      const id = counter.current;
      setToasts((current) => [...current.slice(-3), { id, kind, message }]);
      const timer = window.setTimeout(() => dismiss(id), kind === "error" ? 6500 : 4500);
      timers.current.set(id, timer);
    },
    [dismiss],
  );

  const api = useMemo<ToastApi>(
    () => ({
      success: (message) => push("success", message),
      error: (message) => push("error", message),
      info: (message) => push("info", message),
      warning: (message) => push("warning", message),
    }),
    [push],
  );

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className="pointer-events-none fixed right-4 top-14 z-[70] flex w-[370px] max-w-[calc(100vw-2rem)] flex-col gap-2">
        {toasts.map((toast) => {
          const style = toastStyles[toast.kind];
          return (
            <div
              key={toast.id}
              role="status"
              className={`card-strong pointer-events-auto flex items-start gap-3 border px-4 py-3 animate-slide-in-right ${style.ring}`}
              style={{ boxShadow: "var(--shadow-pop)" }}
            >
              <span className="mt-0.5 shrink-0">{style.icon}</span>
              <p className="min-w-0 flex-1 text-[13px] leading-relaxed text-ink break-anywhere">
                {toast.message}
              </p>
              <button
                type="button"
                aria-label="Dismiss"
                onClick={() => dismiss(toast.id)}
                className="-mr-1 mt-0.5 shrink-0 rounded-md p-1 text-faint transition hover:bg-elevated hover:text-ink"
              >
                <X size={14} />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastApi {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error("useToast must be used within ToastProvider");
  }
  return context;
}
