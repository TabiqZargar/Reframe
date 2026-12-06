process.env['GEMINI_API_KEY'] = 'test-key';

import assert from 'node:assert/strict';
import test, { after, beforeEach } from 'node:test';
import { generatePrompts, type StyleProfile } from '@reframe/shared';
import sharp from 'sharp';
import { sampleProfile, unknownProfile } from '../../shared/src/test-fixture.js';
import type { GeminiProfileDto } from './gemini.js';

const {
  GeminiProfileDtoSchema,
  MINIMAL_STRUCTURED_OUTPUT_SCHEMA,
  RESPONSE_JSON_SCHEMA,
  analyzeStyle,
  mapGeminiDtoToStyleProfile,
} = await import('./gemini.js');

const imageDataUrl =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=';

interface FetchCall {
  url: string;
  init?: RequestInit;
}

type JsonNode = Record<string, unknown>;

function asNode(value: unknown): JsonNode {
  return value as JsonNode;
}

const calls: FetchCall[] = [];
const warnings: string[] = [];
const originalFetch = globalThis.fetch;
const originalWarn = console.warn;
let nextResponse: Response;

function modelResponse(payload: unknown): Response {
  return {
    ok: true,
    status: 200,
    json: async () => payload,
  } as unknown as Response;
}

function errorResponse(status: number, payload: unknown): Response {
  return {
    ok: false,
    status,
    json: async () => payload,
  } as unknown as Response;
}

function malformedErrorResponse(status: number): Response {
  return {
    ok: false,
    status,
    json: async () => {
      throw new SyntaxError('malformed provider JSON');
    },
  } as unknown as Response;
}

function textResponse(text: string): Response {
  return modelResponse({
    candidates: [{ content: { parts: [{ text }] } }],
  });
}

function toDto(profile: StyleProfile): GeminiProfileDto {
  return {
    colors: profile.palette.dominantColors.map(
      (color) => `${color.hex}|${color.role}`,
    ),
    grading: [
      profile.palette.colorGrading.shadows,
      profile.palette.colorGrading.midtones,
      profile.palette.colorGrading.highlights,
      profile.palette.colorGrading.contrast,
      profile.palette.colorGrading.blackLevels,
    ],
    light: [
      profile.lighting.type,
      profile.lighting.direction,
      profile.lighting.softness,
      profile.lighting.intensity,
    ],
    texture: [profile.texture.grain, profile.texture.sharpness, profile.texture.softness],
    mood: [profile.atmosphere.mood, profile.atmosphere.aesthetic, profile.atmosphere.description],
    photo: [
      profile.photography.depthOfField,
      profile.photography.perspective,
      profile.photography.framing,
    ],
    effects: [...profile.effects],
    observations: profile.observations.map(
      (item) => `${item.kind}|${item.attribute}|${item.observation}|${item.confidence}`,
    ),
  };
}

function dtoResponse(profile: StyleProfile): Response {
  return textResponse(JSON.stringify(toDto(profile)));
}

const mockFetch = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
  calls.push({ url: String(input), init });
  return nextResponse;
};

function pendingFetch(onSignal: (signal: AbortSignal) => void): typeof fetch {
  return (async (input: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(input), init });
    const signal = init?.signal;
    if (!signal) {
      throw new Error('missing abort signal');
    }
    onSignal(signal);
    return await new Promise<Response>((_resolve, reject) => {
      const onAbort = () => reject(signal.reason);
      if (signal.aborted) {
        onAbort();
        return;
      }
      signal.addEventListener('abort', onAbort, { once: true });
    });
  }) as typeof fetch;
}

beforeEach(() => {
  globalThis.fetch = mockFetch as typeof fetch;
  console.warn = (...args: Parameters<typeof console.warn>) => {
    warnings.push(args.map((arg) => String(arg)).join(' '));
  };
  calls.length = 0;
  warnings.length = 0;
});

after(() => {
  globalThis.fetch = originalFetch;
  console.warn = originalWarn;
});

interface ValidationIssueLog {
  path: string;
  code: string;
}

interface ValidationDiagnosticLog {
  stage: string;
  issues: ValidationIssueLog[];
}

const VALIDATION_WARNING_PREFIX = 'Gemini validation diagnostic ';

function validationDiagnostics(): ValidationDiagnosticLog[] {
  return warnings
    .filter((warning) => warning.startsWith(VALIDATION_WARNING_PREFIX))
    .map((warning) => JSON.parse(warning.slice(VALIDATION_WARNING_PREFIX.length)) as ValidationDiagnosticLog);
}

