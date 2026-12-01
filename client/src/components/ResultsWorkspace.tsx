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

function resultsHint(state: AnalysisState, hasReference: boolean): string {
  if (!hasReference) {
    return 'Upload a reference image to reveal its palette, grading, light, texture, atmosphere, camera details, and prompts.';
  }

  switch (state.status) {
    case 'analyzing':
      return 'Mapping the reference’s palette, light, surface, and atmosphere.';
    case 'error':
      return 'Your reference is still selected. Adjust the image or run analysis again.';
    case 'idle':
      return 'The reference is ready. Run analysis to fill this workspace.';
    case 'success':
      return 'Analysis complete.';
  }
}

export function ResultsWorkspace({ state, hasReference }: ResultsWorkspaceProps) {
  const headingId = useId();
  const isAnalyzing = state.status === 'analyzing';

  return (
    <section aria-labelledby={headingId} className="rounded-lg border border-line bg-surface">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-line px-5 py-5 sm:px-6">
        <div className="min-w-0">
          <p className="text-xs font-medium uppercase tracking-[0.16em] text-muted">03 / Analysis</p>
          <h2 id={headingId} className="mt-1 text-lg font-semibold text-ink">
            Analysis results
          </h2>
          {state.status === 'success' && state.result && (
            <p className="mt-1 break-words text-xs text-muted">Model: {state.result.model}</p>
          )}
        </div>
        <p
          role="status"
          className="flex max-w-full items-center gap-2 text-xs text-muted sm:max-w-sm sm:text-right"
        >
          {isAnalyzing && (
            <span
              className="size-2.5 shrink-0 animate-spin rounded-full border-2 border-line border-t-accent motion-reduce:animate-none"
              aria-hidden="true"
            />
          )}
          <span>{statusText(state, hasReference)}</span>
        </p>
      </div>

      <div className="px-5 py-5 sm:px-6 sm:py-6" aria-busy={isAnalyzing}>
        {state.status === 'error' && state.error && (
          <p className="mb-5 text-sm text-red-300" role="alert">
            {state.error}
          </p>
        )}

        {state.status === 'success' && state.result ? (
          <ResultsContent result={state.result} />
        ) : (
          <ResultsState state={state} hasReference={hasReference} />
        )}
      </div>
    </section>
  );
}

function ResultsContent({ result }: { result: AnalysisResult }) {
  const view = buildResultsView(result.profile, result.prompts);

  return (
    <div className="space-y-8">
      <ColorPalette view={view.palette} />

      <div className="border-t border-line pt-7">
        <StyleProfileDetails sections={view.sections} />
      </div>

      <div className="grid gap-8 border-t border-line pt-7 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
        <EffectsList view={view.effects} />
        <ObservationsList view={view.observations} />
      </div>

      <PromptWorkspace prompts={view.prompts} />
    </div>
  );
}

function ResultsState({ state, hasReference }: { state: AnalysisState; hasReference: boolean }) {
  return (
    <div>
      <p className="max-w-2xl text-sm leading-relaxed text-muted">
        {resultsHint(state, hasReference)}
      </p>

      <div
        className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5"
        aria-hidden="true"
      >
        {Array.from({ length: 5 }, (_, index) => (
          <div
            key={index}
            className="aspect-[4/3] rounded-md border border-dashed border-line bg-canvas"
          />
        ))}
      </div>

      <div className="mt-8 grid gap-x-10 gap-y-6 md:grid-cols-2" aria-hidden="true">
        {['Color grading', 'Lighting', 'Texture', 'Atmosphere', 'Photography'].map((title) => (
          <div key={title}>
            <p className="text-sm font-medium text-muted">{title}</p>
            <div className="mt-3 space-y-2 border-t border-line pt-3">
              <div className="h-2 w-3/4 rounded bg-line/70" />
              <div className="h-2 w-1/2 rounded bg-line/50" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

