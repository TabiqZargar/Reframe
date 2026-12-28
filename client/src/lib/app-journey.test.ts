import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { after, before, test } from 'node:test';
import { act, createElement } from 'react';
import { parseHTML } from 'linkedom';

const validPayload = {
  ok: true,
  model: 'test-model',
  profile: {
    palette: {
      dominantColors: [
        { hex: '#1B1F24', role: 'deep charcoal base' },
        { hex: '#E8E2D6', role: 'warm neutral highlight' },
      ],
      colorGrading: {
        shadows: 'cool and lifted',
        midtones: 'neutral',
        highlights: 'soft warm roll-off',
        contrast: 'moderate',
        blackLevels: 'near black',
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
    ],
  },
  prompts: {
    styleRecreation: 'Recreate the visual language of this reference.',
    imageEditing: 'Edit this image. Preserve the look.',
    universal: 'Describe this visual style in detail.',
  },
};

let validFile: File;
let targetFile: File;
let oversizedFile: File;
let unsupportedFile: File;
let tooWideFile: File;
let tooTallFile: File;
let tooManyPixelsFile: File;
let undecodableFile: File;
let slowFileA: File;
let slowFileB: File;

let dom: ReturnType<typeof parseHTML>;
let App: (typeof import('../App.js'))['default'];
let createRoot: (typeof import('react-dom/client'))['createRoot'];
let originalCreateObjectURL: typeof URL.createObjectURL;
let originalRevokeObjectURL: typeof URL.revokeObjectURL;
const createdUrls: string[] = [];
const revokedUrls: string[] = [];
const clipboardWrites: string[] = [];
const testNavigator = {
  userAgent: 'test-navigator',
  clipboard: {
    writeText: async (text: string) => {
      clipboardWrites.push(text);
    },
  },
};

class TestFileReader {
  result: string | ArrayBuffer | null = null;
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;

  async readAsDataURL(file: File) {
    try {
      const buffer = Buffer.from(await file.arrayBuffer());
      this.result = `data:${file.type};base64,${buffer.toString('base64')}`;
      this.onload?.();
    } catch {
      this.onerror?.();
    }
  }
}

const originalCreateImageBitmap = (globalThis as { createImageBitmap?: unknown }).createImageBitmap;
const pendingImageDimensions = new Map<string, (value: { width: number; height: number }) => void>();
const deferredImageNames = new Set<string>();

function dimensionsForTestFile(file: File): { width: number; height: number } {
  switch (file.name) {
    case 'too-wide.png':
      return { width: 8193, height: 100 };
    case 'too-tall.png':
      return { width: 100, height: 8193 };
    case 'too-many-pixels.png':
      return { width: 5001, height: 4000 };
    case 'broken.png':
      throw new Error('decode failed');
    default:
      return { width: 1024, height: 768 };
  }
}

before(async () => {
  dom = parseHTML('<!doctype html><html><body></body></html>');
  Object.defineProperty(dom.window, 'location', {
    configurable: true,
    value: {
      protocol: 'http:',
      host: 'localhost',
      href: 'http://localhost/',
    },
  });

  for (const key of [
    'window',
    'document',
    'HTMLElement',
    'HTMLInputElement',
    'HTMLButtonElement',
    'Element',
    'Node',
    'Event',
    'MouseEvent',
    'KeyboardEvent',
    'File',
    'FileList',
    'FileReader',
    'Blob',
    'DOMException',
    'getComputedStyle',
  ]) {
    const value = (dom.window as unknown as Record<string, unknown>)[key];
    if (value !== undefined) {
      Object.defineProperty(globalThis, key, {
        configurable: true,
        writable: true,
        value,
      });
    }
  }

  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: testNavigator,
  });

  Object.defineProperty(globalThis, 'FileReader', {
    configurable: true,
    writable: true,
    value: TestFileReader,
  });

  Object.defineProperty(globalThis, 'createImageBitmap', {
    configurable: true,
    writable: true,
    value: async (file: File) => {
      let dims: { width: number; height: number };
      if (deferredImageNames.has(file.name)) {
        dims = await new Promise<{ width: number; height: number }>((resolve) => {
          pendingImageDimensions.set(file.name, resolve);
        });
      } else {
        dims = dimensionsForTestFile(file);
      }
      return {
        width: dims.width,
        height: dims.height,
        close() {},
      };
    },
  });

  validFile = new File([new Uint8Array([1, 2, 3])], 'reference.png', {
    type: 'image/png',
  });
  targetFile = new File([new Uint8Array([4, 5, 6])], 'target.png', {
    type: 'image/png',
  });
  oversizedFile = new File([new Uint8Array(2 * 1024 * 1024 + 1)], 'huge.png', {
    type: 'image/png',
  });
  unsupportedFile = new File(['not an image'], 'notes.txt', { type: 'text/plain' });
  tooWideFile = new File([new Uint8Array([7, 8, 9])], 'too-wide.png', {
    type: 'image/png',
  });
  tooTallFile = new File([new Uint8Array([10, 11, 12])], 'too-tall.png', {
    type: 'image/png',
  });
  tooManyPixelsFile = new File([new Uint8Array([13, 14, 15])], 'too-many-pixels.png', {
    type: 'image/png',
  });
  undecodableFile = new File([new Uint8Array([16, 17, 18])], 'broken.png', {
    type: 'image/png',
  });
  slowFileA = new File([new Uint8Array([19, 20, 21])], 'slow-a.png', {
    type: 'image/png',
  });
  slowFileB = new File([new Uint8Array([22, 23, 24])], 'slow-b.png', {
    type: 'image/png',
  });

  (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean })
    .IS_REACT_ACT_ENVIRONMENT = true;

  originalCreateObjectURL = URL.createObjectURL;
  originalRevokeObjectURL = URL.revokeObjectURL;
  URL.createObjectURL = () => {
    const url = `blob:test-${createdUrls.length + 1}`;
    createdUrls.push(url);
    return url;
  };
  URL.revokeObjectURL = (url) => {
    revokedUrls.push(url);
  };

  ({ default: App } = await import('../App.js'));
  ({ createRoot } = await import('react-dom/client'));
});

