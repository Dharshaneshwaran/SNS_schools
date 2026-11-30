"use client";

import { useEffect, useId, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowsIn, ArrowsOut, CaretDown, CaretRight, Info, X } from "@phosphor-icons/react";

/**
 * Shared slide-over panel used for every "create / edit / view" popup.
 *
 * - Slides in from the right. The page behind stays fully visible (no dim, no
 *   blur); an invisible layer catches outside clicks to close the panel.
 * - Rendered through a portal so no page container can clip or offset it.
 * - Closes on Esc and on backdrop click; locks page scroll while open.
 * - Optional tabs, an expand toggle, an error banner and a sticky footer.
 */

export type SidePanelTab = {
  id: string;
  label: string;
  required?: boolean;
  icon?: ReactNode;
  /** Shown as a small dot when this tab holds a validation error. */
  hasError?: boolean;
};

type SidePanelProps = {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  /** Small leading icon/avatar shown to the left of the title. */
  icon?: ReactNode;
  tabs?: SidePanelTab[];
  activeTab?: string;
  onTabChange?: (id: string) => void;
  children: ReactNode;
  /** Sticky footer content. Use PanelButton for consistent styling. */
  footer?: ReactNode;
  /** Error banner shown above the footer. */
  error?: string | null;
  /** "md" ≈ 480px, "lg" ≈ 640px (default), "xl" ≈ 820px. */
  size?: "md" | "lg" | "xl";
  /** Block backdrop click / Esc while a request is in flight. */
  busy?: boolean;
};

const noopSubscribe = () => () => {};

const WIDTHS = { md: "max-w-[480px]", lg: "max-w-[640px]", xl: "max-w-[820px]" } as const;

