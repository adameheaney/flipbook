export const NEWS = '/news';
export const MOST_TEXT = 90;
export const MOST_LABEL = 24;

const short = (text, most) => typeof text === 'string' && text.trim() === text && text.length > 0 && text.length <= most && !/\p{C}/u.test(text);

export function isWebLink(url) {
  try {
    const { protocol, username, password } = new URL(url);
    return protocol === 'https:' && !username && !password;
  } catch {
    return false;
  }
}

export function newsIn(data, now = Date.now()) {
  const news = data?.news;
  if (!news || !short(news.id, 64) || !short(news.text, MOST_TEXT)) return null;
  if (!(Date.parse(news.until) > now)) return null;
  const { id, text, link } = news;
  if (!link) return { id, text, link: null };
  return short(link.label, MOST_LABEL) && isWebLink(link.url) ? { id, text, link: { label: link.label, url: link.url } } : null;
}
