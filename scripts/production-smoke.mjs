import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { access } from 'node:fs/promises';
import { createServer } from 'node:net';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const serverEntry = resolve(rootDir, 'server', 'dist', 'index.js');
const shutdownTimeoutMs = 5_000;

function tail(value, limit = 8_000) {
  return value.length <= limit ? value : value.slice(-limit);
}

async function getFreePort() {
  const probe = createServer();
  probe.listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const address = probe.address();
  assert.ok(address && typeof address === 'object');

  const { port } = address;
  await new Promise((resolveClose, rejectClose) => {
    probe.close((error) => {
      if (error) {
        rejectClose(error);
        return;
      }
      resolveClose();
    });
  });

  return port;
}

async function fetchWithTimeout(url, options = {}) {
  return fetch(url, {
    ...options,
    signal: AbortSignal.timeout(2_000),
  });
}

async function waitForHealth(baseUrl, child, logs) {
  const deadline = Date.now() + 15_000;

  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(
        `Production server exited before becoming healthy (${child.exitCode}).\n${logs()}`,
      );
    }

    try {
      const response = await fetchWithTimeout(`${baseUrl}/api/health`);
      if (response.ok) {
        return;
      }
    } catch {
      // The server may still be binding the port.
    }

    await new Promise((resolveWait) => setTimeout(resolveWait, 100));
  }

  throw new Error(`Production server did not become healthy.\n${logs()}`);
}

async function expectResponse(
  baseUrl,
  path,
  { status, contentType, bodyIncludes },
) {
  const response = await fetchWithTimeout(`${baseUrl}${path}`);
  const body = await response.text();

  assert.equal(response.status, status, `${path} returned ${response.status}`);
  if (contentType) {
    assert.match(
      response.headers.get('content-type') ?? '',
      contentType,
      `${path} had an unexpected content type`,
    );
  }
  if (bodyIncludes) {
    assert.match(body, bodyIncludes, `${path} was missing expected content`);
  }

  return body;
}

async function waitForExit(exited, timeoutMs) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(
      () => reject(new Error('Timed out waiting for graceful shutdown')),
      timeoutMs,
    );
  });

  try {
    return await Promise.race([exited, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

async function main() {
  try {
    await access(serverEntry);
  } catch {
    throw new Error('Missing server/dist/index.js. Run `npm run build` first.');
  }

  const port = await getFreePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, [serverEntry], {
    cwd: rootDir,
    env: {
      ...process.env,
      NODE_ENV: 'production',
      PORT: String(port),
      TRUST_PROXY: 'false',
      GEMINI_API_KEY: 'production-smoke-test-key',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let stdout = '';
  let stderr = '';
  const logs = () =>
    [`stdout:\n${tail(stdout)}`, `stderr:\n${tail(stderr)}`].join('\n');
  child.stdout.setEncoding('utf8');
  child.stderr.setEncoding('utf8');
  child.stdout.on('data', (chunk) => {
    stdout += chunk;
  });
  child.stderr.on('data', (chunk) => {
    stderr += chunk;
  });

  const exited = new Promise((resolveExit, rejectExit) => {
    child.once('error', rejectExit);
    child.once('exit', (code, signal) => resolveExit({ code, signal }));
  });

  try {
    await waitForHealth(baseUrl, child, logs);

    const healthResponse = await fetchWithTimeout(`${baseUrl}/api/health`);
    const health = await healthResponse.json();
    assert.equal(healthResponse.status, 200);
    assert.equal(health.status, 'ok');
    assert.equal(health.service, 'reframe');
    assert.equal(typeof health.uptime, 'number');
    assert.match(health.timestamp, /^\d{4}-\d{2}-\d{2}T/);

    const readyResponse = await fetchWithTimeout(`${baseUrl}/api/ready`);
    assert.equal(readyResponse.status, 200);
    assert.deepEqual(await readyResponse.json(), {
      ok: true,
      status: 'ready',
      service: 'reframe',
    });

    const indexHtml = await expectResponse(baseUrl, '/', {
      status: 200,
      contentType: /text\/html/,
      bodyIncludes: /<div id="root"><\/div>/,
    });
    assert.match(indexHtml, /ReFrame/);

    const assetPaths = [
      /<script[^>]+src="([^"]+\.js)"/.exec(indexHtml)?.[1],
      /<link[^>]+href="([^"]+\.css)"/.exec(indexHtml)?.[1],
    ].filter(Boolean);

    assert.equal(
      assetPaths.length,
      2,
      'Built HTML did not reference JS and CSS assets',
    );
    for (const assetPath of assetPaths) {
      await expectResponse(baseUrl, assetPath, {
        status: 200,
        contentType: assetPath.endsWith('.js') ? /javascript/ : /text\/css/,
      });
    }

    await expectResponse(baseUrl, '/favicon.svg', {
      status: 200,
      contentType: /image\/svg\+xml/,
      bodyIncludes: /<svg/,
    });

    const notFoundBody = await expectResponse(baseUrl, '/api/does-not-exist', {
      status: 404,
      contentType: /application\/json/,
    });
    assert.deepEqual(JSON.parse(notFoundBody), {
      ok: false,
      error: 'not_found',
    });

    child.kill('SIGTERM');
    const shutdown = await waitForExit(exited, shutdownTimeoutMs);

    assert.equal(shutdown.signal, null, 'Production server did not exit cleanly');
    assert.equal(
      shutdown.code,
      0,
      `Production server exited with ${shutdown.code}`,
    );

    console.log('Production smoke test passed.');
  } finally {
    if (child.exitCode === null && child.signalCode === null) {
      child.kill('SIGKILL');
      await exited.catch(() => undefined);
    }
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
