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
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-muted">Color</p>
          <h3 id={headingId} className="mt-1 text-base font-semibold text-ink">
            Dominant palette
          </h3>
        </div>
        {!view.isEmpty && (
          <p className="text-xs text-muted">
            {view.detectedCount > 0
              ? `${view.detectedCount} detected ${
                  view.detectedCount === 1 ? 'color' : 'colors'
                }`
              : 'No detected colors'}
          </p>
        )}
      </div>

      {view.isEmpty ? (
        <p className="mt-4 border-t border-line pt-4 text-sm text-muted">{view.emptyMessage}</p>
      ) : (
        <ol className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
          {view.colors.map((color) => {
            const copyLabel = getHexCopyLabel(color);

            return (
              <li key={`${color.index}-${color.hex ?? 'unknown'}`} className="min-w-0">
                <div
                  className={`aspect-[4/3] overflow-hidden rounded-md border ${
                    color.isKnown ? 'border-line' : 'border-dashed border-line bg-canvas'
                  }`}
                  style={color.hex ? { backgroundColor: color.hex } : undefined}
                  aria-hidden="true"
                >
                  {!color.isKnown && (
                    <div className="flex size-full items-center justify-center">
                      <span className="text-[10px] font-medium uppercase tracking-[0.14em] text-muted">
                        No color
                      </span>
                    </div>
                  )}
                </div>
                <div className="mt-2 flex items-baseline justify-between gap-2">
                  <span
                    className={`font-mono text-xs ${color.isKnown ? 'text-ink' : 'text-muted'}`}
                  >
                    {color.displayHex}
                  </span>
                  <span className="text-[10px] tracking-[0.14em] text-muted">
                    {`Color ${String(color.index + 1).padStart(2, '0')}`}
                  </span>
                </div>
                <div className="mt-1 flex items-start justify-between gap-2">
                  <p className="min-w-0 break-words text-sm leading-snug text-muted">
                    {color.displayRole}
                  </p>
                  {color.hex !== null && copyLabel !== null && (
                    <CopyButton
                      text={color.hex}
                      label={copyLabel}
                      size="compact"
                    />
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
