"use client";

import { Bus } from "@phosphor-icons/react";
import { PageSection } from "./page-section";

/**
 * Transport is not built yet: the server stores no routes, drivers or bus
 * assignments. The page used to show made-up routes, speeds and a live map,
 * which looked real. It now says plainly that nothing is set up.
 */
export function TransportPage() {
  return (
    <PageSection
      card
      eyebrow="Logistics & Safety"
      title="Transport"
      description="Bus routes, drivers and student bus assignments."
    >
      <div className="flex flex-col items-center rounded-2xl border border-dashed border-slate-300 px-6 py-16 text-center">
        <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-[var(--fg-orange-soft)] text-[var(--fg-orange-deep)]">
          <Bus size={24} weight="duotone" />
        </div>
        <h3 className="text-[15px] font-bold text-[var(--fg-ink)]">Transport is not set up yet</h3>
        <p className="mt-1 max-w-md text-[13px] leading-relaxed text-slate-500">
          Routes, drivers and bus assignments will appear here once the school adds them. Nothing on this page is live data.
        </p>
      </div>
    </PageSection>
  );
}
