import { isIPv4 } from 'node:net';
import { Resolver } from 'node:dns/promises';

function createResolver(servers = []) {
  const resolver = new Resolver({ timeout: 1200, tries: 1 });
  if (servers.length) resolver.setServers(servers);
  return resolver;
}

async function connect(mode, servers) {
  if (!['auto', 'kablonet', 'system'].includes(mode)) {
    throw new Error('DNS seçimi auto, kablonet veya system olmalı.');
  }
  if (servers.length && mode !== 'auto') throw new Error('Özel DNS ile DNS modu aynı anda seçilemez.');
  if (servers.length || mode === 'system') {
    return { resolver: createResolver(servers), source: servers.length ? 'custom' : 'system' };
  }

  const resolver = createResolver(['62.248.80.161', '62.248.80.162']);
  const probe = mode === 'auto' && setTimeout(() => resolver.cancel(), 500);
  try {
    await resolver.resolve4('example.com');
    return { resolver, source: 'kablonet', alternate: mode === 'auto' && createResolver() };
  } catch (error) {
    if (mode === 'kablonet') throw new Error(`Kablonet DNS kontrolü başarısız (${error.code}).`, { cause: error });
    const fallbackReason = error.code === 'ECANCELLED' ? 'ETIMEOUT' : error.code;
    return { resolver: createResolver(), source: 'system', fallbackReason };
  } finally {
    clearTimeout(probe);
  }
}

async function query(resolver, site, domain) {
  const errors = {};
  const failed = (type) => ({ code = 'UNKNOWN' }) => {
    if (code !== 'ENODATA' && code !== 'ENOTFOUND') errors[type] = code;
    return [];
  };
  const [ipv4, ipv6] = await Promise.all([
    resolver.resolve4(domain).catch(failed('A')),
    resolver.resolve6(domain).catch(failed('AAAA')),
  ]);
  const hasError = errors.A || errors.AAAA;
  const status = ipv4.length || ipv6.length ? 'resolved' : hasError ? 'error' : 'no-address';
  return { site, domain, ipv4, ipv6, status, ...(hasError && { errors }) };
}

export async function withDns({ dns = 'auto', servers = [] }, run, signal) {
  const { resolver, alternate, source, fallbackReason } = await connect(dns, servers);
  const cancel = () => {
    resolver.cancel();
    if (alternate) alternate.cancel();
  };
  async function lookup(site, domain) {
    const result = await query(resolver, site, domain);
    if (!alternate || signal?.aborted || result.status !== 'error') return result;
    const retry = await query(alternate, site, domain);
    if (retry.status === 'error') return result;
    return { ...retry, source: 'system', fallbackReason: result.errors.A ?? result.errors.AAAA };
  }

  signal?.addEventListener('abort', cancel, { once: true });
  try {
    return { source, servers: resolver.getServers(), fallbackReason, results: await run(lookup) };
  } finally {
    signal?.removeEventListener('abort', cancel);
  }
}

export async function publicRecord(site, domain, signal) {
  const url = `https://dns.google/resolve?name=${domain}&type=A`;
  const response = await fetch(url, { signal }).catch(() => null);
  if (!response?.ok) {
    await response?.body?.cancel();
    return;
  }
  const result = await response.json().catch(() => null);
  if (!Array.isArray(result?.Answer)) return;
  const ipv4 = result.Answer.filter((r) => r?.type === 1 && isIPv4(r.data)).map((r) => r.data);
  if (ipv4.length) return { site, domain, source: 'google-doh', status: 'resolved', ipv4, ipv6: [] };
}
