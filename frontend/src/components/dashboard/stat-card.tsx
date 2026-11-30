import { StatusPill } from "../ui/status-pill";

export function StatCard({
  label,
  value,
  hint,
  trend,
}: {
  label: string;
  value: string;
  hint: string;
  trend: string;
}) {
  return (
    <article className="rounded-xl border border-[var(--fg-line)] bg-white p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-slate-600">
            <span className="h-1.5 w-1.5 rounded-full bg-[var(--fg-orange)]" />
            {label}
          </p>
          <p className="mt-2 text-[26px] leading-8 font-bold tracking-tight text-[var(--fg-ink)]">
            {value}
          </p>
        </div>
        <StatusPill label={trend} tone="success" />
      </div>
      <p className="mt-3 text-[12.5px] leading-5 text-slate-600">{hint}</p>
      <div className="mt-3 flex gap-1">
        <span className="h-[3px] flex-1 rounded-full bg-[var(--fg-orange)]" />
        <span className="h-[3px] flex-1 rounded-full bg-[var(--fg-orange-soft)]" />
        <span className="h-[3px] flex-1 rounded-full bg-[var(--fg-line)]" />
      </div>
    </article>
  );
}
