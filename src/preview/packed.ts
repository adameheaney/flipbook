import type { LoadedStyle } from './designLoader';

export type PackedEntry = { url: string; framed: boolean; styles: LoadedStyle[] };
export type PackedShell = { name: string; props: Record<string, unknown> } | null;
export type PackedDesigns = {
  tokens: string;
  sources: Record<string, { spec: unknown; shell: PackedShell }>;
  entries: Record<string, PackedEntry>;
  modules: Record<string, string>;
};

let packed: PackedDesigns | null = null;
export const openPacked = (designs: PackedDesigns) => void (packed = designs);
export const packedNow = () => packed;

type Exports = Record<string, unknown>;

export function packedModules(modules: Record<string, string>, shared: Exports) {
  const made = new Map<string, { exports: Exports }>();
  const load = (name: string): Exports => {
    if (name in shared) return shared[name] as Exports;
    const had = made.get(name);
    if (had) return had.exports;
    if (!Object.hasOwn(modules, name)) throw new Error(`"${name}" is not in this file.`);
    const module = { exports: {} as Exports };
    made.set(name, module);
    new Function('require', 'module', 'exports', `${modules[name]}\n//# sourceURL=${name}`)(load, module, module.exports);
    return module.exports;
  };
  return load;
}
