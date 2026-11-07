import DOMPurify from 'dompurify';
import { escapeHTML } from './format';

DOMPurify.addHook('afterSanitizeAttributes', (node) => {
  if (node.nodeName === 'A') {
    node.setAttribute('target', '_blank');
    node.setAttribute('rel', 'noopener noreferrer');
    node.setAttribute('class', 'text-hn hover:underline break-all');
  }
});
const sanitized = new Map<string, string>();
export function sanitizeHTML(html = '') {
  const cached = sanitized.get(html);
  if (cached !== undefined) return cached;
  const result =
    !html.includes('<') && !html.includes('&')
      ? `<p>${escapeHTML(html)}</p>`
      : DOMPurify.sanitize(html, {
          ALLOWED_TAGS: [
            'p',
            'b',
            'i',
            'strong',
            'em',
            'a',
            'code',
            'pre',
            'blockquote',
            'br',
            'ul',
            'ol',
            'li',
            'span',
          ],
          ALLOWED_ATTR: ['href', 'title'],
          ALLOW_DATA_ATTR: false,
        });
  sanitized.set(html, result);
  if (sanitized.size > 500) sanitized.delete(sanitized.keys().next().value!);
  return result;
}
