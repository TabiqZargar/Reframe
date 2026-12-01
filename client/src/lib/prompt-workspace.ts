import type { PromptView } from './results-view';

interface PromptTabModifiers {
  altKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
}

export function shouldHandlePromptTabKey(modifiers: PromptTabModifiers): boolean {
  return !modifiers.altKey && !modifiers.ctrlKey && !modifiers.metaKey;
}

export function getPromptTabIndex(currentIndex: number, key: string, count: number): number | null {
  if (count <= 0) {
    return null;
  }

  switch (key) {
    case 'ArrowRight':
    case 'ArrowDown':
      return (currentIndex + 1) % count;
    case 'ArrowLeft':
    case 'ArrowUp':
      return (currentIndex - 1 + count) % count;
    case 'Home':
      return 0;
    case 'End':
      return count - 1;
    default:
      return null;
  }
}

export function getPromptCopyLabel(prompt: PromptView): string {
  return `Copy ${prompt.label} prompt`;
}
