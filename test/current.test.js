import assert from 'node:assert/strict';
import { Resolver } from 'node:dns/promises';
import https from 'node:https';
import { fakeGet } from '../fixtures/https.js';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { beforeEach, afterEach } from 'node:test';
import { findCurrentSites, findSites } from '../src/index.js';

const DIZIPAL_ENTRY = 'https://t.ly/dizipalgiris';
const MIKISPOR_ENTRY = 'https://zupi.cc/mikispor/';

let cacheHome;
let previousCacheHome;

beforeEach(async () => {
  previousCacheHome = process.env.XDG_CACHE_HOME;
  cacheHome = await mkdtemp(join(tmpdir(), 'dnsfind-test-'));
  process.env.XDG_CACHE_HOME = cacheHome;
});

afterEach(async () => {
  if (previousCacheHome === undefined) delete process.env.XDG_CACHE_HOME;
  else process.env.XDG_CACHE_HOME = previousCacheHome;
  await rm(cacheHome, { recursive: true, force: true });
});

function page(title, options = {}) {
  return () => new Response('<html><head><title>' + title + '</title></head></html>', {
    ...options,
    headers: { 'content-type': 'text/html; charset=utf-8', ...options.headers },
  });
}

function redirect(location) {
  return new Response(null, { status: 302, headers: { location } });
}

function mockRequests(t, responses) {
  const requested = [];
  t.mock.method(https, 'get', fakeGet(async (url) => {
    requested.push(url.href);
    const response = responses.get(url.href);
    if (typeof response === 'function') return response();
    return response ?? new Response(null, { status: 404 });
  }));
  return requested;
}

function mockDns(t, addresses) {
  const lookup = t.mock.method(Resolver.prototype, 'resolve4', async (domain) => {
    if (['t.ly', 'zupi.cc', 'dizipal1606.com', 'dizipal1603.com'].includes(domain) || addresses.has(domain)) return ['192.0.2.20'];
    throw Object.assign(new Error('No address'), { code: 'ENOTFOUND' });
  });
  t.mock.method(Resolver.prototype, 'resolve6', async () => {
    throw Object.assign(new Error('No address'), { code: 'ENODATA' });
  });
  return lookup;
}

const sports = [
  ['mikispor17.com', 'Miki TV'],
  ['otobettv99.com', 'OtoBet TV'],
  ['birazcikspor44.xyz', 'Birazcık Spor'],
  ['bosssports1089.com', 'Boss Sports'],
];

test('checks the registered FQDN and its successor for every site', async (t) => {
  const entries = [['dizipal1607.com', 'Dizipal'], ...sports];
  const domains = entries.map(([domain]) => domain);
  const lookup = mockDns(t, new Set(domains));
  mockRequests(t, new Map(entries.map(([domain, name]) => ['https://' + domain + '/', page(name)])));

  const { results } = await findCurrentSites({ dns: 'system' });
  assert.deepEqual(results.map((r) => r.url), domains.map((d) => 'https://' + d + '/'));
  assert.ok(results.every((r) => r.method === 'number-scan' && r.httpStatus === 200));
  const expected = domains.flatMap((d) => [d, d.replace(/\d+/, (n) => Number(n) + 1)]);
  assert.deepEqual(lookup.mock.calls.map((c) => c.arguments[0]).sort(), expected.sort());
});

test('checks only the selected service and requires a DNS address', async (t) => {
  const mikispor = 'https://mikispor17.com/';
  const requested = mockRequests(t, new Map([
    [MIKISPOR_ENTRY, redirect(mikispor)],
    [mikispor, page('Miki TV | Canlı Maç')],
  ]));
  mockDns(t, new Set());

  const { results } = await findCurrentSites({ site: 'mikispor', dns: 'system' });

  assert.deepEqual(requested, [MIKISPOR_ENTRY]);
  assert.deepEqual(results[0].scannedRange, [17, 36]);
  assert.equal(results.length, 1);
  assert.equal(results[0].status, 'no-address');
  assert.equal(results[0].url, undefined);
});

test('does not follow an unrelated redirect', async (t) => {
  const requested = mockRequests(t, new Map([
    [MIKISPOR_ENTRY, redirect('https://mikispor16.com.example.org/')],
  ]));
  mockDns(t, new Set());
  const { results } = await findCurrentSites({ site: 'mikispor', dns: 'system' });

  assert.deepEqual(requested, [MIKISPOR_ENTRY]);
  assert.deepEqual(results, [{ site: 'mikispor', status: 'not-found', scannedRange: [17, 36] }]);
});

