import { fileURLToPath } from 'node:url';
import {
  UNKNOWN,
  generatePrompts,
  safeParseStyleProfile,
  type StyleProfile,
  type StylePrompts,
} from '@reframe/shared';
import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config({ path: fileURLToPath(new URL('../.env', import.meta.url)) });

export const GEMINI_MODEL = 'gemini-3.1-flash-lite';

const GEMINI_URL = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;
const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
const MAX_DATA_URL_CHARS = 3 * 1024 * 1024;
const REQUEST_TIMEOUT_MS = 45_000;
const MAX_OUTPUT_TOKENS = 2048;
const MAX_DIAGNOSTIC_STATUS_LENGTH = 80;
const MAX_DIAGNOSTIC_MESSAGE_LENGTH = 200;
const MAX_VALIDATION_ISSUES = 8;
const MAX_VALIDATION_PATH_SEGMENTS = 6;
const SUPPORTED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
]);

const VALIDATION_PATH_SEGMENTS = new Set([
  'colors',
  'grading',
  'light',
  'texture',
  'mood',
  'photo',
  'effects',
  'observations',
  'palette',
  'dominantColors',
  'colorGrading',
  'lighting',
  'atmosphere',
  'photography',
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
  'aesthetic',
  'description',
  'depthOfField',
  'perspective',
  'framing',
  'hex',
  'role',
  'kind',
  'attribute',
  'observation',
  'confidence',
]);

const VALIDATION_ISSUE_CODE_PATTERN = /^[a-z][a-z0-9_]{0,39}$/;

const ANALYSIS_PROMPT = [
  'Analyze the reference image and return one strict JSON object matching the supplied response schema.',
  '',
  'Return these exact array fields:',
  '- colors: strings formatted "#RRGGBB|role", at most five entries.',
  '- grading: exactly five strings in this order: shadows, midtones, highlights, contrast, blackLevels.',
  '- light: exactly four strings in this order: type, direction, softness, intensity.',
  '- texture: exactly three strings in this order: grain, sharpness, softness.',
  '- mood: exactly three strings in this order: mood, aesthetic, description.',
  '- photo: exactly three strings in this order: depthOfField, perspective, framing.',
  '- effects: plain strings, at most twenty entries.',
  '- observations: strings formatted "kind|attribute|observation|confidence", at most fifty entries.',
  '',
  'Rules:',
  '- Use "|" only as the field separator; never include it inside a value.',
  '- Analyze visual treatment only. Do not identify or describe subject identity, brands, locations, or personal attributes.',
  '- Separate objective observations from subjective interpretations. Observation kind must always be exactly "objective" for directly visible qualities or "subjective" for mood or aesthetic readings; never use "unknown" for kind.',
  '- Observation confidence must always be exactly "high" for clearly visible evidence, "medium" for reasonable inference, or "low" for weak or ambiguous evidence; never use "unknown" for confidence.',
  '- For an uncertain observation, include only conservatively described visible or inferred details and set confidence "low"; do not invent details.',
  '- Identify at most five dominant colors with approximate 6-digit HEX values. Use "unknown" when a color cannot be approximated.',
  '- Never invent camera settings, lenses, focal lengths, shutter speeds, ISO values, software, presets, film stocks, or editing values.',
  `- Use the exact string "${UNKNOWN}" only for non-enum text values or dominant color HEX values. Do not infer a specific treatment for unknown values, and never use "${UNKNOWN}" for observation kind or confidence.`,
  '- Treat photo depthOfField as a transferable visual treatment. Treat photo perspective and photo framing as reference composition information only, not transferable aesthetic characteristics.',
  '- Do not add fields, omit required fields, or include prose outside the JSON object.',
].join('\n');

const envSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  GEMINI_API_KEY: z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
    z.string().trim().min(1).optional(),
  ),
});

export const env = envSchema.parse(process.env);

