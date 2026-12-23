import { useId } from 'react';
import { getHexCopyLabel, type PaletteView } from '../lib/results-view';
import { CopyButton } from './CopyButton';

interface ColorPaletteProps {
  view: PaletteView;
}

export function ColorPalette({ view }: ColorPaletteProps) {
  const headingId = useId();

  return (
    <section aria-labelledby={headingId}>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-accent">Palette</p>
          <h3
            id={headingId}
            className="mt-2 font-display text-3xl font-semibold tracking-[-0.03em] text-ink sm:text-4xl"
          >
            Dominant colors
          </h3>
        </div>
        {!view.isEmpty && (
          <p className="rounded-full border border-line px-3 py-1 text-xs text-muted">
            {view.detectedCount > 0
              ? `${view.detectedCount} of ${view.colors.length} detected ${
                  view.detectedCount === 1 ? 'color' : 'colors'
                }`
              : 'No detected colors'}
          </p>
        )}
      </div>

      {view.isEmpty ? (
        <p className="mt-6 rounded-[1.25rem] border border-dashed border-line bg-surface-sunken px-5 py-4 text-sm text-muted">
          {view.emptyMessage}
        </p>
      ) : (
        <ol className="mt-7 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 xl:grid-cols-5">
          {view.colors.map((color) => {
            const copyLabel = getHexCopyLabel(color);

            return (
              <li key={`${color.index}-${color.hex ?? 'unknown'}`} className="min-w-0">
                <div
                  className={`aspect-[4/3] overflow-hidden rounded-[1.25rem] border ${
                    color.isKnown
                      ? 'border-white/10'
                      : 'border-dashed border-line bg-surface-sunken'
                  }`}
                  style={color.hex ? { backgroundColor: color.hex } : undefined}
                  aria-hidden="true"
                >
                  {!color.isKnown && (
                    <div className="flex size-full items-center justify-center">
                      <span className="text-[10px] font-medium tracking-[0.12em] text-muted">
                        No color
                      </span>
                    </div>
                  )}
                </div>
                <div className="mt-3 flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <span
                      className={`block font-mono text-base font-semibold ${
                        color.isKnown ? 'text-ink' : 'text-muted'
                      }`}
                    >
                      {color.displayHex}
                    </span>
                    <span className="mt-1 block text-[10px] tracking-[0.12em] text-muted">
                      {`Color ${String(color.index + 1).padStart(2, '0')}`}
                    </span>
                  </div>
                  {color.hex !== null && copyLabel !== null && (
                    <CopyButton text={color.hex} label={copyLabel} size="compact" />
                  )}
                </div>
                <p className="mt-2 break-words text-sm leading-snug text-muted">
                  {color.displayRole}
                </p>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