test('tries another entry point when the short link is unavailable', async (t) => {
  const old = 'https://dizipal1606.com/';
  const current = 'https://dizipal1641.com/';
  mockRequests(t, new Map([
    [DIZIPAL_ENTRY, new Response(null, { status: 503 })],
    [old, redirect(current)],
    [current, page('Dizipal | Güncel Giriş')],
  ]));
  mockDns(t, new Set(['dizipal1641.com']));

  const { results } = await findCurrentSites({ site: 'dizipal', dns: 'system' });

  assert.equal(results[0].url, current);
  assert.equal(results[0].entryPoint, old);
});

test('increments from the last known address and saves the newest site that opens', async (t) => {
  const blocked = 'https://dizipal1607.com/';
  const older = 'https://dizipal1609.com/';
  const newest = 'https://dizipal1611.com/';
  const parked = 'https://dizipal1612.com/';
  const softBlock = 'https://dizipal1613.com/';
  const requested = mockRequests(t, new Map([
    [DIZIPAL_ENTRY, new Response(null, { status: 503 })],
    [blocked, page('Just a moment...', { status: 403, headers: { 'cf-mitigated': 'challenge' } })],
    [older, page('Dizipal | Güncel Giriş')],
    [newest, page('Dizipal | Güncel Giriş')],
    [parked, page('Domain for Sale')],
    [softBlock, page('Dizipal | Access denied')],
  ]));
  const lookup = mockDns(t, new Set([
    'dizipal1607.com', 'dizipal1609.com', 'dizipal1611.com', 'dizipal1612.com', 'dizipal1613.com',
  ]));

  const { results } = await findCurrentSites({ site: 'dizipal', dns: 'system' });

  assert.deepEqual(results[0].scannedRange, [1607, 1616]);
  assert.equal(results[0].url, newest);
  assert.equal(results[0].method, 'number-scan');
  assert.deepEqual(lookup.mock.calls.slice(0, 4).map(({ arguments: [domain] }) => domain), [
    'dizipal1607.com', 'dizipal1608.com', 'dizipal1609.com', 'dizipal1610.com',
  ]);
  assert.deepEqual(requested.slice(-5), [blocked, older, newest, parked, softBlock]);

  const next = await findCurrentSites({ site: 'dizipal', dns: 'system' });
  assert.deepEqual(next.results[0].scannedRange, [1611, 1612]);
  assert.equal(next.results[0].url, newest);
});

test('returns the trusted redirect target as a browser-check result', async (t) => {
  const blocked = 'https://dizipal1607.com/';
  mockRequests(t, new Map([
    [DIZIPAL_ENTRY, redirect(blocked)],
    [blocked, page('Just a moment...', { status: 403, headers: { 'cf-mitigated': 'challenge' } })],
  ]));
  mockDns(t, new Set(['dizipal1607.com']));

  const { results } = await findCurrentSites({ site: 'dizipal', dns: 'system' });

  assert.equal(results[0].status, 'browser-check');
  assert.equal(results[0].url, blocked);
  assert.equal(results[0].httpStatus, 403);
});

test('keeps scanning past the initial range and reports each site as it is found', async (t) => {
  const blocked = 'https://dizipal1607.com/';
  const dizipal = 'https://dizipal1627.com/';
  const mikispor = 'https://mikispor17.com/';
  mockRequests(t, new Map([
    [blocked, page('Just a moment...', { status: 403, headers: { 'cf-mitigated': 'challenge' } })],
    [dizipal, page('Dizipal | Güncel Giriş')],
    [MIKISPOR_ENTRY, redirect(mikispor)],
    [mikispor, page('Miki TV | Canlı Maç')],
  ]));
  mockDns(t, new Set(['dizipal1607.com', 'dizipal1627.com', 'mikispor17.com']));
  const found = [];

  const { results } = await findCurrentSites({
    dns: 'system',
    keepSearching: true,
    onResult: ({ site, url }) => { if (url) found.push(site); },
  });

  assert.equal(found[0], 'mikispor');
  assert.deepEqual(found.sort(), ['dizipal', 'mikispor']);
  assert.equal(results[0].url, dizipal);
  assert.deepEqual(results[0].scannedRange, [1607, 1632]);
});

