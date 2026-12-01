import assert from 'node:assert/strict';
import test from 'node:test';
import type { ClipboardWriter } from './clipboard';
import {
  COPY_ERROR_DURATION_MS,
  COPY_SUCCESS_DURATION_MS,
  ClipboardWriteQueue,
  CopyFeedback,
  getCopyAnnouncement,
  getCopyButtonLabel,
  getCopyButtonText,
} from './copy-feedback.js';

class FakeScheduler {
  private nextId = 1;
  private readonly callbacks = new Map<number, { callback: () => void; delay: number }>();

  schedule = (callback: () => void, delay: number): number => {
    const id = this.nextId;
    this.nextId += 1;
    this.callbacks.set(id, { callback, delay });
    return id;
  };

  cancel = (handle: unknown): void => {
    this.callbacks.delete(handle as number);
  };

  get pending(): Array<{ callback: () => void; delay: number }> {
    return Array.from(this.callbacks.values());
  }

  runNext(): void {
    const entry = this.callbacks.entries().next();
    if (entry.done) {
      throw new Error('No scheduled copy feedback to run');
    }

    const [id, { callback }] = entry.value;
    this.callbacks.delete(id);
    callback();
  }
}

function createFeedback(
  write: ClipboardWriter,
  scheduler = new FakeScheduler(),
  queue = new ClipboardWriteQueue(),
) {
  return {
    feedback: new CopyFeedback({
      write,
      schedule: scheduler.schedule,
      cancelSchedule: scheduler.cancel,
      queue,
    }),
    scheduler,
    queue,
  };
}

function flush(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve));
}

function createDeferredClipboard() {
  const calls: string[] = [];
  const pending: Array<{
    text: string;
    resolve: () => void;
    reject: (error: unknown) => void;
  }> = [];
  let clipboard: string | null = null;

  const write: ClipboardWriter = (text) => {
    calls.push(text);
    return new Promise<void>((resolve, reject) => {
      pending.push({
        text,
        resolve: () => {
          clipboard = text;
          resolve();
        },
        reject,
      });
    });
  };

  return {
    write,
    calls,
    pending,
    getClipboard: () => clipboard,
  };
}

function createDeferredWrite() {
  const written: string[] = [];
  const resolvers: Array<() => void> = [];
  let shouldResolve = false;

  const write: ClipboardWriter = (text) => {
    written.push(text);
    return new Promise<void>((resolve) => {
      if (shouldResolve) {
        resolve();
        return;
      }

      resolvers.push(resolve);
    });
  };

  return {
    write,
    written,
    resolve: () => {
      shouldResolve = true;
      for (const resolve of resolvers.splice(0)) {
        resolve();
      }
    },
  };
}

test('successful copying writes exact text and resets success feedback', async () => {
  let written: string | null = null;
  const exact = 'Exact prompt.\n  Keep this spacing.  ';
  const { feedback, scheduler } = createFeedback(async (text) => {
    written = text;
  });

  assert.deepEqual(feedback.getSnapshot(), { status: 'idle' });
  assert.equal(await feedback.copy(exact), 'copied');
  assert.equal(written, exact);
  assert.equal(feedback.getSnapshot().status, 'copied');
  assert.equal(scheduler.pending.length, 1);
  assert.equal(scheduler.pending[0].delay, COPY_SUCCESS_DURATION_MS);

  scheduler.runNext();
  assert.equal(feedback.getSnapshot().status, 'idle');
});

test('clipboard failures report an error instead of success', async () => {
  const { feedback, scheduler } = createFeedback(async () => {
    throw new Error('denied');
  });

  assert.equal(await feedback.copy('prompt'), 'error');
  assert.equal(feedback.getSnapshot().status, 'error');
  assert.equal(scheduler.pending.length, 1);
  assert.equal(scheduler.pending[0].delay, COPY_ERROR_DURATION_MS);

  scheduler.runNext();
  assert.equal(feedback.getSnapshot().status, 'idle');
});