function assertNoSensitiveWarnings(...forbidden: string[]): void {
  const logged = warnings.join('\n');
  for (const value of forbidden) {
    assert.ok(!logged.includes(value), `sensitive value logged: ${value}`);
  }
  assert.doesNotMatch(logged, /data:image\/png;base64/i);
  assert.doesNotMatch(logged, /test-key/i);
  assert.doesNotMatch(logged, /x-goog-api-key/i);
  assert.doesNotMatch(logged, /candidates/i);
  assert.doesNotMatch(logged, /Expected a 6-digit HEX color/i);
  assert.doesNotMatch(logged, /Invalid enum value/i);
  assert.doesNotMatch(logged, /\breceived\b/i);
}

test('returns a validated profile and uses structured JSON generation', async () => {
  nextResponse = dtoResponse(sampleProfile);

  const result = await analyzeStyle({ image: imageDataUrl });

  assert.equal(result.ok, true);
  if (!result.ok) {
    return;
  }
  assert.deepEqual(result.profile, sampleProfile);
  assert.match(calls[0]?.url ?? '', /gemini-3\.1-flash-lite:generateContent$/);

  const body = JSON.parse(String(calls[0]?.init?.body)) as {
    contents: { parts: { text?: string }[] }[];
    generationConfig: {
      maxOutputTokens: number;
      responseFormat: { text: { mimeType: string; schema: unknown } };
      responseMimeType?: string;
      responseSchema?: unknown;
      temperature?: number;
    };
  };
  assert.deepEqual(Object.keys(body.generationConfig).sort(), [
    'maxOutputTokens',
    'responseFormat',
  ]);
  assert.equal(body.generationConfig.responseFormat.text.mimeType, 'APPLICATION_JSON');
  assert.deepEqual(body.generationConfig.responseFormat.text.schema, RESPONSE_JSON_SCHEMA);
  assert.match(body.contents[0]?.parts[0]?.text ?? '', /visual treatment only/);
  assert.match(body.contents[0]?.parts[0]?.text ?? '', /reference composition information only/);
});

test('sends sanitized image bytes to Gemini instead of the uploaded data URL', async () => {
  const original = await sharp({
    create: {
      width: 4,
      height: 3,
      channels: 3,
      background: '#cc3300',
    },
  })
    .jpeg()
    .withExif({
      IFD0: {
        Make: 'SyntheticCamera',
        Model: 'SyntheticModel',
        DateTime: '2024:01:02 03:04:05',
      },
      IFD3: {
        GPSLatitudeRef: 'N',
        GPSLatitude: '37/1 46/1 30/1',
        GPSLongitudeRef: 'W',
        GPSLongitude: '122/1 25/1 10/1',
      },
    })
    .withMetadata({ orientation: 6 })
    .toBuffer();
  const uploadedDataUrl = `data:image/jpeg;base64,${original.toString('base64')}`;
  nextResponse = dtoResponse(sampleProfile);

  const result = await analyzeStyle({ image: uploadedDataUrl });

  assert.equal(result.ok, true);
  const body = JSON.parse(String(calls[0]?.init?.body)) as {
    contents: {
      parts: [
        { text?: string },
        { inline_data?: { mime_type?: string; data?: string } },
      ];
    }[];
  };
  const inlineData = body.contents[0]?.parts[1]?.inline_data;
  assert.ok(inlineData);
  assert.equal(inlineData.mime_type, 'image/jpeg');
  assert.notEqual(inlineData.data, original.toString('base64'));
  assert.doesNotMatch(String(calls[0]?.init?.body), /SyntheticCamera|SyntheticModel/);

  const sent = Buffer.from(String(inlineData.data), 'base64');
  const metadata = await sharp(sent).metadata();
  assert.equal(metadata.format, 'jpeg');
  assert.equal(metadata.width, 3);
  assert.equal(metadata.height, 4);
  assert.equal(metadata.orientation, undefined);
  assert.equal(metadata.exif, undefined);
  assert.ok(!sent.includes(Buffer.from('SyntheticCamera')));
});

