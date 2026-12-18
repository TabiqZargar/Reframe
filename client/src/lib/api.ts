import type { AnalysisSuccessResponse } from '@reframe/shared';

export const PROMPT_KEYS = ['styleRecreation', 'imageEditing', 'universal'] as const;

export const ANALYZE_STYLE_PATH = '/api/analyze-style';

export type PromptKey = (typeof PROMPT_KEYS)[number];

export type AnalysisResult = Omit<AnalysisSuccessResponse, 'ok'>;

export interface AnalyzeStyleOptions {
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
}

export class AnalyzeStyleApiError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'AnalyzeStyleApiError';
    this.code = code;
  }
}

const ERROR_MESSAGES = new Map<string, string>([
  ['invalid_request', 'That image could not be sent. Try another image.'],
  ['invalid_image', 'That image could not be read. Try another image.'],
  ['unsupported_image_type', 'Use a JPG, PNG, or WEBP image.'],
  ['image_too_large', 'Keep images under 2 MB.'],
  ['image_dimensions_too_large', 'Use a smaller image. The maximum is 20 megapixels and 8192 pixels per side.'],
  ['gemini_key_not_configured', 'Analysis is not configured yet. Try again later.'],
  ['gemini_authentication_failed', 'Analysis could not start. Try again later.'],
  ['gemini_rate_limited', 'Analysis is busy right now. Try again shortly.'],
  ['gemini_unavailable', 'Analysis is temporarily unavailable. Try again.'],
  ['gemini_timeout', 'Analysis took too long. Try again.'],
  ['gemini_request_failed', 'Analysis could not complete. Try again.'],
  ['gemini_rejected_request', 'That image could not be analyzed. Try another image.'],
  ['gemini_invalid_response', 'The analysis response was invalid. Try again.'],
  ['gemini_empty_response', 'The analysis returned no result. Try again.'],
  ['gemini_malformed_json', 'The analysis response was invalid. Try again.'],
  ['gemini_schema_invalid', 'The analysis response was invalid. Try again.'],
  ['prompt_generation_failed', 'The prompts could not be generated. Try again.'],
]);

const NETWORK_MESSAGE = 'Could not reach the analysis service. Check your connection and try again.';
const INVALID_RESPONSE_MESSAGE = 'The analysis response was invalid. Try again.';

function messageForCode(code: unknown): string {
  if (typeof code !== 'string') {
    return INVALID_RESPONSE_MESSAGE;
  }

  return ERROR_MESSAGES.get(code) ?? 'Analysis could not complete. Try again.';
}

export function isAbortError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'name' in error &&
    error.name === 'AbortError'
  );
}

export async function analyzeStyleImage(
  image: string,
  options: AnalyzeStyleOptions = {},
): Promise<AnalysisResult> {
  const fetchImpl = options.fetchImpl ?? fetch;
  let response: Response;

  try {
    response = await fetchImpl(ANALYZE_STYLE_PATH, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ image }),
      signal: options.signal,
      cache: 'no-store',
    });
  } catch (error) {
    if (isAbortError(error)) {
      throw error;
    }
    throw new AnalyzeStyleApiError('network_error', NETWORK_MESSAGE);
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new AnalyzeStyleApiError('invalid_response', INVALID_RESPONSE_MESSAGE);
  }

  const { AnalysisResponseSchema } = await import('@reframe/shared');
  const parsed = AnalysisResponseSchema.safeParse(payload);
  if (!parsed.success) {
    throw new AnalyzeStyleApiError('invalid_response', INVALID_RESPONSE_MESSAGE);
  }

  if (!parsed.data.ok) {
    throw new AnalyzeStyleApiError(parsed.data.error, messageForCode(parsed.data.error));
  }

  if (!response.ok) {
    throw new AnalyzeStyleApiError('invalid_response', INVALID_RESPONSE_MESSAGE);
  }

  return {
    model: parsed.data.model,
    profile: parsed.data.profile,
    prompts: parsed.data.prompts,
  };
}
