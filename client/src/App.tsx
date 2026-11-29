import { useEffect, useState } from 'react';
import { BrandHeader } from './components/BrandHeader';
import { ImageUploadPanel } from './components/ImageUploadPanel';
import { ResultsPlaceholder } from './components/ResultsPlaceholder';
import { validateImageFile } from './lib/images';
import type { ImageSlot, SelectedImage } from './types';

type Assets = Record<ImageSlot, SelectedImage | null>;
type Errors = Record<ImageSlot, string | null>;

const initialAssets: Assets = { reference: null, target: null };
const initialErrors: Errors = { reference: null, target: null };

export default function App() {
  const [assets, setAssets] = useState<Assets>(initialAssets);
  const [errors, setErrors] = useState<Errors>(initialErrors);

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

  const handleSelect = (slot: ImageSlot, file: File) => {
    const message = validateImageFile(file);

    if (message) {
      setErrors((current) => ({ ...current, [slot]: message }));
      return;
    }

    setErrors((current) => ({ ...current, [slot]: null }));
    setAssets((current) => ({
      ...current,
      [slot]: {
        file,
        url: URL.createObjectURL(file),
        name: file.name,
        size: file.size,
      },
    }));
  };

  const handleRemove = (slot: ImageSlot) => {
    setErrors((current) => ({ ...current, [slot]: null }));
    setAssets((current) => ({ ...current, [slot]: null }));
  };

  const ready = Boolean(assets.reference && assets.target);

  return (
    <div className="min-h-dvh bg-canvas text-ink">
      <BrandHeader />

      <main className="mx-auto max-w-6xl px-6 pb-16 pt-12">
        <div className="max-w-3xl">
          <p className="text-xs font-medium uppercase tracking-[0.2em] text-accent">
            Aesthetic transfer, locally
          </p>
          <h1 className="mt-4 text-4xl font-semibold leading-tight tracking-tight text-ink sm:text-5xl">
            Take the look of one image. Apply it to another.
          </h1>
          <p className="mt-4 text-base leading-relaxed text-muted">
            Choose a reference for its color, texture, and mood, then pick the target
            photo you want to reframe. Everything stays in your browser for now.
          </p>
        </div>

        <div className="mt-10 grid gap-5 lg:grid-cols-2">
          <ImageUploadPanel
            slot="reference"
            title="Reference image"
            hint="The aesthetic you want to extract."
            image={assets.reference}
            error={errors.reference}
            onSelect={handleSelect}
            onRemove={handleRemove}
          />
          <ImageUploadPanel
            slot="target"
            title="Target image"
            hint="The photo that will receive the look."
            image={assets.target}
            error={errors.target}
            onSelect={handleSelect}
            onRemove={handleRemove}
          />
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-4 rounded-lg border border-line bg-surface-raised px-5 py-4">
          <p className="text-sm text-muted">
            {ready
              ? 'Both images are set. Transfer is coming next.'
              : 'Select both images to enable the transfer.'}
          </p>
          <button
            type="button"
            disabled={!ready}
            className="rounded-md bg-accent px-5 py-2.5 text-sm font-semibold text-accent-ink transition-opacity disabled:cursor-not-allowed disabled:bg-surface disabled:text-muted disabled:opacity-70"
          >
            Transfer Style
          </button>
        </div>

        <div className="mt-5">
          <ResultsPlaceholder ready={ready} />
        </div>
      </main>
    </div>
  );
}
