import assert from 'node:assert/strict';
import test from 'node:test';
import type { StyleProfile, StylePrompts } from '@reframe/shared';
import {
  EMPTY_EFFECTS_MESSAGE,
  EMPTY_OBSERVATIONS_MESSAGE,
  EMPTY_PALETTE_MESSAGE,
  NOT_DETECTED,
  buildEffectsView,
  buildObservationsView,
  buildPaletteView,
  buildProfileSections,
  buildPromptViews,
  buildResultsView,
  displayValue,
  getHexCopyLabel,
} from './results-view.js';

const profile: StyleProfile = {
  palette: {
    dominantColors: [
      { hex: '#1B1F24', role: 'deep charcoal base' },
      { hex: '#E8E2D6', role: 'warm neutral highlight' },
      { hex: '#8FA9A3', role: 'muted teal accent' },
    ],
    colorGrading: {
      shadows: 'cool and lifted',
      midtones: 'neutral with warm bias',
      highlights: 'soft warm roll-off',
      contrast: 'moderate',
      blackLevels: 'near black but not crushed',
    },
  },
  lighting: {
    type: 'soft directional',
    direction: 'upper left',
    softness: 'diffuse',
    intensity: 'low',
  },
  texture: {
    grain: 'fine visible grain',
    sharpness: 'moderate',
    softness: 'gentle edge falloff',
  },
  atmosphere: {
    mood: 'quiet and restrained',
    aesthetic: 'editorial minimalism',
    description: 'A calm, subdued treatment with restrained color separation.',
  },
  photography: {
    depthOfField: 'shallow',
    perspective: 'straight on',
    framing: 'centered medium close-up',
  },
  effects: ['subtle vignette', 'fine halation'],
  observations: [
    {
      kind: 'objective',
      attribute: 'shadow color',
      observation: 'cool charcoal',
      confidence: 'high',
    },
    {
      kind: 'objective',
      attribute: 'edge rendering',
      observation: 'soft',
      confidence: 'medium',
    },
    {
      kind: 'subjective',
      attribute: 'overall feel',
      observation: 'quiet and restrained',
      confidence: 'low',
    },
  ],
};

const prompts: StylePrompts = {
  styleRecreation: 'Recreate the look.\n  Keep the grain.  ',
  imageEditing: 'Edit the target.\nPreserve identity.',
  universal: 'Universal prompt.\n\nUse only the look.',
};

test('known colors keep their raw HEX values and original order', () => {
  const view = buildPaletteView(profile.palette);

  assert.deepEqual(
    view.colors.map((color) => color.hex),
    ['#1B1F24', '#E8E2D6', '#8FA9A3'],
  );
  assert.deepEqual(
    view.colors.map((color) => color.displayHex),
    ['#1B1F24', '#E8E2D6', '#8FA9A3'],
  );
  assert.deepEqual(
    view.colors.map((color) => color.displayRole),
    ['deep charcoal base', 'warm neutral highlight', 'muted teal accent'],
  );
  assert.equal(view.detectedCount, 3);
  assert.equal(view.isEmpty, false);
  assert.equal(view.emptyMessage, null);
});

test('unknown colors never receive a fabricated HEX value', () => {
  const view = buildPaletteView({
    ...profile.palette,
    dominantColors: [
      { hex: 'unknown', role: 'unknown' },
      { hex: '#AABBCC', role: 'cool accent' },
    ],
  });

  assert.equal(view.colors[0].hex, null);
  assert.equal(view.colors[0].displayHex, NOT_DETECTED);
  assert.equal(view.colors[0].displayRole, NOT_DETECTED);
  assert.equal(view.colors[0].isKnown, false);
  assert.equal(view.colors[1].hex, '#AABBCC');
  assert.equal(view.colors[1].isKnown, true);
  assert.deepEqual(
    view.colors.map((color) => color.hex),
    [null, '#AABBCC'],
  );
  assert.equal(view.detectedCount, 1);
});

test('all-unknown palettes report no detected colors', () => {
  const view = buildPaletteView({
    ...profile.palette,
    dominantColors: [
      { hex: 'unknown', role: 'unknown' },
      { hex: '', role: '' },
    ],
  });

  assert.equal(view.isEmpty, false);
  assert.equal(view.detectedCount, 0);
  assert.equal(view.colors.every((color) => !color.isKnown), true);
});

test('empty palettes expose an explicit empty state', () => {
  const view = buildPaletteView({
    ...profile.palette,
    dominantColors: [],
  });

  assert.deepEqual(view.colors, []);
  assert.equal(view.detectedCount, 0);
  assert.equal(view.isEmpty, true);
  assert.equal(view.emptyMessage, EMPTY_PALETTE_MESSAGE);
});

test('palette copy labels exist only for detected HEX values', () => {
  const known = buildPaletteView({
    ...profile.palette,
    dominantColors: [{ hex: '#AABBCC', role: 'cool accent' }],
  });
  const unknown = buildPaletteView({
    ...profile.palette,
    dominantColors: [{ hex: 'unknown', role: 'unknown' }],
  });

  assert.equal(known.colors[0].hex, '#AABBCC');
  assert.equal(getHexCopyLabel(known.colors[0]), 'Copy #AABBCC');
  assert.equal(unknown.colors[0].hex, null);
  assert.equal(getHexCopyLabel(unknown.colors[0]), null);
});

