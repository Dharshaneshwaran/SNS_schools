"use client";

import { ReactNode } from "react";
import Link from "next/link";

export function AdminStatCard({
  label,
  value,
  change,
  icon,
  color = "#E8832A",
  href,
}: {
  label: string;
  value: string;
  change: string;
  icon: ReactNode;
  color?: string;
  href?: string;
}) {
  const card = (
    <article className="flex items-center gap-3 rounded-2xl border border-[var(--fg-line)] bg-white px-4 py-3.5 transition-colors hover:border-[var(--fg-orange)]">
      <div
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
        style={{ background: `${color}1F`, color }}
      >
        {icon}
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[11px] font-medium text-slate-600">{label}</p>
        <p className="mt-0.5 text-[22px] font-bold leading-none tracking-tight text-[var(--fg-ink)]">{value}</p>
      </div>
      <span className="shrink-0 self-start rounded-full bg-[var(--fg-orange-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--fg-orange-deep)]">
        {change}
      </span>
    </article>
  );

  if (href) return <Link href={href} className="block">{card}</Link>;
  return card;
}
