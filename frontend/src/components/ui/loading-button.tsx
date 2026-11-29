type LoadingButtonProps = {
  children: React.ReactNode;
  isLoading?: boolean;
  className?: string;
} & React.ButtonHTMLAttributes<HTMLButtonElement>;

export function LoadingButton({
  children,
  isLoading = false,
  className = "",
  ...props
}: LoadingButtonProps) {
  return (
    <button
      {...props}
      className={`h-9 w-full rounded-lg bg-[var(--fg-ink)] px-4 text-[13px] font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-70 ${className}`}
    >
      {isLoading ? "Please wait..." : children}
    </button>
  );
}