test('overlapping copy operations are ignored while one is in flight', async () => {
  const deferred = createDeferredWrite();
  const { feedback, scheduler } = createFeedback(deferred.write);

  const first = feedback.copy('first prompt');
  assert.equal(feedback.getSnapshot().status, 'copying');
  assert.equal(await feedback.copy('second prompt'), 'copying');
  assert.deepEqual(deferred.written, ['first prompt']);

  deferred.resolve();
  await first;
  assert.equal(feedback.getSnapshot().status, 'copied');
  assert.deepEqual(deferred.written, ['first prompt']);
  assert.equal(scheduler.pending.length, 1);
});

test('copy feedback state is independent across instances', async () => {
  const first = createFeedback(async () => {});
  const second = createFeedback(async () => {
    throw new Error('denied');
  });

  await first.feedback.copy('first');
  assert.equal(first.feedback.getSnapshot().status, 'copied');
  assert.equal(second.feedback.getSnapshot().status, 'idle');

  await second.feedback.copy('second');
  assert.equal(first.feedback.getSnapshot().status, 'copied');
  assert.equal(second.feedback.getSnapshot().status, 'error');

  first.scheduler.runNext();
  assert.equal(first.feedback.getSnapshot().status, 'idle');
  assert.equal(second.feedback.getSnapshot().status, 'error');
});

test('reset clears pending feedback and invalidates an in-flight copy', async () => {
  const deferred = createDeferredWrite();
  const { feedback, scheduler } = createFeedback(deferred.write);

  const copy = feedback.copy('prompt');
  feedback.reset();
  deferred.resolve();
  await copy;

  assert.equal(feedback.getSnapshot().status, 'idle');
  assert.equal(scheduler.pending.length, 0);
});

test('deactivation prevents a late clipboard result from showing success', async () => {
  const deferred = createDeferredWrite();
  const { feedback, scheduler } = createFeedback(deferred.write);

  const copy = feedback.copy('prompt');
  feedback.deactivate();
  deferred.resolve();
  await copy;

  assert.notEqual(feedback.getSnapshot().status, 'copied');
  assert.equal(scheduler.pending.length, 0);
});

test('deactivation clears pending feedback timers before reset reactivates idle state', async () => {
  const { feedback, scheduler } = createFeedback(async () => {});

  await feedback.copy('prompt');
  assert.equal(feedback.getSnapshot().status, 'copied');
  assert.equal(scheduler.pending.length, 1);

  feedback.deactivate();
  assert.equal(scheduler.pending.length, 0);

  feedback.activate();
  feedback.reset();
  assert.equal(feedback.getSnapshot().status, 'idle');
});

test('shared queue serializes writes across independent feedback instances', async () => {
  const queue = new ClipboardWriteQueue();
  const clipboard = createDeferredClipboard();
  const first = createFeedback(clipboard.write, new FakeScheduler(), queue);
  const second = createFeedback(clipboard.write, new FakeScheduler(), queue);

  const firstCopy = first.feedback.copy('first');
  await flush();
  assert.deepEqual(clipboard.calls, ['first']);
  assert.equal(first.feedback.getSnapshot().status, 'copying');

  const secondCopy = second.feedback.copy('second');
  await flush();
  assert.deepEqual(clipboard.calls, ['first']);
  assert.equal(second.feedback.getSnapshot().status, 'copying');

  clipboard.pending[0]?.resolve();
  await firstCopy;
  await flush();
  assert.deepEqual(clipboard.calls, ['first', 'second']);

  clipboard.pending[1]?.resolve();
  await secondCopy;

  assert.equal(first.feedback.getSnapshot().status, 'copied');
  assert.equal(second.feedback.getSnapshot().status, 'copied');
  assert.equal(clipboard.getClipboard(), 'second');
});

test('later serialized writes cannot start or resolve before earlier writes settle', async () => {
  const queue = new ClipboardWriteQueue();
  const events: string[] = [];
  let resolveFirst!: () => void;
  let resolveSecond!: () => void;

  const first = queue.run(
    () =>
      new Promise<void>((resolve) => {
        events.push('first:start');
        resolveFirst = () => {
          events.push('first:end');
          resolve();
        };
      }),
  );
  const second = queue.run(
    () =>
      new Promise<void>((resolve) => {
        events.push('second:start');
        resolveSecond = () => {
          events.push('second:end');
          resolve();
        };
      }),
  );

  await flush();
  assert.deepEqual(events, ['first:start']);

  resolveFirst();
  await flush();
  assert.deepEqual(events, ['first:start', 'first:end', 'second:start']);

  resolveSecond();
  await Promise.all([first, second]);
  assert.deepEqual(events, ['first:start', 'first:end', 'second:start', 'second:end']);
});