after(() => {
  URL.createObjectURL = originalCreateObjectURL;
  URL.revokeObjectURL = originalRevokeObjectURL;
  if (originalCreateImageBitmap === undefined) {
    delete (globalThis as { createImageBitmap?: unknown }).createImageBitmap;
  } else {
    Object.defineProperty(globalThis, 'createImageBitmap', {
      configurable: true,
      writable: true,
      value: originalCreateImageBitmap,
    });
  }
});

function bodyText(): string {
  return document.body.textContent?.replace(/\s+/g, ' ').trim() ?? '';
}

function buttonByText(text: string): HTMLButtonElement {
  const match = [...document.querySelectorAll('button')].find((element) =>
    element.textContent?.replace(/\s+/g, ' ').trim().includes(text),
  );
  assert.ok(match, `Expected button containing ${text}`);
  return match as HTMLButtonElement;
}

function buttonByLabel(label: string): HTMLButtonElement {
  const match = document.querySelector(`button[aria-label="${label}"]`);
  assert.ok(match, `Expected button labelled ${label}`);
  return match as HTMLButtonElement;
}

function fileInputs(): HTMLInputElement[] {
  return [...document.querySelectorAll<HTMLInputElement>('input[type="file"]')];
}

function referenceStatus(): HTMLElement {
  const status = document.querySelector<HTMLElement>(
    '[role="status"][aria-live="polite"][aria-atomic="true"]',
  );
  assert.ok(status, 'Expected a polite live region for reference validation status');
  return status;
}

async function selectFile(input: HTMLInputElement, file: File) {
  Object.defineProperty(input, 'files', {
    configurable: true,
    value: [file],
  });
  await act(async () => {
    input.dispatchEvent(new Event('change', { bubbles: true }));
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  });
  await flush();
}

function startSelectFile(input: HTMLInputElement, file: File) {
  Object.defineProperty(input, 'files', {
    configurable: true,
    value: [file],
  });
  deferredImageNames.add(file.name);
  return act(async () => {
    input.dispatchEvent(new Event('change', { bubbles: true }));
    await Promise.resolve();
  });
}

