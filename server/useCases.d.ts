import type { ExampleDef } from '../src/types';

export type ExampleKind = 'use' | 'edge';
export const EXAMPLE_KINDS: ExampleKind[];
export const CONTRACT_FIELDS: string[];
export const EDGE_WORDS: RegExp;
export function exampleKind(example: Partial<ExampleDef> | null | undefined): ExampleKind;
export function cleanExample(example: Partial<ExampleDef>): Partial<ExampleDef>;
export function cleanCells(cells: unknown, spec: { examples?: unknown; states?: unknown } | null | undefined): string[];
