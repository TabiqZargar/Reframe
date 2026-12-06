import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer, request, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, test } from 'node:test';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Express } from 'express';

const originalApiKey = process.env['GEMINI_API_KEY'];

process.env['GEMINI_API_KEY'] = 'test-key';

const {
  createApp,
  configureServerTimeouts,
  DEFAULT_HEADERS_TIMEOUT_MS,
  DEFAULT_KEEP_ALIVE_TIMEOUT_MS,
  DEFAULT_REQUEST_TIMEOUT_MS,
} = await import('./index.js');

const missingDistDir = join(
  dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
  'tmp',
  'reframe-request-hardening-missing',
);
const analysisPath = '/api/analyze-style';

after(() => {
  if (originalApiKey === undefined) {
    delete process.env['GEMINI_API_KEY'];
  } else {
    process.env['GEMINI_API_KEY'] = originalApiKey;
  }
});

async function withServer(
  app: Express,
  callback: (port: number) => Promise<void>,
): Promise<void> {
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

async function postAnalysisBody(
  baseUrl: string,
  body: string,
): Promise<{ status: number; body: string }> {
  const response = await fetch(`${baseUrl}${analysisPath}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body,
  });

  return { status: response.status, body: await response.text() };
}

test('rate limits malformed analysis bodies before parsing them', async () => {
  const app = createApp({
    clientDistDir: missingDistDir,
    analysisRateLimit: { windowMs: 60_000, limit: 1 },
  });

  await withServer(app, async (port) => {
    const baseUrl = `http://127.0.0.1:${port}`;
    const first = await postAnalysisBody(baseUrl, '{"image":');
    assert.equal(first.status, 400);
    assert.deepEqual(JSON.parse(first.body), {
      ok: false,
      error: 'invalid_request',
    });

    const limited = await postAnalysisBody(baseUrl, '{"image":');
    assert.equal(limited.status, 429);
    assert.deepEqual(JSON.parse(limited.body), {
      ok: false,
      error: 'rate_limit_exceeded',
    });
  });
});

test('returns a sanitized 413 response for oversized analysis bodies', async () => {
  const app = createApp({ clientDistDir: missingDistDir });

  await withServer(app, async (port) => {
    const baseUrl = `http://127.0.0.1:${port}`;
    const oversized = 'x'.repeat(4 * 1024 * 1024 + 1);
    const response = await postAnalysisBody(baseUrl, oversized);

    assert.equal(response.status, 413);
    assert.deepEqual(JSON.parse(response.body), {
      ok: false,
      error: 'image_too_large',
    });
  });
});

test(
  'times out slow analysis bodies with a JSON 408 response',
  { timeout: 5000 },
  async () => {
    const app = createApp({
      clientDistDir: missingDistDir,
      analysisBodyTimeoutMs: 100,
    });

    await withServer(app, async (port) => {
      const response = await new Promise<{ status: number; body: string }>(
        (resolve, reject) => {
          const clientRequest = request(
            {
              host: '127.0.0.1',
              port,
              path: analysisPath,
              method: 'POST',
              headers: {
                'content-type': 'application/json',
                'content-length': 1000,
              },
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
          clientRequest.write('{"image":"partial');
        },
      );

      assert.equal(response.status, 408);
      assert.deepEqual(JSON.parse(response.body), {
        ok: false,
        error: 'request_timeout',
      });
    });
  },
);

test('keeps JSON parsing for non-analysis API routes', async () => {
  const app = createApp({ clientDistDir: missingDistDir });

  await withServer(app, async (port) => {
    const baseUrl = `http://127.0.0.1:${port}`;
    const valid = await fetch(`${baseUrl}/api/does-not-exist`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{}',
    });
    assert.equal(valid.status, 404);
    assert.deepEqual(await valid.json(), { ok: false, error: 'not_found' });

    const malformed = await fetch(`${baseUrl}/api/does-not-exist`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{',
    });
    assert.equal(malformed.status, 400);
    assert.deepEqual(await malformed.json(), {
      ok: false,
      error: 'invalid_request',
    });
  });
});

test('configures explicit server timeouts', () => {
  const defaultServer = createServer();
  configureServerTimeouts(defaultServer);
  assert.equal(defaultServer.requestTimeout, DEFAULT_REQUEST_TIMEOUT_MS);
  assert.equal(defaultServer.headersTimeout, DEFAULT_HEADERS_TIMEOUT_MS);
  assert.equal(defaultServer.keepAliveTimeout, DEFAULT_KEEP_ALIVE_TIMEOUT_MS);

  const customServer = createServer();
  configureServerTimeouts(customServer, {
    requestTimeoutMs: 2000,
    headersTimeoutMs: 1000,
    keepAliveTimeoutMs: 500,
  });
  assert.equal(customServer.requestTimeout, 2000);
  assert.equal(customServer.headersTimeout, 1000);
  assert.equal(customServer.keepAliveTimeout, 500);

  assert.throws(
    () =>
      configureServerTimeouts(createServer(), {
        requestTimeoutMs: 1000,
        headersTimeoutMs: 2000,
      }),
    RangeError,
  );
});
