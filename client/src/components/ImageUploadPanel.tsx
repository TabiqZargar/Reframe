import { useId, useRef } from 'react';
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
  const headingId = useId();
  const errorId = useId();
  const isReference = slot === 'reference';

  const openPicker = () => inputRef.current?.click();

  return (
    <section
      aria-labelledby={headingId}
      className={`flex min-w-0 flex-col rounded-[1.75rem] border p-3 sm:p-4 ${
        isReference ? 'border-accent/40 bg-accent-wash' : 'border-line bg-surface-raised'
      }`}
    >
      <div className="mb-3 flex items-start gap-3 px-1 pt-1">
        <span
          className={`mt-1 h-10 w-1 rounded-full ${isReference ? 'bg-accent' : 'bg-line-strong'}`}
          aria-hidden="true"
        />
        <div>
          <p className={`text-xs font-medium ${isReference ? 'text-accent' : 'text-muted'}`}>
            {isReference ? 'Primary reference' : 'Optional target'}
          </p>
          <h3
            id={headingId}
            className="mt-1 font-display text-2xl font-semibold tracking-[-0.03em] text-ink"
          >
            {title}
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-muted">{hint}</p>
        </div>
      </div>

      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        aria-hidden="true"
        tabIndex={-1}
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
        <div className="relative aspect-[4/3] overflow-hidden rounded-[1.25rem] border border-white/10 bg-black">
          <img src={image.url} alt={`${title} preview`} className="size-full object-cover" />
          <span className="absolute left-3 top-3 rounded-full bg-canvas px-2.5 py-1 text-[11px] font-medium text-ink">
            {isReference ? 'Reference' : 'Target'}
          </span>
          <div className="absolute inset-x-3 bottom-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/10 bg-canvas p-3 sm:flex-nowrap">
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-ink">{image.name}</p>
              <p className="mt-0.5 text-[11px] text-muted">{formatBytes(image.size)}</p>
            </div>
            <div className="flex shrink-0 gap-1.5">
              <button
                type="button"
                onClick={openPicker}
                aria-label={`Replace ${title}`}
                aria-describedby={error ? errorId : undefined}
                className="rounded-full border border-white/10 bg-surface px-3 py-1.5 text-[11px] font-medium text-ink transition-colors hover:border-accent/50 hover:text-accent motion-reduce:transition-none"
              >
                Replace
              </button>
              <button
                type="button"
                onClick={() => onRemove(slot)}
                aria-label={`Remove ${title}`}
                className="rounded-full border border-white/10 bg-surface px-3 py-1.5 text-[11px] font-medium text-muted transition-colors hover:border-danger/50 hover:text-danger motion-reduce:transition-none"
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
          aria-describedby={error ? errorId : undefined}
          className={`group flex aspect-[4/3] w-full flex-col items-center justify-center gap-4 rounded-[1.25rem] border border-dashed px-5 text-center transition-colors motion-reduce:transition-none ${
            isReference
              ? 'border-accent/30 bg-accent/5 hover:border-accent/60 hover:bg-accent/10'
              : 'border-line-strong bg-surface-sunken hover:border-white/25 hover:bg-surface'
          }`}
        >
          <span
            className={`flex size-14 items-center justify-center rounded-full border text-2xl font-light leading-none transition-colors motion-reduce:transition-none ${
              isReference
                ? 'border-accent/30 bg-accent/10 text-accent'
                : 'border-line bg-surface text-muted group-hover:border-accent/30 group-hover:text-accent'
            }`}
            aria-hidden="true"
          >
            +
          </span>
          <span>
            <span className="block font-display text-lg font-medium text-ink">
              Choose {slot} image
            </span>
            <span className="mt-1.5 block text-xs text-muted">
              JPG, PNG or WEBP · up to 2 MB
            </span>
          </span>
        </button>
      )}

      <p className="mt-3 px-1 text-[11px] leading-5 text-muted">
        {isReference ? 'Used for analysis. ' : 'Stays in your browser. '}JPG, PNG, or WEBP, up to 2 MB.
      </p>

      {error && (
        <p
          id={errorId}
          className="mt-3 rounded-2xl border border-danger/30 bg-danger/10 px-4 py-3 text-xs leading-relaxed text-danger"
          role="alert"
        >
          {error}
        </p>
      )}
    </section>
  );
}
