import assert from 'node:assert/strict';
import { once } from 'node:events';
import { request, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, test } from 'node:test';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Express } from 'express';

const originalApiKey = process.env['GEMINI_API_KEY'];

process.env['GEMINI_API_KEY'] = '';

const { env } = await import('./gemini.js');
const { createApp } = await import('./index.js');

const missingDistDir = join(
  dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
  'tmp',
  'reframe-readiness-unconfigured',
);

after(() => {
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

test('reports not ready when the Gemini key is missing', async () => {
  const app = createApp({ clientDistDir: missingDistDir });

  await withServer(app, async (port) => {
    const response = await getPath(port, '/api/ready');
    assert.equal(response.status, 503);
    assert.deepEqual(JSON.parse(response.body), {
      ok: false,
      status: 'not_ready',
      service: 'reframe',
    });
  });
});

test('reports not ready when the Gemini key is blank', async () => {
  const previousApiKey = env.GEMINI_API_KEY;
  env.GEMINI_API_KEY = '   ';

  try {
    const app = createApp({ clientDistDir: missingDistDir });

    await withServer(app, async (port) => {
      const response = await getPath(port, '/api/ready');
      assert.equal(response.status, 503);
      assert.deepEqual(JSON.parse(response.body), {
        ok: false,
        status: 'not_ready',
        service: 'reframe',
      });
    });
  } finally {
    env.GEMINI_API_KEY = previousApiKey;
  }
});

test('keeps the health check healthy without Gemini configuration', async () => {
  const app = createApp({ clientDistDir: missingDistDir });

  await withServer(app, async (port) => {
    const response = await getPath(port, '/api/health');
    assert.equal(response.status, 200);

    const body = JSON.parse(response.body) as {
      status?: unknown;
      service?: unknown;
      uptime?: unknown;
      timestamp?: unknown;
    };
    assert.equal(body.status, 'ok');
    assert.equal(body.service, 'reframe');
    assert.equal(typeof body.uptime, 'number');
    assert.equal(typeof body.timestamp, 'string');
  });
});
