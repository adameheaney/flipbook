export const inDesktop = (from: Pick<Location, 'protocol'> = window.location) => from.protocol === 'flipbook:';
export const openApart = (from?: Pick<Location, 'protocol'>) => (inDesktop(from) ? 'Open in its own window' : 'Open in new tab');

const hex = (n: string) => Math.round(Number(n)).toString(16).padStart(2, '0');
export function hexOf(color: string): string {
  const parts = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/.exec(color);
  return parts ? `#${parts.slice(1).map(hex).join('')}` : '';
}
