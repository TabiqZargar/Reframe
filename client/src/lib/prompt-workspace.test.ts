import assert from 'node:assert/strict';
import test from 'node:test';
import type { PromptView } from './results-view';
import {
  getPromptCopyLabel,
  getPromptTabIndex,
  shouldHandlePromptTabKey,
} from './prompt-workspace.js';

const prompts: PromptView[] = [
  { key: 'styleRecreation', label: 'Style Recreation', description: 'Create a new image with this look.', text: 'Recreate the look.' },
  { key: 'imageEditing', label: 'Image Editing', description: 'Apply this look to your target image.', text: 'Edit the target.' },
  { key: 'universal', label: 'Universal', description: 'Use this style in any image tool.', text: 'Use only the look.' },
];

test('prompt tabs move through variants in their existing order', () => {
  assert.equal(prompts[getPromptTabIndex(0, 'ArrowRight', prompts.length) ?? 0].key, 'imageEditing');
  assert.equal(prompts[getPromptTabIndex(1, 'ArrowDown', prompts.length) ?? 0].key, 'universal');
  assert.equal(prompts[getPromptTabIndex(2, 'ArrowRight', prompts.length) ?? 0].key, 'styleRecreation');
  assert.equal(prompts[getPromptTabIndex(0, 'ArrowLeft', prompts.length) ?? 0].key, 'universal');
});

test('prompt tabs support Home and End without changing variant order', () => {
  assert.equal(getPromptTabIndex(1, 'Home', prompts.length), 0);
  assert.equal(getPromptTabIndex(1, 'End', prompts.length), 2);
  assert.deepEqual(
    prompts.map((prompt) => prompt.key),
    ['styleRecreation', 'imageEditing', 'universal'],
  );
});

test('unhandled keys and empty prompt lists do not select a tab', () => {
  assert.equal(getPromptTabIndex(1, 'Tab', prompts.length), null);
  assert.equal(getPromptTabIndex(1, 'Enter', prompts.length), null);
  assert.equal(getPromptTabIndex(0, 'ArrowRight', 0), null);
});

test('modified arrow keys and shortcuts are left to other handlers', () => {
  assert.equal(
    shouldHandlePromptTabKey({ altKey: false, ctrlKey: false, metaKey: false }),
    true,
  );
  assert.equal(
    shouldHandlePromptTabKey({ altKey: true, ctrlKey: false, metaKey: false }),
    false,
  );
  assert.equal(
    shouldHandlePromptTabKey({ altKey: false, ctrlKey: true, metaKey: false }),
    false,
  );
  assert.equal(
    shouldHandlePromptTabKey({ altKey: false, ctrlKey: false, metaKey: true }),
    false,
  );
});

test('prompt copy labels name each variant', () => {
  assert.equal(getPromptCopyLabel(prompts[0]), 'Copy Style Recreation prompt');
  assert.equal(getPromptCopyLabel(prompts[1]), 'Copy Image Editing prompt');
  assert.equal(getPromptCopyLabel(prompts[2]), 'Copy Universal prompt');
});
