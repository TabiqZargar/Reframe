import type { ReactNode } from 'react';
import { UNKNOWN } from '@reframe/shared';
import { PROMPT_KEYS, type AnalysisResult, type PromptKey } from '../lib/api';
import type { AnalysisState } from '../lib/analysis-state';

interface ResultsPlaceholderProps {
  state: AnalysisState;
  hasReference: boolean;
  onCopy: (key: PromptKey, text: string) => void;
}

const PROMPT_LABELS: Record<PromptKey, string> = {
  styleRecreation: 'Style recreation',
  imageEditing: 'Image editing',
  universal: 'Universal',
};

function displayValue(value: string): string {
  return value === UNKNOWN ? 'Not detected' : value;
}

function SummaryItem({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0 border-t border-line pt-4 first:border-t-0 first:pt-0 sm:border-t-0 sm:pt-0">
      <dt className="text-[11px] font-medium uppercase tracking-[0.14em] text-muted">{label}</dt>
      <dd className="mt-2 text-sm leading-relaxed text-ink">{children}</dd>
    </div>
  );
}

function statusText(state: AnalysisState, hasReference: boolean): string {
  if (!hasReference) {
    return 'Choose a reference image to begin.';
  }

  switch (state.status) {
    case 'analyzing':
      return 'Reading color, light, texture, and composition…';
    case 'success':
      return 'Analysis ready. Copy any prompt below.';
    case 'error':
      return 'Analysis failed. Your image is still selected.';
    case 'idle':
      return 'Reference ready. Analyze to extract its visual language.';
  }
}

export function ResultsPlaceholder({ state, hasReference, onCopy }: ResultsPlaceholderProps) {
  return (
    <section className="rounded-lg border border-line bg-surface p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-medium uppercase tracking-[0.16em] text-muted">
            03 / Output
          </p>
          <h2 className="mt-1 text-lg font-semibold text-ink">Analysis &amp; prompts</h2>
        </div>
        <p className="flex items-center gap-2 text-xs text-muted" aria-live="polite">
          {state.status === 'analyzing' && (
            <span
              className="size-3 animate-spin rounded-full border-2 border-line border-t-accent"
              aria-hidden="true"
            />
          )}
          {statusText(state, hasReference)}
        </p>
      </div>

      {state.status === 'error' && state.error && (
        <p className="mt-4 text-sm text-red-300" role="alert">
          {state.error}
        </p>
      )}

      {state.status === 'success' && state.result ? (
        <AnalysisView state={state} result={state.result} onCopy={onCopy} />
      ) : (
        <div className="mt-4 rounded-md border border-dashed border-line bg-canvas px-6 py-12 text-center">
          <p className="text-sm text-muted">
            {state.status === 'analyzing'
              ? 'Extracting the visual language of your reference image.'
              : 'The palette, lighting, texture, and reusable prompts will appear here.'}
          </p>
        </div>
      )}
    </section>
  );
}

function AnalysisView({
  state,
  result,
  onCopy,
}: {
  state: AnalysisState;
  result: AnalysisResult;
  onCopy: (key: PromptKey, text: string) => void;
}) {
  const { profile, prompts } = result;
  const knownColors = profile.palette.dominantColors.filter((color) => color.hex !== UNKNOWN);

  return (
    <>
      <dl className="mt-5 grid gap-x-8 gap-y-4 sm:grid-cols-2 xl:grid-cols-3">
        <SummaryItem label="Palette">
          {knownColors.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {knownColors.map((color, index) => (
                <span
                  key={`${color.hex}-${index}`}
                  className="inline-flex min-w-0 items-center gap-2 rounded border border-line px-2 py-1 text-xs text-muted"
                >
                  <span
                    className="size-2.5 shrink-0 rounded-full border border-line"
                    style={{ backgroundColor: color.hex }}
                    aria-hidden="true"
                  />
                  <span className="text-ink">{color.hex}</span>
                  <span className="truncate">{displayValue(color.role)}</span>
                </span>
              ))}
            </div>
          ) : (
            'Not detected'
          )}
        </SummaryItem>
        <SummaryItem label="Lighting">{displayValue(profile.lighting.type)}</SummaryItem>
        <SummaryItem label="Texture">{displayValue(profile.texture.grain)}</SummaryItem>
        <SummaryItem label="Mood">{displayValue(profile.atmosphere.mood)}</SummaryItem>
        <SummaryItem label="Composition">{displayValue(profile.photography.framing)}</SummaryItem>
        <SummaryItem label="Observations">
          {profile.observations.length > 0
            ? `${profile.observations.length} detected`
            : 'None detected'}
        </SummaryItem>
      </dl>

      <div className="mt-8 grid gap-4 xl:grid-cols-3">
        {PROMPT_KEYS.map((key) => (
          <article key={key} className="flex min-w-0 flex-col rounded-md border border-line bg-canvas">
            <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
              <h3 className="text-sm font-semibold text-ink">{PROMPT_LABELS[key]}</h3>
              <button
                type="button"
                onClick={() => onCopy(key, prompts[key])}
                className={`shrink-0 rounded border px-2.5 py-1 text-xs transition-colors ${
                  state.copiedPrompt === key
                    ? 'border-accent/50 text-accent'
                    : 'border-line text-muted hover:border-accent hover:text-accent'
                }`}
              >
                {state.copiedPrompt === key ? 'Copied' : 'Copy'}
              </button>
            </div>
            <p className="min-w-0 flex-1 whitespace-pre-wrap break-words px-4 py-4 text-sm leading-relaxed text-muted">
              {prompts[key]}
            </p>
            {state.copyError === key && (
              <p className="px-4 pb-4 text-xs text-red-300" role="alert">
                Copy failed. Select the prompt and copy manually.
              </p>
            )}
          </article>
        ))}
      </div>
    </>
  );
}
