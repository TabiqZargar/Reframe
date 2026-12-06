import assert from 'node:assert/strict';
import test from 'node:test';
import type { StyleProfile, StylePrompts } from '@reframe/shared';
import {
  ANALYZE_STYLE_PATH,
  AnalyzeStyleApiError,
  analyzeStyleImage,
} from './api.js';

const profile: StyleProfile = {
  palette: {
    dominantColors: [{ hex: '#112233', role: 'shadow' }],
    colorGrading: {
      shadows: '#010203',
      midtones: '#445566',
      highlights: '#aabbcc',
      contrast: 'high',
      blackLevels: 'lifted',
    },
  },
  lighting: { type: 'soft', direction: 'left', softness: 'diffuse', intensity: 'low' },
  texture: { grain: 'fine', sharpness: 'crisp', softness: 'low' },
  atmosphere: { mood: 'quiet', aesthetic: 'editorial', description: 'calm' },
  photography: { depthOfField: 'shallow', perspective: 'front', framing: 'tight' },
  effects: ['halation'],
  observations: [
    { kind: 'objective', attribute: 'light', observation: 'soft', confidence: 'high' },
  ],
};

const prompts: StylePrompts = {
  styleRecreation: 'Recreate the look.',
  imageEditing: 'Apply the look.',
  universal: 'Describe the look.',
};

const image = 'data:image/png;base64,iVBORw0KGgo=';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

test('posts the image data URL and returns a validated analysis result', async () => {
  let requestedUrl: string | null = null;
  let init: RequestInit | undefined;
  const fetchImpl: typeof fetch = async (input, requestInit) => {
    requestedUrl = String(input);
    init = requestInit;
    return jsonResponse({ ok: true, model: 'test-model', profile, prompts });
  };

  const result = await analyzeStyleImage(image, { fetchImpl });

  assert.equal(requestedUrl, ANALYZE_STYLE_PATH);
  assert.equal(init?.method, 'POST');
  assert.equal((init?.headers as Record<string, string>)['content-type'], 'application/json');
  assert.deepEqual(JSON.parse(String(init?.body)), { image });
  assert.deepEqual(result, { model: 'test-model', profile, prompts });
});

test('maps known API error codes to sanitized messages', async () => {
  const fetchImpl: typeof fetch = async () =>
    jsonResponse(
      {
        ok: false,
        error: 'invalid_image',
        message: 'provider internals must not appear',
      },
      400,
    );

  await assert.rejects(
    analyzeStyleImage(image, { fetchImpl }),
    (error: unknown) => {
      assert.ok(error instanceof AnalyzeStyleApiError);
      assert.equal(error.code, 'invalid_image');
      assert.equal(error.message, 'That image could not be read. Try another image.');
      assert.doesNotMatch(error.message, /provider internals/);
      return true;
    },
  );
});

test('maps image dimension errors to a clear size message', async () => {
  const fetchImpl: typeof fetch = async () =>
    jsonResponse({ ok: false, error: 'image_dimensions_too_large' }, 413);

  await assert.rejects(
    analyzeStyleImage(image, { fetchImpl }),
    (error: unknown) => {
      assert.ok(error instanceof AnalyzeStyleApiError);
      assert.equal(error.code, 'image_dimensions_too_large');
      assert.equal(
        error.message,
        'Use a smaller image. The maximum is 20 megapixels and 8192 pixels per side.',
      );
      return true;
    },
  );
});

test('maps inherited property names and unknown codes to a generic safe message', async () => {
  for (const code of ['toString', 'constructor', '__proto__', 'unknown_code']) {
    const fetchImpl: typeof fetch = async () =>
      jsonResponse({ ok: false, error: code, message: 'provider internals must not appear' }, 400);

    await assert.rejects(
      analyzeStyleImage(image, { fetchImpl }),
      (error: unknown) => {
        assert.ok(error instanceof AnalyzeStyleApiError);
        assert.equal(error.code, code);
        assert.equal(error.message, 'Analysis could not complete. Try again.');
        assert.doesNotMatch(error.message, /provider internals|function|Object/);
        return true;
      },
    );
  }
});

test('rejects an invalid profile with a generic sanitized message', async () => {
  const fetchImpl: typeof fetch = async () =>
    jsonResponse({
      ok: true,
      model: 'test-model',
      profile: { palette: {} },
      prompts,
    });

  await assert.rejects(
    analyzeStyleImage(image, { fetchImpl }),
    (error: unknown) => {
      assert.ok(error instanceof AnalyzeStyleApiError);
      assert.equal(error.code, 'invalid_response');
      assert.equal(error.message, 'The analysis response was invalid. Try again.');
      return true;
    },
  );
});

test('maps network failures to a sanitized message', async () => {
  const fetchImpl: typeof fetch = async () => {
    throw new Error('https://internal.example/key?token=secret');
  };

  await assert.rejects(
    analyzeStyleImage(image, { fetchImpl }),
    (error: unknown) => {
      assert.ok(error instanceof AnalyzeStyleApiError);
      assert.equal(error.code, 'network_error');
      assert.doesNotMatch(error.message, /internal\.example|token=secret/);
      return true;
    },
  );
});
