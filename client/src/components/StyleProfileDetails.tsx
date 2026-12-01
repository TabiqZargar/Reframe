import { useId } from 'react';
import type { ProfileSectionView } from '../lib/results-view';

interface StyleProfileDetailsProps {
  sections: ProfileSectionView[];
}

export function StyleProfileDetails({ sections }: StyleProfileDetailsProps) {
  const baseId = useId();

  return (
    <div className="grid gap-x-10 gap-y-8 md:grid-cols-2">
      {sections.map((section) => {
        const headingId = `${baseId}-${section.key}`;

        return (
          <section key={section.key} aria-labelledby={headingId} className="min-w-0">
            <h3 id={headingId} className="text-base font-semibold text-ink">
              {section.title}
            </h3>
            <dl className="mt-3 border-t border-line">
              {section.fields.map((field) => (
                <div
                  key={field.key}
                  className="grid gap-1 border-b border-line py-2.5 sm:grid-cols-[7.5rem_minmax(0,1fr)] sm:gap-4"
                >
                  <dt className="text-[11px] font-medium uppercase tracking-[0.14em] text-muted">
                    {field.label}
                  </dt>
                  <dd className="min-w-0 break-words text-sm leading-relaxed text-ink">
                    {field.displayValue}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        );
      })}
    </div>
  );
}
