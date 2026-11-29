import assert from 'node:assert/strict';
import test from 'node:test';
import { StyleProfileSchema, safeParseStyleProfile } from './style-profile.js';
import { sampleProfile, unknownProfile } from './test-fixture.js';

const clone = <T>(value: T): T => structuredClone(value);

test('validates a complete style profile', () => {
  const result = StyleProfileSchema.safeParse(sampleProfile);

  assert.equal(result.success, true);
  if (result.success) {
    assert.deepEqual(result.data, sampleProfile);
  }
});

test('accepts explicit unknown values', () => {
  const result = StyleProfileSchema.safeParse(unknownProfile);

  assert.equal(result.success, true);
  if (result.success) {
    assert.equal(result.data.lighting.type, 'unknown');
    assert.equal(result.data.palette.dominantColors[0]?.hex, 'unknown');
  }
});

test('accepts exactly five dominant colors', () => {
  const valid = clone(sampleProfile);
  valid.palette.dominantColors.push(
    { hex: '#000000', role: 'extra one' },
    { hex: '#111111', role: 'extra two' },
  );

  assert.equal(valid.palette.dominantColors.length, 5);
  assert.equal(StyleProfileSchema.safeParse(valid).success, true);
});

test('rejects more than five dominant colors', () => {
  const invalid = clone(sampleProfile);
  invalid.palette.dominantColors.push(
    { hex: '#000000', role: 'extra one' },
    { hex: '#111111', role: 'extra two' },
    { hex: '#222222', role: 'extra three' },
  );

  assert.equal(invalid.palette.dominantColors.length, 6);
  assert.equal(StyleProfileSchema.safeParse(invalid).success, false);
});

test('rejects invalid HEX values, confidence levels, and observation kinds', () => {
  const badHex = clone(sampleProfile);
  (badHex.palette.dominantColors[0] as { hex: string }).hex = '#12345';
  assert.equal(StyleProfileSchema.safeParse(badHex).success, false);

  const badConfidence = clone(sampleProfile);
  (badConfidence.observations[0] as { confidence: string }).confidence = 'very high';
  assert.equal(StyleProfileSchema.safeParse(badConfidence).success, false);

  const badKind = clone(sampleProfile);
  (badKind.observations[0] as { kind: string }).kind = 'neutral';
  assert.equal(StyleProfileSchema.safeParse(badKind).success, false);
});

test('rejects missing fields and unrecognized root and nested keys', () => {
  const missing = clone(sampleProfile) as Record<string, unknown>;
  delete missing.texture;
  assert.equal(StyleProfileSchema.safeParse(missing).success, false);

  const extra = clone(sampleProfile) as Record<string, unknown>;
  extra.cameraSettings = 'unknown';
  assert.equal(StyleProfileSchema.safeParse(extra).success, false);

  const nestedExtra = clone(sampleProfile);
  (nestedExtra.palette.colorGrading as Record<string, unknown>).surprise = 'x';
  assert.equal(StyleProfileSchema.safeParse(nestedExtra).success, false);
});

test('accepts empty observations, palette, and effects', () => {
  const empty = clone(sampleProfile);
  empty.palette.dominantColors = [];
  empty.effects = [];
  empty.observations = [];

  const result = StyleProfileSchema.safeParse(empty);
  assert.equal(result.success, true);
  if (result.success) {
    assert.deepEqual(result.data.palette.dominantColors, []);
    assert.deepEqual(result.data.effects, []);
    assert.deepEqual(result.data.observations, []);
  }
});

test('accepts all confidence levels', () => {
  const levels = ['high', 'medium', 'low'] as const;
  const valid = clone(sampleProfile);
  valid.observations = levels.map((confidence, index) => ({
    kind: 'objective' as const,
    attribute: `level ${index}`,
    observation: `observation ${index}`,
    confidence,
  }));

  assert.equal(StyleProfileSchema.safeParse(valid).success, true);
});

test('enforces effect and observation upper bounds', () => {
  const maxed = clone(sampleProfile);
  maxed.effects = Array.from({ length: 20 }, (_, index) => `effect ${index}`);
  maxed.observations = Array.from({ length: 50 }, (_, index) => ({
    kind: 'objective' as const,
    attribute: `attribute ${index}`,
    observation: `observation ${index}`,
    confidence: 'low' as const,
  }));
  assert.equal(StyleProfileSchema.safeParse(maxed).success, true);

  const tooManyEffects = clone(sampleProfile);
  tooManyEffects.effects = Array.from({ length: 21 }, (_, index) => `effect ${index}`);
  assert.equal(StyleProfileSchema.safeParse(tooManyEffects).success, false);

  const tooManyObservations = clone(sampleProfile);
  tooManyObservations.observations = Array.from({ length: 51 }, (_, index) => ({
    kind: 'objective' as const,
    attribute: `attribute ${index}`,
    observation: `observation ${index}`,
    confidence: 'low' as const,
  }));
  assert.equal(StyleProfileSchema.safeParse(tooManyObservations).success, false);
});

test('safe parsing helper returns a discriminated result', () => {
  const valid = safeParseStyleProfile(sampleProfile);
  assert.equal(valid.success, true);

  assert.equal(safeParseStyleProfile(null).success, false);
  assert.equal(safeParseStyleProfile({ ...sampleProfile, palette: undefined }).success, false);
});
