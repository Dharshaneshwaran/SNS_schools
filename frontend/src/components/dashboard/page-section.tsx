import type { ReactNode } from "react";

/**
 * Page wrapper.
 *
 * Default: passthrough (pages that render their own header are unaffected).
 * `card`: Figma page shell — white rounded card with an eyebrow / title /
 * description header, optional right-hand `actions`, optional `tabs` row, and
 * a padded body.
 */
export function PageSection({
  eyebrow,
  title,
  description,
  children,
  card = false,
  actions,
  tabs,
}: {
  eyebrow: string;
  title: string;
  description: string;
  children: ReactNode;
  card?: boolean;
  actions?: ReactNode;
  tabs?: ReactNode;
}) {
  if (!card) {
    return <section className="w-full">{children}</section>;
  }

  return (
    <section className="w-full rounded-2xl border border-[var(--fg-line)] bg-white overflow-clip">
      <header className="border-b border-[var(--fg-line)] px-5 pt-4 pb-3.5">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 font-display text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">
              <span className="h-1.5 w-1.5 rounded-full bg-[var(--fg-orange)]" />
              {eyebrow}
            </p>
            <h1 className="font-display mt-1 text-[28px] leading-8 font-bold tracking-tight text-[var(--fg-ink)]">
              {title}
            </h1>
            <p className="mt-0.5 text-[12.5px] text-slate-500">{description}</p>
          </div>
          {actions && <div className="shrink-0">{actions}</div>}
        </div>
        {tabs && <div className="mt-3 flex flex-wrap items-center gap-2">{tabs}</div>}
      </header>
      <div className="p-5">{children}</div>
    </section>
  );
}