test('sends a prompt contract that keeps unknown out of observation enums', async () => {
  nextResponse = dtoResponse(sampleProfile);

  const result = await analyzeStyle({ image: imageDataUrl });

  assert.equal(result.ok, true);
  const body = JSON.parse(String(calls[0]?.init?.body)) as {
    contents: { parts: { text?: string }[] }[];
  };
  const prompt = body.contents[0]?.parts[0]?.text ?? '';
  assert.match(prompt, /"#RRGGBB\|role"/);
  assert.match(prompt, /Observation kind must always be exactly "objective"/);
  assert.match(prompt, /never use "unknown" for kind/);
  assert.match(prompt, /Observation confidence must always be exactly "high"/);
  assert.match(prompt, /never use "unknown" for confidence/);
  assert.match(prompt, /set confidence "low"; do not invent details/);
  assert.match(
    prompt,
    /Use the exact string "unknown" only for non-enum text values or dominant color HEX values/,
  );
  assert.doesNotMatch(
    prompt,
    /Use the exact string "unknown" whenever evidence is insufficient/,
  );
});

test('uses the documented minimal structured-output schema shape', () => {
  assert.deepEqual(MINIMAL_STRUCTURED_OUTPUT_SCHEMA, {
    type: 'object',
    properties: {
      title: { type: 'string' },
      summary: { type: 'string' },
    },
    required: ['title', 'summary'],
    additionalProperties: false,
  });
});

test('uses a compact flat-array provider schema', () => {
  const compactArraySchema = { type: 'array', items: { type: 'string' } };
  const compactKeys = [
    'colors',
    'grading',
    'light',
    'texture',
    'mood',
    'photo',
    'effects',
    'observations',
  ];

  assert.deepEqual(RESPONSE_JSON_SCHEMA, {
    type: 'object',
    properties: Object.fromEntries(compactKeys.map((key) => [key, compactArraySchema])),
    required: compactKeys,
    additionalProperties: false,
  });
  assert.equal(Object.keys(asNode(RESPONSE_JSON_SCHEMA['properties'])).length, 8);

  const usedKeywords = new Set<string>();
  const walk = (node: JsonNode): void => {
    for (const key of Object.keys(node)) usedKeywords.add(key);
    const properties = node['properties'];
    if (properties && typeof properties === 'object' && !Array.isArray(properties)) {
      Object.values(properties).forEach((child) => walk(asNode(child)));
    }
    const items = node['items'];
    if (items && typeof items === 'object' && !Array.isArray(items)) {
      walk(asNode(items));
    }
  };
  walk(RESPONSE_JSON_SCHEMA);

  assert.deepEqual([...usedKeywords].sort(), [
    'additionalProperties',
    'items',
    'properties',
    'required',
    'type',
  ]);
  assert.doesNotMatch(JSON.stringify(RESPONSE_JSON_SCHEMA), /maxItems|enum|description/);
});

test('validates the compact intermediate DTO', () => {
  const dto = toDto(sampleProfile);

  assert.equal(GeminiProfileDtoSchema.safeParse(dto).success, true);
  assert.equal(
    GeminiProfileDtoSchema.safeParse({ ...dto, grading: dto.grading.slice(0, 4) }).success,
    false,
  );
  assert.equal(GeminiProfileDtoSchema.safeParse({ ...dto, extra: 'unexpected' }).success, false);
  assert.equal(GeminiProfileDtoSchema.safeParse({ ...dto, colors: [123] }).success, false);
});

test('maps compact DTOs into canonical profiles', () => {
  assert.deepEqual(mapGeminiDtoToStyleProfile(toDto(sampleProfile)), sampleProfile);
  assert.deepEqual(mapGeminiDtoToStyleProfile(toDto(unknownProfile)), unknownProfile);
});

test('rejects invalid JSON with a sanitized error', async () => {
  nextResponse = textResponse('not json');

  const result = await analyzeStyle({ image: imageDataUrl });

  assert.deepEqual(result, {
    ok: false,
    status: 502,
    error: 'gemini_malformed_json',
  });
});

test('rejects an empty model response', async () => {
  nextResponse = modelResponse({ candidates: [{ content: { parts: [] } }] });

  const result = await analyzeStyle({ image: imageDataUrl });

  assert.deepEqual(result, {
    ok: false,
    status: 502,
    error: 'gemini_empty_response',
  });
});

test('rejects missing compact DTO fields', async () => {
  const invalid = structuredClone(toDto(sampleProfile)) as Record<string, unknown>;
  delete invalid.photo;
  nextResponse = textResponse(JSON.stringify(invalid));

  const result = await analyzeStyle({ image: imageDataUrl });

  assert.deepEqual(result, {
    ok: false,
    status: 502,
    error: 'gemini_schema_invalid',
  });
});

