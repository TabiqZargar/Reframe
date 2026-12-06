import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import {
  createServer,
  request,
  type Server,
  type ServerResponse,
} from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Express } from 'express';

const originalApiKey = process.env['GEMINI_API_KEY'];
const originalFetch = globalThis.fetch;

process.env['GEMINI_API_KEY'] = 'test-key';

const { createApp } = await import('./index.js');

const imageDataUrl =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=';
const analysisBody = JSON.stringify({ image: imageDataUrl });
const tempRoot = join(
  dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
  'tmp',
);
const missingDistDir = join(tempRoot, 'reframe-concurrency-missing');
let builtDistDir = '';

before(() => {
  mkdirSync(tempRoot, { recursive: true });
  rmSync(missingDistDir, { recursive: true, force: true });
  builtDistDir = mkdtempSync(join(tempRoot, 'reframe-concurrency-'));
  writeFileSync(
    join(builtDistDir, 'index.html'),
    '<!doctype html><html><body>Reframe</body></html>',
  );
  writeFileSync(join(builtDistDir, 'app.js'), 'console.log("reframe");');
});

after(() => {
  globalThis.fetch = originalFetch;
  if (originalApiKey === undefined) {
    delete process.env['GEMINI_API_KEY'];
  } else {
    process.env['GEMINI_API_KEY'] = originalApiKey;
  }
  rmSync(builtDistDir, { recursive: true, force: true });
});

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (reason?: unknown) => void;
}

function createDeferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((promiseResolve, promiseReject) => {
    resolve = promiseResolve as (value: T) => void;
    reject = promiseReject;
  });

  return { promise, resolve, reject };
}

interface TestServerContext {
  port: number;
  waitForCleanup: () => Promise<void>;
}

async function withTestServer(
  app: Express,
  callback: (context: TestServerContext) => Promise<void>,
): Promise<void> {
  let completedCleanups = 0;
  const cleanupWaiters: Array<() => void> = [];

  const server = createServer((incomingRequest, response) => {
    let handlerCloseListener: ((...args: any[]) => void) | undefined;
    const originalOn = response.on;
    const originalOff = response.off;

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
        const waiter = cleanupWaiters.shift();
        if (waiter) {
          waiter();
        } else {
          completedCleanups += 1;
        }
      }
      return result;
    } as unknown as typeof response.off;

    app(incomingRequest, response);
  });

  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address() as AddressInfo;

  const waitForCleanup = (): Promise<void> => {
    if (completedCleanups > 0) {
      completedCleanups -= 1;
      return Promise.resolve();
    }

    return new Promise<void>((resolve) => {
      cleanupWaiters.push(resolve);
    });
  };

  try {
    await callback({ port: address.port, waitForCleanup });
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

async function waitForCleanups(
  context: TestServerContext,
  count: number,
): Promise<void> {
  for (let index = 0; index < count; index += 1) {
    await context.waitForCleanup();
  }
}

interface HttpResponse {
  status: number;
  body: string;
}

interface StartedRequest {
  response: Promise<HttpResponse>;
  destroy: () => void;
}

function startAnalysisRequest(
  port: number,
  requestBody = analysisBody,
): StartedRequest {
  let resolveResponse!: (value: HttpResponse) => void;
  let rejectResponse!: (reason?: unknown) => void;
  const response = new Promise<HttpResponse>((resolve, reject) => {
    resolveResponse = resolve;
    rejectResponse = reject;
  });

  const clientRequest = request(
    {
      host: '127.0.0.1',
      port,
      path: '/api/analyze-style',
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'content-length': Buffer.byteLength(requestBody),
      },
    },
    (incomingResponse) => {
      let responseBody = '';
      incomingResponse.setEncoding('utf8');
      incomingResponse.on('data', (chunk: string) => {
        responseBody += chunk;
      });
      incomingResponse.on('end', () => {
        resolveResponse({
          status: incomingResponse.statusCode ?? 0,
          body: responseBody,
        });
      });
    },
  );

  clientRequest.on('error', rejectResponse);
  clientRequest.end(requestBody);

  return {
    response,
    destroy: () => clientRequest.destroy(),
  };
}

async function postAnalysis(
  port: number,
  requestBody = analysisBody,
): Promise<HttpResponse> {
  return await startAnalysisRequest(port, requestBody).response;
}

