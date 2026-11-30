"use client";

import { useEffect, useId, useRef, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { PanelButton } from "./side-panel";

const noopSubscribe = () => () => {};

/**
 * Small centred confirmation (delete / inactivate). Use SidePanel for forms and
 * detail views; use this only when the question is a plain yes / no.
 */
export function ConfirmDialog({
  open,
  title,
  children,
  confirmLabel,
  loadingLabel = "Working...",
  loading = false,
  destructive = false,
  error,
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  children: ReactNode;
  confirmLabel: string;
  loadingLabel?: string;
  loading?: boolean;
  destructive?: boolean;
  error?: string | null;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const mounted = useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  );
  const titleId = useId();
  const onCloseRef = useRef(onClose);
  const loadingRef = useRef(loading);
  useEffect(() => {
    onCloseRef.current = onClose;
    loadingRef.current = loading;
  });

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      // Handle Esc here first so a SidePanel underneath stays open.
      e.stopPropagation();
      if (!loadingRef.current) onCloseRef.current();
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [open]);

  if (!mounted) return null;

  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[210] flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => {
              if (!loading) onClose();
            }}
            className="absolute inset-0 bg-slate-900/25"
          />
          <motion.div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby={titleId}
            initial={{ scale: 0.97, opacity: 0, y: 8 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.97, opacity: 0, y: 8 }}
            transition={{ duration: 0.16 }}
            className="relative w-full max-w-[420px] overflow-hidden rounded-2xl bg-white shadow-2xl"
          >
            <div className="px-5 pt-5">
              <h3 id={titleId} className="text-[16px] font-bold text-[var(--fg-ink)]">
                {title}
              </h3>
              <div className="mt-2 text-[13px] leading-relaxed text-slate-600">{children}</div>
              {error ? (
                <p role="alert" className="mt-3 rounded-lg border border-rose-100 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-600">
                  {error}
                </p>
              ) : null}
            </div>
            <div className="mt-5 flex items-center justify-end gap-2 border-t border-[var(--fg-line)] px-5 py-3">
              <PanelButton onClick={onClose} disabled={loading}>
                Cancel
              </PanelButton>
              <PanelButton
                variant="primary"
                onClick={onConfirm}
                loading={loading}
                loadingLabel={loadingLabel}
                className={destructive ? "!bg-rose-600 hover:!bg-rose-700" : ""}
              >
                {confirmLabel}
              </PanelButton>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
