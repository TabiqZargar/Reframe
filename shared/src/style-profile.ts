import { z } from 'zod';

export const UNKNOWN = 'unknown' as const;

const MAX_COLORS = 5;
const MAX_EFFECTS = 20;
const MAX_OBSERVATIONS = 50;

export const ConfidenceSchema = z.enum(['high', 'medium', 'low']);
export const ObservationKindSchema = z.enum(['objective', 'subjective']);

const HexColorSchema = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/, 'Expected a 6-digit HEX color');

const UnknownableTextSchema = z.string().min(1);
const UnknownableHexSchema = z.union([z.literal(UNKNOWN), HexColorSchema]);

export const DominantColorSchema = z.strictObject({
  hex: UnknownableHexSchema,
  role: UnknownableTextSchema,
});

export const ColorGradingSchema = z.strictObject({
  shadows: UnknownableTextSchema,
  midtones: UnknownableTextSchema,
  highlights: UnknownableTextSchema,
  contrast: UnknownableTextSchema,
  blackLevels: UnknownableTextSchema,
});

export const PaletteSchema = z.strictObject({
  dominantColors: z.array(DominantColorSchema).max(MAX_COLORS),
  colorGrading: ColorGradingSchema,
});

export const LightingSchema = z.strictObject({
  type: UnknownableTextSchema,
  direction: UnknownableTextSchema,
  softness: UnknownableTextSchema,
  intensity: UnknownableTextSchema,
});

export const TextureSchema = z.strictObject({
  grain: UnknownableTextSchema,
  sharpness: UnknownableTextSchema,
  softness: UnknownableTextSchema,
});

export const AtmosphereSchema = z.strictObject({
  mood: UnknownableTextSchema,
  aesthetic: UnknownableTextSchema,
  description: UnknownableTextSchema,
});

export const PhotographySchema = z.strictObject({
  depthOfField: UnknownableTextSchema,
  perspective: UnknownableTextSchema,
  framing: UnknownableTextSchema,
});

export const ObservationSchema = z.strictObject({
  kind: ObservationKindSchema,
  attribute: UnknownableTextSchema,
  observation: UnknownableTextSchema,
  confidence: ConfidenceSchema,
});

export const StyleProfileSchema = z.strictObject({
  palette: PaletteSchema,
  lighting: LightingSchema,
  texture: TextureSchema,
  atmosphere: AtmosphereSchema,
  photography: PhotographySchema,
  effects: z.array(UnknownableTextSchema).max(MAX_EFFECTS),
  observations: z.array(ObservationSchema).max(MAX_OBSERVATIONS),
});

export type Confidence = z.infer<typeof ConfidenceSchema>;
export type ObservationKind = z.infer<typeof ObservationKindSchema>;
export type DominantColor = z.infer<typeof DominantColorSchema>;
export type Observation = z.infer<typeof ObservationSchema>;
export type StyleProfile = z.infer<typeof StyleProfileSchema>;

export function parseStyleProfile(input: unknown): StyleProfile {
  return StyleProfileSchema.parse(input);
}

export function safeParseStyleProfile(input: unknown) {
  return StyleProfileSchema.safeParse(input);
}
