import assert from 'node:assert/strict';
import { once } from 'node:events';
import { request, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, test } from 'node:test';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Express } from 'express';

const originalApiKey = process.env['GEMINI_API_KEY'];
const originalFetch = globalThis.fetch;

process.env['GEMINI_API_KEY'] = 'readiness-test-key';

const { createApp } = await import('./index.js');

const missingDistDir = join(
  dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
  'tmp',
  'reframe-readiness-missing',
);
const imageDataUrl =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=';

after(() => {
  globalThis.fetch = originalFetch;
  if (originalApiKey === undefined) {
    delete process.env['GEMINI_API_KEY'];
  } else {
    process.env['GEMINI_API_KEY'] = originalApiKey;
  }
});

async function withServer(app: Express, callback: (port: number) => Promise<void>) {
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address() as AddressInfo;

  try {
    await callback(address.port);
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

async function getPath(port: number, path: string): Promise<{ status: number; body: string }> {
  return await new Promise((resolve, reject) => {
    const clientRequest = request(
      {
        host: '127.0.0.1',
        port,
        path,
        method: 'GET',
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
    clientRequest.end();
  });
}

async function postAnalysis(
  port: number,
  body: string,
): Promise<{ status: number; body: string }> {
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

interface PendingFetch {
  started: Promise<void>;
  release: () => void;
  calls: () => number;
}

function installPendingFetch(): PendingFetch {
  let markStarted!: () => void;
  const started = new Promise<void>((resolve) => {
    markStarted = resolve;
  });
  let releaseFetch!: () => void;
  const release = new Promise<void>((resolve) => {
    releaseFetch = resolve;
  });
  let fetchCalls = 0;

  globalThis.fetch = (async () => {
    fetchCalls += 1;
    markStarted();
    await release;
    return {
      ok: false,
      status: 429,
      json: async () => ({ error: { status: 'RESOURCE_EXHAUSTED' } }),
    } as unknown as Response;
  }) as typeof fetch;

  return {
    started,
    release: () => releaseFetch(),
    calls: () => fetchCalls,
  };
}

test('reports ready when the Gemini key is configured', async () => {
  const app = createApp({ clientDistDir: missingDistDir });

  await withServer(app, async (port) => {
    const response = await getPath(port, '/api/ready');
    assert.equal(response.status, 200);
    assert.deepEqual(JSON.parse(response.body), {
      ok: true,
      status: 'ready',
      service: 'reframe',
    });
  });
});

test('checks readiness without making an outbound fetch', async () => {
  let fetchCalls = 0;

  globalThis.fetch = (async () => {
    fetchCalls += 1;
    throw new Error('unexpected outbound fetch');
  }) as typeof fetch;

  try {
    const app = createApp({ clientDistDir: missingDistDir });

    await withServer(app, async (port) => {
      const response = await getPath(port, '/api/ready');
      assert.equal(response.status, 200);
      assert.equal(fetchCalls, 0);
    });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('does not consume analysis rate-limit capacity', async () => {
  const app = createApp({
    clientDistDir: missingDistDir,
    analysisRateLimit: {
      windowMs: 60_000,
      limit: 1,
    },
    maxConcurrentAnalyses: 1,
  });

  await withServer(app, async (port) => {
    for (let index = 0; index < 3; index += 1) {
      const ready = await getPath(port, '/api/ready');
      assert.equal(ready.status, 200);
    }

    const first = await postAnalysis(port, JSON.stringify({}));
    assert.equal(first.status, 400);

    const second = await postAnalysis(port, JSON.stringify({}));
    assert.equal(second.status, 429);
  });
});

test(
  'does not consume concurrency capacity and stays available during an analysis',
  { timeout: 5000 },
  async () => {
    const pending = installPendingFetch();

    try {
      const app = createApp({
        clientDistDir: missingDistDir,
        maxConcurrentAnalyses: 1,
      });

      await withServer(app, async (port) => {
        const before = await getPath(port, '/api/ready');
        assert.equal(before.status, 200);

        const analysis = postAnalysis(port, JSON.stringify({ image: imageDataUrl }));
        await pending.started;
        assert.equal(pending.calls(), 1);

        const during = await getPath(port, '/api/ready');
        assert.equal(during.status, 200);
        assert.deepEqual(JSON.parse(during.body), {
          ok: true,
          status: 'ready',
          service: 'reframe',
        });

        pending.release();
        const analysisResponse = await analysis;
        assert.equal(analysisResponse.status, 502);
        assert.deepEqual(JSON.parse(analysisResponse.body), {
          ok: false,
          error: 'gemini_rate_limited',
        });
      });
    } finally {
      globalThis.fetch = originalFetch;
    }
  },
);
