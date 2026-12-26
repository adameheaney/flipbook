export function fontLines(css: string): string {
  const imports = css.match(/@import\s+url\("\/api\/fonts\/[^"]*"\);/g) ?? [];
  const faces = css.match(/@font-face\s*\{[^}]*\}/g) ?? [];
  return [...imports, ...faces].join('\n');
}
