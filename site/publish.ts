import about from '../package.json' with { type: 'json' };
import { LICENSE, LINKS, OUT, PROMPT, REPO, SITE, SIZES, SPACE, type Installer, type System } from './release.ts';

export type Release = { out: boolean; prompt: string; links: Record<Installer, string>; sizes: Record<System, string>; space: string; repo: string; license: string; site: string; version: string };
export const RELEASE: Release = { out: OUT, prompt: PROMPT, links: LINKS, sizes: SIZES, space: SPACE, repo: REPO, license: LICENSE, site: SITE, version: about.version };

const blank = (text: string) => !text.trim() || /\[[^\]]*\](?!\()/.test(text);
const measured = (text: string) => /^\D*\d[\d.,]* ?[MG]B\b/.test(text);

export function unfinished({ prompt, links, sizes, space, site, version }: Release): string[] {
  const left = [];
  if (!/^https:\/\/.+\/$/.test(site)) left.push('SITE, which must start with https:// and end with /');
  if (blank(prompt)) left.push('PROMPT, the text people paste to their agent');
  for (const [system, link] of Object.entries(links)) {
    if (!/^https:\/\//.test(link)) left.push(`LINKS.${system}, the download link`);
    else if (!link.includes(version) && !link.includes('latest')) left.push(`LINKS.${system}, which must name version ${version} or the latest one`);
  }
  for (const [system, size] of Object.entries(sizes)) if (!measured(size)) left.push(`SIZES.${system}, the size of the download, such as 120 MB`);
  if (!measured(space)) left.push('SPACE, the room it needs once installed, such as 400 MB');
  return left;
}

export async function unreachable({ out, links, repo, license, version }: Release, ask: typeof fetch = fetch): Promise<string[]> {
  const tried = await Promise.all([repo, license, ...(out ? [`${repo}/releases/download/v${version}/Flipbook-Setup.exe`, ...Object.values(links)] : [])].map(async (url) => {
    try {
      const { ok, status } = await ask(url, { method: 'HEAD', signal: AbortSignal.timeout(20000) });
      return ok ? '' : `${url} answered ${status}`;
    } catch (e) {
      return `${url} could not be reached: ${(e as Error).message}`;
    }
  }));
  return tried.filter(Boolean);
}
