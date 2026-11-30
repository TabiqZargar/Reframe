import assert from 'node:assert/strict';
import test from 'node:test';
import {
  AnalysisErrorResponseSchema,
  AnalysisResponseSchema,
  AnalysisSuccessResponseSchema,
} from './analysis-response.js';
import { PROMPT_KEYS, StylePromptsSchema } from './prompts.js';
import { sampleProfile } from './test-fixture.js';

const prompts = {
  styleRecreation: 'Recreate the look.',
  imageEditing: 'Apply the look.',
  universal: 'Describe the look.',
};

const success = {
  ok: true as const,
  model: 'test-model',
  profile: sampleProfile,
  prompts,
};

test('validates a complete analysis success response', () => {
  const result = AnalysisSuccessResponseSchema.safeParse(success);

  assert.equal(result.success, true);
  if (result.success) {
    assert.deepEqual(result.data, success);
  }
});

test('validates either success or error response through the shared union', () => {
  assert.equal(AnalysisResponseSchema.safeParse(success).success, true);
  assert.equal(
    AnalysisResponseSchema.safeParse({ ok: false, error: 'invalid_image' }).success,
    true,
  );
});

test('rejects incomplete or malformed analysis responses', () => {
  assert.equal(
    AnalysisSuccessResponseSchema.safeParse({ ...success, model: '' }).success,
    false,
  );
  assert.equal(
    AnalysisSuccessResponseSchema.safeParse({ ...success, profile: { palette: {} } }).success,
    false,
  );
  assert.equal(
    AnalysisSuccessResponseSchema.safeParse({ ...success, prompts: { ...prompts, extra: 'x' } })
      .success,
    true,
  );
  assert.equal(AnalysisSuccessResponseSchema.safeParse({ ...success, ok: false }).success, false);
  assert.equal(AnalysisErrorResponseSchema.safeParse({ ok: false, error: '' }).success, false);
});

test('prompt schema uses the shared prompt key list', () => {
  assert.deepEqual(Object.keys(prompts), [...PROMPT_KEYS]);
  assert.equal(StylePromptsSchema.safeParse(prompts).success, true);
});
