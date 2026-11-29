export type ImageSlot = 'reference' | 'target';

export interface SelectedImage {
  file: File;
  url: string;
  name: string;
  size: number;
}
