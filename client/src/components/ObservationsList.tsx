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
      <h4 className="text-[11px] font-medium uppercase tracking-[0.14em] text-muted">{title}</h4>
      {items.length === 0 ? (
        <p className="mt-3 border-t border-line pt-3 text-sm text-muted">{emptyMessage}</p>
      ) : (
        <ul className="mt-3 border-t border-line">
          {items.map((item) => (
            <li key={item.id} className="border-b border-line py-3">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                <p className="min-w-0 break-words text-sm font-medium text-ink">
                  {item.displayAttribute}
                </p>
                <span className="shrink-0 text-[11px] uppercase tracking-[0.12em] text-muted">
                  {item.confidenceLabel}
                </span>
              </div>
              <p className="mt-1 break-words text-sm leading-relaxed text-muted">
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
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-muted">Reported</p>
          <h3 id={headingId} className="mt-1 text-base font-semibold text-ink">
            Observations
          </h3>
        </div>
        {!view.isEmpty && <p className="text-xs text-muted">{view.total} total</p>}
      </div>

      {view.isEmpty ? (
        <p className="mt-3 border-t border-line pt-3 text-sm text-muted">{view.emptyMessage}</p>
      ) : (
        <div className="mt-4 grid gap-6 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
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
