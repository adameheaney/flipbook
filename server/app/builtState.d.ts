import type { Artifact } from '../../src/types';

export function builtState(item: Pick<Artifact, 'kind' | 'hasCode' | 'spec'>, hasApp: boolean): 'live' | 'waiting' | null;
