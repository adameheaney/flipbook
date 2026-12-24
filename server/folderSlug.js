const MAX_SLUG = 60;
const RESERVED_NAME = /^(con|prn|aux|nul|com\d|lpt\d)$/;

export function folderSlug(name) {
  const slug = String(name)
    .replace(/\p{Variation_Selector}/gu, '')
    .normalize('NFKD')
    .replace(/(\p{Script=Latin})\p{M}+/gu, '$1')
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, '-');
  const short = [...slug.replace(/^-+/, '')].slice(0, MAX_SLUG).join('').replace(/-+$/, '');
  if (!/[\p{L}\p{N}]/u.test(short)) return 'new-product';
  return RESERVED_NAME.test(short) ? `${short}-product` : short;
}
