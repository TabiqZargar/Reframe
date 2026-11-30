import type { AnalysisResult, PromptKey } from './api';

export type AnalysisStatus = 'idle' | 'analyzing' | 'success' | 'error';

export interface AnalysisState {
  status: AnalysisStatus;
  result: AnalysisResult | null;
  error: string | null;
  copiedPrompt: PromptKey | null;
  copyError: PromptKey | null;
}

export const initialAnalysisState: AnalysisState = {
  status: 'idle',
  result: null,
  error: null,
  copiedPrompt: null,
  copyError: null,
};

export type AnalysisAction =
  | { type: 'start' }
  | { type: 'success'; result: AnalysisResult }
  | { type: 'error'; message: string }
  | { type: 'clear' }
  | { type: 'copy-success'; key: PromptKey }
  | { type: 'copy-error'; key: PromptKey };

export function canStartAnalysis(state: AnalysisState, hasReference: boolean): boolean {
  return hasReference && state.status !== 'analyzing';
}

export function analysisReducer(state: AnalysisState, action: AnalysisAction): AnalysisState {
  switch (action.type) {
    case 'start':
      if (state.status === 'analyzing') {
        return state;
      }
      return {
        status: 'analyzing',
        result: null,
        error: null,
        copiedPrompt: null,
        copyError: null,
      };
    case 'success':
      return {
        status: 'success',
        result: action.result,
        error: null,
        copiedPrompt: null,
        copyError: null,
      };
    case 'error':
      return {
        status: 'error',
        result: null,
        error: action.message,
        copiedPrompt: null,
        copyError: null,
      };
    case 'clear':
      return { ...initialAnalysisState };
    case 'copy-success':
      return { ...state, copiedPrompt: action.key, copyError: null };
    case 'copy-error':
      return { ...state, copiedPrompt: null, copyError: action.key };
  }
}
