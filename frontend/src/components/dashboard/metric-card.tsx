export function MetricCard({
  label,
  value,
}: {
  label: string;
  value: string;
}) {
  return (
    <article className="rounded-2xl border border-[var(--fg-line)] bg-white p-4">
      <p className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-slate-500">
        <span className="h-1.5 w-1.5 rounded-full bg-[var(--fg-orange)]" />
        {label}
      </p>
      <p className="mt-2 text-[26px] leading-8 font-bold tracking-tight text-[var(--fg-ink)]">
        {value}
      </p>
    </article>
  );
}
