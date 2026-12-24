import type { Standard } from './types';

export const parseItems = (text: string) => [...new Set(text.split(',').map((x) => x.trim()).filter(Boolean).map((x) => x.charAt(0).toUpperCase() + x.slice(1)))];

const shortDate = (at?: string) => {
  if (!at) return '';
  const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(at);
  const d = day ? new Date(Number(day[1]), Number(day[2]) - 1, Number(day[3])) : new Date(at);
  if (Number.isNaN(d.getTime())) return '';
  const year = d.getFullYear() !== new Date().getFullYear();
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', ...(year ? { year: 'numeric' } : {}) });
};

export function originLine(source: Standard['source']) {
  if (!source) return '';
  const date = shortDate(source.at);
  const said = source.said?.trim();
  const when = date ? `, ${date}` : '';
  if (source.by === 'agent') return `Added by the agent${when}${said ? `, from your words: “${said}”` : ''}`;
  return `From you${when}${said ? `: “${said}”` : ''}`;
}
