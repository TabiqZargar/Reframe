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
    <section aria-labelledby={headingId} className="border-t border-line pt-10 sm:pt-12">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm font-medium text-accent">Prompts</p>
          <h3
            id={headingId}
            className="mt-2 max-w-3xl text-balance font-display text-3xl font-semibold tracking-[-0.035em] text-accent sm:text-4xl lg:text-5xl"
          >
            Take this aesthetic further.
          </h3>
        </div>
        <p className="max-w-sm text-sm leading-6 text-muted sm:text-right">
          Pick the prompt that matches what you want to do, then copy it.
        </p>
      </div>

      <div
        role="tablist"
        aria-label="Prompt variants"
        aria-orientation="horizontal"
        className="mt-6 grid grid-cols-3 gap-1 rounded-full border border-line bg-surface-raised p-1.5"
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
              className={`min-w-0 rounded-full px-2.5 py-2.5 text-center text-xs font-medium leading-tight transition-colors motion-reduce:transition-none sm:px-4 sm:text-sm ${
                isSelected
                  ? 'bg-accent text-accent-ink'
                  : 'text-muted hover:bg-white/5 hover:text-ink'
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
            <div className="rounded-[1.75rem] border border-line bg-surface-sunken p-5 sm:p-8">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-accent">{prompt.label}</p>
                  <p className="mt-1 text-sm leading-6 text-muted">{prompt.description}</p>
                </div>
                <CopyButton
                  text={prompt.text}
                  label={getPromptCopyLabel(prompt)}
                  active={isSelected}
                />
              </div>
              <div className="mt-5 max-h-[26rem] overflow-y-auto rounded-[1.25rem] border border-line bg-canvas/60 p-4 sm:p-5">
                <p className="whitespace-pre-wrap break-words font-mono text-[13px] leading-7 text-ink/90 sm:text-sm">
                  {prompt.text}
                </p>
              </div>
            </div>
          </div>
        );
      })}
    </section>
  );
}
