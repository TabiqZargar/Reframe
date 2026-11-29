interface ResultsPlaceholderProps {
  ready: boolean;
}

export function ResultsPlaceholder({ ready }: ResultsPlaceholderProps) {
  return (
    <section className="rounded-lg border border-line bg-surface p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-medium uppercase tracking-[0.16em] text-muted">
            03 / Output
          </p>
          <h2 className="mt-1 text-lg font-semibold text-ink">Analysis &amp; result</h2>
        </div>
        <p className="text-xs text-muted">
          {ready ? 'Ready to transfer' : 'Waiting for both images'}
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="flex min-h-40 items-center justify-center rounded-md border border-dashed border-line bg-canvas px-6 text-center">
          <p className="text-sm text-muted">
            Extracted palette, texture, and composition will appear here.
          </p>
        </div>
        <div className="flex min-h-40 items-center justify-center rounded-md border border-dashed border-line bg-canvas px-6 text-center">
          <p className="text-sm text-muted">Your reframed target image will appear here.</p>
        </div>
      </div>
    </section>
  );
}
