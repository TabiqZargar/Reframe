import assert from 'node:assert/strict';
import test from 'node:test';

test('package-name import exposes the shared API', async () => {
  const shared = await import('@reframe/shared');

  assert.equal(shared.UNKNOWN, 'unknown');
  assert.equal(typeof shared.parseStyleProfile, 'function');
  assert.equal(typeof shared.safeParseStyleProfile, 'function');
  assert.equal(typeof shared.generatePrompts, 'function');
  assert.equal(typeof shared.StyleProfileSchema.safeParse, 'function');
});
