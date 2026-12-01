import { useEffect, useState, useSyncExternalStore } from 'react';
import { writeToBrowserClipboard } from '../lib/clipboard';
import {
  CopyFeedback,
  getCopyAnnouncement,
  getCopyButtonText,
} from '../lib/copy-feedback';

interface CopyButtonProps {
  text: string;
  label: string;
  size?: 'default' | 'compact';
  className?: string;
  active?: boolean;
}

export function CopyButton({
  text,
  label,
  size = 'default',
  className = '',
  active = true,
}: CopyButtonProps) {
  const [feedback] = useState(
    () => new CopyFeedback({ write: writeToBrowserClipboard }),
  );
  const snapshot = useSyncExternalStore(
    feedback.subscribe,
    feedback.getSnapshot,
    feedback.getSnapshot,
  );
  const status = snapshot.status;
  const isBusy = status === 'copying';

  useEffect(() => {
    if (!active) {
      feedback.deactivate();
      return;
    }

    feedback.activate();
    feedback.reset();

    return () => {
      feedback.deactivate();
    };
  }, [active, feedback, text]);

  const statusClasses =
    status === 'copied'
      ? 'border-accent/60 text-accent'
      : status === 'error'
        ? 'border-red-300/50 text-red-300'
        : 'border-line text-muted hover:border-accent hover:text-accent';
  const sizeClasses =
    size === 'compact' ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs';
  const announcement = getCopyAnnouncement(label, status);

  return (
    <span className="inline-flex shrink-0 flex-col items-end gap-1">
      <button
        type="button"
        onClick={() => {
          void feedback.copy(text);
        }}
        aria-label={label}
        aria-busy={isBusy}
        aria-disabled={isBusy}
        className={`shrink-0 whitespace-nowrap rounded border transition-colors motion-reduce:transition-none ${sizeClasses} ${statusClasses} ${
          isBusy ? 'cursor-wait opacity-70' : ''
        } ${className}`}
      >
        {getCopyButtonText(status)}
      </button>
      {status === 'error' && (
        <span className="text-[10px] leading-tight text-red-300" aria-hidden="true">
          Copy manually
        </span>
      )}
      <span className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {announcement}
      </span>
    </span>
  );
}
