import { Resolver } from 'node:dns/promises';
import { setTimeout as delay } from 'node:timers/promises';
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
  const connection = await selectResolver(dns, servers);
  const results = await Promise.all(sites.map(async (name) => {
    const result = await findCurrentSite(connection, name, keepSearching);
    onResult?.(result);
    return result;
  }));

  return { source: connection.source, servers: connection.resolver.getServers(), fallbackReason: connection.fallbackReason, results };
}

function selectSites(site) {
  const names = Object.keys(SITES);
  if (site === 'all') return names;
  if (Object.hasOwn(SITES, site)) return [site];
  throw new Error('Site adı ' + names.join(', ') + ' veya all olmalı.');
}

async function findCurrentSite(connection, site, keepSearching) {
  const { entryPoints, lastKnown, title } = SITES[site];
  const hostname = new RegExp('^(?:www[.])?' + site + '([0-9]{0,12})[.][a-z][a-z0-9-]{1,62}$');
  const start = await lastKnownNumber(site, lastKnown);

  for (let from = start; ; from += FALLBACK_COUNT) {
    const redirect = await checkEntryPoints(connection, site, entryPoints, hostname, title);
    if (redirect.url) {
      if (redirect.status === 'resolved') {
        await rememberNumber(site, start, Number(hostname.exec(redirect.domain)[1]));
      }
      return redirect;
    }

    const to = from + FALLBACK_COUNT - 1;
    const best = await scanForCurrentSite(connection, site, hostname, title, from, to);
    if (best) {
      await rememberNumber(site, start, best.number);
      return { ...best.result, scannedRange: [start, to] };
    }
    if (!keepSearching) return { ...redirect, scannedRange: [start, to] };

    await delay(2000);
  }
}

async function checkEntryPoints(connection, site, entryPoints, hostname, title) {
  let fallback = { site, status: 'not-found' };

  for (const entryPoint of entryPoints) {
    const target = await openSite(entryPoint, { hostname, title, requireRedirect: true });
    if (!target) continue;

    const candidate = await checkCandidate(connection, { site, domain: target.domain });
    const result = { ...candidate, entryPoint, httpStatus: target.httpStatus };
    if (result.status === 'resolved') {
      const status = target.browserCheck ? 'browser-check' : 'resolved';
      const match = { ...result, status, method: 'redirect', url: target.url };
      if (status === 'resolved') return match;
      if (fallback.status !== 'browser-check') fallback = match;
    } else if (fallback.status === 'not-found') {
      fallback = result;
    }
  }
  return fallback;
}

async function scanForCurrentSite(connection, site, hostname, title, from, to) {
  let best;
  let newest = from - 1;
  for (let number = from; number <= to; number++) {
    const domain = site + number + '.com';
    const candidate = await checkCandidate(connection, { site, domain });
    if (candidate.status !== 'resolved') continue;

    const entryPoint = 'https://' + domain + '/';
    const target = await openSite(entryPoint, { hostname, title });
    if (!target) continue;

    const targetNumber = Number(hostname.exec(target.domain)[1]) || number;
    if (targetNumber <= newest) continue;

    const verified = target.domain === domain
      ? candidate
      : await checkCandidate(connection, { site, domain: target.domain });
    if (verified.status !== 'resolved') continue;

    newest = targetNumber;
    best = { ...verified, entryPoint, url: target.url, httpStatus: target.httpStatus, method: 'number-scan' };
  }
  if (best) return { result: best, number: newest };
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
  try {
    await resolver.resolve4('example.com');
    return { resolver, source: 'kablonet', alternate: mode === 'auto' ? createResolver() : undefined };
  } catch (error) {
    if (mode === 'kablonet') {
      throw new Error('Kablonet DNS kontrolü başarısız (' + error.code + ').', { cause: error });
    }
    return { resolver: createResolver(), source: 'system', fallbackReason: error.code };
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

async function checkCandidate({ resolver, alternate }, candidate) {
  const result = await queryCandidate(resolver, candidate);
  if (!alternate || result.status !== 'error') return result;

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