test('skips a bad certificate, retries a reset once and accepts only an explicit browser challenge', async (t) => {
  const lookup = mockDns(t, new Set(['dizipal1607.com', 'dizipal1608.com']));
  const requests = [];
  t.mock.method(https, 'get', fakeGet(async (url) => {
    requests.push(url.hostname);
    if (url.hostname === 'dizipal1607.com') {
      throw Object.assign(new Error('TLS'), { code: 'DEPTH_ZERO_SELF_SIGNED_CERT' });
    }
    if (requests.filter((host) => host === 'dizipal1608.com').length === 1) {
      throw Object.assign(new Error('reset'), { code: 'ECONNRESET' });
    }
    return new Response(null, { status: 403, headers: { 'cf-mitigated': 'challenge' } });
  }));

  const { results: [match] } = await findCurrentSites({ site: 'dizipal', dns: 'system' });
  assert.equal(match.status, 'browser-check');
  assert.equal(match.url, 'https://dizipal1608.com/');
  assert.equal(lookup.mock.callCount(), 2);
  assert.deepEqual(requests, ['dizipal1607.com', 'dizipal1608.com', 'dizipal1608.com']);
});

test('does not save a DNS record with a generic 403 or a parked page', async (t) => {
  mockDns(t, new Set(['dizipal1607.com', 'dizipal1608.com']));
  mockRequests(t, new Map([
    ['https://dizipal1607.com/', page('Domain for sale')],
    ['https://dizipal1608.com/', page('Dizipal', { status: 403 })],
  ]));
  const options = { site: 'dizipal', dns: 'system' };
  const { results: [miss] } = await findCurrentSites(options);
  assert.equal(miss.url, undefined);
  const { results: [next] } = await findCurrentSites(options);
  assert.equal(next.scannedRange[0], 1607);
});

test('a shared deadline stops pending HTTPS checks and prevents further DNS batches', async (t) => {
  const lookup = mockDns(t, new Set(['dizipal1607.com', 'dizipal1608.com']));
  const deadline = new AbortController();
  const timeout = AbortSignal.timeout;
  t.mock.method(AbortSignal, 'timeout', (ms) => ms === 10000 ? deadline.signal : timeout(ms));
  t.mock.method(https, 'get', fakeGet(async (url, { signal }) => {
    queueMicrotask(() => deadline.abort());
    return new Promise((resolve, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason), { once: true });
    });
  }));
  const { results: [miss] } = await findCurrentSites({
    site: 'dizipal', dns: 'system', keepSearching: true,
  });
  assert.equal(miss.status, 'timeout');
  assert.equal(lookup.mock.callCount(), 2);
  assert.equal(miss.url, undefined);
});

test('an explicit FQDN starts at its own number without changing the category cache', async (t) => {
  mockDns(t, new Set(['birazcikspor45.xyz', 'birazcikspor55.xyz']));
  mockRequests(t, new Map([
    ['https://birazcikspor45.xyz/', page('Birazcık Spor')],
    ['https://birazcikspor55.xyz/', page('Birazcık Spor')],
  ]));
  const run = async (site) => (await findCurrentSites({ site, dns: 'system' })).results[0];
  assert.equal((await run('birazcikspor')).domain, 'birazcikspor45.xyz');
  const explicit = await run('BIRAZCIKSPOR54.XYZ.');
  assert.deepEqual(explicit.scannedRange, [54, 56]);
  assert.equal(explicit.domain, 'birazcikspor55.xyz');
  assert.deepEqual((await run('birazcikspor.xyz')).scannedRange, [45, 46]);
});

test('preserves suffixes, removes duplicates and limits custom scans to one site', async (t) => {
  mockDns(t, new Set());
  const { results } = await findSites({
    site: 'birazcikspor23.xyz', range: [23, 24], domains: ['BIRAZCIKSPOR24.XYZ.'], dns: 'system',
  });
  assert.deepEqual(results.map((r) => r.domain), ['birazcikspor24.xyz', 'birazcikspor23.xyz']);
  await assert.rejects(findSites({ site: 'spor', range: [1, 5] }), /tek bir site/);
  await assert.rejects(findSites({ site: 'otobettv', range: [1, 201] }), /200/);
});

