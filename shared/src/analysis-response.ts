import { z } from 'zod';
import { StylePromptsSchema } from './prompts.js';
import { StyleProfileSchema } from './style-profile.js';

export const AnalysisSuccessResponseSchema = z.object({
  ok: z.literal(true),
  model: z.string().min(1),
  profile: StyleProfileSchema,
  prompts: StylePromptsSchema,
});

export const AnalysisErrorResponseSchema = z.object({
  ok: z.literal(false),
  error: z.string().min(1),
});

export const AnalysisResponseSchema = z.union([
  AnalysisSuccessResponseSchema,
  AnalysisErrorResponseSchema,
]);

export type AnalysisSuccessResponse = z.infer<typeof AnalysisSuccessResponseSchema>;
export type AnalysisErrorResponse = z.infer<typeof AnalysisErrorResponseSchema>;
export type AnalysisResponse = z.infer<typeof AnalysisResponseSchema>;
