import assert from 'node:assert/strict';
import test from 'node:test';
import { analysisReducer, initialAnalysisState, type AnalysisState } from './analysis-state.js';
import type { AnalysisResult } from './api.js';
import { evaluateImageChange } from './image-change.js';

const validFile = new File([new Uint8Array([1, 2, 3])], 'reference.png', {
  type: 'image/png',
});
const invalidFile = new File(['not an image'], 'notes.txt', { type: 'text/plain' });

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
    error: 'Use a JPG, PNG, or WEBP image.',
    updateImage: false,
    clearAnalysis: false,
  });

  const next = decision.clearAnalysis ? analysisReducer(success, { type: 'clear' }) : success;
  assert.strictEqual(next, success);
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
