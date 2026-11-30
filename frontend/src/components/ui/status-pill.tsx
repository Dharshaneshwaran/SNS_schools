export function StatusPill({
  label,
  tone = "neutral",
}: {
  label: string;
  tone?: "neutral" | "success" | "warning";
}) {
  const toneClass =
    tone === "success"
      ? "border border-slate-200 bg-[var(--fg-soft)] text-[var(--fg-ink)]"
      : tone === "warning"
        ? "bg-[var(--fg-ink)] text-white"
        : "border border-dashed border-slate-300 text-slate-600";

  return (
    <span
      className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${toneClass}`}
    >
      {label}
    </span>
  );
}
