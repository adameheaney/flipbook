export type Unread = { file: string; what: string; error: string };

const lineOf = (error: string) => /line (\d+)/.exec(error)?.[1];
const placeIn = ({ file, error }: Unread) => (lineOf(error) ? `${file}, line ${lineOf(error)}` : file);
const cap = (text: string) => text.replace(/^./, (c) => c.toUpperCase());

export function unreadSays(files: Unread[]): { title: string; line: string } {
  const [first] = files;
  if (files.length === 1) return { title: `${cap(first.what)} can’t be read.`, line: `There is a mistake in ${placeIn(first)}. Flipbook leaves the file as it is until that’s fixed.` };
  const more = files.length - 3;
  return { title: `${files.length} files can’t be read.`, line: `Each has a mistake in it: ${files.slice(0, 3).map(placeIn).join('; ')}${more > 0 ? `; and ${more} more` : ''}. Flipbook leaves them as they are until that’s fixed.` };
}

export const fixAsk = (files: Unread[]) =>
  `Use Flipbook: ${files.length === 1 ? 'a file' : `${files.length} files`} in my workspace can’t be read. Fix only the mistake in ${files.length === 1 ? 'it' : 'each'}, without changing anything else:\n${files.map((f) => `- ${f.file}: ${f.error}`).join('\n')}`;