export interface StyleAnalysisSuccess {
  ok: true;
  profile: StyleProfile;
  prompts: StylePrompts;
}

export interface StyleAnalysisFailure {
  ok: false;
  status: number;
  error: string;
}

export interface StyleAnalysisCancelled {
  ok: false;
  cancelled: true;
}

export interface AnalyzeStyleOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
}

export type StyleAnalysisResult =
  | StyleAnalysisSuccess
  | StyleAnalysisFailure
  | StyleAnalysisCancelled;

const RequestBodySchema = z.strictObject({
  image: z.string().min(1).max(MAX_DATA_URL_CHARS),
});

const GeminiResponseSchema = z.object({
  candidates: z.array(
    z.object({
      content: z.object({
        parts: z.array(z.object({ text: z.string().optional() })),
      }),
    }),
  ),
});

const ProviderErrorSchema = z.object({
  error: z.object({
    status: z.string(),
    details: z.array(z.object({ reason: z.string().optional() })).optional(),
  }),
});

type JsonSchemaNode = Record<string, unknown>;

export const MINIMAL_STRUCTURED_OUTPUT_SCHEMA: JsonSchemaNode = {
  type: 'object',
  properties: {
    title: { type: 'string' },
    summary: { type: 'string' },
  },
  required: ['title', 'summary'],
  additionalProperties: false,
};

const COMPACT_KEYS = [
  'colors',
  'grading',
  'light',
  'texture',
  'mood',
  'photo',
  'effects',
  'observations',
] as const;

const COMPACT_ARRAY_SCHEMA: JsonSchemaNode = {
  type: 'array',
  items: { type: 'string' },
};

export const RESPONSE_JSON_SCHEMA: JsonSchemaNode = {
  type: 'object',
  properties: Object.fromEntries(COMPACT_KEYS.map((key) => [key, COMPACT_ARRAY_SCHEMA])),
  required: [...COMPACT_KEYS],
  additionalProperties: false,
};

const COMPACT_SEPARATOR = '|';

export const GeminiProfileDtoSchema = z.strictObject({
  colors: z.array(z.string()),
  grading: z.tuple([z.string(), z.string(), z.string(), z.string(), z.string()]),
  light: z.tuple([z.string(), z.string(), z.string(), z.string()]),
  texture: z.tuple([z.string(), z.string(), z.string()]),
  mood: z.tuple([z.string(), z.string(), z.string()]),
  photo: z.tuple([z.string(), z.string(), z.string()]),
  effects: z.array(z.string()),
  observations: z.array(z.string()),
});

export type GeminiProfileDto = z.infer<typeof GeminiProfileDtoSchema>;

interface ProviderDiagnostic {
  code?: number;
  status?: string;
  message?: string;
}

type ValidationStage = 'dto' | 'color_entry' | 'observation_entry' | 'canonical';

interface ValidationIssue {
  path: string;
  code: string;
}

interface ValidationDiagnostic {
  stage: ValidationStage;
  issues: ValidationIssue[];
}

interface ZodIssueLike {
  path?: unknown;
  code?: unknown;
}

class GeminiAnalysisError extends Error {
  readonly status: number;
  readonly code: string;
  readonly diagnostic?: ProviderDiagnostic;
  readonly validationDiagnostic?: ValidationDiagnostic;

  constructor(
    status: number,
    code: string,
    diagnostic?: ProviderDiagnostic,
    validationDiagnostic?: ValidationDiagnostic,
  ) {
    super(code);
    this.name = 'GeminiAnalysisError';
    this.status = status;
    this.code = code;
    this.diagnostic = diagnostic;
    this.validationDiagnostic = validationDiagnostic;
  }
}

function splitCompactEntry(entry: string, fieldCount: number): string[] | null {
  const parts = entry.split(COMPACT_SEPARATOR);
  if (parts.length !== fieldCount) return null;
  const trimmed = parts.map((part) => part.trim());
  return trimmed.every((part) => part.length > 0) ? trimmed : null;
}