test('ignores parked titles and refuses redirects to another suffix', async (t) => {
  mockDns(t, new Set(['birazcikspor23.xyz', 'birazcikspor24.xyz']));
  const requests = mockRequests(t, new Map([
    ['https://birazcikspor23.xyz/', page('birazcikspor23.xyz')],
    ['https://birazcikspor24.xyz/', redirect('https://birazcikspor25.com/')],
  ]));
  const { results: [miss] } = await findCurrentSites({ site: 'birazcikspor23.xyz', dns: 'system' });
  assert.equal(miss.status, 'not-found');
  assert.equal(requests.length, 2);
});

test('unregistered FQDNs are DNS-only, and malformed input never triggers a lookup', async (t) => {
  const lookup = mockDns(t, new Set(['media.example.org']));
  const requests = mockRequests(t, new Map());
  for (const site of ['https://example.org/', 'host.test:443', 'example..org', '127.0.0.1', '-x.com', 'a'.repeat(64) + '.net']) {
    await assert.rejects(findCurrentSites({ site, dns: 'system' }), /alan adı/);
  }
  const { results: [record] } = await findCurrentSites({ site: 'Media.Example.Org.', dns: 'system' });
  assert.equal(record.domain, 'media.example.org');
  assert.deepEqual(record.ipv4, ['192.0.2.20']);
  assert.equal(lookup.mock.callCount(), 1);
  assert.deepEqual(requests, []);
});

test('jumps from an obsolete FQDN to the current range and follows successive working numbers', async (t) => {
  const active = ['bosssports1089.com', 'bosssports1090.com', 'bosssports1091.com'];
  const lookup = mockDns(t, new Set(active));
  mockRequests(t, new Map(active.map((d) => ['https://' + d + '/', page('Boss Sports')])));
  const { results: [match] } = await findCurrentSites({ site: 'bosssports46.com', dns: 'system' });
  assert.equal(match.domain, active.at(-1));
  assert.deepEqual(lookup.mock.calls.map((c) => c.arguments[0]), [
    'bosssports46.com', 'bosssports47.com', ...active, 'bosssports1092.com',
  ]);
});

test('retries failed TLS with an independent DNS answer and preserves the HTTPS hostname', async (t) => {
  const domain = 'mikispor17.com';
  mockDns(t, new Set([domain]));
  const dnsQueries = [];
  t.mock.method(globalThis, 'fetch', async (url) => {
    dnsQueries.push(new URL(url).searchParams.get('name'));
    return Response.json({ Answer: [{ type: 1, data: '192.0.2.70' }] });
  });
  const requests = [];
  t.mock.method(https, 'get', fakeGet((url, options) => {
    let ip;
    options.lookup(url.hostname, { all: true }, (_, addresses) => { ip = addresses[0].address; });
    requests.push([url.href, ip, options.rejectUnauthorized]);
    if (ip !== '192.0.2.70') throw Object.assign(new Error('TLS'), { code: 'DEPTH_ZERO_SELF_SIGNED_CERT' });
    return page('Miki TV')();
  }));
  const { results: [match] } = await findCurrentSites({ site: 'mikispor' });
  assert.equal(match.source, 'google-doh');
  assert.deepEqual(match.ipv4, ['192.0.2.70']);
  assert.deepEqual(requests, [
    ['https://mikispor17.com/', '192.0.2.20', undefined],
    ['https://mikispor17.com/', '192.0.2.70', undefined],
  ]);
  for (const options of [{ dns: 'system' }, { servers: ['192.0.2.12'] }]) {
    const { results: [miss] } = await findCurrentSites({ site: 'mikispor', ...options });
    assert.equal(miss.url, undefined);
  }
  assert.deepEqual(dnsQueries, [domain]);
});

test('a redirect and a direct candidate share the target DNS and HTTPS requests', async (t) => {
  const hosts = ['dizipal1607.com', 'dizipal1608.com'];
  const [old, current] = hosts.map((domain) => 'https://' + domain + '/');
  const v4 = mockDns(t, new Set(hosts));
  const requests = mockRequests(t, new Map([[old, redirect(current)], [current, page('Dizipal')]]));
  const { results: [result] } = await findCurrentSites({ site: 'dizipal', dns: 'system' });
  assert.equal(result.url, current);
  for (const lookup of [v4, Resolver.prototype.resolve6]) {
    assert.deepEqual(lookup.mock.calls.map((c) => c.arguments[0]), hosts);
  }
  assert.deepEqual(requests.sort(), [old, current]);
});

