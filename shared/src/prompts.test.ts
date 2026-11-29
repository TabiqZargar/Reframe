import assert from 'node:assert/strict';
import test from 'node:test';
import { generatePrompts } from './prompts.js';
import { sampleProfile, unknownProfile } from './test-fixture.js';

test('generates all three prompts from the same profile', () => {
  const prompts = generatePrompts(sampleProfile);

  assert.deepEqual(Object.keys(prompts), [
    'styleRecreation',
    'imageEditing',
    'universal',
  ]);

  for (const prompt of Object.values(prompts)) {
    assert.match(prompt, /#1B1F24/);
    assert.match(prompt, /soft directional/);
    assert.match(prompt, /shallow/);
    assert.match(prompt, /subtle vignette/);
    assert.doesNotMatch(prompt, /f\/1\.8|ISO 800|Lightroom|Photoshop|film stock|cinematic/i);
  }
});

test('style recreation keeps composition cues optional', () => {
  const prompt = generatePrompts(sampleProfile).styleRecreation;

  assert.match(prompt, /framing: centered medium close-up/);
  assert.match(prompt, /perspective: straight on/);
  assert.match(prompt, /optional reference composition cues, not requirements/);
  assert.match(prompt, /different subject and arrangement/);
  assert.doesNotMatch(prompt, /Do not transfer reference framing/);
  assert.doesNotMatch(prompt, /Strictly preserve/);
});

test('image editing preserves target composition and separates reference composition', () => {
  const prompt = generatePrompts(sampleProfile).imageEditing;

  assert.match(
    prompt,
    /Strictly preserve the target image identity, face, pose, clothing, body proportions, objects, and composition/,
  );
  assert.match(
    prompt,
    /Preserve the target image original framing, camera perspective, crop, subject placement, and composition/,
  );
  assert.match(
    prompt,
    /Do not transfer reference framing, camera perspective, subject placement, crop, or composition/,
  );
  assert.match(prompt, /Photography treatment \(transferable\):/);
  assert.match(prompt, /Reference composition \(not transferred\):/);
  assert.match(prompt, /framing: centered medium close-up/);
  assert.match(prompt, /Do not add, remove, reposition, or restyle subject matter/);
});

test('universal prompt preserves target composition consistently', () => {
  const prompt = generatePrompts(sampleProfile).universal;

  assert.match(prompt, /Style instructions:/);
  assert.match(prompt, /Subject-preservation instructions:/);
  assert.match(prompt, /Tool-independent aesthetic prompt/);
  assert.match(
    prompt,
    /Preserve the target image original framing, camera perspective, crop, subject placement, and composition/,
  );
  assert.match(prompt, /Reference composition \(not transferred\):/);
  assert.match(prompt, /Do not change subject matter or geometry/);
});

test('objective observations are separated from subjective interpretations', () => {
  const prompt = generatePrompts(sampleProfile).universal;

  assert.match(prompt, /Subjective atmosphere:/);
  assert.match(prompt, /Objective observations:/);
  assert.match(prompt, /Subjective interpretations:/);
  assert.match(prompt, /overall feel: quiet and restrained \(confidence: low\)/);
});

test('unknown values are marked without inventing visual specifics', () => {
  const prompts = generatePrompts(unknownProfile);

  assert.match(prompts.universal, /unknown \(do not infer a specific treatment\)/);
  assert.doesNotMatch(prompts.styleRecreation, /soft directional|#1B1F24|shallow/);
  assert.match(prompts.imageEditing, /Leave that aspect unchanged/);
});

test('empty palette, effects, and observations are rendered explicitly', () => {
  const emptyProfile = {
    ...sampleProfile,
    palette: { ...sampleProfile.palette, dominantColors: [] },
    effects: [],
    observations: [],
  };

  for (const prompt of Object.values(generatePrompts(emptyProfile))) {
    assert.equal(prompt.match(/- none recorded/g)?.length, 4);
  }
});

test('invalid runtime input is rejected before prompt generation', () => {
  assert.throws(() => generatePrompts(null));
  assert.throws(() => generatePrompts({ ...sampleProfile, observations: 'invalid' }));
  assert.throws(() => generatePrompts({ ...sampleProfile, lighting: undefined }));
});