const BARE_HEX_PATTERN = /^[0-9a-fA-F]{6}$/;

function normalizeCompactHex(value: string): string {
  return BARE_HEX_PATTERN.test(value) ? `#${value}` : value;
}

function sanitizeValidationPath(path: unknown): string {
  const segments = Array.isArray(path) ? path.slice(0, MAX_VALIDATION_PATH_SEGMENTS) : [];
  const sanitized = segments.map((segment) => {
    if (
      typeof segment === 'number' &&
      Number.isInteger(segment) &&
      segment >= 0 &&
      segment < 1000
    ) {
      return String(segment);
    }
    if (typeof segment === 'string' && VALIDATION_PATH_SEGMENTS.has(segment)) {
      return segment;
    }
    return '[redacted]';
  });

  return sanitized.length > 0 ? sanitized.join('.') : 'root';
}

function sanitizeValidationCode(code: unknown): string {
  if (typeof code !== 'string' || !VALIDATION_ISSUE_CODE_PATTERN.test(code)) {
    return 'validation_error';
  }
  return code;
}

function buildValidationDiagnostic(
  stage: ValidationStage,
  issues: readonly ZodIssueLike[] = [],
): ValidationDiagnostic {
  return {
    stage,
    issues: issues.slice(0, MAX_VALIDATION_ISSUES).map((issue) => ({
      path: sanitizeValidationPath(issue.path),
      code: sanitizeValidationCode(issue.code),
    })),
  };
}

function invalidDtoError(diagnostic: ValidationDiagnostic): GeminiAnalysisError {
  return new GeminiAnalysisError(502, 'gemini_schema_invalid', undefined, diagnostic);
}

export function mapGeminiDtoToStyleProfile(input: unknown): StyleProfile {
  const parsed = GeminiProfileDtoSchema.safeParse(input);
  if (!parsed.success) {
    throw invalidDtoError(buildValidationDiagnostic('dto', parsed.error.issues));
  }
  const dto = parsed.data;

  const [shadows, midtones, highlights, contrast, blackLevels] = dto.grading;
  const [lightType, direction, lightSoftness, intensity] = dto.light;
  const [grain, sharpness, textureSoftness] = dto.texture;
  const [mood, aesthetic, description] = dto.mood;
  const [depthOfField, perspective, framing] = dto.photo;

  const dominantColors = dto.colors.map((entry, index) => {
    const parts = splitCompactEntry(entry, 2);
    if (!parts) {
      throw invalidDtoError(
        buildValidationDiagnostic('color_entry', [
          { path: ['colors', index], code: 'invalid_compact_entry' },
        ]),
      );
    }
    return { hex: normalizeCompactHex(parts[0]!), role: parts[1]! };
  });

  const observations = dto.observations.map((entry, index) => {
    const parts = splitCompactEntry(entry, 4);
    if (!parts) {
      throw invalidDtoError(
        buildValidationDiagnostic('observation_entry', [
          { path: ['observations', index], code: 'invalid_compact_entry' },
        ]),
      );
    }
    return {
      kind: parts[0]!,
      attribute: parts[1]!,
      observation: parts[2]!,
      confidence: parts[3]!,
    };
  });

  const profile = safeParseStyleProfile({
    palette: {
      dominantColors,
      colorGrading: { shadows, midtones, highlights, contrast, blackLevels },
    },
    lighting: {
      type: lightType,
      direction,
      softness: lightSoftness,
      intensity,
    },
    texture: { grain, sharpness, softness: textureSoftness },
    atmosphere: { mood, aesthetic, description },
    photography: { depthOfField, perspective, framing },
    effects: dto.effects,
    observations,
  });
  if (!profile.success) {
    throw invalidDtoError(buildValidationDiagnostic('canonical', profile.error.issues));
  }
  return profile.data;
}