test('rejects invalid HEX colors after mapping', async () => {
  const invalid = structuredClone(toDto(sampleProfile));
  invalid.colors[0] = '#12345|deep charcoal base';
  nextResponse = textResponse(JSON.stringify(invalid));

  const result = await analyzeStyle({ image: imageDataUrl });

  assert.deepEqual(result, {
    ok: false,
    status: 502,
    error: 'gemini_schema_invalid',
  });
});

test('normalizes bare six-digit HEX colors while preserving valid and unknown values', async () => {
  const colorEntries: [string, string][] = [
    ['1B1F24', 'deep charcoal base'],
    ['#E8E2D6', 'warm neutral highlight'],
    ['8fa9a3', 'muted teal accent'],
    ['unknown', 'unavailable'],
    ['aabbcc', 'fourth color role'],
  ];
  const invalid = structuredClone(toDto(sampleProfile));
  invalid.colors = colorEntries.map(([hex, role]) => `${hex}|${role}`);
  nextResponse = textResponse(JSON.stringify(invalid));

  const result = await analyzeStyle({ image: imageDataUrl });

  assert.equal(result.ok, true);
  if (!result.ok) {
    return;
  }
  assert.deepEqual(result.profile.palette.dominantColors, [
    { hex: '#1B1F24', role: 'deep charcoal base' },
    { hex: '#E8E2D6', role: 'warm neutral highlight' },
    { hex: '#8fa9a3', role: 'muted teal accent' },
    { hex: 'unknown', role: 'unavailable' },
    { hex: '#aabbcc', role: 'fourth color role' },
  ]);
  assert.deepEqual(validationDiagnostics(), []);
});

test('keeps rejecting compact color tokens that are not six-digit HEX values', async () => {
  for (const hex of ['12345', '1234567', 'GGHHII']) {
    const invalid = structuredClone(toDto(sampleProfile));
    invalid.colors[0] = `${hex}|deep charcoal base`;
    nextResponse = textResponse(JSON.stringify(invalid));

    const result = await analyzeStyle({ image: imageDataUrl });

    assert.deepEqual(result, {
      ok: false,
      status: 502,
      error: 'gemini_schema_invalid',
    });
    const diagnostic = validationDiagnostics().at(-1);
    assert.equal(diagnostic?.stage, 'canonical');
    assert.ok(
      diagnostic?.issues.some(
        (issue) =>
          issue.path === 'palette.dominantColors.0.hex' && issue.code === 'invalid_format',
      ),
    );
  }
});

test('rejects more than five dominant colors after mapping', async () => {
  const invalid = structuredClone(toDto(sampleProfile));
  invalid.colors.push(
    '#000000|extra one',
    '#111111|extra two',
    '#222222|extra three',
  );
  nextResponse = textResponse(JSON.stringify(invalid));

  const result = await analyzeStyle({ image: imageDataUrl });

  assert.deepEqual(result, {
    ok: false,
    status: 502,
    error: 'gemini_schema_invalid',
  });
});

test('rejects oversized effect and observation lists after mapping', async () => {
  const oversizedEffects = structuredClone(toDto(sampleProfile));
  oversizedEffects.effects = Array.from({ length: 21 }, (_, index) => `effect ${index + 1}`);
  nextResponse = textResponse(JSON.stringify(oversizedEffects));

  assert.deepEqual(await analyzeStyle({ image: imageDataUrl }), {
    ok: false,
    status: 502,
    error: 'gemini_schema_invalid',
  });

  const oversizedObservations = structuredClone(toDto(sampleProfile));
  oversizedObservations.observations = Array.from(
    { length: 51 },
    (_, index) => `objective|attribute ${index + 1}|observed ${index + 1}|high`,
  );
  nextResponse = textResponse(JSON.stringify(oversizedObservations));

  assert.deepEqual(await analyzeStyle({ image: imageDataUrl }), {
    ok: false,
    status: 502,
    error: 'gemini_schema_invalid',
  });
});

test('rejects extra fields in the compact DTO', async () => {
  const invalid = structuredClone(toDto(sampleProfile)) as Record<string, unknown>;
  invalid['extra'] = 'unexpected';
  nextResponse = textResponse(JSON.stringify(invalid));

  const result = await analyzeStyle({ image: imageDataUrl });

  assert.deepEqual(result, {
    ok: false,
    status: 502,
    error: 'gemini_schema_invalid',
  });
});