export function SidePanel({
  open,
  onClose,
  title,
  subtitle,
  icon,
  tabs,
  activeTab,
  onTabChange,
  children,
  footer,
  error,
  size = "lg",
  busy = false,
}: SidePanelProps) {
  // false on the server and during hydration, true once on the client.
  const mounted = useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  );
  const [expanded, setExpanded] = useState(false);
  // Start every opening in the normal width (reset during render, not in an effect).
  const [wasOpen, setWasOpen] = useState(open);
  if (wasOpen !== open) {
    setWasOpen(open);
    if (open) setExpanded(false);
  }
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  const busyRef = useRef(busy);
  // Keep the latest callbacks reachable from the key listener without re-subscribing.
  useEffect(() => {
    onCloseRef.current = onClose;
    busyRef.current = busy;
  });

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busyRef.current) onCloseRef.current();
    };
    document.addEventListener("keydown", onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    // Move focus into the panel so keyboard users land inside it.
    const t = window.setTimeout(() => {
      const first = panelRef.current?.querySelector<HTMLElement>(
        "input:not([disabled]), textarea:not([disabled]), select:not([disabled])",
      );
      first?.focus();
    }, 260);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
      window.clearTimeout(t);
    };
  }, [open]);

  if (!mounted) return null;

  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[200] flex justify-end">
          <motion.div
            key="backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={() => {
              if (!busy) onClose();
            }}
            className="absolute inset-0"
          />
          <motion.div
            key="panel"
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            initial={{ x: 48, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: 48, opacity: 0 }}
            transition={{ type: "tween", duration: 0.22, ease: "easeOut" }}
            className={`relative flex h-full w-full flex-col border-l border-[var(--fg-line)] bg-white shadow-[-12px_0_32px_rgba(15,23,42,0.08)] transition-[max-width] duration-200 ${
              expanded ? "max-w-full" : WIDTHS[size]
            }`}
          >
            <header className="shrink-0 px-6 pt-5">
              <div className="flex items-start justify-between gap-4">
                <div className="flex min-w-0 items-start gap-3">
                  {icon ? (
                    <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-600">
                      {icon}
                    </div>
                  ) : null}
                  <div className="min-w-0">
                    <h2 id={titleId} className="truncate text-[17px] font-bold leading-6 text-[var(--fg-ink)]">
                      {title}
                    </h2>
                    {subtitle ? <p className="mt-0.5 text-[12.5px] text-slate-600">{subtitle}</p> : null}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1 text-slate-600">
                  <button
                    type="button"
                    onClick={() => setExpanded((v) => !v)}
                    className="hidden rounded-md p-1.5 transition-colors hover:bg-slate-100 hover:text-slate-900 sm:block"
                    aria-label={expanded ? "Collapse panel" : "Expand panel"}
                    title={expanded ? "Collapse" : "Expand"}
                  >
                    {expanded ? <ArrowsIn size={16} /> : <ArrowsOut size={16} />}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (!busy) onClose();
                    }}
                    className="rounded-md p-1.5 transition-colors hover:bg-slate-100 hover:text-slate-900"
                    aria-label="Close panel"
                    title="Close"
                  >
                    <X size={16} />
                  </button>
                </div>
              </div>

              {tabs && tabs.length > 0 ? (
                <div
                  role="tablist"
                  className="hide-scrollbar mt-4 flex gap-5 overflow-x-auto border-b border-[var(--fg-line)]"
                >
                  {tabs.map((tab) => {
                    const active = tab.id === activeTab;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => onTabChange?.(tab.id)}
                        className={`-mb-px flex shrink-0 items-center gap-1.5 border-b-2 pb-2.5 text-[13px] font-semibold transition-colors ${
                          active
                            ? "border-[var(--fg-ink)] text-[var(--fg-ink)]"
                            : "border-transparent text-slate-500 hover:text-slate-700"
                        }`}
                      >
                        {tab.icon}
                        {tab.label}
                        {tab.required ? <span className="text-rose-500">*</span> : null}
                        {tab.hasError ? <span className="h-1.5 w-1.5 rounded-full bg-rose-500" /> : null}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="mt-4 border-b border-[var(--fg-line)]" />
              )}
            </header>

            <div className="flex-1 overflow-y-auto px-6 py-5">{children}</div>

            {(footer || error) && (
              <footer className="shrink-0 border-t border-[var(--fg-line)] bg-white px-6 py-3">
                {error ? (
                  <p
                    role="alert"
                    className="mb-3 rounded-lg border border-rose-100 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-600"
                  >
                    {error}
                  </p>
                ) : null}
                {footer ? <div className="flex items-center justify-end gap-2">{footer}</div> : null}
              </footer>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

/* ── Building blocks ─────────────────────────────────────────── */

export const panelInputCls =
  "h-9 w-full rounded-md border border-slate-300 bg-white px-3 text-[13px] text-[var(--fg-ink)] placeholder:text-slate-500 outline-none transition-colors focus:border-[var(--fg-ink)] disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-500";

export const panelTextareaCls = `${panelInputCls} h-auto min-h-[84px] resize-none py-2`;

export function PanelField({
  label,
  required,
  hint,
  children,
  className = "",
}: {
  label: string;
  required?: boolean;
  hint?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={className}>
      <label className="mb-1 block text-[12px] font-medium text-slate-600">
        {label}
        {required ? <span className="ml-0.5 text-rose-500">*</span> : null}
        {hint ? <span className="ml-1 font-normal text-slate-500">{hint}</span> : null}
      </label>
      {children}
    </div>
  );
}

/** Two-column grid that collapses to one column on narrow panels. */
export function PanelGrid({ children }: { children: ReactNode }) {
  return <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">{children}</div>;
}

/**
 * A titled block inside a panel. With `collapsible`, it renders as a row with
 * a caret (like the "Personal details" rows) and expands in place.
 */
export function PanelSection({
  title,
  icon,
  required,
  info,
  collapsible = false,
  defaultOpen = true,
  children,
}: {
  title: string;
  icon?: ReactNode;
  required?: boolean;
  info?: string;
  collapsible?: boolean;
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const isOpen = collapsible ? open : true;

  const heading = (
    <div className="flex items-center gap-2.5">
      {icon ? (
        <span className="flex h-7 w-7 items-center justify-center rounded-md bg-slate-100 text-slate-600">
          {icon}
        </span>
      ) : null}
      <span className="text-[13.5px] font-bold text-[var(--fg-ink)]">
        {title}
        {required ? <span className="ml-0.5 text-rose-500">*</span> : null}
      </span>
      {info ? (
        <span title={info} className="text-slate-500">
          <Info size={13} />
        </span>
      ) : null}
    </div>
  );

  return (
    <section className="border-b border-[var(--fg-line)] py-4 first:pt-0 last:border-b-0">
      {collapsible ? (
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={isOpen}
          className="flex w-full items-center justify-between text-left"
        >
          {heading}
          {isOpen ? <CaretDown size={14} className="text-slate-500" /> : <CaretRight size={14} className="text-slate-500" />}
        </button>
      ) : (
        heading
      )}
      {isOpen ? <div className={collapsible ? "mt-4 space-y-4" : "mt-3 space-y-4"}>{children}</div> : null}
    </section>
  );
}

type PanelButtonProps = {
  variant?: "primary" | "secondary" | "danger" | "ghost";
  loading?: boolean;
  loadingLabel?: string;
} & React.ButtonHTMLAttributes<HTMLButtonElement>;

export function PanelButton({
  variant = "secondary",
  loading = false,
  loadingLabel,
  disabled,
  className = "",
  children,
  type = "button",
  ...props
}: PanelButtonProps) {
  const styles = {
    primary: "bg-[var(--fg-ink)] text-white hover:bg-slate-800",
    secondary: "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50",
    danger: "border border-rose-200 bg-white text-rose-600 hover:bg-rose-50",
    ghost: "text-slate-600 hover:text-slate-900",
  }[variant];

  return (
    <button
      {...props}
      type={type}
      disabled={disabled || loading}
      className={`h-9 rounded-lg px-4 text-[13px] font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${styles} ${className}`}
    >
      {loading ? (loadingLabel ?? "Please wait...") : children}
    </button>
  );
}
