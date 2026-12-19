import type { AnalysisSuccessResponse } from '@reframe/shared';

export const PROMPT_KEYS = ['styleRecreation', 'imageEditing', 'universal'] as const;

export const ANALYZE_STYLE_PATH = '/api/analyze-style';

export type PromptKey = (typeof PROMPT_KEYS)[number];

export type AnalysisResult = Omit<AnalysisSuccessResponse, 'ok'>;

export interface AnalyzeStyleOptions {
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
  timeoutMs?: number;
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
const TIMEOUT_MESSAGE = 'Analysis took too long. Try again.';
const REQUEST_TOO_LARGE_MESSAGE = 'That image was too large for the analysis service. Use a smaller image under 2 MB.';
const RATE_LIMITED_MESSAGE = 'Analysis is busy right now. Try again shortly.';
const UNAVAILABLE_MESSAGE = 'Analysis is temporarily unavailable. Try again.';

export const DEFAULT_ANALYSIS_TIMEOUT_MS = 45_000;

function messageForCode(code: unknown): string {
  if (typeof code !== 'string') {
    return INVALID_RESPONSE_MESSAGE;
  }

  return ERROR_MESSAGES.get(code) ?? 'Analysis could not complete. Try again.';
}

function messageForStatus(status: number): string | null {
  if (status === 408) {
    return TIMEOUT_MESSAGE;
  }
  if (status === 413) {
    return REQUEST_TOO_LARGE_MESSAGE;
  }
  if (status === 429) {
    return RATE_LIMITED_MESSAGE;
  }
  if (status === 502 || status === 503 || status === 504) {
    return UNAVAILABLE_MESSAGE;
  }
  if (status >= 500) {
    return UNAVAILABLE_MESSAGE;
  }
  return null;
}

function isTimeoutError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'name' in error &&
    error.name === 'TimeoutError'
  );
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
  const timeoutMs = options.timeoutMs ?? DEFAULT_ANALYSIS_TIMEOUT_MS;
  const timeoutSignal =
    typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function' && timeoutMs > 0
      ? AbortSignal.timeout(timeoutMs)
      : null;
  const signal =
    options.signal && timeoutSignal && typeof AbortSignal.any === 'function'
      ? AbortSignal.any([options.signal, timeoutSignal])
      : options.signal ?? timeoutSignal ?? undefined;
  let response: Response;

  try {
    response = await fetchImpl(ANALYZE_STYLE_PATH, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ image }),
      signal,
      cache: 'no-store',
    });
  } catch (error) {
    if (isAbortError(error)) {
      throw error;
    }
    if (isTimeoutError(error)) {
      throw new AnalyzeStyleApiError('analysis_timeout', TIMEOUT_MESSAGE);
    }
    throw new AnalyzeStyleApiError('network_error', NETWORK_MESSAGE);
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch (error) {
    if (isAbortError(error)) {
      throw error;
    }
    if (isTimeoutError(error)) {
      throw new AnalyzeStyleApiError('analysis_timeout', TIMEOUT_MESSAGE);
    }
    const statusMessage = messageForStatus(response.status);
    throw new AnalyzeStyleApiError(
      statusMessage ? `http_${response.status}` : 'invalid_response',
      statusMessage ?? INVALID_RESPONSE_MESSAGE,
    );
  }

  const { AnalysisResponseSchema } = await import('@reframe/shared');
  const parsed = AnalysisResponseSchema.safeParse(payload);
  if (!parsed.success) {
    const statusMessage = !response.ok ? messageForStatus(response.status) : null;
    throw new AnalyzeStyleApiError(
      statusMessage ? `http_${response.status}` : 'invalid_response',
      statusMessage ?? INVALID_RESPONSE_MESSAGE,
    );
  }

  if (!parsed.data.ok) {
    throw new AnalyzeStyleApiError(parsed.data.error, messageForCode(parsed.data.error));
  }

  if (!response.ok) {
    const statusMessage = messageForStatus(response.status);
    throw new AnalyzeStyleApiError(
      statusMessage ? `http_${response.status}` : 'invalid_response',
      statusMessage ?? INVALID_RESPONSE_MESSAGE,
    );
  }

  return {
    model: parsed.data.model,
    profile: parsed.data.profile,
    prompts: parsed.data.prompts,
  };
}
