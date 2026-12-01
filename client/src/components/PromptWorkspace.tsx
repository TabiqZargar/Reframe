import { useId, useRef, useState, type KeyboardEvent } from 'react';
import {
  getPromptCopyLabel,
  getPromptTabIndex,
  shouldHandlePromptTabKey,
} from '../lib/prompt-workspace';
import type { PromptView } from '../lib/results-view';
import { CopyButton } from './CopyButton';

interface PromptWorkspaceProps {
  prompts: PromptView[];
}

export function PromptWorkspace({ prompts }: PromptWorkspaceProps) {
  const headingId = useId();
  const baseId = useId();
  const [selectedIndex, setSelectedIndex] = useState(0);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  if (prompts.length === 0) {
    return null;
  }

  const safeIndex = Math.min(selectedIndex, prompts.length - 1);

  const handleTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (!shouldHandlePromptTabKey(event)) {
      return;
    }

    const nextIndex = getPromptTabIndex(index, event.key, prompts.length);
    if (nextIndex === null) {
      return;
    }

    event.preventDefault();
    setSelectedIndex(nextIndex);
    tabRefs.current[nextIndex]?.focus();
  };

  return (
    <section aria-labelledby={headingId} className="border-t border-line pt-7">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-muted">
            Prompt workspace
          </p>
          <h3 id={headingId} className="mt-1 text-base font-semibold text-ink">
            Three ways to use this look
          </h3>
        </div>
        <p className="text-xs text-muted">Each prompt preserves the analyzed treatment.</p>
      </div>

      <div
        role="tablist"
        aria-label="Prompt variants"
        aria-orientation="horizontal"
        className="mt-5 grid grid-cols-3 border-b border-line"
      >
        {prompts.map((prompt, index) => {
          const isSelected = index === safeIndex;
          const tabId = `${baseId}-tab-${prompt.key}`;
          const panelId = `${baseId}-panel-${prompt.key}`;

          return (
            <button
              key={prompt.key}
              ref={(element) => {
                tabRefs.current[index] = element;
              }}
              type="button"
              role="tab"
              id={tabId}
              aria-selected={isSelected}
              aria-controls={panelId}
              tabIndex={isSelected ? 0 : -1}
              onClick={() => {
                setSelectedIndex(index);
              }}
              onKeyDown={(event) => {
                handleTabKeyDown(event, index);
              }}
              className={`-mb-px min-w-0 rounded-t border-b-2 px-1 py-2 text-center text-xs leading-tight transition-colors motion-reduce:transition-none sm:px-3 sm:text-sm ${
                isSelected
                  ? 'border-accent text-accent'
                  : 'border-transparent text-muted hover:text-ink'
              }`}
            >
              {prompt.label}
            </button>
          );
        })}
      </div>

      {prompts.map((prompt, index) => {
        const isSelected = index === safeIndex;
        const tabId = `${baseId}-tab-${prompt.key}`;
        const panelId = `${baseId}-panel-${prompt.key}`;

        return (
          <div
            key={prompt.key}
            role="tabpanel"
            id={panelId}
            aria-labelledby={tabId}
            hidden={!isSelected}
            className="mt-4"
          >
            <div className="flex items-start justify-between gap-3">
              <p className="min-w-0 whitespace-pre-wrap break-words text-sm leading-relaxed text-muted">
                {prompt.text}
              </p>
              <CopyButton
                text={prompt.text}
                label={getPromptCopyLabel(prompt)}
                active={isSelected}
              />
            </div>
          </div>
        );
      })}
    </section>
  );
}