test('rejects invalid observation enums after mapping', async () => {
  const invalidObservations = [
    'objective|shadow color|cool charcoal|certain',
    'unsure|shadow color|cool charcoal|high',
  ];

  for (const observation of invalidObservations) {
    const invalid = structuredClone(toDto(sampleProfile));
    invalid.observations[0] = observation;
    nextResponse = textResponse(JSON.stringify(invalid));

    const result = await analyzeStyle({ image: imageDataUrl });

    assert.deepEqual(result, {
      ok: false,
      status: 502,
      error: 'gemini_schema_invalid',
    });
  }
});

test('rejects unknown observation enum values after mapping', async () => {
  const invalidObservations = [
    'unknown|shadow color|cool charcoal|high',
    'objective|shadow color|cool charcoal|unknown',
  ];

  for (const observation of invalidObservations) {
    const invalid = structuredClone(toDto(sampleProfile));
    invalid.observations[0] = observation;
    nextResponse = textResponse(JSON.stringify(invalid));

    const result = await analyzeStyle({ image: imageDataUrl });

    assert.deepEqual(result, {
      ok: false,
      status: 502,
      error: 'gemini_schema_invalid',
    });
  }
});

test('rejects malformed compact entries', async () => {
  const brokenColor = structuredClone(toDto(sampleProfile));
  brokenColor.colors[0] = '#1B1F24';
  nextResponse = textResponse(JSON.stringify(brokenColor));

  assert.deepEqual(await analyzeStyle({ image: imageDataUrl }), {
    ok: false,
    status: 502,
    error: 'gemini_schema_invalid',
  });

  const brokenObservation = structuredClone(toDto(sampleProfile));
  brokenObservation.observations[0] = 'objective|shadow color|cool charcoal|high|extra';
  nextResponse = textResponse(JSON.stringify(brokenObservation));

  assert.deepEqual(await analyzeStyle({ image: imageDataUrl }), {
    ok: false,
    status: 502,
    error: 'gemini_schema_invalid',
  });
});

test('diagnoses DTO validation with safe path/code information only', async () => {
  const invalid = structuredClone(toDto(sampleProfile)) as Record<string, unknown>;
  delete invalid['photo'];
  invalid['synthetic_model_property'] = 'synthetic_model_value';
  nextResponse = textResponse(JSON.stringify(invalid));

  const result = await analyzeStyle({ image: imageDataUrl });

  assert.deepEqual(result, {
    ok: false,
    status: 502,
    error: 'gemini_schema_invalid',
  });
  const diagnostic = validationDiagnostics()[0];
  assert.ok(diagnostic);
  assert.equal(diagnostic.stage, 'dto');
  assert.ok(diagnostic.issues.length > 0);
  for (const issue of diagnostic.issues) {
    assert.deepEqual(Object.keys(issue).sort(), ['code', 'path']);
    assert.match(
      issue.path,
      /^(?:root|[a-z][a-zA-Z0-9]*)(?:\.(?:[a-z][a-zA-Z0-9]*|\d+|\[redacted\]))*$/,
    );
    assert.match(issue.code, /^[a-z][a-z0-9_]*$/);
  }
  assertNoSensitiveWarnings('synthetic_model_property', 'synthetic_model_value');
});

test('diagnoses color compact-entry parsing with a fixed path and code', async () => {
  const invalid = structuredClone(toDto(sampleProfile));
  invalid.colors[0] = '#123456|synthetic color role|extra';
  nextResponse = textResponse(JSON.stringify(invalid));

  const result = await analyzeStyle({ image: imageDataUrl });

  assert.deepEqual(result, {
    ok: false,
    status: 502,
    error: 'gemini_schema_invalid',
  });
  assert.deepEqual(validationDiagnostics(), [
    {
      stage: 'color_entry',
      issues: [{ path: 'colors.0', code: 'invalid_compact_entry' }],
    },
  ]);
  assertNoSensitiveWarnings('synthetic color role');
});

test('diagnoses observation compact-entry parsing with a fixed path and code', async () => {
  const invalid = structuredClone(toDto(sampleProfile));
  invalid.observations[0] = 'objective|attribute|synthetic observation value|high|extra';
  nextResponse = textResponse(JSON.stringify(invalid));

  const result = await analyzeStyle({ image: imageDataUrl });

  assert.deepEqual(result, {
    ok: false,
    status: 502,
    error: 'gemini_schema_invalid',
  });
  assert.deepEqual(validationDiagnostics(), [
    {
      stage: 'observation_entry',
      issues: [{ path: 'observations.0', code: 'invalid_compact_entry' }],
    },
  ]);
  assertNoSensitiveWarnings('synthetic observation value');
});

