import { useId } from 'react';
import type { ObservationView, ObservationsView } from '../lib/results-view';

interface ObservationsListProps {
  view: ObservationsView;
}

interface ObservationGroupProps {
  title: string;
  items: ObservationView[];
  emptyMessage: string;
}

function ObservationGroup({ title, items, emptyMessage }: ObservationGroupProps) {
  return (
    <div className="min-w-0">
      <div className="flex items-center gap-2.5">
        <span
          className={`size-2 rounded-full ${title === 'Objective' ? 'bg-accent' : 'bg-ink/40'}`}
          aria-hidden="true"
        />
        <h4 className="font-display text-xl font-semibold tracking-[-0.02em] text-ink">
          {title}
        </h4>
      </div>
      {items.length === 0 ? (
        <p className="mt-3 border-t border-line pt-3 text-sm text-muted">{emptyMessage}</p>
      ) : (
        <ul className="mt-3 border-t border-line">
          {items.map((item) => (
            <li key={item.id} className="border-b border-line py-4 last:border-b-0">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                <p className="min-w-0 break-words text-sm font-medium text-ink">
                  {item.displayAttribute}
                </p>
                <span className="shrink-0 rounded-full border border-line px-2 py-0.5 text-[10px] text-muted">
                  {item.confidenceLabel}
                </span>
              </div>
              <p className="mt-1.5 break-words text-sm leading-6 text-muted">
                {item.displayObservation}
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function ObservationsList({ view }: ObservationsListProps) {
  const headingId = useId();

  return (
    <section aria-labelledby={headingId} className="min-w-0">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-accent">Reported</p>
          <h3
            id={headingId}
            className="mt-2 font-display text-3xl font-semibold tracking-[-0.03em] text-ink sm:text-4xl"
          >
            Observations
          </h3>
        </div>
        {!view.isEmpty && (
          <p className="rounded-full border border-line px-3 py-1 text-xs text-muted">
            {view.total} total
          </p>
        )}
      </div>

      {view.isEmpty ? (
        <p className="mt-5 border-t border-line pt-4 text-sm text-muted">{view.emptyMessage}</p>
      ) : (
        <div className="mt-6 grid gap-8 sm:grid-cols-2 sm:gap-10">
          <ObservationGroup
            title="Objective"
            items={view.objective}
            emptyMessage="No objective observations reported."
          />
          <ObservationGroup
            title="Subjective"
            items={view.subjective}
            emptyMessage="No subjective observations reported."
          />
        </div>
      )}
    </section>
  );
}
