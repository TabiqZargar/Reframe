import { useId } from 'react';
import type { EffectsView } from '../lib/results-view';

interface EffectsListProps {
  view: EffectsView;
}

export function EffectsList({ view }: EffectsListProps) {
  const headingId = useId();

  return (
    <section aria-labelledby={headingId} className="min-w-0">
      <p className="text-sm font-medium text-accent">Observed</p>
      <h3
        id={headingId}
        className="mt-2 font-display text-3xl font-semibold tracking-[-0.03em] text-ink sm:text-4xl"
      >
        Visible effects
      </h3>

      {view.isEmpty ? (
        <p className="mt-5 border-t border-line pt-4 text-sm text-muted">{view.emptyMessage}</p>
      ) : (
        <ul className="mt-6 flex flex-wrap gap-2.5">
          {view.items.map((effect) => (
            <li
              key={effect.id}
              className="max-w-full break-words rounded-full border border-accent/25 bg-accent/10 px-4 py-2 text-sm text-accent"
            >
              {effect.displayValue}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
