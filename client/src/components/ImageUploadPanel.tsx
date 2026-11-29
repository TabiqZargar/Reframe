import { useRef } from 'react';
import { formatBytes } from '../lib/images';
import type { ImageSlot, SelectedImage } from '../types';

interface ImageUploadPanelProps {
  slot: ImageSlot;
  title: string;
  hint: string;
  image: SelectedImage | null;
  error: string | null;
  onSelect: (slot: ImageSlot, file: File) => void;
  onRemove: (slot: ImageSlot) => void;
}

export function ImageUploadPanel({
  slot,
  title,
  hint,
  image,
  error,
  onSelect,
  onRemove,
}: ImageUploadPanelProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  const openPicker = () => inputRef.current?.click();

  return (
    <section className="flex min-w-0 flex-col rounded-lg border border-line bg-surface p-5">
      <div className="mb-4 flex items-start justify-between gap-4">
        <div>
          <p className="text-xs font-medium uppercase tracking-[0.16em] text-accent">
            {slot === 'reference' ? '01 / Source' : '02 / Destination'}
          </p>
          <h2 className="mt-1 text-lg font-semibold text-ink">{title}</h2>
          <p className="mt-1 text-sm text-muted">{hint}</p>
        </div>
        {image && (
          <span className="shrink-0 rounded border border-line px-2 py-1 text-[11px] text-muted">
            Selected
          </span>
        )}
      </div>

      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) {
            onSelect(slot, file);
          }
          event.target.value = '';
        }}
      />

      {image ? (
        <div className="relative aspect-[4/3] overflow-hidden rounded-md border border-line bg-canvas">
          <img
            src={image.url}
            alt={`${title} preview`}
            className="size-full object-contain"
          />
          <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-3 border-t border-line bg-canvas/90 px-3 py-2">
            <div className="min-w-0">
              <p className="truncate text-sm text-ink">{image.name}</p>
              <p className="text-xs text-muted">{formatBytes(image.size)}</p>
            </div>
            <div className="flex shrink-0 gap-2">
              <button
                type="button"
                onClick={openPicker}
                className="rounded border border-line px-3 py-1.5 text-xs text-ink transition-colors hover:border-accent hover:text-accent"
              >
                Replace
              </button>
              <button
                type="button"
                onClick={() => onRemove(slot)}
                className="rounded border border-line px-3 py-1.5 text-xs text-muted transition-colors hover:border-red-400/60 hover:text-red-300"
              >
                Remove
              </button>
            </div>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={openPicker}
          className="group flex aspect-[4/3] w-full flex-col items-center justify-center gap-3 rounded-md border border-dashed border-line bg-canvas text-center transition-colors hover:border-accent/70"
        >
          <span className="flex size-11 items-center justify-center rounded-md border border-line bg-surface-raised text-lg text-muted group-hover:text-accent">
            +
          </span>
          <span className="text-sm font-medium text-ink">Choose {slot} image</span>
          <span className="text-xs text-muted">JPG, PNG or WEBP · up to 10 MB</span>
        </button>
      )}

      {error && (
        <p className="mt-3 text-xs text-red-300" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
