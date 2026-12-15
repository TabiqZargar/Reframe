import { useEffect, useState, useSyncExternalStore } from 'react';
import { writeToBrowserClipboard } from '../lib/clipboard';
import {
  CopyFeedback,
  getCopyAnnouncement,
  getCopyButtonLabel,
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
      ? 'border-accent bg-accent text-accent-ink'
      : status === 'error'
        ? 'border-danger/40 bg-danger/10 text-danger'
        : size === 'compact'
          ? 'border-line bg-transparent text-muted hover:border-accent/40 hover:text-accent'
          : 'border-accent/40 bg-accent/10 text-accent hover:border-accent hover:bg-accent hover:text-accent-ink';
  const sizeClasses =
    size === 'compact' ? 'px-2.5 py-1 text-[10px]' : 'px-3.5 py-2 text-xs';
  const buttonLabel = getCopyButtonLabel(label, status);
  const announcement = getCopyAnnouncement(label, status);

  return (
    <span className="inline-flex shrink-0 flex-col items-end gap-1">
      <button
        type="button"
        onClick={() => {
          void feedback.copy(text);
        }}
        aria-label={buttonLabel}
        aria-busy={isBusy}
        disabled={isBusy}
        className={`shrink-0 whitespace-nowrap rounded-full border font-medium transition-colors motion-reduce:transition-none ${sizeClasses} ${statusClasses} ${
          isBusy ? 'cursor-wait opacity-70' : ''
        } ${className}`}
      >
        <span aria-hidden="true">{getCopyButtonText(status)}</span>
      </button>
      {status === 'error' && (
        <span className="text-[10px] leading-tight text-danger/80" aria-hidden="true">
          Copy manually
        </span>
      )}
      <span className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {announcement}
      </span>
    </span>
  );
}
