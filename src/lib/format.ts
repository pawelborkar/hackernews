export const escapeHTML = (text: string) =>
  text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
export const reducedMotion = () =>
  matchMedia('(prefers-reduced-motion: reduce)').matches;
export function safeURL(url?: string) {
  if (!url) return '';
  try {
    const parsed = new URL(url, location.origin);
    return /^https?:$/.test(parsed.protocol) ? parsed.href : '';
  } catch {
    return '';
  }
}
export function domain(url?: string) {
  try {
    return new URL(url || '').hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}
export function timeAgo(timestamp?: number | null) {
  if (!timestamp) return 'recently';
  const diff = Math.max(0, Math.floor(Date.now() / 1000) - timestamp);
  if (diff < 60) return 'just now';
  for (const [seconds, unit] of [
    [31536000, 'year'],
    [2592000, 'month'],
    [86400, 'day'],
    [3600, 'hour'],
    [60, 'minute'],
  ] as const) {
    if (diff >= seconds) {
      const value = Math.floor(diff / seconds);
      return `${value} ${unit}${value === 1 ? '' : 's'} ago`;
    }
  }
  return 'just now';
}
export function plainText(html = '') {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  return doc.body.textContent || '';
}
