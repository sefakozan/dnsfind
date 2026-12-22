import https from 'node:https';
import { publicRecord } from './dns.js';

const TRANSIENT = new Set(['ECONNRESET', 'ETIMEDOUT', 'EAI_AGAIN']);
const BLOCKED = /just a moment|access denied|request blocked|domain (?:is )?for sale|captcha/i;
const bare = (name) => name.toLowerCase().replace(/^www\./, '');

// Keep the hostname for TLS, but connect only to the addresses we just resolved.
function get(url, { ipv4, ipv6 }, signal) {
  const addresses = [
    ...ipv4.map((address) => ({ address, family: 4 })),
    ...ipv6.map((address) => ({ address, family: 6 })),
  ];
  const lookup = (_, options, done) => options.all
    ? done(null, addresses)
    : done(null, addresses[0].address, addresses[0].family);
  return new Promise((resolve, reject) => {
    https.get(url, { lookup, signal, agent: false }, resolve).on('error', reject);
  });
}

async function readTitle(body) {
  const decoder = new TextDecoder();
  let html = '';
  let remaining = 32 * 1024;
  for await (const chunk of body) {
    html += decoder.decode(chunk.subarray(0, remaining), { stream: true });
    const match = /<title\b[^>]*>([^<]+)<\/title\s*>/i.exec(html);
    if (match) return match[1].replace(/&nbsp;|&#160;/gi, ' ').trim();
    remaining -= chunk.length;
    if (remaining <= 0) break;
  }
  return '';
}

async function inspect(response, url, record, hostname, title) {
  const { domain } = record;
  const { statusCode: httpStatus, headers } = response;
  if ([301, 302, 303, 307, 308].includes(httpStatus) && headers.location) {
    if (!URL.canParse(headers.location, url)) return;
    const next = new URL(headers.location, url);
    if (next.protocol !== 'https:' || next.port || next.username || next.password) return;
    if (next.hostname !== domain && !hostname.test(next.hostname)) return;
    next.hash = '';
    return { next };
  }
  if (!hostname.test(domain)) return;
  const result = { ...record, url: url.href, httpStatus };
  if (headers['cf-mitigated'] === 'challenge') return { ...result, status: 'browser-check' };
  if (httpStatus === 403) return { ...result, status: 'access-denied' };
  if (httpStatus < 200 || httpStatus >= 300 || !/^text\/html\b/i.test(headers['content-type'])) return;
  const name = await readTitle(response);
  if (bare(name) !== bare(domain) && !BLOCKED.test(name) && title.test(name.replace(/[İı]/g, 'i'))) return result;
}

export function createProbe({ site, hostname, title, category, seed, domainAt, links }, { lookup, signal }) {
  const fallback = category === 'spor';
  const trustedEntries = category === 'film'
    ? new Set([`https://${domainAt(seed)}/`, ...links])
    : new Set();
  const pages = new Map();
  const records = new Map();

  async function request(url, retry, usePublic = false) {
    const domain = url.hostname;
    if (!records.has(domain)) records.set(domain, lookup(site, domain));
    let record = await records.get(domain);
    if (signal.aborted || record.status === 'no-address') return record;

    const timeout = AbortSignal.timeout(fallback && (retry || usePublic) ? 3600 : 2500);
    const deadline = AbortSignal.any([signal, timeout]);
    if (usePublic || (fallback && retry && record.status === 'error')) {
      record = await publicRecord(site, domain, deadline);
      if (!record && retry && !signal.aborted) return request(url, false, true);
      if (record) records.set(domain, record);
    }
    if (record?.status !== 'resolved' || deadline.aborted) return;

    let response;
    try {
      response = await get(url, record, deadline);
      return await inspect(response, url, record, hostname, title);
    } catch (error) {
      if (signal.aborted) return;
      if (!error.code && !timeout.aborted) throw error;
      const transient = timeout.aborted || TRANSIENT.has(error.code);
      if (fallback && record.source !== 'google-doh' && (!timeout.aborted || retry)) {
        return request(url, retry && !transient, true);
      }
      if (retry && transient) return request(url, false);
    } finally {
      response?.destroy();
    }
  }

  // Share one parsed response, never a consumable stream or a redirect chain.
  return async function probe(entryPoint, retry) {
    const entry = new URL(entryPoint);
    let url = entry;
    const seen = new Set();
    while (!signal.aborted && seen.size <= 8 && !seen.has(url.href)) {
      seen.add(url.href);
      if (!pages.has(url.href)) pages.set(url.href, request(url, retry));
      const page = await pages.get(url.href);
      if (page?.next) {
        url = page.next;
        continue;
      }
      // A generic 403 is only useful when a known entry links to a different host.
      if (page?.status === 'access-denied' &&
          !(trustedEntries.has(entry.href) && url.hostname !== entry.hostname)) return;
      return page;
    }
  };
}
