export type Role = { path: string; type: string; use: string; group: string };
export type RoleGroup = { id: string; title: string; icon: string; about: string; roles: Omit<Role, 'group'>[] };
export const ROLE_GROUPS: RoleGroup[];
export const ROLES: Role[];
export function roleOf(path: string): Role | undefined;
export function rolesIn<T extends { path: string }>(tokens: T[]): Map<string, T>;
export function missingRoles(paths: Iterable<string>): { id: string; title: string; paths: string[] }[];
export function countMissing(paths: Iterable<string>): number;
export function rolesGuide(paths?: string[], options?: { repository?: boolean }): string;
