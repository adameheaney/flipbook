const SHORT_FORM = /Minified React error #(\d+)(?:; visit (\S+))?/;

const PLAIN: Record<string, (given: string) => string> = {
  130: (given) => `A component it draws is missing (got ${given || 'nothing'}): a wrong import or icon name, or a prop value that component does not know`,
  31: (given) => `An object is used as text (${given || 'object'}): show one of its fields instead`,
  185: () => 'It sets its own state again on every update, without end',
  301: () => 'It sets its own state again on every render, without end',
  300: () => 'It runs fewer hooks than before: never return early or branch above a hook',
  310: () => 'It runs more hooks than before: never return early or branch above a hook',
  321: () => 'A hook is called outside a component',
};

function firstArgument(address = '') {
  try {
    return new URL(address).searchParams.get('args[]') ?? '';
  } catch {
    return '';
  }
}

export function plainReactError(message: string): string {
  const [, number, address] = SHORT_FORM.exec(message) ?? [];
  if (!number) return message;
  return PLAIN[number]?.(firstArgument(address)) ?? `React error #${number}, explained at https://react.dev/errors/${number}`;
}
