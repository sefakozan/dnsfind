import { Resolver } from 'node:dns/promises';
import { followEntryPoint } from './redirect.js';

const KABLONET_SERVERS = ['62.248.80.161', '62.248.80.162'];
const SITES = {
  dizipal: {
    range: [1590, 1630],
    entryPoints: [
      'https://t.ly/dizipalgiris',
      'https://dizipal1606.com/',
      'https://dizipal1603.com/',
    ],
  },
  mikispor: {
    range: [1, 40],
    entryPoints: ['https://zupi.cc/mikispor/'],
  },
};
const NO_RECORD = new Set(['ENODATA', 'ENOTFOUND']);
const WORKERS = 8;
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
  const { resolver, source, fallbackReason } = await selectResolver(dns, servers);
  const results = new Array(candidates.length);
  let next = 0;

  await Promise.all(Array.from({ length: Math.min(WORKERS, candidates.length) }, async () => {
    while (next < candidates.length) {
      const index = next++;
      results[index] = await checkCandidate(resolver, candidates[index]);
    }
  }));

  return { source, servers: resolver.getServers(), fallbackReason, results };
}

export async function findCurrentSites({ site = 'all', dns = 'auto', servers = [] } = {}) {
  const sites = selectSites(site);
  const { resolver, source, fallbackReason } = await selectResolver(dns, servers);
  const results = await Promise.all(sites.map((name) => findCurrentSite(resolver, name)));

  return { source, servers: resolver.getServers(), fallbackReason, results };
}

function selectSites(site) {
  const names = Object.keys(SITES);
  if (site === 'all') return names;
  if (Object.hasOwn(SITES, site)) return [site];
  throw new Error('Site adı ' + names.join(', ') + ' veya all olmalı.');
}

async function findCurrentSite(resolver, site) {
  const hostname = new RegExp('^(?:www[.])?' + site + '[0-9]{0,12}[.][a-z][a-z0-9-]{1,62}$');
  let failure = { site, status: 'not-found' };

  for (const entryPoint of SITES[site].entryPoints) {
    const target = await followEntryPoint(entryPoint, hostname);
    if (!target) continue;

    const candidate = await checkCandidate(resolver, { site, domain: target.domain });
    const result = { ...candidate, entryPoint, httpStatus: target.httpStatus };
    if (result.status === 'resolved') return { ...result, url: target.url };
    if (failure.status === 'not-found') failure = result;
  }
  return failure;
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
    return { resolver, source: 'kablonet' };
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

async function checkCandidate(resolver, candidate) {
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
