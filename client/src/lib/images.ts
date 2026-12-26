export const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
export const MAX_IMAGE_DIMENSION = 8192;
export const MAX_IMAGE_PIXELS = 20_000_000;

const ALLOWED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

export interface ImageDimensions {
  width: number;
  height: number;
}

export type ReadImageDimensions = (file: File) => Promise<ImageDimensions>;

export function validateImageFile(file: File): string | null {
  if (!ALLOWED_TYPES.has(file.type)) {
    return 'This file type is not supported. Choose a JPG, PNG, or WEBP image.';
  }

  if (file.size === 0) {
    return 'This file is empty. Choose a different image.';
  }

  if (file.size > MAX_IMAGE_BYTES) {
    return `This image is ${formatBytes(file.size)}. Choose one under 2 MB.`;
  }

  return null;
}

export function validateImageDimensions(dimensions: ImageDimensions): string | null {
  const { width, height } = dimensions;

  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) {
    return 'Could not read this image’s dimensions. Choose a different image.';
  }

  if (width > MAX_IMAGE_DIMENSION || height > MAX_IMAGE_DIMENSION) {
    return `This image is ${width} × ${height} pixels. Each side must be ${MAX_IMAGE_DIMENSION} pixels or less.`;
  }

  const pixels = width * height;
  if (pixels > MAX_IMAGE_PIXELS) {
    const megapixels = (pixels / 1_000_000).toFixed(1);
    return `This image is ${width} × ${height} pixels (${megapixels} MP). Choose one that is 20.0 MP or smaller.`;
  }

  return null;
}

export async function readImageDimensions(file: File): Promise<ImageDimensions> {
  if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(file);
    try {
      return { width: bitmap.width, height: bitmap.height };
    } finally {
      bitmap.close();
    }
  }

  if (typeof Image === 'undefined') {
    throw new Error('Image decoding is not available in this environment.');
  }

  const url = URL.createObjectURL(file);
  try {
    const image = await loadImageElement(url);
    return { width: image.naturalWidth, height: image.naturalHeight };
  } finally {
    URL.revokeObjectURL(url);
  }
}

function loadImageElement(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.decoding = 'async';
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Could not read that image.'));
    image.src = url;
  });
}

export async function validateReferenceImageFile(
  file: File,
  readDimensions: ReadImageDimensions = readImageDimensions,
): Promise<string | null> {
  const basicError = validateImageFile(file);
  if (basicError) {
    return basicError;
  }

  let dimensions: ImageDimensions;
  try {
    dimensions = await readDimensions(file);
  } catch {
    return 'Could not read this image. Choose a different JPG, PNG, or WEBP file.';
  }

  return validateImageDimensions(dimensions);
}

export function readImageAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
        return;
      }
      reject(new Error('Could not read that image.'));
    };
    reader.onerror = () => reject(new Error('Could not read that image.'));
    reader.readAsDataURL(file);
  });
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }

  if (bytes < 1024 * 1024) {
    return `${Math.round(bytes / 1024)} KB`;
  }

  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
