import type { AnalysisResult } from '../lib/api';
import { buildResultsView } from '../lib/results-view';
import { ColorPalette } from './ColorPalette';
import { EffectsList } from './EffectsList';
import { ObservationsList } from './ObservationsList';
import { PromptWorkspace } from './PromptWorkspace';
import { StyleProfileDetails } from './StyleProfileDetails';

interface ResultsContentProps {
  result: AnalysisResult;
}

export function ResultsContent({ result }: ResultsContentProps) {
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
