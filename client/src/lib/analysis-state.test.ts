import assert from 'node:assert/strict';
import test from 'node:test';
import type { AnalysisResult } from './api.js';
import {
  analysisReducer,
  canStartAnalysis,
  initialAnalysisState,
  type AnalysisState,
} from './analysis-state.js';

const result: AnalysisResult = {
  model: 'test-model',
  profile: {} as AnalysisResult['profile'],
  prompts: {
    styleRecreation: 'Recreate.',
    imageEditing: 'Edit.',
    universal: 'Describe.',
  },
};

test('start moves idle to analyzing and clears stale output', () => {
  const stale: AnalysisState = {
    status: 'success',
    result,
    error: 'old error',
    copiedPrompt: 'universal',
    copyError: null,
  };

  assert.deepEqual(analysisReducer(stale, { type: 'start' }), {
    status: 'analyzing',
    result: null,
    error: null,
    copiedPrompt: null,
    copyError: null,
  });
});

test('a second start is ignored while analyzing', () => {
  const analyzing = analysisReducer(initialAnalysisState, { type: 'start' });

  assert.strictEqual(analysisReducer(analyzing, { type: 'start' }), analyzing);
  assert.equal(canStartAnalysis(analyzing, true), false);
});

test('success and error set explicit terminal states', () => {
  const analyzing = analysisReducer(initialAnalysisState, { type: 'start' });

  assert.deepEqual(analysisReducer(analyzing, { type: 'success', result }), {
    status: 'success',
    result,
    error: null,
    copiedPrompt: null,
    copyError: null,
  });

  assert.deepEqual(analysisReducer(analyzing, { type: 'error', message: 'Try again.' }), {
    status: 'error',
    result: null,
    error: 'Try again.',
    copiedPrompt: null,
    copyError: null,
  });
});

test('clear removes stale results and resets to idle', () => {
  const success = analysisReducer(initialAnalysisState, { type: 'success', result });

  assert.deepEqual(analysisReducer(success, { type: 'clear' }), initialAnalysisState);
});

test('copy actions expose per-prompt feedback', () => {
  const success = analysisReducer(initialAnalysisState, { type: 'success', result });
  const copied = analysisReducer(success, { type: 'copy-success', key: 'imageEditing' });

  assert.equal(copied.copiedPrompt, 'imageEditing');
  assert.equal(copied.copyError, null);

  const failed = analysisReducer(copied, { type: 'copy-error', key: 'universal' });
  assert.equal(failed.copiedPrompt, null);
  assert.equal(failed.copyError, 'universal');
});
