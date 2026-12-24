import { undoSaid } from '../shell/undoing.ts';
import type { ToastAsk } from './toasts';

export const readSaid = (e: unknown) => (e instanceof TypeError ? 'Flipbook didn’t answer. Try again in a moment.' : undoSaid(e));

export const failed = (e: unknown, again: () => unknown): ToastAsk => ({ text: undoSaid(e), bad: true, ...(e instanceof TypeError && { action: { label: 'Try again', run: again } }) });
