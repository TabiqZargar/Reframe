export function BrandHeader() {
  return (
    <header className="relative z-20 border-b border-line">
      <div className="mx-auto flex h-20 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <div className="flex items-center gap-3.5">
          <div
            className="flex size-11 items-center justify-center rounded-2xl bg-accent text-accent-ink"
            aria-hidden="true"
          >
            <span className="font-display text-sm font-extrabold tracking-[-0.04em]">RF</span>
          </div>
          <div>
            <p className="font-display text-lg font-semibold leading-none tracking-[-0.03em] text-ink">
              ReFrame
            </p>
            <p className="mt-1.5 text-xs leading-none text-muted">Visual style workspace</p>
          </div>
        </div>
        <p className="hidden items-center gap-2 text-sm text-muted sm:flex">
          <span className="size-1.5 rounded-full bg-accent" aria-hidden="true" />
          Reference-led analysis
        </p>
      </div>
    </header>
  );
}
