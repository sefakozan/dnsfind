const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
const MAX_REDIRECTS = 8;
const TRANSIENT_ERRORS = new Set(['ECONNRESET', 'ETIMEDOUT', 'EAI_AGAIN', 'UND_ERR_SOCKET']);
const MAX_HTML_BYTES = 32 * 1024;
const PAGE_TITLE = /<title\b[^>]*>([^<]+)<\/title\s*>/i;
const BLOCKED_TITLE = /just a moment|access denied|request blocked|domain (?:is )?for sale|captcha/i;

export async function openSite(entryPoint, options) {
  const { hostname, title, requireRedirect = false, signal, retry } = options;
  const entry = new URL(entryPoint);
  let url = entry;
  const seen = new Set();
  const timeout = AbortSignal.timeout(2500);
  const requestSignal = signal ? AbortSignal.any([signal, timeout]) : timeout;

  try {
    while (seen.size <= MAX_REDIRECTS && !seen.has(url.href)) {
      seen.add(url.href);
      const response = await fetch(url, {
        redirect: 'manual',
        signal: requestSignal,
      });

      if (!REDIRECT_STATUSES.has(response.status)) {
        const isSite = hostname.test(url.hostname);
        const isRedirectTarget = url.hostname !== entry.hostname;
        const isChallenge = response.headers.get('cf-mitigated') === 'challenge';
        const target = { domain: url.hostname, url: url.href, httpStatus: response.status };
        if (isChallenge && isSite && (!requireRedirect || isRedirectTarget)) {
          await response.body?.cancel();
          return { ...target, browserCheck: true };
        }

        const canCheckPage = response.ok
          && isSite
          && (!requireRedirect || isRedirectTarget)
          && !isChallenge
          && /^text\/html\b/i.test(response.headers.get('content-type') ?? '');
        if (!canCheckPage) {
          await response.body?.cancel();
          return;
        }

        const pageTitle = await readTitle(response.body);
        if (title.test(pageTitle) && !BLOCKED_TITLE.test(pageTitle)) {
          return target;
        }
        return;
      }

      await response.body?.cancel();
      const location = response.headers.get('location');
      if (!location) return;
      const next = new URL(location, url);
      if (next.protocol !== 'https:' || next.port || next.username || next.password) return;
      if (next.hostname !== url.hostname && !hostname.test(next.hostname)) return;
      next.hash = '';
      url = next;
    }
  } catch (error) {
    if (retry && !signal?.aborted && (timeout.aborted || TRANSIENT_ERRORS.has(error.cause?.code))) {
      return openSite(entryPoint, { ...options, retry: false });
    }
  }
}

async function readTitle(body) {
  if (!body) return '';
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let html = '';
  let remaining = MAX_HTML_BYTES;

  try {
    while (remaining > 0) {
      const { value, done } = await reader.read();
      if (done) break;

      const bytes = value.subarray(0, remaining);
      remaining -= bytes.length;
      html += decoder.decode(bytes, { stream: true });
      const match = PAGE_TITLE.exec(html);
      if (match) return match[1].replace(/&nbsp;|&#160;/gi, ' ');
    }
    return '';
  } finally {
    await reader.cancel();
  }
}
