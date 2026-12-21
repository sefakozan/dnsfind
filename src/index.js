import { Resolver } from 'node:dns/promises';
import { lastKnownNumber, rememberNumber } from './cache.js';
import { openSite } from './redirect.js';

const KABLONET_SERVERS = ['62.248.80.161', '62.248.80.162'];
const SITES = {
  dizipal: {
    range: [1590, 1630],
    lastKnown: 1607,
    title: /dizi[\s-]*pal/i,
    entryPoints: [
      'https://t.ly/dizipalgiris',
      'https://dizipal1606.com/',
      'https://dizipal1603.com/',
    ],
  },
  mikispor: {
    range: [1, 40],
    lastKnown: 16,
    title: /miki[\s-]*(?:spor|tv)/i,
    entryPoints: ['https://zupi.cc/mikispor/'],
  },
};
const NO_RECORD = new Set(['ENODATA', 'ENOTFOUND']);
const WORKERS = 8;
const FALLBACK_COUNT = 20;
const SEARCH_TIMEOUT_MS = 10_000;
const PROBE_TIMEOUT_MS = 500;
const HOSTNAME = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/i;

export async function findSites({
  site = 'all',
  range,
  domains = [],
  dns = 'auto',
  servers = [],
} = {}) {
  const sites = selectSites(site);
  if (site === 'all' && (range !== undefined || domains.length)) {
    throw new Error('Özel aralık veya alan adı için dizipal ya da mikispor seçin.');
  }

  const candidates = sites.flatMap((name) =>
    buildCandidates(name, range ?? SITES[name].range, domains),
  );
  const connection = await selectResolver(dns, servers);
  const results = new Array(candidates.length);
  let next = 0;

  await Promise.all(Array.from({ length: Math.min(WORKERS, candidates.length) }, async () => {
    while (next < candidates.length) {
      const index = next++;
      results[index] = await checkCandidate(connection, candidates[index]);
    }
  }));

  return { source: connection.source, servers: connection.resolver.getServers(), fallbackReason: connection.fallbackReason, results };
}

export async function findCurrentSites({
  site = 'all',
  dns = 'auto',
  servers = [],
  keepSearching = false,
  onResult,
} = {}) {
  const sites = selectSites(site);
  const signal = AbortSignal.timeout(SEARCH_TIMEOUT_MS);
  const connection = { ...await selectResolver(dns, servers), signal };
  const cancel = () => {
    connection.resolver.cancel();
    connection.alternate?.cancel();
  };
  signal.addEventListener('abort', cancel, { once: true });
  try {
    const results = await Promise.all(sites.map(async (name) => {
      const result = await findCurrentSite(connection, name, keepSearching);
      onResult?.(result);
      return result;
    }));

    return { source: connection.source, servers: connection.resolver.getServers(), fallbackReason: connection.fallbackReason, results };
  } finally {
    signal.removeEventListener('abort', cancel);
  }
}

function selectSites(site) {
  const names = Object.keys(SITES);
  if (site === 'all') return names;
  if (Object.hasOwn(SITES, site)) return [site];
  throw new Error('Site adı ' + names.join(', ') + ' veya all olmalı.');
}

async function findCurrentSite(connection, site, keepSearching) {
  const { signal } = connection;
  const { entryPoints, lastKnown, title } = SITES[site];
  const hostname = new RegExp('^(?:www[.])?' + site + '([0-9]{0,12})[.][a-z][a-z0-9-]{1,62}$');
  const start = await lastKnownNumber(site, lastKnown);
  const limit = start + (keepSearching ? 2 : 1) * FALLBACK_COUNT - 1;
  let end = start - 1;
  let best;
  let failure = { site, status: 'not-found' };

  // Check the saved address and its successor together, before trying old links.
  // Only widen the search if neither works or the bundled seed is still unverified.
  while (end < limit && !signal.aborted) {
    const from = end + 1;
    end = from === start ? start + 1 : Math.min(from + WORKERS - 1, limit);
    const checks = [];
    for (let number = from; number <= end; number++) {
      const domain = site + number + '.com';
      checks.push(checkSite('https://' + domain + '/', domain));
    }
    for (const match of await Promise.all(checks)) {
      if (!match) continue;
      if (!best || (match.status === 'resolved' && best.status !== 'resolved')
        || (match.status === best.status && match.number > best.number)) {
        best = match;
      }
    }
    if (best && (best.status === 'resolved' || best.number > lastKnown)) {
      return finish(best);
    }
  }

  for (const entryPoint of entryPoints) {
    if (signal.aborted) break;
    const match = await checkSite(entryPoint);
    if (match?.status === 'resolved') return finish(match);
    if (match && (!best || match.number > best.number)) best = match;
  }

  if (best) return finish(best);
  return { ...failure, scannedRange: [start, end], ...(signal.aborted && { status: 'timeout' }) };

  async function finish({ number, ...result }) {
    await rememberNumber(site, start, number);
    return { ...result, scannedRange: [start, end] };
  }

  async function checkSite(entryPoint, domain) {
    let candidate;
    if (domain) {
      candidate = await checkCandidate(connection, { site, domain });
      if (candidate.status !== 'resolved' || signal.aborted) return;
    }

    const target = await openSite(entryPoint, {
      hostname, title, requireRedirect: !domain, signal,
      retry: Boolean(domain) && end === start + 1,
    });
    if (!target || signal.aborted) return;
    const number = Number(hostname.exec(target.domain)[1]);
    if (number && number < start) return;

    if (target.domain !== domain) {
      candidate = await checkCandidate(connection, { site, domain: target.domain });
      if (candidate.status !== 'resolved') {
        if (!domain) failure = { ...candidate, entryPoint, httpStatus: target.httpStatus };
        return;
      }
    }
    return {
      ...candidate, number, entryPoint, url: target.url, httpStatus: target.httpStatus,
      status: target.browserCheck ? 'browser-check' : 'resolved',
      method: domain ? 'number-scan' : 'redirect',
    };
  }
}

