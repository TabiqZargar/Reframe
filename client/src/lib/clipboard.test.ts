import assert from 'node:assert/strict';
import test from 'node:test';
import { copyWithFeedback } from './clipboard.js';

test('copy reports success when the clipboard writer resolves', async () => {
  let written: string | null = null;
  const write = async (text: string) => {
    written = text;
  };

  assert.equal(await copyWithFeedback('prompt', write), true);
  assert.equal(written, 'prompt');
});

test('copy reports failure when the clipboard writer rejects', async () => {
  const write = async () => {
    throw new Error('denied');
  };

  assert.equal(await copyWithFeedback('prompt', write), false);
});
