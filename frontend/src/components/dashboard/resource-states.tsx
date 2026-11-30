export function ResourceLoading({ label }: { label: string }) {
  return (
    <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-5 text-[13px] text-slate-600">
      Loading {label}...
    </div>
  );
}

export function ResourceError({
  label,
  message,
}: {
  label: string;
  message: string;
}) {
  return (
    <div className="rounded-2xl border border-rose-200 bg-rose-50 p-5 text-[13px] text-rose-700">
      Unable to load {label}: {message}
    </div>
  );
}
