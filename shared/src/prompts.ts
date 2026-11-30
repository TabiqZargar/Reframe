import { z } from 'zod';
import {
  UNKNOWN,
  parseStyleProfile,
  type ObservationKind,
  type StyleProfile,
} from './style-profile.js';

export const PROMPT_KEYS = ['styleRecreation', 'imageEditing', 'universal'] as const;

export const StylePromptsSchema = z.object({
  styleRecreation: z.string(),
  imageEditing: z.string(),
  universal: z.string(),
});

export type StylePrompts = z.infer<typeof StylePromptsSchema>;

type SpecificationMode = 'recreation' | 'transfer';

const PRESERVATION =
  'Strictly preserve the target image identity, face, pose, clothing, body proportions, objects, and composition. Change only the visual treatment.';

const COMPOSITION_PRESERVATION =
  'Preserve the target image original framing, camera perspective, crop, subject placement, and composition. Do not transfer reference framing, camera perspective, subject placement, crop, or composition when that would alter the target image.';

const UNKNOWN_NOTE = `Where a value is '${UNKNOWN}', do not infer a specific treatment.`;

const COMPOSITION_FIELDS = new Set(['perspective', 'framing']);

const fieldLabel = (key: string): string =>
  key.replace(/[A-Z]/g, (letter) => ` ${letter.toLowerCase()}`);

const formatValue = (value: string): string =>
  value === UNKNOWN ? `${UNKNOWN} (do not infer a specific treatment)` : value;

const formatEntries = (entries: [string, string][]): string[] =>
  entries.map(([key, value]) => `- ${fieldLabel(key)}: ${formatValue(value)}`);

const formatRecord = (values: Record<string, string>): string[] =>
  formatEntries(Object.entries(values));

const styleSpecification = (profile: StyleProfile, mode: SpecificationMode): string => {
  const colorLines = profile.palette.dominantColors.length
    ? profile.palette.dominantColors.map(
        (color, index) =>
          `- Dominant color ${index + 1}: ${formatValue(color.hex)} — ${formatValue(color.role)}`,
      )
    : ['- none recorded'];

  const effectLines = profile.effects.length
    ? profile.effects.map((effect) => `- ${formatValue(effect)}`)
    : ['- none recorded'];

  const photographyEntries = Object.entries(profile.photography);
  const transferablePhotography = photographyEntries.filter(
    ([key]) => !COMPOSITION_FIELDS.has(key),
  );
  const referenceComposition = photographyEntries.filter(([key]) =>
    COMPOSITION_FIELDS.has(key),
  );

  const photographyLines =
    mode === 'recreation'
      ? ['Photography:', ...formatEntries(photographyEntries)]
      : [
          'Photography treatment (transferable):',
          ...formatEntries(transferablePhotography),
          'Reference composition (not transferred):',
          ...formatEntries(referenceComposition),
        ];

  const observationLines = (kind: ObservationKind): string[] => {
    const items = profile.observations.filter((item) => item.kind === kind);
    return items.length
      ? items.map(
          (item) =>
            `- ${item.attribute}: ${formatValue(item.observation)} (confidence: ${item.confidence})`,
        )
      : ['- none recorded'];
  };

  return [
    'Style profile:',
    'Color palette:',
    ...colorLines,
    'Color grading:',
    ...formatRecord(profile.palette.colorGrading),
    'Lighting:',
    ...formatRecord(profile.lighting),
    'Texture:',
    ...formatRecord(profile.texture),
    'Subjective atmosphere:',
    ...formatRecord(profile.atmosphere),
    ...photographyLines,
    'Visible effects (observed only):',
    ...effectLines,
    'Objective observations:',
    ...observationLines('objective'),
    'Subjective interpretations:',
    ...observationLines('subjective'),
  ].join('\n');
};

export function generatePrompts(profile: unknown): StylePrompts {
  const validated = parseStyleProfile(profile);
  const recreationSpecification = styleSpecification(validated, 'recreation');
  const transferSpecification = styleSpecification(validated, 'transfer');

  return {
    styleRecreation: [
      'Create a new image that recreates the visual aesthetic below.',
      'Do not require the same subject or identity as the reference; choose a different subject and arrangement.',
      'Framing and perspective below are optional reference composition cues, not requirements.',
      '',
      recreationSpecification,
      '',
      `Apply only the described visual treatment. ${UNKNOWN_NOTE}`,
    ].join('\n'),

    imageEditing: [
      'Apply the visual aesthetic below to the provided target image.',
      PRESERVATION,
      COMPOSITION_PRESERVATION,
      'Use only the transferable visual treatment below; ignore the reference composition fields.',
      'Do not add, remove, reposition, or restyle subject matter; change only the described transferable visual treatment.',
      '',
      transferSpecification,
      '',
      `${UNKNOWN_NOTE} Leave that aspect unchanged when its value is '${UNKNOWN}'.`,
    ].join('\n'),

    universal: [
      'Tool-independent aesthetic prompt.',
      '',
      'Style instructions:',
      'Apply only the transferable visual treatment described below.',
      transferSpecification,
      UNKNOWN_NOTE,
      '',
      'Subject-preservation instructions:',
      PRESERVATION,
      COMPOSITION_PRESERVATION,
      'Do not change subject matter or geometry to satisfy the style instructions.',
    ].join('\n'),
  };
}
