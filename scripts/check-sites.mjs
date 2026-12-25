import { SITES } from '../server/directions/siteData.js';

const OLD_DAYS = 180;
const TIMEOUT = 15_000;
const GONE = new Set([404, 410]);
const PARKED = /domain (registration )?(has )?expired|this domain is (for sale|parked)|buy this domain/i;

const hostOf = (url) => new URL(url).hostname.replace(/^www\./, '');
const pagesIn = (site) => {
  const text = [site.link, site.look, site.terms, site.setup?.how ?? ''].join(' ');
  const links = [...text.matchAll(/https:\/\/[^\s<>()]+(<)?/g)].filter((m) => !m[1]).map((m) => m[0].replace(/[.,:;]+$/, ''));
  return [...new Set(links)].filter((url) => !hostOf(url).startsWith('api.'));
};

async function look(url, again = true) {
  try {
    const answer = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(TIMEOUT), headers: { 'user-agent': 'Mozilla/5.0 (compatible; link-check)' } });
    if (GONE.has(answer.status)) return { bad: `answers ${answer.status}` };
    if (!answer.ok) return { unsure: `answers ${answer.status}, which may only be a block on scripts` };
    if (hostOf(answer.url) !== hostOf(url)) return { unsure: `now goes to ${answer.url}` };
    return PARKED.test(await answer.text()) ? { bad: 'looks like an expired domain' } : {};
  } catch (e) {
    if (e.cause?.code === 'ENOTFOUND') return { bad: 'has no such address any more' };
    return again ? look(url, false) : { unsure: `did not answer twice (${e.cause?.code || e.name})` };
  }
}

const found = await Promise.all(SITES.map(async (site) => ({ site, pages: await Promise.all(pagesIn(site).map(async (url) => ({ url, ...(await look(url)) }))) })));
const pages = found.flatMap((f) => f.pages);
for (const { site, pages: seen } of found) {
  const days = Math.floor((Date.now() - Date.parse(site.checked)) / 86_400_000);
  if (days > OLD_DAYS) console.log(`old   ${site.name}: last checked ${days} days ago`);
  for (const p of seen) if (p.bad || p.unsure) console.log(`${p.bad ? 'dead' : 'look'}  ${site.name}: ${p.url} ${p.bad || p.unsure}`);
}
const dead = pages.filter((p) => p.bad).length;
console.log(`${SITES.length} sites, ${pages.length} pages, ${dead} dead.`);
process.exitCode = dead ? 1 : 0;