function decodeImage(dataUrl: string): { mimeType: string; data: string } {
  const match = /^data:(image\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/]+={0,2})$/.exec(dataUrl);
  if (!match) {
    throw new GeminiAnalysisError(400, 'invalid_image');
  }

  const mimeType = match[1];
  const data = match[2];
  if (!SUPPORTED_MIME_TYPES.has(mimeType)) {
    throw new GeminiAnalysisError(400, 'unsupported_image_type');
  }

  const bytes = Buffer.from(data, 'base64');
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_IMAGE_BYTES) {
    throw new GeminiAnalysisError(413, 'image_too_large');
  }
  if (bytes.toString('base64') !== data) {
    throw new GeminiAnalysisError(400, 'invalid_image');
  }

  return { mimeType, data };
}

function providerError(status: number, diagnostic?: ProviderDiagnostic): GeminiAnalysisError {
  if (status === 400) {
    return new GeminiAnalysisError(502, 'gemini_rejected_request', diagnostic);
  }
  if (status === 401 || status === 403) {
    return new GeminiAnalysisError(502, 'gemini_authentication_failed');
  }
  if (status === 429) {
    return new GeminiAnalysisError(502, 'gemini_rate_limited');
  }
  if (status >= 500) {
    return new GeminiAnalysisError(502, 'gemini_unavailable');
  }
  return new GeminiAnalysisError(502, 'gemini_request_failed');
}

function isAuthenticationError(payload: unknown): boolean {
  const parsed = ProviderErrorSchema.safeParse(payload);
  if (!parsed.success) {
    return false;
  }

  const authCode = /^(API_KEY_INVALID|API_KEY_EXPIRED|PERMISSION_DENIED|UNAUTHENTICATED)$/i;
  if (authCode.test(parsed.data.error.status)) {
    return true;
  }

  return (parsed.data.error.details ?? []).some(
    (detail) => detail.reason && authCode.test(detail.reason),
  );
}

function sanitizeDiagnosticValue(value: string, maxLength: number): string {
  const sanitized = value
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(
      /(api[_-]?key|x-goog-api-key|authorization|bearer|token|secret|password|cookie)\s*[:=]\s*(?:bearer\s+)?(?:'[^']*'|"[^"]*"|[^\s,;}]+)/gi,
      '[redacted-secret]',
    )
    .replace(/data:[^\s,;]+;base64,[A-Za-z0-9+/=]+/gi, '[redacted-data-url]')
    .replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g, '[redacted-token]')
    .replace(/\bAIza[0-9A-Za-z_-]{20,}\b/g, '[redacted-api-key]')
    .replace(/\{.*\}/g, '[redacted-object]')
    .replace(/[A-Za-z0-9+/=_-]{60,}/g, '[redacted-long-token]');

  return sanitized.length > maxLength ? `${sanitized.slice(0, maxLength - 1)}…` : sanitized;
}

function extractProviderDiagnostic(payload: unknown): ProviderDiagnostic | undefined {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return undefined;
  }

  const rawError = (payload as { error?: unknown }).error;
  if (!rawError || typeof rawError !== 'object' || Array.isArray(rawError)) {
    return undefined;
  }

  const error = rawError as Record<string, unknown>;
  const diagnostic: ProviderDiagnostic = {};

  if (typeof error['code'] === 'number' && Number.isInteger(error['code'])) {
    diagnostic.code = error['code'];
  }
  if (typeof error['status'] === 'string') {
    diagnostic.status = sanitizeDiagnosticValue(error['status'], MAX_DIAGNOSTIC_STATUS_LENGTH);
  }
  if (typeof error['message'] === 'string') {
    diagnostic.message = sanitizeDiagnosticValue(error['message'], MAX_DIAGNOSTIC_MESSAGE_LENGTH);
  }

  return Object.keys(diagnostic).length > 0 ? diagnostic : undefined;
}

function logProviderDiagnostic(diagnostic: ProviderDiagnostic): void {
  console.warn('Gemini provider rejection diagnostic', JSON.stringify(diagnostic));
}