async function getPath(port: number, path: string): Promise<HttpResponse> {
  return await new Promise((resolve, reject) => {
    const clientRequest = request(
      {
        host: '127.0.0.1',
        port,
        path,
        method: 'GET',
      },
      (incomingResponse) => {
        let responseBody = '';
        incomingResponse.setEncoding('utf8');
        incomingResponse.on('data', (chunk: string) => {
          responseBody += chunk;
        });
        incomingResponse.on('end', () => {
          resolve({
            status: incomingResponse.statusCode ?? 0,
            body: responseBody,
          });
        });
      },
    );

    clientRequest.on('error', reject);
    clientRequest.end();
  });
}

function providerErrorResponse(): Response {
  return {
    ok: false,
    status: 429,
    json: async () => ({ error: { status: 'RESOURCE_EXHAUSTED' } }),
  } as unknown as Response;
}

function invalidArgumentResponse(): Response {
  return {
    ok: false,
    status: 400,
    json: async () => ({
      error: {
        code: 400,
        status: 'INVALID_ARGUMENT',
        message: 'synthetic diagnostic',
      },
    }),
  } as unknown as Response;
}

interface PendingFetch {
  started: Promise<void>;
  aborted: Promise<void>;
  release: () => void;
  calls: () => number;
}

function installPendingFetch(): PendingFetch {
  const started = createDeferred<void>();
  const released = createDeferred<void>();
  const aborted = createDeferred<void>();
  let callCount = 0;

  globalThis.fetch = (async (
    _input: string | URL | Request,
    init?: RequestInit,
  ) => {
    callCount += 1;
    const signal = init?.signal;

    if (!signal) {
      throw new Error('missing abort signal');
    }

    const onAbort = () => {
      aborted.resolve(undefined);
      released.reject(signal.reason);
    };

    if (signal.aborted) {
      onAbort();
      throw signal.reason;
    }

    signal.addEventListener('abort', onAbort, { once: true });
    started.resolve(undefined);
    await released.promise;
    return providerErrorResponse();
  }) as typeof fetch;

  return {
    started: started.promise,
    aborted: aborted.promise,
    release: () => released.resolve(undefined),
    calls: () => callCount,
  };
}

test('validates maxConcurrentAnalyses as a positive integer', () => {
  for (const value of [
    0,
    -1,
    1.5,
    Number.NaN,
    Number.POSITIVE_INFINITY,
  ]) {
    assert.throws(
      () =>
        createApp({
          clientDistDir: missingDistDir,
          maxConcurrentAnalyses: value,
        }),
      RangeError,
    );
  }

  assert.doesNotThrow(() => {
    createApp({
      clientDistDir: missingDistDir,
      maxConcurrentAnalyses: 1,
    });
  });
});

test(
  'rejects a second analysis immediately when the only slot is busy',
  { timeout: 5000 },
  async () => {
    const pending = installPendingFetch();

    try {
      const app = createApp({
        clientDistDir: missingDistDir,
        maxConcurrentAnalyses: 1,
      });

      await withTestServer(app, async (context) => {
        const first = startAnalysisRequest(context.port);
        await pending.started;

        const second = await postAnalysis(context.port);
        assert.equal(second.status, 503);
        assert.deepEqual(JSON.parse(second.body), {
          ok: false,
          error: 'analysis_overloaded',
        });
        assert.equal(pending.calls(), 1);

        pending.release();
        const firstResponse = await first.response;
        assert.equal(firstResponse.status, 502);
        assert.deepEqual(JSON.parse(firstResponse.body), {
          ok: false,
          error: 'gemini_rate_limited',
        });

        await waitForCleanups(context, 2);
      });
    } finally {
      globalThis.fetch = originalFetch;
    }
  },
);

test(
  'releases the analysis slot after a request completes',
  { timeout: 5000 },
  async () => {
    const pending = installPendingFetch();

    try {
      const app = createApp({
        clientDistDir: missingDistDir,
        maxConcurrentAnalyses: 1,
      });

      await withTestServer(app, async (context) => {
        const first = startAnalysisRequest(context.port);
        await pending.started;

        const second = await postAnalysis(context.port);
        assert.equal(second.status, 503);

        pending.release();
        const firstResponse = await first.response;
        assert.equal(firstResponse.status, 502);

        await waitForCleanups(context, 2);

        const third = await postAnalysis(context.port);
        assert.equal(third.status, 502);
        assert.deepEqual(JSON.parse(third.body), {
          ok: false,
          error: 'gemini_rate_limited',
        });

        await context.waitForCleanup();
      });
    } finally {
      globalThis.fetch = originalFetch;
    }
  },
);

