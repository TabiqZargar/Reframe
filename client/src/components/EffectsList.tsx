import { useId } from 'react';
import type { EffectsView } from '../lib/results-view';

interface EffectsListProps {
  view: EffectsView;
}

export function EffectsList({ view }: EffectsListProps) {
  const headingId = useId();

  return (
    <section aria-labelledby={headingId} className="min-w-0">
      <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-muted">Observed</p>
      <h3 id={headingId} className="mt-1 text-base font-semibold text-ink">
        Visible effects
      </h3>

      {view.isEmpty ? (
        <p className="mt-3 border-t border-line pt-3 text-sm text-muted">{view.emptyMessage}</p>
      ) : (
        <ul className="mt-3 flex flex-wrap gap-2">
          {view.items.map((effect) => (
            <li
              key={effect.id}
              className="max-w-full break-words rounded border border-line px-2.5 py-1 text-sm text-muted"
            >
              {effect.displayValue}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
