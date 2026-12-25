import assert from 'node:assert/strict';
import test from 'node:test';
import { analysisReducer, initialAnalysisState, type AnalysisState } from './analysis-state.js';
import type { AnalysisResult } from './api.js';
import { evaluateImageChange } from './image-change.js';

const validFile = new File([new Uint8Array([1, 2, 3])], 'reference.png', {
  type: 'image/png',
});
const invalidFile = new File(['not an image'], 'notes.txt', { type: 'text/plain' });
const emptyFile = new File([], 'empty.png', { type: 'image/png' });
const oversizedFile = new File([new Uint8Array(2 * 1024 * 1024 + 1)], 'huge.png', { type: 'image/png' });

const result: AnalysisResult = {
  model: 'test-model',
  profile: {} as AnalysisResult['profile'],
  prompts: {
    styleRecreation: 'Recreate.',
    imageEditing: 'Edit.',
    universal: 'Describe.',
  },
};

const success: AnalysisState = analysisReducer(initialAnalysisState, {
  type: 'success',
  result,
});

test('rejected replacement reports the validation error and preserves valid analysis', () => {
  const decision = evaluateImageChange({ type: 'select', file: invalidFile });

  assert.deepEqual(decision, {
    kind: 'rejected',
    error: 'This file type is not supported. Choose a JPG, PNG, or WEBP image.',
    updateImage: false,
    clearAnalysis: false,
  });

  const next = decision.clearAnalysis ? analysisReducer(success, { type: 'clear' }) : success;
  assert.strictEqual(next, success);
});

test('empty file rejection is specific and actionable', () => {
  const decision = evaluateImageChange({ type: 'select', file: emptyFile });

  assert.deepEqual(decision, {
    kind: 'rejected',
    error: 'This file is empty. Choose a different image.',
    updateImage: false,
    clearAnalysis: false,
  });
});

test('oversized file rejection includes the file size and limit', () => {
  const decision = evaluateImageChange({ type: 'select', file: oversizedFile });

  assert.deepEqual(decision, {
    kind: 'rejected',
    error: 'This image is 2.0 MB. Choose one under 2 MB.',
    updateImage: false,
    clearAnalysis: false,
  });
});

test('accepted replacement clears previous results', () => {
  const decision = evaluateImageChange({ type: 'select', file: validFile });

  assert.deepEqual(decision, {
    kind: 'accepted',
    error: null,
    updateImage: true,
    clearAnalysis: true,
  });
  assert.deepEqual(analysisReducer(success, { type: 'clear' }), initialAnalysisState);
});

test('explicit removal clears previous results', () => {
  const decision = evaluateImageChange({ type: 'remove' });

  assert.deepEqual(decision, {
    kind: 'removed',
    error: null,
    updateImage: true,
    clearAnalysis: true,
  });
  assert.deepEqual(analysisReducer(success, { type: 'clear' }), initialAnalysisState);
});
