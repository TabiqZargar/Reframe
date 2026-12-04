import assert from 'node:assert/strict';
import { once } from 'node:events';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Express } from 'express';
import { createApp } from './index.js';

const TMP_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'tmp');
const INDEX_HTML = '<!doctype html><html><body><div id="root"></div></body></html>';

let builtApp: Express;
let missingBuildApp: Express;
let builtDistDir: string;
let missingDistDir: string;

async function withServer(app: Express, callback: (baseUrl: string) => Promise<void>) {
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address() as AddressInfo;

  try {
    await callback(`http://127.0.0.1:${address.port}`);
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

before(() => {
  mkdirSync(TMP_ROOT, { recursive: true });
  builtDistDir = mkdtempSync(join(TMP_ROOT, 'reframe-frontend-'));
  missingDistDir = mkdtempSync(join(TMP_ROOT, 'reframe-missing-frontend-'));
  writeFileSync(join(builtDistDir, 'index.html'), INDEX_HTML);
  writeFileSync(join(builtDistDir, 'app.js'), 'console.log("reframe");');
  writeFileSync(join(builtDistDir, 'styles.css'), 'body { color: red; }');
  builtApp = createApp({ clientDistDir: builtDistDir });
  missingBuildApp = createApp({ clientDistDir: missingDistDir });
});

after(() => {
  for (const directory of [builtDistDir, missingDistDir]) {
    if (directory && existsSync(directory)) {
      rmSync(directory, { recursive: true, force: true });
    }
  }
});

test('serves built static assets from the client dist directory', async () => {
  await withServer(builtApp, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/app.js`);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type') ?? '', /javascript/);
    assert.equal(await response.text(), 'console.log("reframe");');
  });
});

test('serves built CSS assets with the correct content type', async () => {
  await withServer(builtApp, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/styles.css`);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type') ?? '', /text\/css/);
    assert.equal(await response.text(), 'body { color: red; }');
  });
});

test('serves the built frontend index at the root route', async () => {
  await withServer(builtApp, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/`);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type') ?? '', /text\/html/);
    assert.equal(await response.text(), INDEX_HTML);
  });
});

test('falls back to the frontend index for client-side routes', async () => {
  await withServer(builtApp, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/workspace/prompts`);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type') ?? '', /text\/html/);
    assert.equal(await response.text(), INDEX_HTML);
  });
});

test('falls back to the frontend index for a deep link containing a dot', async () => {
  await withServer(builtApp, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/workspace/report.v2`);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type') ?? '', /text\/html/);
    assert.equal(await response.text(), INDEX_HTML);
  });
});

test('returns 404 for missing static assets instead of the SPA index', async () => {
  await withServer(builtApp, async (baseUrl) => {
    for (const assetPath of ['/assets/missing.js', '/assets/missing.css', '/favicon.ico']) {
      const response = await fetch(`${baseUrl}${assetPath}`);
      assert.equal(response.status, 404);
      assert.match(response.headers.get('content-type') ?? '', /text\/plain/);
      assert.doesNotMatch(await response.text(), /<div id="root">/);
    }
  });
});

test('preserves HEAD behavior for existing assets, missing assets, and deep links', async () => {
  await withServer(builtApp, async (baseUrl) => {
    const asset = await fetch(`${baseUrl}/app.js`, { method: 'HEAD' });
    assert.equal(asset.status, 200);
    assert.match(asset.headers.get('content-type') ?? '', /javascript/);

    const missingAsset = await fetch(`${baseUrl}/assets/missing.js`, { method: 'HEAD' });
    assert.equal(missingAsset.status, 404);
    assert.match(missingAsset.headers.get('content-type') ?? '', /text\/plain/);

    const deepLink = await fetch(`${baseUrl}/workspace/report.v2`, { method: 'HEAD' });
    assert.equal(deepLink.status, 200);
    assert.match(deepLink.headers.get('content-type') ?? '', /text\/html/);
  });
});

test('keeps API health ahead of the frontend fallback', async () => {
  await withServer(builtApp, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/health`);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type') ?? '', /application\/json/);
    const body = (await response.json()) as { ok?: unknown; status?: unknown; service?: unknown };
    assert.notEqual(body.ok, false);
    assert.equal(body.status, 'ok');
    assert.equal(body.service, 'reframe');
  });
});

test('keeps API analysis ahead of the frontend fallback', async () => {
  await withServer(builtApp, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/analyze-style`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({}),
    });
    const body = (await response.json()) as { ok?: unknown; error?: unknown };
    assert.equal(body.ok, false);
    assert.ok(typeof body.error === 'string');
    assert.notEqual(response.status, 200);
  });
});

test('returns an API JSON 404 for unknown API routes instead of index.html', async () => {
  await withServer(builtApp, async (baseUrl) => {
    for (const method of ['GET', 'POST']) {
      const response = await fetch(`${baseUrl}/api/does-not-exist`, { method });
      assert.equal(response.status, 404);
      assert.match(response.headers.get('content-type') ?? '', /application\/json/);
      assert.deepEqual(await response.json(), { ok: false, error: 'not_found' });
    }
  });
});

test('returns a clear error when the production frontend build is missing', async () => {
  await withServer(missingBuildApp, async (baseUrl) => {
    const frontendResponse = await fetch(`${baseUrl}/`);
    assert.equal(frontendResponse.status, 503);
    assert.match(frontendResponse.headers.get('content-type') ?? '', /application\/json/);
    assert.deepEqual(await frontendResponse.json(), {
      ok: false,
      error: 'frontend_build_missing',
    });

    const apiResponse = await fetch(`${baseUrl}/api/health`);
    assert.equal(apiResponse.status, 200);
    assert.equal(((await apiResponse.json()) as { status?: unknown }).status, 'ok');
  });
});