test(
  'releases the analysis slot when the client disconnects',
  { timeout: 5000 },
  async () => {
    const pending = installPendingFetch();

    try {
      const app = createApp({
        clientDistDir: missingDistDir,
        maxConcurrentAnalyses: 1,
      });

      await withTestServer(app, async (context) => {
        const first = startAnalysisRequest(context.port);
        await pending.started;

        const firstResponse = first.response.catch(() => undefined);
        first.destroy();
        await pending.aborted;
        await firstResponse;
        await context.waitForCleanup();

        globalThis.fetch = (async () => providerErrorResponse()) as typeof fetch;

        const next = await postAnalysis(context.port);
        assert.equal(next.status, 502);
        assert.deepEqual(JSON.parse(next.body), {
          ok: false,
          error: 'gemini_rate_limited',
        });

        await context.waitForCleanup();
      });
    } finally {
      globalThis.fetch = originalFetch;
    }
  },
);

test('releases the analysis slot after request validation fails', async () => {
  let fetchCalls = 0;

  globalThis.fetch = (async () => {
    fetchCalls += 1;
    return providerErrorResponse();
  }) as typeof fetch;

  try {
    const app = createApp({
      clientDistDir: missingDistDir,
      maxConcurrentAnalyses: 1,
    });

    await withTestServer(app, async (context) => {
      const invalid = await postAnalysis(context.port, JSON.stringify({}));
      assert.equal(invalid.status, 400);
      assert.deepEqual(JSON.parse(invalid.body), {
        ok: false,
        error: 'invalid_request',
      });
      assert.equal(fetchCalls, 0);

      await context.waitForCleanup();

      const next = await postAnalysis(context.port);
      assert.equal(next.status, 502);
      assert.equal(fetchCalls, 1);

      await context.waitForCleanup();
    });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('releases the analysis slot after a provider error', async () => {
  globalThis.fetch = (async () => providerErrorResponse()) as typeof fetch;

  try {
    const app = createApp({
      clientDistDir: missingDistDir,
      maxConcurrentAnalyses: 1,
    });

    await withTestServer(app, async (context) => {
      const first = await postAnalysis(context.port);
      assert.equal(first.status, 502);
      assert.deepEqual(JSON.parse(first.body), {
        ok: false,
        error: 'gemini_rate_limited',
      });

      await context.waitForCleanup();

      const second = await postAnalysis(context.port);
      assert.equal(second.status, 502);
      assert.deepEqual(JSON.parse(second.body), {
        ok: false,
        error: 'gemini_rate_limited',
      });

      await context.waitForCleanup();
    });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('releases the analysis slot after a timeout', async () => {
  let shouldTimeout = true;

  globalThis.fetch = (async () => {
    if (shouldTimeout) {
      const error = new Error('synthetic timeout');
      error.name = 'TimeoutError';
      throw error;
    }

    return providerErrorResponse();
  }) as typeof fetch;

  try {
    const app = createApp({
      clientDistDir: missingDistDir,
      maxConcurrentAnalyses: 1,
    });

    await withTestServer(app, async (context) => {
      const first = await postAnalysis(context.port);
      assert.equal(first.status, 504);
      assert.deepEqual(JSON.parse(first.body), {
        ok: false,
        error: 'gemini_timeout',
      });

      await context.waitForCleanup();
      shouldTimeout = false;

      const second = await postAnalysis(context.port);
      assert.equal(second.status, 502);
      assert.deepEqual(JSON.parse(second.body), {
        ok: false,
        error: 'gemini_rate_limited',
      });

      await context.waitForCleanup();
    });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('releases the analysis slot after an unexpected handler error', async () => {
  let shouldReturnDiagnostic = true;

  globalThis.fetch = (async () => {
    if (shouldReturnDiagnostic) {
      shouldReturnDiagnostic = false;
      return invalidArgumentResponse();
    }

    return providerErrorResponse();
  }) as typeof fetch;

  try {
    const app = createApp({
      clientDistDir: missingDistDir,
      maxConcurrentAnalyses: 1,
    });

    await withTestServer(app, async (context) => {
      const originalWarn = console.warn;
      const originalError = console.error;
      console.warn = () => {
        throw new Error('synthetic diagnostic failure');
      };
      console.error = () => {};

      try {
        const first = await postAnalysis(context.port);
        assert.equal(first.status, 500);
        assert.deepEqual(JSON.parse(first.body), {
          ok: false,
          error: 'internal_error',
        });

        await context.waitForCleanup();
      } finally {
        console.warn = originalWarn;
        console.error = originalError;
      }

      const second = await postAnalysis(context.port);
      assert.equal(second.status, 502);
      assert.deepEqual(JSON.parse(second.body), {
        ok: false,
        error: 'gemini_rate_limited',
      });

      await context.waitForCleanup();
    });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test(
  'keeps admission limits independent between app instances',
  { timeout: 5000 },
  async () => {
    const started = createDeferred<void>();
    const release = createDeferred<void>();
    let fetchCalls = 0;

    globalThis.fetch = (async () => {
      const call = fetchCalls;
      fetchCalls += 1;

      if (call === 0) {
        started.resolve(undefined);
        await release.promise;
      }

      return providerErrorResponse();
    }) as typeof fetch;

    try {
      const firstApp = createApp({
        clientDistDir: missingDistDir,
        maxConcurrentAnalyses: 1,
      });
      const secondApp = createApp({
        clientDistDir: missingDistDir,
        maxConcurrentAnalyses: 1,
      });

      await withTestServer(firstApp, async (firstContext) => {
        await withTestServer(secondApp, async (secondContext) => {
          const first = startAnalysisRequest(firstContext.port);
          await started.promise;

          const second = await postAnalysis(secondContext.port);
          assert.equal(second.status, 502);
          assert.deepEqual(JSON.parse(second.body), {
            ok: false,
            error: 'gemini_rate_limited',
          });

          release.resolve(undefined);
          const firstResponse = await first.response;
          assert.equal(firstResponse.status, 502);
          assert.deepEqual(JSON.parse(firstResponse.body), {
            ok: false,
            error: 'gemini_rate_limited',
          });

          await firstContext.waitForCleanup();
          await secondContext.waitForCleanup();
        });
      });
    } finally {
      globalThis.fetch = originalFetch;
    }
  },
);

test(
  'serves health and static assets while the analysis slot is busy',
  { timeout: 5000 },
  async () => {
    const pending = installPendingFetch();

    try {
      const app = createApp({
        clientDistDir: builtDistDir,
        maxConcurrentAnalyses: 1,
      });

      await withTestServer(app, async (context) => {
        const first = startAnalysisRequest(context.port);
        await pending.started;

        const health = await getPath(context.port, '/api/health');
        assert.equal(health.status, 200);
        assert.equal(JSON.parse(health.body).status, 'ok');

        const asset = await getPath(context.port, '/app.js');
        assert.equal(asset.status, 200);
        assert.equal(asset.body, 'console.log("reframe");');
        assert.equal(pending.calls(), 1);

        pending.release();
        const firstResponse = await first.response;
        assert.equal(firstResponse.status, 502);
        await context.waitForCleanup();
      });
    } finally {
      globalThis.fetch = originalFetch;
    }
  },
);

test(
  'applies rate limiting before admission control',
  { timeout: 5000 },
  async () => {
    const pending = installPendingFetch();

    try {
      const app = createApp({
        clientDistDir: missingDistDir,
        analysisRateLimit: {
          windowMs: 60_000,
          limit: 1,
        },
        maxConcurrentAnalyses: 1,
      });

      await withTestServer(app, async (context) => {
        const first = startAnalysisRequest(context.port);
        await pending.started;

        const second = await postAnalysis(context.port);
        assert.equal(second.status, 429);
        assert.deepEqual(JSON.parse(second.body), {
          ok: false,
          error: 'rate_limit_exceeded',
        });
        assert.equal(pending.calls(), 1);

        pending.release();
        const firstResponse = await first.response;
        assert.equal(firstResponse.status, 502);
        await context.waitForCleanup();
      });
    } finally {
      globalThis.fetch = originalFetch;
    }
  },
);

test(
  'defaults to four concurrent analysis slots',
  { timeout: 5000 },
  async () => {
    const allStarted = createDeferred<void>();
    const release = createDeferred<void>();
    let fetchCalls = 0;

    globalThis.fetch = (async () => {
      fetchCalls += 1;

      if (fetchCalls === 4) {
        allStarted.resolve(undefined);
      }

      await release.promise;
      return providerErrorResponse();
    }) as typeof fetch;

    try {
      const app = createApp({
        clientDistDir: missingDistDir,
      });

      await withTestServer(app, async (context) => {
        const requests = Array.from({ length: 4 }, () =>
          startAnalysisRequest(context.port),
        );
        await allStarted.promise;

        const overflow = await postAnalysis(context.port);
        assert.equal(overflow.status, 503);
        assert.deepEqual(JSON.parse(overflow.body), {
          ok: false,
          error: 'analysis_overloaded',
        });
        assert.equal(fetchCalls, 4);

        release.resolve(undefined);
        const responses = await Promise.all(
          requests.map(async (requestContext) => await requestContext.response),
        );

        for (const response of responses) {
          assert.equal(response.status, 502);
          assert.deepEqual(JSON.parse(response.body), {
            ok: false,
            error: 'gemini_rate_limited',
          });
        }

        await waitForCleanups(context, 5);
      });
    } finally {
      globalThis.fetch = originalFetch;
    }
  },
);
