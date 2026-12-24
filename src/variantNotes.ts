const HIDDEN_LINE = /^\s*(?:[-*]\s+)?(?:Check|Missing):/;

export function visibleNotes(notes: string | undefined): string {
  return (notes || '')
    .split('\n')
    .filter((line) => !HIDDEN_LINE.test(line))
    .join('\n')
    .trim();
}

export function splitNotes(notes: string | undefined, letter: string) {
  const shown = visibleNotes(notes);
  const m = /^([A-Z][\w -]{1,22}):\s+(\S[\s\S]*)$/.exec(shown);
  if (!m) return { title: `Variant ${letter}`, body: shown };
  return { title: m[1], body: m[2].replace(/^./, (c) => c.toUpperCase()) };
}