test('every profile field is represented and unknown values stay readable', () => {
  const unknownProfile: StyleProfile = {
    palette: {
      dominantColors: [{ hex: 'unknown', role: 'unknown' }],
      colorGrading: {
        shadows: 'unknown',
        midtones: 'unknown',
        highlights: 'unknown',
        contrast: 'unknown',
        blackLevels: 'unknown',
      },
    },
    lighting: {
      type: 'unknown',
      direction: 'unknown',
      softness: 'unknown',
      intensity: 'unknown',
    },
    texture: {
      grain: 'unknown',
      sharpness: 'unknown',
      softness: 'unknown',
    },
    atmosphere: {
      mood: 'unknown',
      aesthetic: 'unknown',
      description: 'unknown',
    },
    photography: {
      depthOfField: 'unknown',
      perspective: 'unknown',
      framing: 'unknown',
    },
    effects: [],
    observations: [],
  };

  const sections = buildProfileSections(unknownProfile);
  const fields = sections.flatMap((section) => section.fields);

  assert.deepEqual(
    sections.map((section) => section.title),
    ['Color grading', 'Lighting', 'Texture', 'Atmosphere', 'Photography'],
  );
  assert.deepEqual(
    fields.map((field) => field.key),
    [
      'shadows',
      'midtones',
      'highlights',
      'contrast',
      'blackLevels',
      'type',
      'direction',
      'softness',
      'intensity',
      'grain',
      'sharpness',
      'softness',
      'mood',
      'aesthetic',
      'description',
      'depthOfField',
      'perspective',
      'framing',
    ],
  );
  assert.equal(fields.length, 18);
  assert.equal(fields.every((field) => field.value === 'unknown'), true);
  assert.equal(fields.every((field) => field.displayValue === NOT_DETECTED), true);
});

test('effects preserve their order and normalize unknown entries', () => {
  const view = buildEffectsView(['subtle vignette', 'unknown', 'fine halation']);

  assert.deepEqual(
    view.items.map((effect) => effect.value),
    ['subtle vignette', 'unknown', 'fine halation'],
  );
  assert.deepEqual(
    view.items.map((effect) => effect.displayValue),
    ['subtle vignette', NOT_DETECTED, 'fine halation'],
  );
  assert.equal(view.isEmpty, false);
  assert.equal(view.emptyMessage, null);
});

test('empty effects expose an explicit empty state', () => {
  const view = buildEffectsView([]);

  assert.deepEqual(view.items, []);
  assert.equal(view.isEmpty, true);
  assert.equal(view.emptyMessage, EMPTY_EFFECTS_MESSAGE);
});

test('observations group by kind while preserving order and confidence', () => {
  const view = buildObservationsView(profile.observations);

  assert.deepEqual(
    view.objective.map((observation) => observation.attribute),
    ['shadow color', 'edge rendering'],
  );
  assert.deepEqual(
    view.subjective.map((observation) => observation.attribute),
    ['overall feel'],
  );
  assert.deepEqual(
    view.objective.map((observation) => observation.confidence),
    ['high', 'medium'],
  );
  assert.deepEqual(
    view.objective.map((observation) => observation.confidenceLabel),
    ['High confidence', 'Medium confidence'],
  );
  assert.equal(view.subjective[0].confidenceLabel, 'Low confidence');
  assert.equal(view.total, 3);
  assert.equal(view.isEmpty, false);
  assert.equal(view.emptyMessage, null);
});

test('empty observations expose an explicit empty state', () => {
  const view = buildObservationsView([]);

  assert.deepEqual(view.objective, []);
  assert.deepEqual(view.subjective, []);
  assert.equal(view.total, 0);
  assert.equal(view.isEmpty, true);
  assert.equal(view.emptyMessage, EMPTY_OBSERVATIONS_MESSAGE);
});

test('prompt views preserve shared order, labels, descriptions and exact text', () => {
  const views = buildPromptViews(prompts);

  assert.deepEqual(
    views.map((view) => view.key),
    ['styleRecreation', 'imageEditing', 'universal'],
  );
  assert.deepEqual(
    views.map((view) => view.label),
    ['Style Recreation', 'Image Editing', 'Universal'],
  );
  assert.deepEqual(
    views.map((view) => view.description),
    [
      'Create a new image with this look.',
      'Apply this look to your target image.',
      'Use this style in any image tool.',
    ],
  );
  assert.equal(views[0].text, prompts.styleRecreation);
  assert.equal(views[1].text, prompts.imageEditing);
  assert.equal(views[2].text, prompts.universal);
});

test('the aggregate view is complete and does not mutate its inputs', () => {
  const before = JSON.stringify({ profile, prompts });
  const view = buildResultsView(profile, prompts);

  assert.equal(view.sections.length, 5);
  assert.equal(view.palette.colors.length, 3);
  assert.equal(view.palette.detectedCount, 3);
  assert.equal(view.effects.items.length, 2);
  assert.equal(view.observations.total, 3);
  assert.equal(view.prompts.length, 3);
  assert.equal(JSON.stringify({ profile, prompts }), before);
});

test('unknown display values use one explicit readable fallback', () => {
  assert.equal(displayValue('unknown'), NOT_DETECTED);
  assert.equal(displayValue('soft directional'), 'soft directional');
});
