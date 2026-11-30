import { useEffect, useReducer, useRef, useState } from 'react';
import { BrandHeader } from './components/BrandHeader';
import { ImageUploadPanel } from './components/ImageUploadPanel';
import { ResultsPlaceholder } from './components/ResultsPlaceholder';
import {
  AnalyzeStyleApiError,
  analyzeStyleImage,
  isAbortError,
  type PromptKey,
} from './lib/api';
import {
  analysisReducer,
  canStartAnalysis,
  initialAnalysisState,
} from './lib/analysis-state';
import { copyWithFeedback, writeToBrowserClipboard } from './lib/clipboard';
import { evaluateImageChange } from './lib/image-change';
import { readImageAsDataUrl, validateImageFile } from './lib/images';
import type { ImageSlot, SelectedImage } from './types';

type Assets = Record<ImageSlot, SelectedImage | null>;
type Errors = Record<ImageSlot, string | null>;

const initialAssets: Assets = { reference: null, target: null };
const initialErrors: Errors = { reference: null, target: null };

export default function App() {
  const [assets, setAssets] = useState<Assets>(initialAssets);
  const [errors, setErrors] = useState<Errors>(initialErrors);
  const [analysis, dispatch] = useReducer(analysisReducer, initialAnalysisState);

  const requestIdRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const inFlightRef = useRef(false);

  useEffect(() => {
    return () => {
      requestIdRef.current += 1;
      abortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    return () => {
      if (assets.reference) {
        URL.revokeObjectURL(assets.reference.url);
      }
    };
  }, [assets.reference]);

  useEffect(() => {
    return () => {
      if (assets.target) {
        URL.revokeObjectURL(assets.target.url);
      }
    };
  }, [assets.target]);

  const clearAnalysis = () => {
    requestIdRef.current += 1;
    abortRef.current?.abort();
    abortRef.current = null;
    inFlightRef.current = false;
    dispatch({ type: 'clear' });
  };

  const handleSelect = (slot: ImageSlot, file: File) => {
    const decision = evaluateImageChange({ type: 'select', file });

    if (decision.kind === 'rejected') {
      setErrors((current) => ({ ...current, [slot]: decision.error }));
      return;
    }

    setErrors((current) => ({ ...current, [slot]: null }));
    if (decision.kind === 'accepted') {
      setAssets((current) => ({
        ...current,
        [slot]: {
          file,
          url: URL.createObjectURL(file),
          name: file.name,
          size: file.size,
        },
      }));
    } else {
      setAssets((current) => ({ ...current, [slot]: null }));
    }
    clearAnalysis();
  };

  const handleRemove = (slot: ImageSlot) => {
    const decision = evaluateImageChange({ type: 'remove' });

    if (decision.kind === 'rejected') {
      return;
    }

    setErrors((current) => ({ ...current, [slot]: null }));
    setAssets((current) => ({ ...current, [slot]: null }));
    clearAnalysis();
  };

  const handleAnalyze = async () => {
    const image = assets.reference;
    if (!image || inFlightRef.current || !canStartAnalysis(analysis, true)) {
      return;
    }

    const validationMessage = validateImageFile(image.file);
    if (validationMessage) {
      dispatch({ type: 'error', message: validationMessage });
      return;
    }

    const requestId = requestIdRef.current + 1;
    const controller = new AbortController();
    requestIdRef.current = requestId;
    abortRef.current = controller;
    inFlightRef.current = true;
    dispatch({ type: 'start' });

    try {
      const dataUrl = await readImageAsDataUrl(image.file);
      if (requestId !== requestIdRef.current) {
        return;
      }

      const result = await analyzeStyleImage(dataUrl, { signal: controller.signal });
      if (requestId !== requestIdRef.current) {
        return;
      }

      dispatch({ type: 'success', result });
    } catch (error) {
      if (requestId !== requestIdRef.current || isAbortError(error)) {
        return;
      }

      const message =
        error instanceof AnalyzeStyleApiError
          ? error.message
          : 'Could not analyze that image. Try again.';
      dispatch({ type: 'error', message });
    } finally {
      if (requestId === requestIdRef.current) {
        inFlightRef.current = false;
        abortRef.current = null;
      }
    }
  };

  const handleCopy = async (key: PromptKey, text: string) => {
    const copied = await copyWithFeedback(text, writeToBrowserClipboard);
    dispatch({ type: copied ? 'copy-success' : 'copy-error', key });
  };

  const actionStatus = !assets.reference
    ? 'Choose a reference image to begin.'
    : analysis.status === 'analyzing'
      ? 'Analyzing the reference image…'
      : analysis.status === 'error'
        ? 'Analysis failed. Your image is still selected.'
        : analysis.status === 'success'
          ? 'Analysis ready. Copy a prompt or run it again.'
          : 'Reference ready. Analyze to extract its visual language.';

  return (
    <div className="min-h-dvh bg-canvas text-ink">
      <BrandHeader />

      <main className="mx-auto max-w-6xl px-6 pb-16 pt-12">
        <div className="max-w-3xl">
          <p className="text-xs font-medium uppercase tracking-[0.2em] text-accent">
            Aesthetic analysis
          </p>
          <h1 className="mt-4 text-4xl font-semibold leading-tight tracking-tight text-ink sm:text-5xl">
            Take the look of one image. Understand what makes it work.
          </h1>
          <p className="mt-4 text-base leading-relaxed text-muted">
            Choose a reference for its color, texture, and mood, then analyze its visual
            language. Target-image editing stays reserved for a later phase.
          </p>
        </div>

        <div className="mt-10 grid gap-5 lg:grid-cols-2">
          <ImageUploadPanel
            slot="reference"
            title="Reference image"
            hint="The aesthetic ReFrame will analyze."
            image={assets.reference}
            error={errors.reference}
            onSelect={handleSelect}
            onRemove={handleRemove}
          />
          <ImageUploadPanel
            slot="target"
            title="Target image"
            hint="Saved for the later editing phase."
            image={assets.target}
            error={errors.target}
            onSelect={handleSelect}
            onRemove={handleRemove}
          />
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-4 rounded-lg border border-line bg-surface-raised px-5 py-4">
          <p className="min-w-0 text-sm text-muted" aria-live="polite">
            {actionStatus}
          </p>
          <button
            type="button"
            onClick={handleAnalyze}
            disabled={!assets.reference || analysis.status === 'analyzing'}
            aria-busy={analysis.status === 'analyzing'}
            className="shrink-0 rounded-md bg-accent px-5 py-2.5 text-sm font-semibold text-accent-ink transition-colors hover:bg-accent/90 disabled:cursor-not-allowed disabled:bg-surface disabled:text-muted disabled:opacity-70"
          >
            {analysis.status === 'analyzing'
              ? 'Analyzing…'
              : analysis.status === 'error' || analysis.status === 'success'
                ? 'Analyze again'
                : 'Analyze style'}
          </button>
        </div>

        <div className="mt-5">
          <ResultsPlaceholder
            state={analysis}
            hasReference={Boolean(assets.reference)}
            onCopy={handleCopy}
          />
        </div>
      </main>
    </div>
  );
}