async function resolvePendingImageDimensions(name: string, dimensions: { width: number; height: number }) {
  const resolve = pendingImageDimensions.get(name);
  assert.ok(resolve, `Expected pending image dimensions for ${name}`);
  pendingImageDimensions.delete(name);
  deferredImageNames.delete(name);
  await act(async () => {
    resolve(dimensions);
    await Promise.resolve();
    await Promise.resolve();
  });
  await flush();
}

async function flush() {
  await act(async () => {
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
  });
}

async function waitFor(assertion: () => void, timeoutMs = 2000) {
  const deadline = Date.now() + timeoutMs;
  let lastError: unknown;

  while (Date.now() < deadline) {
    try {
      assertion();
      return;
    } catch (error) {
      lastError = error;
      await flush();
    }
  }

  throw lastError;
}

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function fetchResponse(payload: unknown, status = 200): typeof fetch {
  return (async () => jsonResponse(payload, status)) as typeof fetch;
}

async function mountApp(fetchImpl: typeof fetch = fetchResponse(validPayload)) {
  createdUrls.length = 0;
  revokedUrls.length = 0;
  clipboardWrites.length = 0;
  globalThis.fetch = fetchImpl;

  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(createElement(App));
  });

  let mounted = true;

  return {
    async unmount() {
      if (!mounted) {
        return;
      }

      await act(async () => {
        root.unmount();
      });
      container.remove();
      mounted = false;
    },
  };
}

