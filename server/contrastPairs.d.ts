export type SpecimenPair = { fg: string; bg: string; where: string; tint?: string; over?: string; seeThrough?: boolean; whenBoth?: boolean; optional?: 'fg' | 'bg'; unless?: string[]; needs?: string[] };
export const BADGE_TINT: number;
export const NEED: number;
export const SPECIMEN_PAIRS: SpecimenPair[];
export type MeasuredPair = { fg: string; bg: string; under: string; ink: number[]; ground: number[] };
export function measuredPairs(colorOf: (path: string) => number[] | null | undefined, dark: boolean): MeasuredPair[];
export function unreadPairs(colorOf: (path: string) => number[] | null | undefined): { fg: string; bg: string }[];
export function worstOf<T extends { fg: string; bg: string; ratio: number; mode?: string }>(pairs: T[]): T[];
export function failingPairs(pairs: MeasuredPair[], ratioOf: (a: number[], b: number[]) => number): (MeasuredPair & { ratio: number })[];
