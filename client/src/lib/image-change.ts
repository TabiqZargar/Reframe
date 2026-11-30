import { validateImageFile } from './images.js';

export type ImageChange = { type: 'select'; file: File } | { type: 'remove' };

export type ImageValidator = (file: File) => string | null;

export type ImageChangeDecision =
  | { kind: 'rejected'; error: string; updateImage: false; clearAnalysis: false }
  | { kind: 'accepted'; error: null; updateImage: true; clearAnalysis: true }
  | { kind: 'removed'; error: null; updateImage: true; clearAnalysis: true };

export function evaluateImageChange(
  change: ImageChange,
  validate: ImageValidator = validateImageFile,
): ImageChangeDecision {
  if (change.type === 'remove') {
    return { kind: 'removed', error: null, updateImage: true, clearAnalysis: true };
  }

  const error = validate(change.file);
  if (error) {
    return { kind: 'rejected', error, updateImage: false, clearAnalysis: false };
  }

  return { kind: 'accepted', error: null, updateImage: true, clearAnalysis: true };
}
