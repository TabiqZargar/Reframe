import { useId } from 'react';
import type { ProfileSectionView } from '../lib/results-view';

interface StyleProfileDetailsProps {
  sections: ProfileSectionView[];
}

function sectionSpan(section: ProfileSectionView): string {
  if (section.key === 'photography') {
    return 'md:col-span-2 xl:col-span-3';
  }

  if (section.key === 'atmosphere') {
    return 'xl:col-span-3';
  }

  return 'xl:col-span-2';
}

export function StyleProfileDetails({ sections }: StyleProfileDetailsProps) {
  const baseId = useId();

  return (
    <div className="grid gap-x-10 gap-y-10 md:grid-cols-2 xl:grid-cols-6">
      {sections.map((section, index) => {
        const headingId = `${baseId}-${section.key}`;

        return (
          <section
            key={section.key}
            aria-labelledby={headingId}
            className={`min-w-0 border-t border-line pt-5 ${sectionSpan(section)}`}
          >
            <div className="flex items-baseline gap-3">
              <span className="font-mono text-[11px] leading-5 text-accent">
                {String(index + 1).padStart(2, '0')}
              </span>
              <h3
                id={headingId}
                className="font-display text-xl font-semibold tracking-[-0.02em] text-ink"
              >
                {section.title}
              </h3>
            </div>
            <dl className="mt-4">
              {section.fields.map((field) => (
                <div
                  key={field.key}
                  className="grid gap-1 border-b border-white/5 py-3 sm:grid-cols-[7.5rem_minmax(0,1fr)] sm:gap-5"
                >
                  <dt className="text-xs leading-5 text-muted">{field.label}</dt>
                  <dd className="min-w-0 break-words text-sm leading-6 text-ink">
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
