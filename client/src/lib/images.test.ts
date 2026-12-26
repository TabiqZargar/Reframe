import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MAX_IMAGE_DIMENSION,
  validateImageDimensions,
  validateImageFile,
  validateReferenceImageFile,
} from './images.js';

function fileOf(size: number, type = 'image/png', name = 'image.png'): File {
  return new File([new Uint8Array(size)], name, { type });
}

test('validateImageDimensions accepts valid dimensions', () => {
  assert.equal(validateImageDimensions({ width: 1920, height: 1080 }), null);
  assert.equal(validateImageDimensions({ width: MAX_IMAGE_DIMENSION, height: 1 }), null);
  assert.equal(validateImageDimensions({ width: 5000, height: 4000 }), null); // 20 MP exactly
});

test('validateImageDimensions rejects width over the limit', () => {
  const message = validateImageDimensions({ width: MAX_IMAGE_DIMENSION + 1, height: 100 });

  assert.equal(
    message,
    'This image is 8193 × 100 pixels. Each side must be 8192 pixels or less.',
  );
});

test('validateImageDimensions rejects height over the limit', () => {
  const message = validateImageDimensions({ width: 100, height: MAX_IMAGE_DIMENSION + 1 });

  assert.equal(
    message,
    'This image is 100 × 8193 pixels. Each side must be 8192 pixels or less.',
  );
});

test('validateImageDimensions rejects images over 20 megapixels', () => {
  const message = validateImageDimensions({ width: 5001, height: 4000 });

  assert.equal(
    message,
    'This image is 5001 × 4000 pixels (20.0 MP). Choose one that is 20.0 MP or smaller.',
  );
});

test('validateImageDimensions rejects unreadable dimensions', () => {
  assert.equal(
    validateImageDimensions({ width: 0, height: 100 }),
    'Could not read this image’s dimensions. Choose a different image.',
  );
});

test('validateReferenceImageFile accepts a valid reference image', async () => {
  const file = fileOf(128, 'image/jpeg', 'ref.jpg');

  const result = await validateReferenceImageFile(file, async () => ({ width: 2048, height: 1365 }));

  assert.equal(result, null);
});

test('validateReferenceImageFile rejects dimension failures before upload', async () => {
  const file = fileOf(128, 'image/webp', 'wide.webp');

  const result = await validateReferenceImageFile(file, async () => ({
    width: 9000,
    height: 500,
  }));

  assert.equal(result, 'This image is 9000 × 500 pixels. Each side must be 8192 pixels or less.');
});

test('validateReferenceImageFile handles image decoding failures gracefully', async () => {
  const file = fileOf(128, 'image/png', 'broken.png');

  const result = await validateReferenceImageFile(file, async () => {
    throw new Error('decode failed');
  });

  assert.equal(result, 'Could not read this image. Choose a different JPG, PNG, or WEBP file.');
});

test('validateReferenceImageFile keeps basic file validation first', async () => {
  const file = fileOf(0, 'image/png', 'empty.png');
  let dimensionsRead = false;

  const result = await validateReferenceImageFile(file, async () => {
    dimensionsRead = true;
    return { width: 1, height: 1 };
  });

  assert.equal(result, 'This file is empty. Choose a different image.');
  assert.equal(dimensionsRead, false);
});

test('validateImageFile preserves supported format and size checks', () => {
  assert.equal(validateImageFile(fileOf(10, 'image/gif', 'x.gif')), 'This file type is not supported. Choose a JPG, PNG, or WEBP image.');
  assert.equal(validateImageFile(fileOf(2 * 1024 * 1024 + 1, 'image/png', 'big.png')), 'This image is 2.0 MB. Choose one under 2 MB.');
});
