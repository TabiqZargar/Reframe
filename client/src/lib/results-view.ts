import type {
  Confidence,
  Observation,
  ObservationKind,
  StyleProfile,
  StylePrompts,
} from '@reframe/shared';
import type { PromptKey } from './api';

const UNKNOWN = 'unknown';
const PROMPT_KEYS = ['styleRecreation', 'imageEditing', 'universal'] as const;

export const NOT_DETECTED = 'Not detected';
export const EMPTY_PALETTE_MESSAGE = 'No dominant colors detected.';
export const EMPTY_EFFECTS_MESSAGE = 'No visible effects reported.';
export const EMPTY_OBSERVATIONS_MESSAGE = 'No observations reported.';

export function displayValue(value: string): string {
  return value === UNKNOWN ? NOT_DETECTED : value;
}

export interface PaletteColorView {
  index: number;
  hex: string | null;
  displayHex: string;
  role: string;
  displayRole: string;
  isKnown: boolean;
}

export interface PaletteView {
  colors: PaletteColorView[];
  detectedCount: number;
  isEmpty: boolean;
  emptyMessage: string | null;
}

export function buildPaletteView(palette: StyleProfile['palette']): PaletteView {
  const colors = palette.dominantColors.map((color, index) => {
    const isKnown = color.hex !== UNKNOWN && color.hex.trim() !== '';

    return {
      index,
      hex: isKnown ? color.hex : null,
      displayHex: isKnown ? color.hex : NOT_DETECTED,
      role: color.role,
      displayRole: displayValue(color.role),
      isKnown,
    };
  });

  return {
    colors,
    detectedCount: colors.filter((color) => color.isKnown).length,
    isEmpty: colors.length === 0,
    emptyMessage: colors.length === 0 ? EMPTY_PALETTE_MESSAGE : null,
  };
}

export function getHexCopyLabel(color: PaletteColorView): string | null {
  return color.isKnown && color.hex ? `Copy ${color.hex}` : null;
}

export interface ProfileFieldView {
  key: string;
  label: string;
  value: string;
  displayValue: string;
}

export type ProfileSectionKey =
  | 'color-grading'
  | 'lighting'
  | 'texture'
  | 'atmosphere'
  | 'photography';

export interface ProfileSectionView {
  key: ProfileSectionKey;
  title: string;
  fields: ProfileFieldView[];
}

function field(key: string, label: string, value: string): ProfileFieldView {
  return {
    key,
    label,
    value,
    displayValue: displayValue(value),
  };
}

export function buildProfileSections(profile: StyleProfile): ProfileSectionView[] {
  const { palette, lighting, texture, atmosphere, photography } = profile;

  return [
    {
      key: 'color-grading',
      title: 'Color grading',
      fields: [
        field('shadows', 'Shadows', palette.colorGrading.shadows),
        field('midtones', 'Midtones', palette.colorGrading.midtones),
        field('highlights', 'Highlights', palette.colorGrading.highlights),
        field('contrast', 'Contrast', palette.colorGrading.contrast),
        field('blackLevels', 'Black levels', palette.colorGrading.blackLevels),
      ],
    },
    {
      key: 'lighting',
      title: 'Lighting',
      fields: [
        field('type', 'Type', lighting.type),
        field('direction', 'Direction', lighting.direction),
        field('softness', 'Softness', lighting.softness),
        field('intensity', 'Intensity', lighting.intensity),
      ],
    },
    {
      key: 'texture',
      title: 'Texture',
      fields: [
        field('grain', 'Grain', texture.grain),
        field('sharpness', 'Sharpness', texture.sharpness),
        field('softness', 'Softness', texture.softness),
      ],
    },
    {
      key: 'atmosphere',
      title: 'Atmosphere',
      fields: [
        field('mood', 'Mood', atmosphere.mood),
        field('aesthetic', 'Aesthetic', atmosphere.aesthetic),
        field('description', 'Description', atmosphere.description),
      ],
    },
    {
      key: 'photography',
      title: 'Photography',
      fields: [
        field('depthOfField', 'Depth of field', photography.depthOfField),
        field('perspective', 'Perspective', photography.perspective),
        field('framing', 'Framing', photography.framing),
      ],
    },
  ];
}

export interface EffectView {
  id: string;
  index: number;
  value: string;
  displayValue: string;
}

export interface EffectsView {
  items: EffectView[];
  isEmpty: boolean;
  emptyMessage: string | null;
}

export function buildEffectsView(effects: string[]): EffectsView {
  const items = effects.map((value, index) => ({
    id: `${index}-${value}`,
    index,
    value,
    displayValue: displayValue(value),
  }));

  return {
    items,
    isEmpty: items.length === 0,
    emptyMessage: items.length === 0 ? EMPTY_EFFECTS_MESSAGE : null,
  };
}

export interface ObservationView {
  id: string;
  kind: ObservationKind;
  attribute: string;
  displayAttribute: string;
  observation: string;
  displayObservation: string;
  confidence: Confidence;
  confidenceLabel: string;
}

export interface ObservationsView {
  objective: ObservationView[];
  subjective: ObservationView[];
  total: number;
  isEmpty: boolean;
  emptyMessage: string | null;
}

const CONFIDENCE_LABELS: Record<Confidence, string> = {
  high: 'High confidence',
  medium: 'Medium confidence',
  low: 'Low confidence',
};

export function buildObservationsView(observations: Observation[]): ObservationsView {
  const items: ObservationView[] = observations.map((item, index) => ({
    id: `${item.kind}-${index}`,
    kind: item.kind,
    attribute: item.attribute,
    displayAttribute: displayValue(item.attribute),
    observation: item.observation,
    displayObservation: displayValue(item.observation),
    confidence: item.confidence,
    confidenceLabel: CONFIDENCE_LABELS[item.confidence],
  }));

  const objective = items.filter((item) => item.kind === 'objective');
  const subjective = items.filter((item) => item.kind === 'subjective');

  return {
    objective,
    subjective,
    total: items.length,
    isEmpty: items.length === 0,
    emptyMessage: items.length === 0 ? EMPTY_OBSERVATIONS_MESSAGE : null,
  };
}

export const PROMPT_LABELS: Record<PromptKey, string> = {
  styleRecreation: 'Style Recreation',
  imageEditing: 'Image Editing',
  universal: 'Universal',
};

export const PROMPT_DESCRIPTIONS: Record<PromptKey, string> = {
  styleRecreation: 'Create a new image with this look.',
  imageEditing: 'Apply this look to your target image.',
  universal: 'Use this style in any image tool.',
};

export interface PromptView {
  key: PromptKey;
  label: string;
  description: string;
  text: string;
}

export function buildPromptViews(prompts: StylePrompts): PromptView[] {
  return PROMPT_KEYS.map((key) => ({
    key,
    label: PROMPT_LABELS[key],
    description: PROMPT_DESCRIPTIONS[key],
    text: prompts[key],
  }));
}

export interface ResultsView {
  palette: PaletteView;
  sections: ProfileSectionView[];
  effects: EffectsView;
  observations: ObservationsView;
  prompts: PromptView[];
}

export function buildResultsView(profile: StyleProfile, prompts: StylePrompts): ResultsView {
  return {
    palette: buildPaletteView(profile.palette),
    sections: buildProfileSections(profile),
    effects: buildEffectsView(profile.effects),
    observations: buildObservationsView(profile.observations),
    prompts: buildPromptViews(prompts),
  };
}
