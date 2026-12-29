export function flowPath(to: string, from?: string): string | null;
export function pageAt<P extends { path: string }>(pages: P[], path: string): P | undefined;