test('diagnoses canonical validation with safe path/code information only', async () => {
  const invalid = structuredClone(toDto(sampleProfile));
  invalid.observations[0] = 'objective|attribute|synthetic observation output|synthetic confidence';
  nextResponse = textResponse(JSON.stringify(invalid));

  const result = await analyzeStyle({ image: imageDataUrl });

  assert.deepEqual(result, {
    ok: false,
    status: 502,
    error: 'gemini_schema_invalid',
  });
  const diagnostic = validationDiagnostics()[0];
  assert.ok(diagnostic);
  assert.equal(diagnostic.stage, 'canonical');
  assert.ok(
    diagnostic.issues.some(
      (issue) => issue.path === 'observations.0.confidence' && issue.code === 'invalid_value',
    ),
  );
  for (const issue of diagnostic.issues) {
    assert.deepEqual(Object.keys(issue).sort(), ['code', 'path']);
    assert.match(issue.code, /^[a-z][a-z0-9_]*$/);
  }
  assertNoSensitiveWarnings('synthetic observation output', 'synthetic confidence');
});

test('caps validation diagnostics at eight issues', async () => {
  const invalid = structuredClone(toDto(sampleProfile)) as Record<string, unknown>;
  invalid.colors = Array.from({ length: 10 }, () => 123);
  invalid.effects = Array.from({ length: 10 }, () => 123);
  invalid.observations = Array.from({ length: 10 }, () => 123);
  nextResponse = textResponse(JSON.stringify(invalid));

  const result = await analyzeStyle({ image: imageDataUrl });

  assert.deepEqual(result, {
    ok: false,
    status: 502,
    error: 'gemini_schema_invalid',
  });
  const diagnostic = validationDiagnostics()[0];
  assert.ok(diagnostic);
  assert.equal(diagnostic.stage, 'dto');
  assert.equal(diagnostic.issues.length, 8);
  for (const issue of diagnostic.issues) {
    assert.deepEqual(Object.keys(issue).sort(), ['code', 'path']);
  }
  assertNoSensitiveWarnings();
});

test('keeps validation diagnostics free of sensitive values and validation messages', async () => {
  const invalid = structuredClone(toDto(sampleProfile));
  invalid.colors[0] = 'SYNTHETIC_HEX_SECRET|synthetic role value';
  invalid.observations[0] =
    'objective|attribute|synthetic model output|SYNTHETIC_CONFIDENCE_SECRET';
  nextResponse = textResponse(JSON.stringify(invalid));

  const result = await analyzeStyle({ image: imageDataUrl });

  assert.deepEqual(result, {
    ok: false,
    status: 502,
    error: 'gemini_schema_invalid',
  });
  assert.equal(validationDiagnostics()[0]?.stage, 'canonical');
  assertNoSensitiveWarnings(
    'SYNTHETIC_HEX_SECRET',
    'synthetic role value',
    'synthetic model output',
    'SYNTHETIC_CONFIDENCE_SECRET',
  );
});

test('accepts explicit unknown values and keeps unknown prompts conservative', async () => {
  nextResponse = dtoResponse(unknownProfile);

  const result = await analyzeStyle({ image: imageDataUrl });

  assert.equal(result.ok, true);
  if (!result.ok) {
    return;
  }
  assert.deepEqual(result.profile, unknownProfile);
  assert.match(result.prompts.universal, /unknown \(do not infer a specific treatment\)/);
  assert.doesNotMatch(result.prompts.imageEditing, /soft directional|shallow/);
});

