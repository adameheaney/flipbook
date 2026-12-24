export function withDark<T extends Record<string, unknown>>(leaf: T, dark: string): T {
  const { $extensions, ...rest } = leaf as Record<string, unknown>;
  const { mode, ...others } = $extensions && typeof $extensions === 'object' ? ($extensions as Record<string, unknown>) : ({} as Record<string, unknown>);
  const { dark: _was, ...modes } = mode && typeof mode === 'object' ? (mode as Record<string, unknown>) : ({} as Record<string, unknown>);
  const value = dark.trim();
  const nextMode = value ? { ...modes, dark: value } : modes;
  const next = Object.keys(nextMode).length ? { ...others, mode: nextMode } : others;
  return (Object.keys(next).length ? { ...rest, $extensions: next } : rest) as T;
}