test('a rejected queue task does not block subsequent writes', async () => {
  const queue = new ClipboardWriteQueue();
  const events: string[] = [];

  const first = queue.run(async () => {
    events.push('first');
    throw new Error('denied');
  });
  const second = queue.run(async () => {
    events.push('second');
    return 'ok';
  });

  await assert.rejects(first, /denied/);
  assert.equal(await second, 'ok');
  assert.deepEqual(events, ['first', 'second']);
});

test('a rejected clipboard write does not permanently block later serialized writes', async () => {
  const queue = new ClipboardWriteQueue();
  const clipboard = createDeferredClipboard();
  const first = createFeedback(clipboard.write, new FakeScheduler(), queue);
  const second = createFeedback(clipboard.write, new FakeScheduler(), queue);

  const firstCopy = first.feedback.copy('first');
  await flush();
  clipboard.pending[0]?.reject(new Error('denied'));
  await firstCopy;
  assert.equal(first.feedback.getSnapshot().status, 'error');

  const secondCopy = second.feedback.copy('second');
  await flush();
  assert.deepEqual(clipboard.calls, ['first', 'second']);

  clipboard.pending[1]?.resolve();
  await secondCopy;
  assert.equal(second.feedback.getSnapshot().status, 'copied');
  assert.equal(clipboard.getClipboard(), 'second');
});

test('reset while a write is pending serializes the next copy after it', async () => {
  const queue = new ClipboardWriteQueue();
  const clipboard = createDeferredClipboard();
  const { feedback } = createFeedback(clipboard.write, new FakeScheduler(), queue);

  const first = feedback.copy('old');
  await flush();
  assert.deepEqual(clipboard.calls, ['old']);

  feedback.reset();
  const second = feedback.copy('new');
  await flush();
  assert.deepEqual(clipboard.calls, ['old']);

  clipboard.pending[0]?.resolve();
  await first;
  assert.equal(feedback.getSnapshot().status, 'copying');

  await flush();
  assert.deepEqual(clipboard.calls, ['old', 'new']);

  clipboard.pending[1]?.resolve();
  await second;
  assert.equal(feedback.getSnapshot().status, 'copied');
  assert.equal(clipboard.getClipboard(), 'new');
});

test('copy button text and labels reflect feedback state', () => {
  assert.equal(getCopyButtonText('idle'), 'Copy');
  assert.equal(getCopyButtonText('copying'), 'Copying…');
  assert.equal(getCopyButtonText('copied'), 'Copied');
  assert.equal(getCopyButtonText('error'), 'Failed');

  assert.equal(getCopyButtonLabel('Copy #AABBCC', 'idle'), 'Copy #AABBCC');
  assert.equal(getCopyButtonLabel('Copy #AABBCC', 'copying'), 'Copying #AABBCC');
  assert.equal(getCopyButtonLabel('Copy #AABBCC', 'copied'), 'Copied #AABBCC');
  assert.equal(
    getCopyButtonLabel('Copy #AABBCC', 'error'),
    'Copy failed for #AABBCC. Try again.',
  );
});

test('copy announcements cover progress, success, failure, and manual fallback', () => {
  assert.equal(getCopyAnnouncement('Copy #AABBCC', 'idle'), '');
  assert.equal(getCopyAnnouncement('Copy #AABBCC', 'copying'), 'Copying #AABBCC');
  assert.equal(getCopyAnnouncement('Copy #AABBCC', 'copied'), 'Copied #AABBCC');
  assert.equal(
    getCopyAnnouncement('Copy #AABBCC', 'error'),
    'Copy failed for #AABBCC. Try again. Select the text and copy it manually.',
  );
});
