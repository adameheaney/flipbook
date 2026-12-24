import type { Kind } from './types';

export type AgentOpen = { kind: Kind; name: string; round?: string; variant?: string } | { screen: string; round?: string };
export type AgentPick = { runId: string; variant: string; note: string; knobs?: Record<string, number | string> };
