import assert from 'node:assert/strict';
import test from 'node:test';
import sharp from 'sharp';
import {
  ImageValidationError,
  MAX_IMAGE_BYTES,
  MAX_IMAGE_DIMENSION,
  MAX_IMAGE_PIXELS,
  sanitizeImageDataUrl,
} from './image.js';

const WIDTH = 4;
const HEIGHT = 3;

function toDataUrl(mimeType: string, bytes: Buffer): string {
  return `data:${mimeType};base64,${bytes.toString('base64')}`;
}

function expectImageError(
  dataUrl: string,
  status: number,
  code: string,
): Promise<void> {
  return assert.rejects(sanitizeImageDataUrl(dataUrl), (error: unknown) => {
    assert.ok(error instanceof ImageValidationError);
    assert.equal(error.status, status);
    assert.equal(error.code, code);
    return true;
  });
}

async function createImage(format: 'jpeg' | 'png' | 'webp'): Promise<Buffer> {
  return sharp({
    create: {
      width: WIDTH,
      height: HEIGHT,
      channels: 3,
      background: '#336699',
    },
  })
    .toFormat(format)
    .toBuffer();
}

const jpeg = await createImage('jpeg');
const png = await createImage('png');
const webp = await createImage('webp');

test('accepts JPEG, PNG, and WebP and returns a matching sanitized format', async () => {
  const fixtures = [
    { mimeType: 'image/jpeg', format: 'jpeg', bytes: jpeg },
    { mimeType: 'image/png', format: 'png', bytes: png },
    { mimeType: 'image/webp', format: 'webp', bytes: webp },
  ] as const;

  for (const fixture of fixtures) {
    const result = await sanitizeImageDataUrl(toDataUrl(fixture.mimeType, fixture.bytes));

    assert.equal(result.mimeType, fixture.mimeType);
    assert.equal(result.format, fixture.format);
    assert.equal(result.width, WIDTH);
    assert.equal(result.height, HEIGHT);
    assert.ok(result.bytes > 0);
    assert.ok(result.bytes <= MAX_IMAGE_BYTES);

    const sanitized = Buffer.from(result.data, 'base64');
    const metadata = await sharp(sanitized).metadata();
    assert.equal(metadata.format, fixture.format);
    assert.equal(metadata.width, WIDTH);
    assert.equal(metadata.height, HEIGHT);
  }
});

test('rejects a declared MIME type that does not match the image content', async () => {
  await expectImageError(toDataUrl('image/png', jpeg), 400, 'invalid_image');
  await expectImageError(toDataUrl('image/webp', png), 400, 'invalid_image');
  await expectImageError(toDataUrl('image/jpeg', webp), 400, 'invalid_image');
});

test('rejects unsupported declared image types', async () => {
  await expectImageError(toDataUrl('image/gif', png), 400, 'unsupported_image_type');
  await expectImageError(toDataUrl('image/heic', png), 400, 'unsupported_image_type');
  await expectImageError(toDataUrl('image/heif', png), 400, 'unsupported_image_type');
});

test('rejects malformed data URLs and invalid base64', async () => {
  await expectImageError('not-a-data-url', 400, 'invalid_image');
  await expectImageError('data:image/png;base64', 400, 'invalid_image');
  await expectImageError('data:image/png;base64,', 400, 'invalid_image');
  await expectImageError('data:image/png;base64,%%%%', 400, 'invalid_image');
  await expectImageError('data:image/png;base64,AAAA====', 400, 'invalid_image');
});

test('rejects corrupt and truncated images', async () => {
  await expectImageError(
    toDataUrl('image/png', png.subarray(0, 40)),
    400,
    'invalid_image',
  );
  await expectImageError(
    toDataUrl('image/jpeg', Buffer.from([0xff, 0xd8, 0xff, 0x00, 0x01, 0x02])),
    400,
    'invalid_image',
  );
});

test('rejects empty and oversized encoded images', async () => {
  await expectImageError('data:image/png;base64,AA==', 400, 'invalid_image');
  await expectImageError(
    toDataUrl('image/png', Buffer.alloc(MAX_IMAGE_BYTES + 1)),
    413,
    'image_too_large',
  );
});

test('rejects images that exceed safe dimensions or pixel counts', async () => {
  const tooWide = await sharp({
    create: {
      width: MAX_IMAGE_DIMENSION + 1,
      height: 1,
      channels: 3,
      background: '#ffffff',
    },
  })
    .png()
    .toBuffer();
  await expectImageError(
    toDataUrl('image/png', tooWide),
    413,
    'image_dimensions_too_large',
  );

  const tooManyPixels = await sharp({
    create: {
      width: 5000,
      height: Math.ceil(MAX_IMAGE_PIXELS / 5000) + 1,
      channels: 3,
      background: '#ffffff',
    },
  })
    .png()
    .toBuffer();
  await expectImageError(
    toDataUrl('image/png', tooManyPixels),
    413,
    'image_dimensions_too_large',
  );
});

test('strips EXIF, GPS, XMP, and orientation while preserving ICC and visual dimensions', async () => {
  const xmp =
    '<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"></rdf:RDF></x:xmpmeta>';
  const original = await sharp({
    create: {
      width: 8,
      height: 4,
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
    .withXmp(xmp)
    .withIccProfile('srgb')
    .withMetadata({ orientation: 6 })
    .toBuffer();

  const originalMetadata = await sharp(original).metadata();
  assert.ok(originalMetadata.exif);
  assert.ok(originalMetadata.xmp);
  assert.ok(originalMetadata.icc);
  assert.equal(originalMetadata.orientation, 6);
  assert.ok(original.includes(Buffer.from('SyntheticCamera')));

  const result = await sanitizeImageDataUrl(toDataUrl('image/jpeg', original));
  const sanitized = Buffer.from(result.data, 'base64');
  const metadata = await sharp(sanitized).metadata();

  assert.equal(result.mimeType, 'image/jpeg');
  assert.equal(metadata.format, 'jpeg');
  assert.equal(metadata.orientation, undefined);
  assert.equal(metadata.exif, undefined);
  assert.equal(metadata.xmp, undefined);
  assert.ok(metadata.icc);
  assert.equal(metadata.width, 4);
  assert.equal(metadata.height, 8);
  assert.ok(!sanitized.includes(Buffer.from('SyntheticCamera')));
  assert.ok(!sanitized.includes(Buffer.from('SyntheticModel')));
  assert.ok(!sanitized.includes(Buffer.from('xmpmeta')));
});
