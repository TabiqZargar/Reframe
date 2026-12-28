import { useEffect, useReducer, useRef, useState } from 'react';
import { ImageUploadPanel } from './components/ImageUploadPanel';
import { ResultsWorkspace } from './components/ResultsWorkspace';
import {
  AnalyzeStyleApiError,
  analyzeStyleImage,
  isAbortError,
} from './lib/api';
import {
  analysisReducer,
  canStartAnalysis,
  initialAnalysisState,
} from './lib/analysis-state';
import { evaluateImageChange } from './lib/image-change';
import { readImageAsDataUrl, validateReferenceImageFile } from './lib/images';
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
  const referenceSelectionIdRef = useRef(0);
  const referenceValidationPendingRef = useRef(0);
  const referenceAssetRef = useRef<SelectedImage | null>(null);
  const [isReferenceValidating, setIsReferenceValidating] = useState(false);
  const [validationCompleteAnnouncement, setValidationCompleteAnnouncement] = useState('');

  useEffect(() => {
    return () => {
      requestIdRef.current += 1;
      abortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    referenceAssetRef.current = assets.reference;
  }, [assets.reference]);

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

  const handleSelect = async (slot: ImageSlot, file: File) => {
    const decision = evaluateImageChange({ type: 'select', file });

    if (decision.kind === 'rejected') {
      if (slot === 'reference') {
        referenceSelectionIdRef.current += 1;
        referenceValidationPendingRef.current = 0;
        setIsReferenceValidating(false);
        setValidationCompleteAnnouncement('');
      }
      setErrors((current) => ({ ...current, [slot]: decision.error }));
      return;
    }

    if (slot === 'reference') {
      const selectionId = ++referenceSelectionIdRef.current;
      const hadReference = referenceAssetRef.current !== null;
      referenceValidationPendingRef.current = selectionId;
      setIsReferenceValidating(true);
      setValidationCompleteAnnouncement('');
      let dimensionError: string | null = null;
      try {
        dimensionError = await validateReferenceImageFile(file);
      } finally {
        if (referenceValidationPendingRef.current === selectionId) {
          referenceValidationPendingRef.current = 0;
          setIsReferenceValidating(false);
        }
      }
      if (selectionId !== referenceSelectionIdRef.current) {
        return;
      }
      if (dimensionError) {
        setErrors((current) => ({ ...current, reference: dimensionError }));
        return;
      }
      if (hadReference) {
        setValidationCompleteAnnouncement('Reference image checked and ready.');
      }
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

    if (slot === 'reference') {
      referenceSelectionIdRef.current += 1;
      referenceValidationPendingRef.current = 0;
      setIsReferenceValidating(false);
      setValidationCompleteAnnouncement('');
    }
    setErrors((current) => ({ ...current, [slot]: null }));
    setAssets((current) => ({ ...current, [slot]: null }));
    clearAnalysis();
  };

  const handleAnalyze = async () => {
    const image = assets.reference;
    if (!image || inFlightRef.current || isReferenceValidating || !canStartAnalysis(analysis, true)) {
      return;
    }

    const validationMessage = await validateReferenceImageFile(image.file);
    if (referenceValidationPendingRef.current !== 0 || referenceAssetRef.current !== image) {
      return;
    }
    if (validationMessage) {
      setErrors((current) => ({ ...current, reference: validationMessage }));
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

  const actionStatus = isReferenceValidating
    ? 'Checking the reference image…'
    : !assets.reference
      ? 'Choose a reference image to begin.'
      : analysis.status === 'analyzing'
        ? 'Analyzing the reference image…'
        : analysis.status === 'error'
          ? 'Analysis failed. Your reference is still selected.'
          : analysis.status === 'success'
            ? 'Analysis ready.'
            : 'Reference ready. Run the analysis when you are.';

  const isAnalyzing = analysis.status === 'analyzing';
  const isAnalyzeDisabled = !assets.reference || isAnalyzing || isReferenceValidating;

  return (
    <div className="relative isolate min-h-dvh overflow-x-clip bg-canvas text-ink">
      <div className="page-light-leaks" aria-hidden="true" />
      <div className="page-vignette" aria-hidden="true" />
      <div className="grain-overlay" aria-hidden="true" />

      <div className="relative z-10">
        <main className="mx-auto w-full max-w-7xl px-4 pb-24 pt-8 sm:px-6 sm:pt-12 lg:px-8 lg:pt-16">
          <section className="max-w-5xl">
            <div className="flex items-center gap-3">
              <span className="size-2 rounded-full bg-accent" aria-hidden="true" />
              <p className="text-sm font-medium text-accent">Visual reference analysis</p>
            </div>
            <h1 className="mt-6 max-w-4xl text-balance font-display text-5xl font-bold leading-[0.98] tracking-[-0.04em] text-accent sm:text-6xl lg:text-[5.5rem]">
              Every image has a visual language.
            </h1>
            <p className="mt-6 max-w-2xl text-lg leading-8 text-ink/80 sm:text-xl sm:leading-9">
              Discover the colors, light, texture and atmosphere that make an image
              distinctive.
            </p>
          </section>

          <section className="mt-12 overflow-hidden rounded-[2rem] border border-line bg-surface sm:mt-16">
            <div className="flex flex-col gap-3 border-b border-line px-5 py-5 sm:flex-row sm:items-end sm:justify-between sm:px-8 sm:py-6">
              <div>
                <h2 className="font-display text-2xl font-semibold tracking-[-0.03em] text-ink">
                  Image workspace
                </h2>
                <p className="mt-2 max-w-2xl text-sm leading-6 text-muted">
                  Reference drives the analysis. Target is kept for a later editing phase.
                </p>
              </div>
              <p className="text-xs text-muted">JPG, PNG or WEBP · max 2 MB</p>
            </div>

            <div className="p-3 sm:p-5 lg:p-6">
              <div className="grid gap-4 lg:grid-cols-12 lg:gap-5">
                <div className="lg:col-span-7">
                  <ImageUploadPanel
                    slot="reference"
                    title="Reference image"
                    hint="The aesthetic ReFrame will analyze."
                    image={assets.reference}
                    error={errors.reference}
                    onSelect={handleSelect}
                    onRemove={handleRemove}
                  />
                </div>
                <div className="lg:col-span-5">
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
              </div>

              <p
                role="note"
                className="mt-4 rounded-2xl border border-line bg-surface-sunken px-4 py-3 text-xs leading-6 text-muted sm:px-5"
              >
                <span className="font-medium text-ink">About your images:</span> Your reference
                image is sent to the ReFrame server for AI analysis. Your target image stays
                in your browser and is not uploaded.
              </p>

              <div className="mt-5 flex flex-col gap-5 rounded-[1.5rem] border border-line bg-canvas p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
                <p
                  className="sr-only"
                  role="status"
                  aria-live="polite"
                  aria-atomic="true"
                >
                  {isReferenceValidating
                    ? 'Checking the reference image…'
                    : validationCompleteAnnouncement}
                </p>
                <div className="min-w-0">
                  <p id="analyze-action-status" className="font-display text-xl font-medium leading-7 text-ink">
                    {actionStatus}
                  </p>
                  <p className="mt-1.5 text-sm leading-6 text-muted">
                    One reference produces a palette, style profile, observations, and three
                    prompts.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleAnalyze}
                  disabled={isAnalyzeDisabled}
                  aria-busy={isAnalyzing}
                  aria-describedby="analyze-action-status"
                  className="inline-flex min-h-12 w-full shrink-0 items-center justify-center gap-2.5 rounded-full bg-accent px-7 py-3.5 text-base font-semibold text-accent-ink transition-colors hover:bg-accent-soft disabled:cursor-not-allowed disabled:bg-surface-sunken disabled:text-muted/60 motion-reduce:transition-none sm:w-auto"
                >
                  {isAnalyzing && (
                    <span
                      className="size-4 animate-spin rounded-full border-2 border-accent-ink/30 border-t-accent-ink motion-reduce:animate-none"
                      aria-hidden="true"
                    />
                  )}
                  <span>
                    {isAnalyzing
                      ? 'Analyzing…'
                      : analysis.status === 'error' || analysis.status === 'success'
                        ? 'Analyze again'
                        : 'Analyze style'}
                  </span>
                  {!isAnalyzing && (
                    <span className="text-xl leading-none" aria-hidden="true">
                      →
                    </span>
                  )}
                </button>
              </div>
            </div>
          </section>

          <div className="mt-8 sm:mt-12">
            <ResultsWorkspace state={analysis} hasReference={Boolean(assets.reference)} />
          </div>
        </main>
      </div>
    </div>
  );
}
