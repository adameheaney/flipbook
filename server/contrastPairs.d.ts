export type SpecimenPair = { fg: string; bg: string; where: string; tint?: string; over?: string; seeThrough?: boolean; whenBoth?: boolean; optional?: 'fg' | 'bg'; unless?: string[]; needs?: string[] };
export const BADGE_TINT: number;
export const NEED: number;
export const SPECIMEN_PAIRS: SpecimenPair[];
