import { copyWithFeedback, type ClipboardWriter } from './clipboard';

export type CopyStatus = 'idle' | 'copying' | 'copied' | 'error';

export interface CopyFeedbackSnapshot {
  status: CopyStatus;
}

export const COPY_SUCCESS_DURATION_MS = 2000;
export const COPY_ERROR_DURATION_MS = 3000;

type TimerHandle = unknown;

export class ClipboardWriteQueue {
  private tail: Promise<void> = Promise.resolve();

  run<T>(task: () => Promise<T>): Promise<T> {
    const result = this.tail.then(task);
    this.tail = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }
}

export const sharedClipboardWriteQueue = new ClipboardWriteQueue();

interface CopyFeedbackOptions {
  write: ClipboardWriter;
  successDurationMs?: number;
  errorDurationMs?: number;
  schedule?: (callback: () => void, delay: number) => TimerHandle;
  cancelSchedule?: (handle: TimerHandle) => void;
  queue?: ClipboardWriteQueue;
}

export class CopyFeedback {
  private snapshot: CopyFeedbackSnapshot = { status: 'idle' };
  private readonly listeners = new Set<() => void>();
  private operation = 0;
  private timer: TimerHandle | null = null;
  private active = true;
  private readonly write: ClipboardWriter;
  private readonly successDurationMs: number;
  private readonly errorDurationMs: number;
  private readonly schedule: (callback: () => void, delay: number) => TimerHandle;
  private readonly cancelSchedule: (handle: TimerHandle) => void;
  private readonly queue: ClipboardWriteQueue;

  constructor(options: CopyFeedbackOptions) {
    this.write = options.write;
    this.successDurationMs = options.successDurationMs ?? COPY_SUCCESS_DURATION_MS;
    this.errorDurationMs = options.errorDurationMs ?? COPY_ERROR_DURATION_MS;
    this.schedule =
      options.schedule ?? ((callback, delay) => setTimeout(callback, delay));
    this.cancelSchedule =
      options.cancelSchedule ??
      ((handle) => clearTimeout(handle as ReturnType<typeof setTimeout>));
    this.queue = options.queue ?? sharedClipboardWriteQueue;
  }

  getSnapshot = (): CopyFeedbackSnapshot => this.snapshot;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  activate = (): void => {
    this.active = true;
  };

  deactivate = (): void => {
    this.active = false;
    this.operation += 1;
    this.clearTimer();
  };

  reset = (): void => {
    this.operation += 1;
    this.clearTimer();
    this.setStatus('idle');
  };

  copy = async (text: string): Promise<CopyStatus> => {
    if (!this.active || this.snapshot.status === 'copying') {
      return this.snapshot.status;
    }

    this.clearTimer();
    const operation = ++this.operation;
    this.setStatus('copying');

    const copied = await this.queue.run(() => copyWithFeedback(text, this.write));
    if (!this.active || operation !== this.operation) {
      return this.snapshot.status;
    }

    this.setStatus(copied ? 'copied' : 'error');
    const delay = copied ? this.successDurationMs : this.errorDurationMs;
    this.timer = this.schedule(() => {
      if (!this.active || operation !== this.operation) {
        return;
      }

      this.timer = null;
      this.setStatus('idle');
    }, delay);

    return this.snapshot.status;
  };

  private setStatus(status: CopyStatus): void {
    if (this.snapshot.status === status) {
      return;
    }

    this.snapshot = { status };
    for (const listener of this.listeners) {
      listener();
    }
  }

  private clearTimer(): void {
    if (this.timer === null) {
      return;
    }

    this.cancelSchedule(this.timer);
    this.timer = null;
  }
}

export function getCopyButtonText(status: CopyStatus): string {
  switch (status) {
    case 'idle':
      return 'Copy';
    case 'copying':
      return 'Copying…';
    case 'copied':
      return 'Copied';
    case 'error':
      return 'Failed';
  }
}

export function getCopyButtonLabel(label: string, status: CopyStatus): string {
  const subject = label.startsWith('Copy ') ? label.slice(5) : label;

  switch (status) {
    case 'idle':
      return label;
    case 'copying':
      return `Copying ${subject}`;
    case 'copied':
      return `Copied ${subject}`;
    case 'error':
      return `Copy failed for ${subject}. Try again.`;
  }
}

export function getCopyAnnouncement(label: string, status: CopyStatus): string {
  if (status === 'idle') {
    return '';
  }

  const message = getCopyButtonLabel(label, status);
  return status === 'error'
    ? `${message} Select the text and copy it manually.`
    : message;
}
