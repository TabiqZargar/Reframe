import type { StyleProfile } from './style-profile.js';

export const sampleProfile: StyleProfile = {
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
  effects: ['subtle vignette'],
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

export const unknownProfile: StyleProfile = {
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
  observations: [
    {
      kind: 'objective',
      attribute: 'visible effects',
      observation: 'unknown',
      confidence: 'low',
    },
  ],
};