function logValidationDiagnostic(diagnostic: ValidationDiagnostic): void {
  console.warn('Gemini validation diagnostic', JSON.stringify(diagnostic));
}

function extractText(payload: unknown): string {
  const parsed = GeminiResponseSchema.safeParse(payload);
  if (!parsed.success) {
    throw new GeminiAnalysisError(502, 'gemini_invalid_response');
  }

  const text = parsed.data.candidates
    .flatMap((candidate) => candidate.content.parts)
    .map((part) => part.text?.trim())
    .find((value): value is string => Boolean(value));

  if (!text) {
    throw new GeminiAnalysisError(502, 'gemini_empty_response');
  }
  return text;
}

function extractProfile(payload: unknown): StyleProfile {
  const text = extractText(payload);
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new GeminiAnalysisError(502, 'gemini_malformed_json');
  }

  return mapGeminiDtoToStyleProfile(parsed);
}

export async function analyzeStyle(
  input: unknown,
  options: AnalyzeStyleOptions = {},
): Promise<StyleAnalysisResult> {
  const { signal } = options;
  let timeoutSignal: AbortSignal | undefined;

  const cancelled = (): StyleAnalysisCancelled => ({ ok: false, cancelled: true });

  try {
    if (signal?.aborted) {
      return cancelled();
    }

    if (!env.GEMINI_API_KEY) {
      throw new GeminiAnalysisError(503, 'gemini_key_not_configured');
    }

    const parsed = RequestBodySchema.safeParse(input);
    if (!parsed.success) {
      throw new GeminiAnalysisError(400, 'invalid_request');
    }

    if (signal?.aborted) {
      return cancelled();
    }

    const image = decodeImage(parsed.data.image);

    if (signal?.aborted) {
      return cancelled();
    }

    timeoutSignal = AbortSignal.timeout(options.timeoutMs ?? REQUEST_TIMEOUT_MS);
    const requestSignal = signal ? AbortSignal.any([signal, timeoutSignal]) : timeoutSignal;

    const response = await fetch(GEMINI_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': env.GEMINI_API_KEY,
      },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              { text: ANALYSIS_PROMPT },
              { inline_data: { mime_type: image.mimeType, data: image.data } },
            ],
          },
        ],
        generationConfig: {
          maxOutputTokens: MAX_OUTPUT_TOKENS,
          responseFormat: {
            text: {
              mimeType: 'APPLICATION_JSON',
              schema: RESPONSE_JSON_SCHEMA,
            },
          },
        },
      }),
      signal: requestSignal,
    });

    if (!response.ok) {
      const providerPayload = await response.json().catch(() => null);
      if (isAuthenticationError(providerPayload)) {
        throw new GeminiAnalysisError(502, 'gemini_authentication_failed');
      }
      const diagnostic =
        response.status === 400 ? extractProviderDiagnostic(providerPayload) : undefined;
      throw providerError(response.status, diagnostic);
    }

    const profile = extractProfile(await response.json());
    let prompts: StylePrompts;
    try {
      prompts = generatePrompts(profile);
    } catch {
      throw new GeminiAnalysisError(502, 'prompt_generation_failed');
    }

    return { ok: true, profile, prompts };
  } catch (error) {
    if (signal?.aborted) {
      return cancelled();
    }
    if (error instanceof GeminiAnalysisError) {
      if (error.diagnostic) {
        logProviderDiagnostic(error.diagnostic);
      }
      if (error.validationDiagnostic) {
        logValidationDiagnostic(error.validationDiagnostic);
      }
      return { ok: false, status: error.status, error: error.code };
    }
    if (timeoutSignal?.aborted || (error instanceof Error && error.name === 'TimeoutError')) {
      return { ok: false, status: 504, error: 'gemini_timeout' };
    }
    return { ok: false, status: 502, error: 'gemini_request_failed' };
  }
}
