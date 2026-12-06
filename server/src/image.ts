import sharp from 'sharp';

export const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
export const MAX_DATA_URL_CHARS = 3 * 1024 * 1024;
export const MAX_IMAGE_PIXELS = 20_000_000;
export const MAX_IMAGE_DIMENSION = 8192;

const IMAGE_PROCESSING_TIMEOUT_SECONDS = 15;
const DATA_URL_PATTERN = /^data:(image\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/]+={0,2})$/;
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

type ImageFormat = 'jpeg' | 'png' | 'webp';

interface ImageMetadata {
  format: string;
  width: number;
  height: number;
  autoOrient?: { width: number; height: number };
}

const MIME_TO_FORMAT: ReadonlyMap<string, ImageFormat> = new Map([
  ['image/jpeg', 'jpeg'],
  ['image/png', 'png'],
  ['image/webp', 'webp'],
]);

const FORMAT_TO_MIME: Readonly<Record<ImageFormat, string>> = {
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};

export interface SanitizedImage {
  mimeType: string;
  data: string;
  bytes: number;
  width: number;
  height: number;
  format: ImageFormat;
}

export class ImageValidationError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string) {
    super(code);
    this.name = 'ImageValidationError';
    this.status = status;
    this.code = code;
  }
}

function invalidImage(): ImageValidationError {
  return new ImageValidationError(400, 'invalid_image');
}

function dimensionsTooLarge(): ImageValidationError {
  return new ImageValidationError(413, 'image_dimensions_too_large');
}

function throwIfAborted(signal?: AbortSignal): void {
  if (!signal?.aborted) {
    return;
  }

  throw signal.reason instanceof Error ? signal.reason : new Error('Image processing aborted');
}

function detectImageFormat(bytes: Buffer): ImageFormat | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'jpeg';
  }

  if (bytes.length >= PNG_SIGNATURE.length && bytes.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE)) {
    return 'png';
  }

  if (
    bytes.length >= 12 &&
    bytes.toString('ascii', 0, 4) === 'RIFF' &&
    bytes.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return 'webp';
  }

  return null;
}

function validateDimensions(metadata: ImageMetadata): { width: number; height: number } {
  const width = metadata.autoOrient?.width ?? metadata.width;
  const height = metadata.autoOrient?.height ?? metadata.height;

  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) {
    throw invalidImage();
  }

  if (width > MAX_IMAGE_DIMENSION || height > MAX_IMAGE_DIMENSION) {
    throw dimensionsTooLarge();
  }

  if (width * height > MAX_IMAGE_PIXELS) {
    throw dimensionsTooLarge();
  }

  return { width, height };
}

export async function sanitizeImageDataUrl(
  dataUrl: string,
  options: { signal?: AbortSignal } = {},
): Promise<SanitizedImage> {
  const { signal } = options;
  throwIfAborted(signal);

  const match = DATA_URL_PATTERN.exec(dataUrl);
  if (!match) {
    throw invalidImage();
  }

  const mimeType = match[1]!;
  const encoded = match[2]!;
  const expectedFormat = MIME_TO_FORMAT.get(mimeType);
  if (!expectedFormat) {
    throw new ImageValidationError(400, 'unsupported_image_type');
  }

  const bytes = Buffer.from(encoded, 'base64');
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_IMAGE_BYTES) {
    throw new ImageValidationError(413, 'image_too_large');
  }
  if (bytes.toString('base64') !== encoded) {
    throw invalidImage();
  }

  const detectedFormat = detectImageFormat(bytes);
  if (!detectedFormat || detectedFormat !== expectedFormat) {
    throw invalidImage();
  }

  throwIfAborted(signal);

  let metadata: ImageMetadata;
  try {
    const probe = sharp(bytes, {
      failOn: 'warning',
      limitInputPixels: false,
      limitInputChannels: 4,
      sequentialRead: true,
    });
    probe.timeout({ seconds: IMAGE_PROCESSING_TIMEOUT_SECONDS });
    metadata = await probe.metadata();
  } catch (error) {
    if (signal?.aborted) {
      throw error;
    }
    throw invalidImage();
  }

  if (metadata.format !== expectedFormat) {
    throw invalidImage();
  }

  const { width, height } = validateDimensions(metadata);
  throwIfAborted(signal);

  let data: Buffer;
  let outputFormat: string;
  try {
    const pipeline = sharp(bytes, {
      failOn: 'warning',
      limitInputPixels: MAX_IMAGE_PIXELS,
      limitInputChannels: 4,
      sequentialRead: true,
    }).timeout({ seconds: IMAGE_PROCESSING_TIMEOUT_SECONDS });

    const oriented = pipeline.rotate().keepIccProfile();
    const encodedImage =
      expectedFormat === 'jpeg'
        ? oriented.jpeg({ quality: 90 })
        : expectedFormat === 'png'
          ? oriented.png({ compressionLevel: 9, adaptiveFiltering: true })
          : oriented.webp({ quality: 90, effort: 4 });

    const result = await encodedImage.toBuffer({ resolveWithObject: true });
    data = result.data;
    outputFormat = result.info.format;
  } catch (error) {
    if (signal?.aborted) {
      throw error;
    }
    throw invalidImage();
  }

  throwIfAborted(signal);

  if (outputFormat !== expectedFormat) {
    throw invalidImage();
  }

  const outputMimeType = FORMAT_TO_MIME[expectedFormat];
  if (data.byteLength === 0 || data.byteLength > MAX_IMAGE_BYTES) {
    throw new ImageValidationError(413, 'image_too_large');
  }

  return {
    mimeType: outputMimeType,
    data: data.toString('base64'),
    bytes: data.byteLength,
    width,
    height,
    format: expectedFormat,
  };
}
