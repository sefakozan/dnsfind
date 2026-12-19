const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
const MAX_REDIRECTS = 8;

export async function followEntryPoint(entryPoint, hostname) {
  const entry = new URL(entryPoint);
  let url = entry;
  const seen = new Set();

  try {
    while (seen.size <= MAX_REDIRECTS && !seen.has(url.href)) {
      seen.add(url.href);
      const response = await fetch(url, {
        method: 'HEAD',
        redirect: 'manual',
        signal: AbortSignal.timeout(2500),
      });

      if (!REDIRECT_STATUSES.has(response.status)) {
        const isChallenge = response.status === 403
          && response.headers.get('cf-mitigated') === 'challenge';
        if (url.hostname === entry.hostname || !hostname.test(url.hostname)) return;
        if (response.ok || isChallenge) {
          return { domain: url.hostname, url: url.origin + '/', httpStatus: response.status };
        }
        return;
      }

      const location = response.headers.get('location');
      if (!location) return;
      const next = new URL(location, url);
      if (next.protocol !== 'https:' || next.port || next.username || next.password) return;
      if (next.hostname !== url.hostname && !hostname.test(next.hostname)) return;
      next.hash = '';
      url = next;
    }
  } catch {
    // A failed request leaves the next configured entry point available.
  }
}
