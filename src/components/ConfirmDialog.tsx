import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { TriangleAlert } from "lucide-react";
import { Button, Modal } from "./ui";

export interface ConfirmOptions {
  title: string;
  message?: string;
  details?: string[];
  confirmLabel: string;
  cancelLabel: string;
  tone?: "danger" | "default";
  icon?: ReactNode;
}

type ConfirmFn = (options: ConfirmOptions) => Promise<boolean>;

const ConfirmContext = createContext<ConfirmFn | null>(null);

interface ConfirmState {
  options: ConfirmOptions;
  resolve: (value: boolean) => void;
}

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<ConfirmState | null>(null);
  const stateRef = useRef<ConfirmState | null>(null);
  stateRef.current = state;

  const settle = useCallback((value: boolean) => {
    const current = stateRef.current;
    if (current) {
      stateRef.current = null;
      setState(null);
      current.resolve(value);
    }
  }, []);

  const confirm = useCallback<ConfirmFn>((options) => {
    return new Promise<boolean>((resolve) => {
      // Resolve a previous pending dialog as cancelled before opening a new one.
      if (stateRef.current) {
        stateRef.current.resolve(false);
      }
      const next = { options, resolve };
      stateRef.current = next;
      setState(next);
    });
  }, []);

  const value = useMemo(() => confirm, [confirm]);
  const options = state?.options;
  const danger = options?.tone === "danger";

  return (
    <ConfirmContext.Provider value={value}>
      {children}
      <Modal
        open={Boolean(options)}
        onClose={() => settle(false)}
        title={options?.title ?? ""}
        icon={
          options?.icon ??
          (danger ? (
            <TriangleAlert size={18} />
          ) : (
            <TriangleAlert size={18} className="text-accent" />
          ))
        }
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => settle(false)}>
              {options?.cancelLabel}
            </Button>
            <Button
              variant={danger ? "danger" : "primary"}
              onClick={() => settle(true)}
              autoFocus
            >
              {options?.confirmLabel}
            </Button>
          </>
        }
      >
        {options?.message && (
          <p className="text-sm leading-relaxed text-ink break-anywhere">{options.message}</p>
        )}
        {options?.details && options.details.length > 0 && (
          <ul className="mt-3 space-y-2">
            {options.details.map((detail, index) => (
              <li
                key={index}
                className="flex items-start gap-2 rounded-xl border border-line/60 bg-base/40 px-3 py-2.5 text-xs leading-relaxed text-muted"
              >
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
                <span className="break-anywhere">{detail}</span>
              </li>
            ))}
          </ul>
        )}
      </Modal>
    </ConfirmContext.Provider>
  );
}

export function useConfirm(): ConfirmFn {
  const context = useContext(ConfirmContext);
  if (!context) {
    throw new Error("useConfirm must be used within ConfirmProvider");
  }
  return context;
}