test('App user journeys', async (t) => {
  await t.test('uploads, analyzes, switches prompts, copies, and revokes previews', async () => {
    let resolveFetch: ((response: Response) => void) | null = null;
    const fetchImpl = (async () =>
      new Promise<Response>((resolve) => {
        resolveFetch = resolve;
      })) as typeof fetch;
    const app = await mountApp(fetchImpl);

    try {
      assert.match(bodyText(), /Choose a reference image to begin/);
      assert.equal(buttonByText('Analyze style').disabled, true);

      await selectFile(fileInputs()[0]!, validFile);

      assert.equal(
        document
          .querySelector('img[alt="Reference image preview"]')
          ?.getAttribute('src'),
        createdUrls[0],
      );
      assert.equal(buttonByText('Analyze style').disabled, false);
      assert.equal(createdUrls.length, 1);

      await act(async () => {
        buttonByText('Analyze style').click();
      });

      await waitFor(() => assert.match(bodyText(), /Reading the reference image/));
      assert.equal(buttonByText('Analyzing').getAttribute('aria-busy'), 'true');

      await waitFor(() => assert.ok(resolveFetch !== null));
      await act(async () => {
        resolveFetch?.(jsonResponse(validPayload));
        await Promise.resolve();
      });

      await waitFor(() => assert.match(bodyText(), /Dominant colors/));
      assert.match(bodyText(), /#1B1F24/);
      assert.match(bodyText(), /Style Recreation/);
      assert.equal(revokedUrls.length, 0);

      await act(async () => {
        buttonByText('Image Editing').click();
      });
      assert.match(bodyText(), /Edit this image\. Preserve the look\./);

      await act(async () => {
        buttonByLabel('Copy Image Editing prompt').click();
      });
      await waitFor(() =>
        assert.equal(
          buttonByLabel('Copied Image Editing prompt').textContent?.trim(),
          'Copied',
        ),
      );
      assert.deepEqual(clipboardWrites, [validPayload.prompts.imageEditing]);
    } finally {
      await app.unmount();
    }

    assert.deepEqual(revokedUrls, [createdUrls[0]]);
  });

  await t.test('validates uploads, supports target images, and revokes removed previews', async () => {
    const app = await mountApp();

    try {
      const headings = [...document.querySelectorAll('h1, h2, h3')].map((node) =>
        node.textContent?.replace(/\s+/g, ' ').trim(),
      );
      assert.deepEqual(headings.slice(0, 4), [
        'Every image has a visual language.',
        'Image workspace',
        'Reference image',
        'Target image',
      ]);

      const privacyNote = document.querySelector('[role="note"]');
      assert.ok(privacyNote, 'Expected a privacy note near the upload area');
      assert.match(
        privacyNote.textContent ?? '',
        /Your reference image is sent to the ReFrame server for AI analysis\. Your target image stays in your browser and is not uploaded\./,
      );

      await selectFile(fileInputs()[0]!, oversizedFile);
      assert.match(bodyText(), /This image is 2\.0 MB\. Choose one under 2 MB\./);
      const describedBy = buttonByText('Choose reference image').getAttribute('aria-describedby');
      assert.ok(describedBy);
      const referenceError = document.getElementById(describedBy);
      assert.ok(referenceError);
      assert.equal(referenceError.getAttribute('role'), 'alert');
      assert.equal(referenceError.textContent, 'This image is 2.0 MB. Choose one under 2 MB.');
      assert.equal(document.querySelector('img[alt="Reference image preview"]'), null);
      assert.equal(createdUrls.length, 0);

      await selectFile(fileInputs()[0]!, unsupportedFile);
      assert.match(bodyText(), /This file type is not supported\. Choose a JPG, PNG, or WEBP image\./);
      assert.equal(createdUrls.length, 0);

      assert.match(bodyText(), /Used for analysis\. JPG, PNG, or WEBP, up to 2 MB\./);
      assert.match(bodyText(), /Stays in your browser\. JPG, PNG, or WEBP, up to 2 MB\./);

      await selectFile(fileInputs()[0]!, validFile);
      await selectFile(fileInputs()[1]!, targetFile);

      assert.ok(document.querySelector('img[alt="Reference image preview"]'));
      assert.ok(document.querySelector('img[alt="Target image preview"]'));
      assert.equal(createdUrls.length, 2);

      await act(async () => {
        buttonByLabel('Remove Target image').click();
      });
      assert.equal(document.querySelector('img[alt="Target image preview"]'), null);
      assert.deepEqual(revokedUrls, [createdUrls[1]]);

      await act(async () => {
        buttonByLabel('Remove Reference image').click();
      });
      assert.equal(document.querySelector('img[alt="Reference image preview"]'), null);
      assert.deepEqual(revokedUrls, [createdUrls[1], createdUrls[0]]);
      assert.match(bodyText(), /Choose a reference image to begin/);
      assert.equal(buttonByText('Analyze style').disabled, true);
    } finally {
      await app.unmount();
    }
  });

  await t.test('rejects oversized reference dimensions before analysis and handles decode failures', async () => {
    let calls = 0;
    const fetchImpl = (async () => {
      calls += 1;
      return jsonResponse(validPayload);
    }) as typeof fetch;
    const app = await mountApp(fetchImpl);

    try {
      await selectFile(fileInputs()[0]!, tooWideFile);
      assert.match(bodyText(), /This image is 8193 × 100 pixels\. Each side must be 8192 pixels or less\./);
      assert.equal(document.querySelector('img[alt="Reference image preview"]'), null);
      assert.equal(buttonByText('Analyze style').disabled, true);
      assert.equal(calls, 0);

      await selectFile(fileInputs()[0]!, tooTallFile);
      assert.match(bodyText(), /This image is 100 × 8193 pixels\. Each side must be 8192 pixels or less\./);
      assert.equal(document.querySelector('img[alt="Reference image preview"]'), null);
      assert.equal(calls, 0);

      await selectFile(fileInputs()[0]!, tooManyPixelsFile);
      assert.match(bodyText(), /This image is 5001 × 4000 pixels \(20\.0 MP\)\. Choose one that is 20\.0 MP or smaller\./);
      assert.equal(document.querySelector('img[alt="Reference image preview"]'), null);
      assert.equal(calls, 0);

      await selectFile(fileInputs()[0]!, undecodableFile);
      assert.match(bodyText(), /Could not read this image\. Choose a different JPG, PNG, or WEBP file\./);
      assert.equal(document.querySelector('img[alt="Reference image preview"]'), null);
      assert.equal(buttonByText('Analyze style').disabled, true);
      assert.equal(calls, 0);

      // A valid reference still works after rejected attempts.
      await selectFile(fileInputs()[0]!, validFile);
      assert.ok(document.querySelector('img[alt="Reference image preview"]'));
      await act(async () => {
        buttonByText('Analyze style').click();
      });
      await waitFor(() => assert.match(bodyText(), /Dominant colors/));
      assert.equal(calls, 1);
    } finally {
      await app.unmount();
    }
  });

  await t.test('shows API errors and retries with the selected reference', async () => {
    let calls = 0;
    const fetchImpl = (async () => {
      calls += 1;
      const payload =
        calls === 1 ? { ok: false, error: 'gemini_rate_limited' } : validPayload;
      return new Response(JSON.stringify(payload), {
        status: calls === 1 ? 429 : 200,
        headers: { 'content-type': 'application/json' },
      });
    }) as typeof fetch;
    const app = await mountApp(fetchImpl);

    try {
      await selectFile(fileInputs()[0]!, validFile);
      await act(async () => {
        buttonByText('Analyze style').click();
      });

      await waitFor(() =>
        assert.match(bodyText(), /Analysis is busy right now\. Try again shortly\./),
      );
      assert.match(bodyText(), /Analysis failed\. Your reference is still selected\./);
      assert.equal(buttonByText('Analyze again').disabled, false);
      assert.equal(calls, 1);

      await act(async () => {
        buttonByText('Analyze again').click();
      });

      await waitFor(() => assert.match(bodyText(), /Dominant colors/));
      assert.equal(calls, 2);
      assert.ok(document.querySelector('img[alt="Reference image preview"]'));
    } finally {
      await app.unmount();
    }
  });

  await t.test('shows a clear message for disconnected requests and allows retry', async () => {
    let calls = 0;
    const fetchImpl = (async () => {
      calls += 1;
      if (calls === 1) {
        throw new TypeError('Failed to fetch');
      }
      return new Response(JSON.stringify(validPayload), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }) as typeof fetch;
    const app = await mountApp(fetchImpl);

    try {
      await selectFile(fileInputs()[0]!, validFile);
      await act(async () => {
        buttonByText('Analyze style').click();
      });

      await waitFor(() =>
        assert.match(bodyText(), /Could not reach the analysis service\. Check your connection and try again\./),
      );
      assert.match(bodyText(), /Analysis failed\. Your reference is still selected\./);
      assert.equal(buttonByText('Analyze again').disabled, false);

      await act(async () => {
        buttonByText('Analyze again').click();
      });

      await waitFor(() => assert.match(bodyText(), /Dominant colors/));
      assert.equal(calls, 2);
    } finally {
      await app.unmount();
    }
  });

  await t.test('shows a clear message for non-JSON server failures and allows retry', async () => {
    let calls = 0;
    const fetchImpl = (async () => {
      calls += 1;
      if (calls === 1) {
        return new Response('<html>bad gateway</html>', {
          status: 503,
          headers: { 'content-type': 'text/html' },
        });
      }
      return new Response(JSON.stringify(validPayload), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }) as typeof fetch;
    const app = await mountApp(fetchImpl);

    try {
      await selectFile(fileInputs()[0]!, validFile);
      await act(async () => {
        buttonByText('Analyze style').click();
      });

      await waitFor(() =>
        assert.match(bodyText(), /Analysis is temporarily unavailable\. Try again\./),
      );
      assert.equal(buttonByText('Analyze again').disabled, false);

      await act(async () => {
        buttonByText('Analyze again').click();
      });

      await waitFor(() => assert.match(bodyText(), /Dominant colors/));
      assert.equal(calls, 2);
    } finally {
      await app.unmount();
    }
  });

  await t.test('cancels in-flight analysis and ignores a late response', async () => {
    const captured: { signal: AbortSignal | null } = { signal: null };
    let resolveFetch: ((response: Response) => void) | null = null;
    const fetchImpl = (async (
      _input: RequestInfo | URL,
      init?: RequestInit,
    ) => {
      captured.signal = init?.signal ?? null;
      return new Promise<Response>((resolve) => {
        resolveFetch = resolve;
      });
    }) as typeof fetch;
    const app = await mountApp(fetchImpl);

    try {
      await selectFile(fileInputs()[0]!, validFile);
      await act(async () => {
        buttonByText('Analyze style').click();
      });

      await waitFor(() => assert.ok(captured.signal !== null));
      await waitFor(() => assert.match(bodyText(), /Reading the reference image/));
      assert.equal(captured.signal?.aborted, false);

      await act(async () => {
        buttonByLabel('Remove Reference image').click();
      });

      assert.equal(captured.signal?.aborted, true);
      assert.match(bodyText(), /Choose a reference image to begin/);

      await act(async () => {
        resolveFetch?.(
          new Response(JSON.stringify(validPayload), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          }),
        );
        await Promise.resolve();
      });
      await flush();
      await flush();

      assert.doesNotMatch(bodyText(), /Dominant colors/);
      assert.doesNotMatch(bodyText(), /Style Recreation/);
      assert.match(bodyText(), /Start with a reference image/);
    } finally {
      await app.unmount();
    }
  });

  await t.test('latest reference selection wins over slower earlier validation', async () => {
    let calls = 0;
    const fetchImpl = (async () => {
      calls += 1;
      return jsonResponse(validPayload);
    }) as typeof fetch;
    const app = await mountApp(fetchImpl);

    try {
      const input = fileInputs()[0]!;
      await startSelectFile(input, slowFileA);
      await startSelectFile(input, slowFileB);

      await resolvePendingImageDimensions('slow-b.png', { width: 1200, height: 800 });
      await waitFor(() =>
        assert.ok(document.querySelector('img[alt="Reference image preview"]')),
      );
      assert.match(bodyText(), /slow-b\.png/);
      assert.equal(buttonByText('Analyze style').disabled, false);

      await resolvePendingImageDimensions('slow-a.png', { width: 8193, height: 100 });

      assert.ok(document.querySelector('img[alt="Reference image preview"]'));
      assert.match(bodyText(), /slow-b\.png/);
      assert.doesNotMatch(bodyText(), /Each side must be 8192 pixels or less/);
      assert.doesNotMatch(bodyText(), /slow-a\.png/);
      assert.equal(referenceStatus().textContent, '');

      await act(async () => {
        buttonByText('Analyze style').click();
      });
      await waitFor(() => assert.match(bodyText(), /Dominant colors/));
      assert.equal(calls, 1);
    } finally {
      await app.unmount();
    }
  });

  await t.test('clearing or replacing reference invalidates pending validation and stale failures', async () => {
    let calls = 0;
    const fetchImpl = (async () => {
      calls += 1;
      return jsonResponse(validPayload);
    }) as typeof fetch;
    const app = await mountApp(fetchImpl);

    try {
      const input = fileInputs()[0]!;

      // Establish a selected reference, then start a slow replacement validation.
      await selectFile(input, validFile);
      await waitFor(() =>
        assert.ok(document.querySelector('img[alt="Reference image preview"]')),
      );

      await startSelectFile(input, slowFileA);
      assert.match(bodyText(), /Checking the reference image/);
      assert.ok(document.querySelector('img[alt="Reference image preview"]'));

      // Clear while replacement validation is pending.
      await act(async () => {
        buttonByLabel('Remove Reference image').click();
      });
      assert.match(bodyText(), /Choose a reference image to begin/);
      assert.equal(document.querySelector('img[alt="Reference image preview"]'), null);

      // Stale invalid result must not resurrect the cleared image or surface an error.
      await resolvePendingImageDimensions('slow-a.png', { width: 8193, height: 100 });
      assert.equal(document.querySelector('img[alt="Reference image preview"]'), null);
      assert.match(bodyText(), /Choose a reference image to begin/);
      assert.doesNotMatch(bodyText(), /Each side must be 8192 pixels or less/);
      assert.equal(calls, 0);

      // A later valid selection should still work.
      await selectFile(input, validFile);
      await act(async () => {
        buttonByText('Analyze style').click();
      });
      await waitFor(() => assert.match(bodyText(), /Dominant colors/));
      assert.equal(calls, 1);
    } finally {
      await app.unmount();
    }
  });

  await t.test('analyze is disabled during reference validation and stale validation cannot resurrect a cleared selection', async () => {
    let calls = 0;
    const fetchImpl = (async () => {
      calls += 1;
      return jsonResponse(validPayload);
    }) as typeof fetch;
    const app = await mountApp(fetchImpl);

    try {
      const input = fileInputs()[0]!;

      // Select a valid reference first.
      await selectFile(input, validFile);
      await waitFor(() => assert.ok(document.querySelector('img[alt="Reference image preview"]')));

      // Start a slow replacement; old image remains visible but Analyze is disabled while validating.
      await startSelectFile(input, slowFileA);
      assert.match(bodyText(), /Checking the reference image/);
      assert.equal(buttonByText('Analyze style').disabled, true);
      assert.ok(document.querySelector('img[alt="Reference image preview"]'));

      // Clear while validation is pending.
      await act(async () => {
        buttonByLabel('Remove Reference image').click();
      });
      assert.match(bodyText(), /Choose a reference image to begin/);

      // Resolve the stale validation as a valid image; it must not resurrect selection or start analysis.
      await resolvePendingImageDimensions('slow-a.png', { width: 1000, height: 800 });
      assert.equal(document.querySelector('img[alt="Reference image preview"]'), null);
      assert.match(bodyText(), /Choose a reference image to begin/);
      assert.equal(buttonByText('Analyze style').disabled, true);
      assert.equal(calls, 0);
    } finally {
      await app.unmount();
    }
  });

  await t.test('announces asynchronous reference validation without stealing focus', async () => {
    const app = await mountApp();

    try {
      const input = fileInputs()[0]!;
      const stableButton = buttonByText('Choose target image');
      stableButton.focus();
      assert.equal(referenceStatus().textContent, '');

      await startSelectFile(input, slowFileA);
      assert.equal(referenceStatus().textContent, 'Checking the reference image…');
      assert.equal(buttonByText('Analyze style').disabled, true);
      assert.equal(document.activeElement, stableButton);

      await resolvePendingImageDimensions('slow-a.png', { width: 1000, height: 800 });
      assert.equal(referenceStatus().textContent, '');
      assert.equal(buttonByText('Analyze style').disabled, false);
      assert.equal(document.activeElement, stableButton);
    } finally {
      await app.unmount();
    }
  });

  await t.test('announces replacement validation outcomes and associates errors with the reference control', async () => {
    const app = await mountApp();

    try {
      const input = fileInputs()[0]!;
      await selectFile(input, validFile);
      await waitFor(() =>
        assert.ok(document.querySelector('img[alt="Reference image preview"]')),
      );
      assert.equal(referenceStatus().textContent, '');

      await startSelectFile(input, slowFileA);
      assert.equal(referenceStatus().textContent, 'Checking the reference image…');
      assert.equal(buttonByText('Analyze style').disabled, true);

      await resolvePendingImageDimensions('slow-a.png', { width: 8193, height: 100 });
      assert.equal(referenceStatus().textContent, '');
      const replaceButton = buttonByLabel('Replace Reference image');
      const describedBy = replaceButton.getAttribute('aria-describedby');
      assert.ok(describedBy);
      const error = document.getElementById(describedBy);
      assert.ok(error);
      assert.equal(error.getAttribute('role'), 'alert');
      assert.match(error.textContent ?? '', /Each side must be 8192 pixels or less/);
      assert.equal(buttonByText('Analyze style').disabled, false);

      await startSelectFile(input, slowFileB);
      assert.equal(referenceStatus().textContent, 'Checking the reference image…');

      await resolvePendingImageDimensions('slow-b.png', { width: 1000, height: 800 });
      assert.equal(referenceStatus().textContent, 'Reference image checked and ready.');
      assert.equal(buttonByText('Analyze style').disabled, false);
      assert.equal(buttonByLabel('Replace Reference image').getAttribute('aria-describedby'), null);
    } finally {
      await app.unmount();
    }
  });
});
