const FORM = 'https://github.com/adameheaney/flipbook/issues/new';

export type About = { version: string; computer: string };

export function reportLink(about: About | null, desktop: boolean): string {
  const filled: Record<string, string> = about ? { version: `${about.version}, ${desktop ? 'desktop app' : 'in a browser'}`, computer: about.computer } : {};
  return `${FORM}?${new URLSearchParams({ template: 'bug.yml', ...filled })}`;
}
