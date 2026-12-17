import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

function readJson(relativePath: string): unknown {
  return JSON.parse(readFileSync(resolve(rootDir, relativePath), 'utf8'));
}

function readText(relativePath: string): string {
  return readFileSync(resolve(rootDir, relativePath), 'utf8');
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

test('vercel config routes API traffic to the API service before SPA fallback', () => {
  const config = readJson('vercel.json');
  assert.ok(isRecord(config));

  const rewrites = config['rewrites'];
  assert.ok(Array.isArray(rewrites));
  assert.deepEqual(
    rewrites.map((rewrite) => (isRecord(rewrite) ? rewrite['source'] : undefined)),
    ['/api', '/api/(.*)', '/(.*)'],
  );

  const [apiRoot, apiPath, spa] = rewrites as unknown[];
  assert.ok(isRecord(apiRoot) && isRecord(apiPath) && isRecord(spa));
  assert.deepEqual(apiRoot['destination'], { service: 'api' });
  assert.deepEqual(apiPath['destination'], { service: 'api' });
  assert.deepEqual(spa['destination'], { service: 'web' });
});

test('vercel services match the intended monorepo build layout', () => {
  const config = readJson('vercel.json');
  const root = readJson('package.json');
  assert.ok(isRecord(config) && isRecord(root));

  const services = config['services'];
  assert.ok(isRecord(services));
  const web = services['web'];
  const api = services['api'];
  assert.ok(isRecord(web) && isRecord(api));

  assert.equal(web['root'], 'client');
  assert.equal(web['framework'], 'vite');
  assert.equal(web['outputDirectory'], 'dist');
  assert.match(String(web['installCommand']), /(^|&&|\s)npm ci(\s|$)/);
  assert.match(String(web['buildCommand']), /build --workspace @reframe\/shared/);
  assert.match(String(web['buildCommand']), /build --workspace reframe-client/);
  assert.deepEqual(web['rewrites'], [{ source: '/(.*)', destination: '/index.html' }]);

  assert.equal(api['root'], 'server');
  assert.equal(api['framework'], 'express');
  assert.equal(api['entrypoint'], 'src/index.ts');
  assert.match(String(api['installCommand']), /(^|&&|\s)npm ci(\s|$)/);
  assert.match(String(api['buildCommand']), /build --workspace @reframe\/shared/);
  assert.match(String(api['buildCommand']), /build --workspace reframe-server/);

  const functions = api['functions'];
  assert.ok(isRecord(functions));
  assert.deepEqual(functions['src/index.ts'], {
    maxDuration: 120,
    memory: 1024,
  });

  assert.deepEqual(root['workspaces'], ['client', 'server', 'shared']);
});

test('workspace package manifests declare required shared dependency and names', () => {
  const root = readJson('package.json');
  const client = readJson('client/package.json');
  const server = readJson('server/package.json');
  const shared = readJson('shared/package.json');
  assert.ok(isRecord(root) && isRecord(client) && isRecord(server) && isRecord(shared));

  assert.equal(root['name'], 'reframe');
  assert.equal(client['name'], 'reframe-client');
  assert.equal(server['name'], 'reframe-server');
  assert.equal(shared['name'], '@reframe/shared');

  assert.equal((client['dependencies'] as Record<string, unknown>)['@reframe/shared'], '0.1.0');
  assert.equal((server['dependencies'] as Record<string, unknown>)['@reframe/shared'], '0.1.0');
  assert.equal(client['private'], true);
  assert.equal(server['private'], true);
  assert.equal(shared['private'], true);
});

test('node runtime config is consistent across nvmrc and package engines', () => {
  const nvmrc = readText('.nvmrc').trim();
  const root = readJson('package.json');
  assert.ok(isRecord(root));

  assert.match(nvmrc, /^\d+\.\d+\.\d+$/);
  const engine = root['engines'];
  assert.ok(isRecord(engine));
  const nodeRange = engine['node'];
  assert.equal(nodeRange, '>=24.0.0 <25.0.0');

  const [major] = nvmrc.split('.').map(Number);
  const match = String(nodeRange).match(/^>=([0-9]+)\.0\.0 <([0-9]+)\.0\.0$/);
  assert.ok(match);
  assert.equal(Number(match[1]), major);
  assert.equal(Number(match[2]), major + 1);
});

test('deployment config does not expose server secrets as frontend VITE variables', () => {
  const config = readJson('vercel.json');
  assert.ok(isRecord(config));

  const serialized = JSON.stringify(config);
  assert.equal('env' in config, false);
  assert.doesNotMatch(serialized, /\bVITE_/);
  assert.doesNotMatch(serialized, /GEMINI_API_KEY/);

  const services = config['services'];
  assert.ok(isRecord(services));
  for (const service of Object.values(services)) {
    assert.ok(isRecord(service));
    assert.equal('env' in service, false);
    assert.equal('buildEnv' in service, false);
  }

  const clientSrc = resolve(rootDir, 'client/src');
  const sourceFiles = readdirSync(clientSrc, { recursive: true })
    .filter((entry): entry is string => typeof entry === 'string')
    .filter((entry) => /\.(ts|tsx)$/.test(entry));
  for (const file of sourceFiles) {
    const source = readFileSync(resolve(clientSrc, file), 'utf8');
    assert.doesNotMatch(source, /GEMINI_API_KEY/);
    assert.doesNotMatch(source, /VITE_GEMINI/);
  }
});
