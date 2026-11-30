export type ClipboardWriter = (text: string) => Promise<void>;

export async function writeToBrowserClipboard(text: string): Promise<void> {
  if (typeof navigator === 'undefined' || !navigator.clipboard) {
    throw new Error('Clipboard unavailable');
  }

  await navigator.clipboard.writeText(text);
}

export async function copyWithFeedback(text: string, write: ClipboardWriter): Promise<boolean> {
  try {
    await write(text);
    return true;
  } catch {
    return false;
  }
}