test('generates three prompts from the validated profile', async () => {
  nextResponse = dtoResponse(sampleProfile);

  const result = await analyzeStyle({ image: imageDataUrl });

  assert.equal(result.ok, true);
  if (!result.ok) {
    return;
  }
  assert.deepEqual(Object.keys(result.prompts), [
    'styleRecreation',
    'imageEditing',
    'universal',
  ]);
  assert.deepEqual(result.prompts, generatePrompts(result.profile));
  assert.match(result.prompts.styleRecreation, /#1B1F24/);
  assert.match(result.prompts.imageEditing, /Reference composition \(not transferred\)/);
});

test('maps provider errors to sanitized errors', async () => {
  nextResponse = errorResponse(429, { error: { status: 'RESOURCE_EXHAUSTED' } });

  const result = await analyzeStyle({ image: imageDataUrl });

  assert.deepEqual(result, {
    ok: false,
    status: 502,
    error: 'gemini_rate_limited',
  });
});

test('maps provider rejections to a sanitized error', async () => {
  nextResponse = errorResponse(400, { error: { status: 'INVALID_ARGUMENT' } });

  const result = await analyzeStyle({ image: imageDataUrl });

  assert.deepEqual(result, {
    ok: false,
    status: 502,
    error: 'gemini_rejected_request',
  });
});

test('extracts a sanitized diagnostic from a structured provider 400 response', async () => {
  nextResponse = errorResponse(400, {
    error: {
      code: 400,
      status: 'INVALID_ARGUMENT',
      message: 'Invalid JSON schema at palette.dominantColors',
    },
  });

  const result = await analyzeStyle({ image: imageDataUrl });

  assert.deepEqual(result, {
    ok: false,
    status: 502,
    error: 'gemini_rejected_request',
  });
  assert.equal(warnings.length, 1);
  assert.match(warnings[0] ?? '', /Gemini provider rejection diagnostic/);
  assert.match(warnings[0] ?? '', /"code":400/);
  assert.match(warnings[0] ?? '', /INVALID_ARGUMENT/);
  assert.match(warnings[0] ?? '', /Invalid JSON schema at palette\.dominantColors/);
});

test('truncates long provider 400 diagnostic messages', async () => {
  nextResponse = errorResponse(400, {
    error: {
      code: 400,
      status: 'INVALID_ARGUMENT',
      message: `Invalid schema ${'word '.repeat(100).trim()}`,
    },
  });

  const result = await analyzeStyle({ image: imageDataUrl });
  const warning = warnings[0] ?? '';
  const diagnostic = JSON.parse(warning.slice(warning.indexOf('{'))) as {
    message?: string;
  };

  assert.deepEqual(result, {
    ok: false,
    status: 502,
    error: 'gemini_rejected_request',
  });
  assert.equal(warnings.length, 1);
  assert.ok((diagnostic.message?.length ?? 0) <= 200);
  assert.match(diagnostic.message ?? '', /…$/);
  assert.doesNotMatch(warning, /word(?: word){180,}/);
});

test('keeps the public error stable when provider error JSON is malformed', async () => {
  nextResponse = malformedErrorResponse(400);

  const result = await analyzeStyle({ image: imageDataUrl });

  assert.deepEqual(result, {
    ok: false,
    status: 502,
    error: 'gemini_rejected_request',
  });
  assert.deepEqual(warnings, []);
});

test('redacts sensitive data from provider 400 diagnostics', async () => {
  const secret = 'AIzaSuperSecretKeyValue123456789';
  const longBase64 = `${'A'.repeat(80)}==`;
  nextResponse = errorResponse(400, {
    error: {
      code: 400,
      status: 'INVALID_ARGUMENT',
      message:
        `api_key=${secret} x-goog-api-key: ${secret} authorization=Bearer ${secret} ` +
        `data:image/png;base64,${longBase64} ` +
        `request={"image":"data:image/png;base64,${longBase64}"} note=${secret}`,
    },
  });

  const result = await analyzeStyle({ image: imageDataUrl });
  const logged = warnings.join('\n');

  assert.deepEqual(result, {
    ok: false,
    status: 502,
    error: 'gemini_rejected_request',
  });
  assert.equal(warnings.length, 1);
  assert.doesNotMatch(logged, /AIzaSuperSecretKeyValue/);
  assert.doesNotMatch(logged, /api_key|x-goog-api-key|authorization|bearer/i);
  assert.doesNotMatch(logged, /data:image\/png;base64/);
  assert.doesNotMatch(logged, new RegExp(longBase64.slice(0, 24)));
  assert.doesNotMatch(logged, /"image"/);
  assert.match(logged, /\[redacted/);
});

test('keeps the public error stable for unexpected provider error shapes', async () => {
  const shapes: unknown[] = [
    { error: ['INVALID_ARGUMENT'] },
    'INVALID_ARGUMENT',
    { error: { status: 123, message: { text: 'not a string' } } },
  ];

  for (const shape of shapes) {
    warnings.length = 0;
    nextResponse = errorResponse(400, shape);

    const result = await analyzeStyle({ image: imageDataUrl });

    assert.deepEqual(result, {
      ok: false,
      status: 502,
      error: 'gemini_rejected_request',
    });
    assert.deepEqual(warnings, []);
  }
});

test('maps provider authentication details to a sanitized error', async () => {
  nextResponse = errorResponse(400, {
    error: { status: 'INVALID_ARGUMENT', details: [{ reason: 'API_KEY_INVALID' }] },
  });

  const result = await analyzeStyle({ image: imageDataUrl });

  assert.deepEqual(result, {
    ok: false,
    status: 502,
    error: 'gemini_authentication_failed',
  });
});

test('does not start an upstream request when the client signal is already aborted', async () => {
  const controller = new AbortController();
  controller.abort();

  const result = await analyzeStyle({ image: imageDataUrl }, { signal: controller.signal });

  assert.deepEqual(result, { ok: false, cancelled: true });
  assert.equal(calls.length, 0);
});

test('aborts the active upstream request when the client signal aborts', async () => {
  let resolveStarted!: () => void;
  const started = new Promise<void>((resolve) => {
    resolveStarted = resolve;
  });
  let upstreamSignal: AbortSignal | undefined;

  globalThis.fetch = pendingFetch((signal) => {
    upstreamSignal = signal;
    resolveStarted();
  });

  const controller = new AbortController();
  const pending = analyzeStyle({ image: imageDataUrl }, { signal: controller.signal });
  await started;
  controller.abort();

  const result = await pending;

  assert.equal(upstreamSignal?.aborted, true);
  assert.deepEqual(result, { ok: false, cancelled: true });
});

test('keeps timeout distinct from client cancellation', async () => {
  let upstreamSignal: AbortSignal | undefined;
  globalThis.fetch = pendingFetch((signal) => {
    upstreamSignal = signal;
  });

  const controller = new AbortController();
  const result = await analyzeStyle(
    { image: imageDataUrl },
    { signal: controller.signal, timeoutMs: 0 },
  );

  assert.equal(upstreamSignal?.aborted, true);
  assert.equal(controller.signal.aborted, false);
  assert.deepEqual(result, { ok: false, status: 504, error: 'gemini_timeout' });
});

test('prefers client cancellation when client and timeout abort together', async () => {
  const controller = new AbortController();
  let upstreamSignal: AbortSignal | undefined;

  globalThis.fetch = pendingFetch((signal) => {
    upstreamSignal = signal;
    signal.addEventListener('abort', () => controller.abort(), { once: true });
  });

  const result = await analyzeStyle(
    { image: imageDataUrl },
    { signal: controller.signal, timeoutMs: 0 },
  );

  assert.equal(upstreamSignal?.aborted, true);
  assert.equal(controller.signal.aborted, true);
  assert.deepEqual(result, { ok: false, cancelled: true });
});

test('does not cancel the client signal after a normal response', async () => {
  nextResponse = dtoResponse(sampleProfile);

  const controller = new AbortController();
  const result = await analyzeStyle({ image: imageDataUrl }, { signal: controller.signal });

  assert.equal(result.ok, true);
  assert.equal(controller.signal.aborted, false);
});

test('keeps a cancelled request from affecting a concurrent request', async () => {
  let resolveFirstStarted!: () => void;
  const firstStarted = new Promise<void>((resolve) => {
    resolveFirstStarted = resolve;
  });
  let firstSignal: AbortSignal | undefined;
  let fetchCount = 0;

  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(input), init });
    const signal = init?.signal;
    if (!signal) {
      throw new Error('missing abort signal');
    }

    const callIndex = fetchCount;
    fetchCount += 1;

    if (callIndex === 0) {
      firstSignal = signal;
      return await new Promise<Response>((_resolve, reject) => {
        const onAbort = () => reject(signal.reason);
        if (signal.aborted) {
          onAbort();
          return;
        }
        signal.addEventListener('abort', onAbort, { once: true });
        resolveFirstStarted();
      });
    }

    return dtoResponse(sampleProfile);
  }) as typeof fetch;

  const controller = new AbortController();
  const cancelledRequest = analyzeStyle({ image: imageDataUrl }, { signal: controller.signal });
  await firstStarted;

  const unaffected = await analyzeStyle({ image: imageDataUrl });
  assert.equal(unaffected.ok, true);

  controller.abort();
  const cancelledResult = await cancelledRequest;

  assert.equal(firstSignal?.aborted, true);
  assert.deepEqual(cancelledResult, { ok: false, cancelled: true });
  assert.equal(unaffected.ok, true);
});
