import { useId } from 'react';
import type { AnalysisResult } from '../lib/api';
import type { AnalysisState } from '../lib/analysis-state';
import { buildResultsView } from '../lib/results-view';
import { ColorPalette } from './ColorPalette';
import { EffectsList } from './EffectsList';
import { ObservationsList } from './ObservationsList';
import { PromptWorkspace } from './PromptWorkspace';
import { StyleProfileDetails } from './StyleProfileDetails';

interface ResultsWorkspaceProps {
  state: AnalysisState;
  hasReference: boolean;
}

function statusText(state: AnalysisState, hasReference: boolean): string {
  if (!hasReference) {
    return 'Choose a reference image to begin.';
  }

  switch (state.status) {
    case 'analyzing':
      return 'Reading color, light, texture, and composition…';
    case 'success':
      return 'Analysis ready. Review the visual read or copy a prompt.';
    case 'error':
      return 'Analysis failed. Your image is still selected.';
    case 'idle':
      return 'Reference ready. Analyze to extract its visual language.';
  }
}

export function ResultsWorkspace({ state, hasReference }: ResultsWorkspaceProps) {
  const headingId = useId();
  const isAnalyzing = state.status === 'analyzing';
  const result = state.status === 'success' ? state.result : null;

  return (
    <section
      aria-labelledby={headingId}
      className="overflow-hidden rounded-[2rem] border border-line bg-surface"
    >
      <div className="flex flex-wrap items-start justify-between gap-5 border-b border-line px-5 py-6 sm:px-8 sm:py-8">
        <div className="min-w-0">
          <p className="text-sm font-medium text-accent">Analysis results</p>
          <h2
            id={headingId}
            className="mt-2 font-display text-3xl font-semibold tracking-[-0.035em] text-accent sm:text-4xl"
          >
            The visual read
          </h2>
          {result && (
            <p className="mt-3 break-words text-xs text-muted">Model: {result.model}</p>
          )}
        </div>
        <p role="status" className="sr-only">
          {statusText(state, hasReference)}
        </p>
      </div>

      <div className="px-5 py-7 sm:px-8 sm:py-10" aria-busy={isAnalyzing}>
        {state.status === 'error' && state.error ? (
          <ErrorState message={state.error} />
        ) : result ? (
          <ResultsContent result={result} />
        ) : isAnalyzing ? (
          <LoadingState />
        ) : (
          <EmptyState hasReference={hasReference} />
        )}
      </div>
    </section>
  );
}

function ResultsContent({ result }: { result: AnalysisResult }) {
  const view = buildResultsView(result.profile, result.prompts);

  return (
    <div className="space-y-12 sm:space-y-16">
      <ColorPalette view={view.palette} />

      <div className="border-t border-line pt-10 sm:pt-12">
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end">
          <div>
            <p className="text-sm font-medium text-accent">Style profile</p>
            <h3 className="mt-2 font-display text-3xl font-semibold tracking-[-0.03em] text-ink sm:text-4xl">
              The details behind the look.
            </h3>
          </div>
          <p className="max-w-sm text-sm leading-6 text-muted lg:text-right">
            A detailed read of color, light, surface, and composition.
          </p>
        </div>
        <div className="mt-8">
          <StyleProfileDetails sections={view.sections} />
        </div>
      </div>

      <div className="grid gap-10 border-t border-line pt-10 sm:pt-12 xl:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] xl:gap-16">
        <EffectsList view={view.effects} />
        <ObservationsList view={view.observations} />
      </div>

      <PromptWorkspace prompts={view.prompts} />
    </div>
  );
}

function LoadingState() {
  return (
    <div className="flex min-h-[22rem] flex-col items-center justify-center rounded-[1.75rem] border border-accent/20 bg-surface-sunken px-6 py-16 text-center">
      <span className="relative flex size-16 items-center justify-center" aria-hidden="true">
        <span className="absolute inset-0 animate-spin rounded-full border-2 border-white/10 border-t-accent motion-reduce:animate-none" />
        <span className="size-2 rounded-full bg-accent" />
      </span>
      <p className="mt-7 font-display text-2xl font-semibold tracking-[-0.03em] text-ink">
        Reading the reference image
      </p>
      <p className="mt-2 max-w-sm text-sm leading-6 text-muted">
        Mapping palette, light, texture, atmosphere, and composition.
      </p>
    </div>
  );
}

function ErrorState({ message }: { message: string }) {
  return (
    <div className="rounded-[1.75rem] border border-danger/30 bg-danger/10 p-6 sm:p-8">
      <p className="text-sm font-medium text-accent">Analysis interrupted</p>
      <h3 className="mt-2 font-display text-2xl font-semibold tracking-[-0.03em] text-ink">
        Analysis could not complete
      </h3>
      <p className="mt-3 text-sm leading-6 text-danger" role="alert">
        {message}
      </p>
      <p className="mt-4 text-sm leading-6 text-muted">
        Your reference image is still selected. Adjust it or run the analysis again.
      </p>
    </div>
  );
}

function EmptyState({ hasReference }: { hasReference: boolean }) {
  return (
    <div className="rounded-[1.75rem] border border-line bg-surface-sunken p-6 sm:p-10">
      <p className="text-sm font-medium text-accent">Ready when you are</p>
      <h3 className="mt-3 max-w-2xl text-balance font-display text-3xl font-semibold tracking-[-0.03em] text-ink sm:text-4xl">
        {hasReference ? 'Your reference is ready to read.' : 'Start with a reference image.'}
      </h3>
      <p className="mt-4 max-w-2xl text-sm leading-7 text-muted">
        {hasReference
          ? 'Run the analysis to turn this reference into a palette, a detailed style profile, visual observations, and three prompts.'
          : 'Upload a reference image to reveal its palette, grading, light, texture, atmosphere, camera details, and prompts.'}
      </p>
      <ul className="mt-8 grid gap-x-10 gap-y-0 sm:grid-cols-2 xl:grid-cols-3">
        {[
          'Dominant palette',
          'Color grading',
          'Lighting',
          'Texture and effects',
          'Atmosphere',
          'Three prompt variants',
        ].map((item, index) => (
          <li
            key={item}
            className="flex gap-3 border-t border-line py-3.5 text-sm text-muted"
          >
            <span className="font-mono text-[11px] leading-5 text-accent">
              {String(index + 1).padStart(2, '0')}
            </span>
            {item}
          </li>
        ))}
      </ul>
    </div>
  );
}