test('a custom resolver supplies the IPv6 address used by HTTPS, including on redirects', async (t) => {
  t.mock.method(Resolver.prototype, 'resolve4', async () => []);
  t.mock.method(Resolver.prototype, 'resolve6', async function (domain) {
    assert.deepEqual(this.getServers(), ['192.0.2.5']);
    if (domain === 'birazcikspor44.xyz') return ['2001:db8::44'];
    if (domain === 'birazcikspor47.xyz') return ['2001:db8::47'];
    return [];
  });
  const calls = [];
  t.mock.method(https, 'get', fakeGet((url, options) => {
    options.lookup(url.hostname, {}, (_, ip, family) => calls.push([url.hostname, ip, family]));
    return calls.length === 1 ? redirect('https://birazcikspor47.xyz/') : page('Birazcık Spor')();
  }));
  const { results: [result] } = await findCurrentSites({ site: 'birazcikspor', servers: ['192.0.2.5'] });
  assert.equal(result.domain, 'birazcikspor47.xyz');
  assert.deepEqual(calls, [['birazcikspor44.xyz', '2001:db8::44', 6], ['birazcikspor47.xyz', '2001:db8::47', 6]]);
});

test('stops redirect loops and refuses downgrades and credentials', async (t) => {
  const root = 'https://bosssports1089.com/';
  const next = 'https://bosssports1090.com/';
  const addresses = ['bosssports1089.com', 'bosssports1090.com', 'bosssports1091.com', 'bosssports1092.com'];
  mockDns(t, new Set(addresses));
  const requests = mockRequests(t, new Map([
    [root, redirect(next)], [next, redirect(root)],
    ['https://bosssports1091.com/', redirect('http://bosssports1093.com/')],
    ['https://bosssports1092.com/', redirect('https://user:pass@bosssports1094.com/')],
  ]));
  const { results: [miss] } = await findCurrentSites({ site: 'bosssports', dns: 'system' });
  assert.equal(miss.status, 'not-found');
  assert.deepEqual(requests, addresses.map((host) => 'https://' + host + '/'));
});

test('reads titles split across chunks and stops at 32 KiB', async (t) => {
  mockDns(t, new Set(['mikispor17.com', 'mikispor18.com']));
  const html = (parts) => () => new Response(new ReadableStream({
    start(controller) {
      for (const text of parts) controller.enqueue(Buffer.from(text));
      controller.close();
    },
  }), { headers: { 'content-type': 'text/html' } });
  mockRequests(t, new Map([
    ['https://mikispor17.com/', html(['<ti', 'tle>Miki', ' TV</title>'])],
    ['https://mikispor18.com/', html([' '.repeat(32768), '<title>Miki TV</title>'])],
  ]));
  const { results: [result] } = await findCurrentSites({ site: 'mikispor', dns: 'system' });
  assert.equal(result.domain, 'mikispor17.com');
});

test('an unavailable public DNS service gets one retry and cannot produce a false match', async (t) => {
  mockDns(t, new Set(['birazcikspor44.xyz']));
  t.mock.method(https, 'get', fakeGet(() => {
    throw Object.assign(new Error('TLS'), { code: 'DEPTH_ZERO_SELF_SIGNED_CERT' });
  }));
  let queries = 0;
  t.mock.method(globalThis, 'fetch', async () => {
    if (++queries === 1) throw new TypeError('network unreachable');
    return new Response('invalid json');
  });
  const { results: [miss] } = await findCurrentSites({ site: 'birazcikspor' });
  assert.equal(miss.status, 'not-found');
  assert.equal(queries, 2);
});

test('a slow Kablonet probe is cancelled and falls back to system DNS', async (t) => {
  let rejectProbe;
  t.mock.method(Resolver.prototype, 'resolve4', async (domain) => {
    if (domain !== 'example.com') return ['192.0.2.10'];
    return new Promise((_, reject) => { rejectProbe = reject; });
  });
  t.mock.method(Resolver.prototype, 'resolve6', async () => []);
  t.mock.method(Resolver.prototype, 'cancel', () => {
    rejectProbe(Object.assign(new Error('cancelled'), { code: 'ECANCELLED' }));
  });
  const report = await findSites({ site: 'media.example.org' });
  assert.equal(report.source, 'system');
  assert.equal(report.fallbackReason, 'ETIMEOUT');
  assert.equal(report.results[0].status, 'resolved');
});
