import {
  useEffect,
  type ButtonHTMLAttributes,
  type HTMLAttributes,
  type ReactNode,
} from "react";
import { LoaderCircle, X } from "lucide-react";
import { clamp } from "../lib/format";
import { useI18n } from "../lib/i18n";

export function cn(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

/* ------------------------------- Button ------------------------------- */

type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "subtle";
type ButtonSize = "sm" | "md" | "lg";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  icon?: ReactNode;
}

const buttonVariants: Record<ButtonVariant, string> = {
  primary:
    "border border-transparent bg-gradient-to-br from-accent to-accent2 text-white shadow-[0_12px_30px_-14px_rgb(var(--c-accent)/0.9)] hover:brightness-110 active:brightness-95",
  secondary:
    "border border-line/80 bg-elevated/70 text-ink hover:border-accent/40 hover:bg-elevated",
  ghost: "border border-transparent text-muted hover:bg-elevated/70 hover:text-ink",
  danger:
    "border border-transparent bg-bad text-white shadow-[0_12px_30px_-14px_rgb(var(--c-bad)/0.8)] hover:brightness-110 active:brightness-95",
  subtle: "border border-accent/25 bg-accent/10 text-accent hover:bg-accent/15",
};

const buttonSizes: Record<ButtonSize, string> = {
  sm: "h-8 gap-1.5 rounded-lg px-3 text-xs",
  md: "h-10 gap-2 rounded-xl px-4 text-sm",
  lg: "h-11 gap-2 rounded-xl px-5 text-sm",
};

export function Button({
  variant = "secondary",
  size = "md",
  loading = false,
  icon,
  className,
  children,
  disabled,
  type = "button",
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={cn(
        "inline-flex select-none items-center justify-center font-medium transition-all duration-200 disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:brightness-100",
        buttonVariants[variant],
        buttonSizes[size],
        className,
      )}
      {...rest}
    >
      {loading ? (
        <LoaderCircle size={size === "sm" ? 14 : 16} className="animate-spin" />
      ) : (
        icon
      )}
      {children}
    </button>
  );
}

/* ------------------------------ IconButton ---------------------------- */

export interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  label: string;
  tone?: "default" | "danger" | "accent";
  size?: "sm" | "md";
}

export function IconButton({
  label,
  tone = "default",
  size = "md",
  className,
  children,
  type = "button",
  ...rest
}: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={cn(
        "inline-flex items-center justify-center rounded-lg border border-transparent text-muted transition-all duration-200 disabled:cursor-not-allowed disabled:opacity-40",
        size === "sm" ? "h-8 w-8" : "h-9 w-9",
        tone === "default" && "hover:bg-elevated hover:text-ink",
        tone === "accent" && "hover:bg-accent/15 hover:text-accent",
        tone === "danger" && "hover:bg-bad/15 hover:text-bad",
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}

/* -------------------------------- Badge ------------------------------- */

export type BadgeTone = "neutral" | "accent" | "good" | "warn" | "bad" | "violet";

const badgeTones: Record<BadgeTone, string> = {
  neutral: "border-line/80 bg-elevated/70 text-muted",
  accent: "border-accent/30 bg-accent/10 text-accent",
  violet: "border-accent2/30 bg-accent2/10 text-accent2",
  good: "border-good/30 bg-good/10 text-good",
  warn: "border-warn/30 bg-warn/10 text-warn",
  bad: "border-bad/30 bg-bad/10 text-bad",
};

export function Badge({
  tone = "neutral",
  icon,
  children,
  className,
}: {
  tone?: BadgeTone;
  icon?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-medium leading-5",
        badgeTones[tone],
        className,
      )}
    >
      {icon}
      {children}
    </span>
  );
}

/* ------------------------------ ProgressBar --------------------------- */

export function ProgressBar({
  value,
  tone = "auto",
  size = "md",
  className,
}: {
  value: number;
  tone?: "accent" | "good" | "warn" | "bad" | "auto";
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  const safe = clamp(value);
  const resolved =
    tone === "auto" ? (safe >= 90 ? "bad" : safe >= 75 ? "warn" : "accent") : tone;
  const fills: Record<"accent" | "good" | "warn" | "bad", string> = {
    accent: "linear-gradient(90deg, rgb(var(--c-accent)), rgb(var(--c-accent2)))",
    good: "linear-gradient(90deg, rgb(var(--c-good)), rgb(var(--c-good) / 0.75))",
    warn: "linear-gradient(90deg, rgb(var(--c-warn)), rgb(var(--c-warn) / 0.7))",
    bad: "linear-gradient(90deg, rgb(var(--c-bad)), rgb(var(--c-bad) / 0.7))",
  };
  return (
    <div
      className={cn(
        "w-full overflow-hidden rounded-full bg-elevated/90",
        size === "sm" ? "h-1.5" : size === "lg" ? "h-3" : "h-2",
        className,
      )}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(safe)}
    >
      <div
        className="h-full rounded-full transition-[width] duration-700 ease-out"
        style={{ width: `${safe}%`, background: fills[resolved] }}
      />
    </div>
  );
}

/* ------------------------------- Spinner ------------------------------ */

export function Spinner({ size = 18, className }: { size?: number; className?: string }) {
  return <LoaderCircle size={size} className={cn("animate-spin text-accent", className)} />;
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("skeleton h-4 w-full", className)} />;
}

/* -------------------------------- Switch ------------------------------ */

export function Switch({
  checked,
  onChange,
  disabled = false,
  label,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  label?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-all duration-300 disabled:cursor-not-allowed disabled:opacity-40",
        checked
          ? "border-transparent bg-gradient-to-r from-accent to-accent2 shadow-[0_6px_18px_-8px_rgb(var(--c-accent)/0.9)]"
          : "border-line/80 bg-elevated",
      )}
    >
      <span
        className={cn(
          "inline-block h-[18px] w-[18px] rounded-full bg-white shadow-sm transition-transform duration-300",
          checked ? "translate-x-[22px]" : "translate-x-[3px]",
        )}
      />
    </button>
  );
}