function buildCandidates(site, range, extraDomains) {
  const [from, to] = range;
  if (!Number.isSafeInteger(from) || !Number.isSafeInteger(to)
    || from < 1 || to < from || to - from >= 200) {
    throw new Error('Aralık artan pozitif tam sayılardan oluşmalı ve en fazla 200 numara içermeli.');
  }

  const domains = new Set();
  for (const domain of extraDomains) {
    const name = domain.trim().toLowerCase().replace(/\.$/, '');
    if (!HOSTNAME.test(name)) throw new Error('Geçersiz alan adı: ' + domain);
    domains.add(name);
  }
  for (let number = to; number >= from; number--) {
    domains.add(site + number + '.com');
  }
  domains.add(site + '.com');

  return [...domains].map((domain) => ({ site, domain }));
}

function createResolver(servers = []) {
  const resolver = new Resolver({ timeout: 1200, tries: 1 });
  if (servers.length) resolver.setServers(servers);
  return resolver;
}

async function selectResolver(mode, servers) {
  if (!['auto', 'kablonet', 'system'].includes(mode)) {
    throw new Error('DNS seçimi auto, kablonet veya system olmalı.');
  }
  if (servers.length) {
    if (mode !== 'auto') throw new Error('Özel DNS ile DNS modu aynı anda seçilemez.');
    return { resolver: createResolver(servers), source: 'custom' };
  }
  if (mode === 'system') return { resolver: createResolver(), source: 'system' };

  const resolver = createResolver(KABLONET_SERVERS);
  // Resolver timeouts apply per DNS server. Limit the whole auto-detection probe.
  const timer = mode === 'auto' ? setTimeout(() => resolver.cancel(), PROBE_TIMEOUT_MS) : undefined;
  try {
    await resolver.resolve4('example.com');
    return { resolver, source: 'kablonet', alternate: mode === 'auto' ? createResolver() : undefined };
  } catch (error) {
    if (mode === 'kablonet') {
      throw new Error('Kablonet DNS kontrolü başarısız (' + error.code + ').', { cause: error });
    }
    const fallbackReason = error.code === 'ECANCELLED' ? 'ETIMEOUT' : error.code;
    return { resolver: createResolver(), source: 'system', fallbackReason };
  } finally {
    clearTimeout(timer);
  }
}

async function queryAddress(lookup) {
  try {
    return { addresses: await lookup() };
  } catch (error) {
    return {
      addresses: [],
      error: NO_RECORD.has(error.code) ? undefined : error.code ?? 'UNKNOWN',
    };
  }
}

async function checkCandidate({ resolver, alternate, signal }, candidate) {
  const result = await queryCandidate(resolver, candidate);
  if (!alternate || signal?.aborted || result.status !== 'error') return result;

  const retried = await queryCandidate(alternate, candidate);
  if (retried.status === 'error') return result;

  return {
    ...retried,
    source: 'system',
    fallbackReason: result.errors.A ?? result.errors.AAAA,
  };
}

async function queryCandidate(resolver, candidate) {
  const { domain } = candidate;
  const [ipv4, ipv6] = await Promise.all([
    queryAddress(() => resolver.resolve4(domain)),
    queryAddress(() => resolver.resolve6(domain)),
  ]);
  const errors = {};
  if (ipv4.error) errors.A = ipv4.error;
  if (ipv6.error) errors.AAAA = ipv6.error;
  const hasError = Boolean(ipv4.error || ipv6.error);
  const hasAddress = ipv4.addresses.length > 0 || ipv6.addresses.length > 0;
  const status = hasAddress ? 'resolved' : hasError ? 'error' : 'no-address';

  return {
    ...candidate,
    status,
    ipv4: ipv4.addresses,
    ipv6: ipv6.addresses,
    ...(hasError && { errors }),
  };
}
