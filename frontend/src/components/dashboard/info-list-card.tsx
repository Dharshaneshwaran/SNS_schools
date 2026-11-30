export function InfoListCard({
  title,
  items,
}: {
  title: string;
  items: {
    title: string;
    description: string;
  }[];
}) {
  return (
    <section className="rounded-2xl border border-[var(--fg-line)] bg-white p-5">
      <h2 className="font-display text-[15px] font-bold text-[var(--fg-ink)]">
        {title}
      </h2>
      <div className="mt-3 space-y-2.5">
        {items.map((item, index) => (
          <div
            key={`${item.title}-${index}`}
            className="rounded-xl border border-[var(--fg-line)] bg-[#F6F7F9] px-3.5 py-3"
          >
            <p className="text-[13px] font-semibold text-[var(--fg-ink)]">
              {item.title}
            </p>
            <p className="mt-1 text-[12.5px] leading-5 text-slate-600">
              {item.description}
            </p>
          </div>
        ))}
      </div>
    </section>
  );
}