/* ------------------------------ Segmented ----------------------------- */

export interface SegmentOption<T extends string | number> {
  value: T;
  label: ReactNode;
  icon?: ReactNode;
}

export function Segmented<T extends string | number>({
  options,
  value,
  onChange,
  className,
  size = "md",
}: {
  options: Array<SegmentOption<T>>;
  value: T;
  onChange: (value: T) => void;
  className?: string;
  size?: "sm" | "md";
}) {
  return (
    <div
      className={cn(
        "inline-flex flex-wrap items-center gap-1 rounded-xl border border-line/70 bg-base/50 p-1",
        className,
      )}
    >
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={String(option.value)}
            type="button"
            onClick={() => onChange(option.value)}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-lg border font-medium transition-all duration-200",
              size === "sm" ? "px-2.5 py-1 text-xs" : "px-3.5 py-1.5 text-sm",
              active
                ? "border-accent/35 bg-accent/15 text-ink shadow-[inset_0_1px_0_rgb(255_255_255/0.06)]"
                : "border-transparent text-muted hover:bg-elevated/70 hover:text-ink",
            )}
          >
            {option.icon}
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

/* ------------------------------ PageHeader ---------------------------- */

export function PageHeader({
  icon,
  title,
  subtitle,
  actions,
  meta,
}: {
  icon?: ReactNode;
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  meta?: ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
      <div className="flex min-w-0 items-start gap-4">
        {icon && (
          <div className="relative mt-0.5 flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-accent/25 bg-gradient-to-br from-accent/20 via-accent/5 to-accent2/15 text-accent shadow-[0_14px_36px_-18px_rgb(var(--c-accent)/0.9)]">
            {icon}
          </div>
        )}
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-[26px] font-semibold leading-tight tracking-tight text-ink">
              {title}
            </h1>
            {meta}
          </div>
          {subtitle && (
            <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-muted">{subtitle}</p>
          )}
        </div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

/* ------------------------------ EmptyState ---------------------------- */

export function EmptyState({
  icon,
  title,
  text,
  action,
  className,
}: {
  icon?: ReactNode;
  title: string;
  text?: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center gap-3 px-6 py-12 text-center",
        className,
      )}
    >
      {icon && (
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-line/70 bg-elevated/60 text-faint">
          {icon}
        </div>
      )}
      <div>
        <p className="text-sm font-semibold text-ink">{title}</p>
        {text && <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-muted">{text}</p>}
      </div>
      {action}
    </div>
  );
}

/* ------------------------------- InfoRow ------------------------------ */

export function InfoRow({
  label,
  value,
  mono = false,
  className,
}: {
  label: string;
  value: ReactNode;
  mono?: boolean;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex items-start justify-between gap-4 border-b border-line/40 py-2.5 last:border-b-0",
        className,
      )}
    >
      <span className="shrink-0 text-xs text-muted">{label}</span>
      <span
        className={cn(
          "min-w-0 text-right text-[13px] font-medium text-ink break-anywhere",
          mono && "font-mono text-xs",
        )}
      >
        {value}
      </span>
    </div>
  );
}

/* --------------------------------- Modal ------------------------------ */

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  icon,
  children,
  footer,
  size = "md",
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  icon?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  size?: "sm" | "md" | "lg";
}) {
  const { t } = useI18n();

  useEffect(() => {
    if (!open) return;
    const handler = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [open, onClose]);

  if (!open) return null;

  const widths = { sm: "max-w-md", md: "max-w-2xl", lg: "max-w-4xl" };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-5 animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className="absolute inset-0 bg-black/60 backdrop-blur-[3px]"
        onClick={onClose}
      />
      <div
        className={cn(
          "card-strong relative flex max-h-[86vh] w-full flex-col overflow-hidden animate-scale-in",
          widths[size],
        )}
        style={{ boxShadow: "var(--shadow-pop)" }}
      >
        <div className="flex items-start gap-3 border-b border-line/60 px-5 py-4">
          {icon && (
            <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-accent/25 bg-accent/10 text-accent">
              {icon}
            </div>
          )}
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-semibold text-ink break-anywhere">{title}</h2>
            {subtitle && <p className="mt-0.5 text-xs text-muted">{subtitle}</p>}
          </div>
          <IconButton label={t("common.close")} onClick={onClose} size="sm">
            <X size={16} />
          </IconButton>
        </div>
        <div className="scroll-area min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer && (
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line/60 bg-base/30 px-5 py-3.5">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

/* ------------------------------ SectionCard --------------------------- */

export function SectionCard({
  title,
  subtitle,
  icon,
  actions,
  children,
  className,
  bodyClassName,
  ...rest
}: HTMLAttributes<HTMLDivElement> & {
  title?: ReactNode;
  subtitle?: ReactNode;
  icon?: ReactNode;
  actions?: ReactNode;
  bodyClassName?: string;
}) {
  return (
    <section className={cn("card overflow-hidden", className)} {...rest}>
      {(title || actions) && (
        <header className="flex flex-wrap items-center justify-between gap-3 px-5 pb-2 pt-5">
          <div className="flex min-w-0 items-center gap-3">
            {icon && <div className="icon-tile">{icon}</div>}
            <div className="min-w-0">
              {title && <h2 className="text-[15px] font-semibold text-ink">{title}</h2>}
              {subtitle && <p className="mt-0.5 text-xs text-muted">{subtitle}</p>}
            </div>
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className={cn("p-5", bodyClassName)}>{children}</div>
    </section>
  );
}
