import assert from 'node:assert/strict';
import { once } from 'node:events';
import { type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import type { Express } from 'express';

const originalApiKey = process.env['GEMINI_API_KEY'];
const originalTrustProxy = process.env['TRUST_PROXY'];

process.env['GEMINI_API_KEY'] = 'test-key';
process.env['TRUST_PROXY'] = 'false';

const { createApp, resolveTrustProxy } = await import('./index.js');

const missingDistDir = join(
  dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
  'tmp',
  'reframe-proxy-trust-missing',
);
const analysisPath = '/api/analyze-style';

after(() => {
  if (originalApiKey === undefined) {
    delete process.env['GEMINI_API_KEY'];
  } else {
    process.env['GEMINI_API_KEY'] = originalApiKey;
  }

  if (originalTrustProxy === undefined) {
    delete process.env['TRUST_PROXY'];
  } else {
    process.env['TRUST_PROXY'] = originalTrustProxy;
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

async function postMalformedAnalysis(
  port: number,
  headers: Record<string, string> = {},
): Promise<number> {
  const response = await fetch(`http://127.0.0.1:${port}${analysisPath}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...headers,
    },
    body: '{"image":',
  });

  await response.text();
  return response.status;
}

test('resolves only explicit, conservative proxy trust modes', () => {
  assert.equal(resolveTrustProxy(undefined), false);
  assert.equal(resolveTrustProxy(''), false);
  assert.equal(resolveTrustProxy('false'), false);
  assert.equal(resolveTrustProxy('0'), false);
  assert.equal(resolveTrustProxy('loopback'), 'loopback');
  assert.equal(resolveTrustProxy('1'), 1);
  assert.throws(() => resolveTrustProxy('true'), RangeError);
  assert.throws(() => resolveTrustProxy('*'), RangeError);
  assert.throws(() => resolveTrustProxy('10.0.0.0/8'), RangeError);
});

test('ignores forwarded headers when proxy trust is disabled', async () => {
  const app = createApp({
    clientDistDir: missingDistDir,
    analysisRateLimit: { windowMs: 60_000, limit: 1 },
    trustProxy: false,
  });

  await withServer(app, async (port) => {
    const first = await postMalformedAnalysis(port, {
      'x-forwarded-for': '198.51.100.10',
    });
    assert.equal(first, 400);

    const second = await postMalformedAnalysis(port, {
      'x-forwarded-for': '198.51.100.11',
    });
    assert.equal(second, 429);

    const third = await postMalformedAnalysis(port, {
      forwarded: 'for=198.51.100.12',
    });
    assert.equal(third, 429);
  });
});

test('uses the forwarded client address when loopback trust is enabled', async () => {
  const app = createApp({
    clientDistDir: missingDistDir,
    analysisRateLimit: { windowMs: 60_000, limit: 1 },
    trustProxy: 'loopback',
  });

  await withServer(app, async (port) => {
    const first = await postMalformedAnalysis(port, {
      'x-forwarded-for': '198.51.100.20',
    });
    assert.equal(first, 400);

    const second = await postMalformedAnalysis(port, {
      'x-forwarded-for': '198.51.100.21',
    });
    assert.equal(second, 400);

    const limited = await postMalformedAnalysis(port, {
      'x-forwarded-for': '198.51.100.20',
    });
    assert.equal(limited, 429);
  });
});
test('uses the forwarded client address with one trusted hop', async () => {
  const app = createApp({
    clientDistDir: missingDistDir,
    analysisRateLimit: { windowMs: 60_000, limit: 1 },
    trustProxy: 1,
  });

  await withServer(app, async (port) => {
    const first = await postMalformedAnalysis(port, {
      'x-forwarded-for': '198.51.100.30',
    });
    assert.equal(first, 400);

    const second = await postMalformedAnalysis(port, {
      'x-forwarded-for': '198.51.100.31',
    });
    assert.equal(second, 400);

    const limited = await postMalformedAnalysis(port, {
      'x-forwarded-for': '198.51.100.30',
    });
    assert.equal(limited, 429);
  });
});
