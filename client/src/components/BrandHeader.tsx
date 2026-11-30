export function BrandHeader() {
  return (
    <header className="border-b border-line bg-canvas/80">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
        <div className="flex items-center gap-3">
          <div className="flex size-9 items-center justify-center rounded-md border border-line bg-surface-raised text-sm font-semibold tracking-tight text-accent">
            RF
          </div>
          <div>
            <p className="text-sm font-semibold tracking-[0.18em] text-ink">REFRAME</p>
            <p className="text-xs text-muted">Visual style workspace</p>
          </div>
        </div>
        <div className="flex items-center gap-2 text-xs text-muted">
          <span className="size-1.5 rounded-full bg-accent" />
          <span>API-connected workspace</span>
        </div>
      </div>
    </header>
  );
}
