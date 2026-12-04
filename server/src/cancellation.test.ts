import assert from 'node:assert/strict';
import { once } from 'node:events';
import {
  createServer,
  request,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, test } from 'node:test';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const originalApiKey = process.env['GEMINI_API_KEY'];
const originalFetch = globalThis.fetch;

process.env['GEMINI_API_KEY'] = 'test-key';

const { createApp } = await import('./index.js');

const imageDataUrl =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=';
const body = JSON.stringify({ image: imageDataUrl });
const missingDistDir = join(
  dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
  'tmp',
  'reframe-cancellation-missing',
);

const app = createApp({ clientDistDir: missingDistDir });

after(() => {
  globalThis.fetch = originalFetch;
  if (originalApiKey === undefined) {
    delete process.env['GEMINI_API_KEY'];
  } else {
    process.env['GEMINI_API_KEY'] = originalApiKey;
  }
});

interface ObservedServerContext {
  port: number;
  writes: string[];
  cleanupObserved: Promise<void>;
}

async function withObservedServer(
  callback: (context: ObservedServerContext) => Promise<void>,
): Promise<void> {
  const writes: string[] = [];
  let resolveCleanup!: () => void;
  const cleanupObserved = new Promise<void>((resolve) => {
    resolveCleanup = resolve;
  });

  const server = createServer((incomingRequest, response) => {
    let handlerCloseListener: ((...args: any[]) => void) | undefined;
    const originalOn = response.on;
    const originalOff = response.off;
    const originalEnd = response.end;

    response.on = function (
      this: ServerResponse,
      eventName: string | symbol,
      listener: (...args: any[]) => void,
    ) {
      if (eventName === 'close') {
        handlerCloseListener = listener;
      }
      return originalOn.call(this, eventName, listener);
    } as unknown as typeof response.on;

    response.off = function (
      this: ServerResponse,
      eventName: string | symbol,
      listener: (...args: any[]) => void,
    ) {
      const result = originalOff.call(this, eventName, listener);
      if (eventName === 'close' && listener === handlerCloseListener) {
        handlerCloseListener = undefined;
        resolveCleanup();
      }
      return result;
    } as unknown as typeof response.off;

    response.end = function (this: ServerResponse, ...args: unknown[]) {
      writes.push('end');
      return (originalEnd as (...innerArgs: unknown[]) => ServerResponse).apply(this, args);
    } as unknown as typeof response.end;

    app(incomingRequest, response);
  });

  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address() as AddressInfo;

  try {
    await callback({ port: address.port, writes, cleanupObserved });
  } finally {
    await closeServer(server);
  }
}

async function closeServer(server: Server): Promise<void> {
  const closed = new Promise<void>((resolve, reject) => {
    server.close((error) => {
      if (error) {
        reject(error);
        return;
      }
      resolve();
    });
  });
  server.closeAllConnections();
  await closed;
}

async function readAnalysisResponse(port: number): Promise<{ status: number; body: string }> {
  return await new Promise((resolve, reject) => {
    const clientRequest = request(
      {
        host: '127.0.0.1',
        port,
        path: '/api/analyze-style',
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'content-length': Buffer.byteLength(body),
        },
      },
      (response) => {
        let responseBody = '';
        response.setEncoding('utf8');
        response.on('data', (chunk: string) => {
          responseBody += chunk;
        });
        response.on('end', () => {
          resolve({ status: response.statusCode ?? 0, body: responseBody });
        });
      },
    );

    clientRequest.on('error', reject);
    clientRequest.end(body);
  });
}

function waitForAbort(signal: AbortSignal): Promise<void> {
  if (signal.aborted) {
    return Promise.resolve();
  }

  return new Promise((resolve) => {
    signal.addEventListener('abort', () => resolve(), { once: true });
  });
}

async function disconnectActiveAnalysis(): Promise<{
  upstreamSignal: AbortSignal | undefined;
  writes: string[];
}> {
  let resolveStarted!: () => void;
  const started = new Promise<void>((resolve) => {
    resolveStarted = resolve;
  });
  let upstreamSignal: AbortSignal | undefined;

  globalThis.fetch = (async (_input: string | URL | Request, init?: RequestInit) => {
    const signal = init?.signal;
    if (!signal) {
      throw new Error('missing abort signal');
    }
    upstreamSignal = signal;

    return await new Promise<Response>((_resolve, reject) => {
      const onAbort = () => reject(signal.reason);
      if (signal.aborted) {
        onAbort();
        return;
      }
      signal.addEventListener('abort', onAbort, { once: true });
      resolveStarted();
    });
  }) as typeof fetch;

  try {
    let writes: string[] = [];

    await withObservedServer(async (context) => {
      const clientRequest = request(
        {
          host: '127.0.0.1',
          port: context.port,
          path: '/api/analyze-style',
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'content-length': Buffer.byteLength(body),
          },
        },
        (response: IncomingMessage) => {
          response.resume();
        },
      );
      clientRequest.on('error', () => {});
      clientRequest.end(body);

      await started;
      if (!upstreamSignal) {
        throw new Error('missing upstream signal');
      }

      const aborted = waitForAbort(upstreamSignal);
      clientRequest.destroy();
      await aborted;
      await context.cleanupObserved;
      writes = context.writes;
    });

    return { upstreamSignal, writes };
  } finally {
    globalThis.fetch = originalFetch;
  }
}

function providerErrorResponse(): Response {
  return {
    ok: false,
    status: 429,
    json: async () => ({ error: { status: 'RESOURCE_EXHAUSTED' } }),
  } as unknown as Response;
}

test('aborts the active outbound Gemini request when the client disconnects', async () => {
  const { upstreamSignal } = await disconnectActiveAnalysis();

  assert.equal(upstreamSignal?.aborted, true);
});

test('does not attempt a response after the client disconnects', async () => {
  const { writes } = await disconnectActiveAnalysis();

  assert.deepEqual(writes, []);
});

test('does not abort after a normally completed response', async () => {
  let upstreamSignal: AbortSignal | undefined;

  globalThis.fetch = (async (_input: string | URL | Request, init?: RequestInit) => {
    upstreamSignal = init?.signal ?? undefined;
    return providerErrorResponse();
  }) as typeof fetch;

  try {
    await withObservedServer(async (context) => {
      const response = await readAnalysisResponse(context.port);
      await context.cleanupObserved;

      assert.equal(response.status, 502);
      assert.deepEqual(JSON.parse(response.body), {
        ok: false,
        error: 'gemini_rate_limited',
      });
      assert.equal(context.writes.length, 1);
      assert.equal(upstreamSignal?.aborted, false);
    });
  } finally {
    globalThis.fetch = originalFetch;
  }
});
