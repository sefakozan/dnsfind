import assert from 'node:assert/strict';
import { Resolver } from 'node:dns/promises';
import https from 'node:https';
import { fakeGet } from '../fixtures/https.js';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { beforeEach, afterEach } from 'node:test';
import { findCurrentSites } from '../src/index.js';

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
    if (domain === 'example.com') throw Object.assign(new Error('Unavailable'), { code: 'ETIMEOUT' });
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

test('checks the registered domain and its successor in both categories', async (t) => {
  const entries = [['dizipal1607.com', 'Dizipal'], ...sports];
  const domains = entries.map(([domain]) => domain);
  const lookup = mockDns(t, new Set(domains));
  mockRequests(t, new Map(entries.map(([domain, name]) => ['https://' + domain + '/', page(name)])));

  const film = await findCurrentSites({ site: 'film' });
  const spor = await findCurrentSites({ site: 'spor' });
  const results = [...film.results, ...spor.results];
  assert.deepEqual(results.map((r) => r.url), domains.map((d) => 'https://' + d + '/'));
  assert.ok(results.every((r) => r.method === 'number-scan' && r.httpStatus === 200));
  const expected = domains.flatMap((d) => [d, d.replace(/\d+/, (n) => Number(n) + 1)]);
  assert.deepEqual(lookup.mock.calls.map((c) => c.arguments[0]).filter((host) => host !== 'example.com').sort(), expected.sort());
});

test('requires a DNS address for a sports redirect target', async (t) => {
  const mikispor = 'https://mikispor17.com/';
  const requested = mockRequests(t, new Map([
    [MIKISPOR_ENTRY, redirect(mikispor)],
    [mikispor, page('Miki TV | Canlı Maç')],
  ]));
  mockDns(t, new Set());

  const { results } = await findCurrentSites({ site: 'spor' });

  assert.deepEqual(requested, [MIKISPOR_ENTRY]);
  assert.deepEqual(results[0].scannedRange, [17, 56]);
  assert.equal(results.length, 4);
  assert.equal(results[0].status, 'no-address');
  assert.equal(results[0].url, undefined);
});

test('does not follow an unrelated redirect', async (t) => {
  const requested = mockRequests(t, new Map([
    [MIKISPOR_ENTRY, redirect('https://mikispor16.com.example.org/')],
  ]));
  mockDns(t, new Set());
  const { results } = await findCurrentSites({ site: 'spor' });

  assert.deepEqual(requested, [MIKISPOR_ENTRY]);
  assert.deepEqual(results.slice(0, 1), [{ site: 'mikispor', status: 'not-found', scannedRange: [17, 56] }]);
});

test('tries another entry point when the short link is unavailable', async (t) => {
  const old = 'https://dizipal1606.com/';
  const current = 'https://dizipal1647.com/';
  mockRequests(t, new Map([
    [DIZIPAL_ENTRY, new Response(null, { status: 503 })],
    [old, redirect(current)],
    [current, page('Dizipal | Güncel Giriş')],
  ]));
  mockDns(t, new Set(['dizipal1647.com']));

  const { results } = await findCurrentSites({ site: 'film' });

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

  const { results } = await findCurrentSites({ site: 'film' });

  assert.deepEqual(results[0].scannedRange, [1607, 1616]);
  assert.equal(results[0].url, newest);
  assert.equal(results[0].method, 'number-scan');
  assert.deepEqual(lookup.mock.calls.slice(1, 5).map(({ arguments: [domain] }) => domain), [
    'dizipal1607.com', 'dizipal1608.com', 'dizipal1609.com', 'dizipal1610.com',
  ]);
  assert.deepEqual(requested.slice(-5), [blocked, older, newest, parked, softBlock]);

  const next = await findCurrentSites({ site: 'film' });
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

  const { results } = await findCurrentSites({ site: 'film' });

  assert.equal(results[0].status, 'browser-check');
  assert.equal(results[0].url, blocked);
  assert.equal(results[0].httpStatus, 403);
});

test('keeps scanning past 20 candidates and reports results through the callback', async (t) => {
  const blocked = 'https://dizipal1607.com/';
  const dizipal = 'https://dizipal1627.com/';
  mockRequests(t, new Map([
    [blocked, page('Just a moment...', { status: 403, headers: { 'cf-mitigated': 'challenge' } })],
    [dizipal, page('Dizipal | Güncel Giriş')],
  ]));
  mockDns(t, new Set(['dizipal1607.com', 'dizipal1627.com']));
  const found = [];

  const { results } = await findCurrentSites({
    site: 'film',
    onResult: ({ site, url }) => { if (url) found.push(site); },
  });

  assert.deepEqual(found, ['dizipal']);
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

  const { results: [match] } = await findCurrentSites({ site: 'film' });
  assert.equal(match.status, 'browser-check');
  assert.equal(match.url, 'https://dizipal1608.com/');
  assert.equal(lookup.mock.callCount(), 3);
  assert.deepEqual(requests, ['dizipal1607.com', 'dizipal1608.com', 'dizipal1608.com']);
});

test('does not save a DNS record with a generic 403 or a parked page', async (t) => {
  mockDns(t, new Set(['dizipal1607.com', 'dizipal1608.com']));
  mockRequests(t, new Map([
    ['https://dizipal1607.com/', page('Domain for sale')],
    ['https://dizipal1608.com/', page('Dizipal', { status: 403 })],
  ]));
  const options = { site: 'film' };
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
    site: 'film',
  });
  assert.equal(miss.status, 'timeout');
  assert.equal(lookup.mock.callCount(), 3);
  assert.equal(miss.url, undefined);
});

test('ignores parked titles and refuses redirects to another suffix', async (t) => {
  mockDns(t, new Set(['birazcikspor44.xyz', 'birazcikspor45.xyz']));
  const requests = mockRequests(t, new Map([
    ['https://birazcikspor44.xyz/', page('birazcikspor44.xyz')],
    ['https://birazcikspor45.xyz/', redirect('https://birazcikspor25.com/')],
  ]));
  const { results } = await findCurrentSites({ site: 'spor' });
  assert.equal(results.find((result) => result.site === 'birazcikspor').status, 'not-found');
  assert.equal(requests.filter((url) => url.includes('birazcikspor')).length, 2);
});

test('follows successive working numbers within the sports category', async (t) => {
  const active = ['bosssports1089.com', 'bosssports1090.com', 'bosssports1091.com'];
  const lookup = mockDns(t, new Set(active));
  mockRequests(t, new Map(active.map((d) => ['https://' + d + '/', page('Boss Sports')])));
  const { results } = await findCurrentSites({ site: 'spor' });
  assert.equal(results.find((result) => result.site === 'bosssports').domain, active.at(-1));
  const hosts = lookup.mock.calls.map((c) => c.arguments[0]).filter((host) => host.startsWith('bosssports'));
  assert.deepEqual(hosts, [...active, 'bosssports1092.com']);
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
  const { results: [match] } = await findCurrentSites({ site: 'spor' });
  assert.equal(match.source, 'google-doh');
  assert.deepEqual(match.ipv4, ['192.0.2.70']);
  assert.deepEqual(requests, [
    ['https://mikispor17.com/', '192.0.2.20', undefined],
    ['https://mikispor17.com/', '192.0.2.70', undefined],
  ]);
  assert.deepEqual(dnsQueries, [domain]);
});

test('a redirect and a direct candidate share the target DNS and HTTPS requests', async (t) => {
  const hosts = ['dizipal1607.com', 'dizipal1608.com'];
  const [old, current] = hosts.map((domain) => 'https://' + domain + '/');
  const v4 = mockDns(t, new Set(hosts));
  const requests = mockRequests(t, new Map([[old, redirect(current)], [current, page('Dizipal')]]));
  const { results: [result] } = await findCurrentSites({ site: 'film' });
  assert.equal(result.url, current);
  for (const lookup of [v4, Resolver.prototype.resolve6]) {
    assert.deepEqual(lookup.mock.calls.map((c) => c.arguments[0]).filter((host) => host !== 'example.com'), hosts);
  }
  assert.deepEqual(requests.sort(), [old, current]);
});

test('the resolver supplies the IPv6 address used by HTTPS, including on redirects', async (t) => {
  t.mock.method(Resolver.prototype, 'resolve4', async () => []);
  t.mock.method(Resolver.prototype, 'resolve6', async function (domain) {
    if (domain === 'birazcikspor44.xyz') return ['2001:db8::44'];
    if (domain === 'birazcikspor47.xyz') return ['2001:db8::47'];
    return [];
  });
  const calls = [];
  t.mock.method(https, 'get', fakeGet((url, options) => {
    options.lookup(url.hostname, {}, (_, ip, family) => calls.push([url.hostname, ip, family]));
    return calls.length === 1 ? redirect('https://birazcikspor47.xyz/') : page('Birazcık Spor')();
  }));
  const { results } = await findCurrentSites({ site: 'spor' });
  assert.equal(results.find((result) => result.site === 'birazcikspor').domain, 'birazcikspor47.xyz');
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
  const { results: [miss] } = await findCurrentSites({ site: 'spor' });
  assert.equal(miss.status, 'not-found');
  assert.deepEqual(requests.filter((url) => url.includes('bosssports')), addresses.map((host) => 'https://' + host + '/'));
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
  const { results: [result] } = await findCurrentSites({ site: 'spor' });
  assert.equal(result.domain, 'mikispor17.com');
});

test('an unavailable public DNS service gets one retry and cannot produce a false match', async (t) => {
  mockDns(t, new Set(['birazcikspor44.xyz']));
  t.mock.method(https, 'get', fakeGet(() => {
    throw Object.assign(new Error('TLS'), { code: 'DEPTH_ZERO_SELF_SIGNED_CERT' });
  }));
  let queries = 0;
  t.mock.method(globalThis, 'fetch', async (url) => {
    if (new URL(url).searchParams.get('name') !== 'birazcikspor44.xyz') return Response.json({});
    if (++queries === 1) throw new TypeError('network unreachable');
    return new Response('invalid json');
  });
  const { results } = await findCurrentSites({ site: 'spor' });
  assert.equal(results.find((result) => result.site === 'birazcikspor').status, 'not-found');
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
  mockRequests(t, new Map([['https://dizipal1607.com/', page('Dizipal')]]));
  const report = await findCurrentSites({ site: 'film' });
  assert.equal(report.source, 'system');
  assert.equal(report.fallbackReason, 'ETIMEOUT');
  assert.equal(report.results[0].status, 'resolved');
});

test('a domain outside the catalog keeps its suffix and skips unrelated or parked pages', async (t) => {
  mockDns(t, new Set(['media007.example.co.uk', 'media008.example.co.uk', 'media010.example.co.uk']));
  const old = 'https://media007.example.co.uk/';
  const current = 'https://media010.example.co.uk/';
  const requests = mockRequests(t, new Map([
    [old, redirect('https://media009.other.example/')],
    ['https://media008.example.co.uk/', page('Media | Domain for sale')],
    [current, page('Media | Canlı Yayın')],
  ]));
  const { results: [result] } = await findCurrentSites({ site: 'MEDIA007.EXAMPLE.CO.UK.' });
  assert.equal(result.url, current);
  assert.deepEqual(requests, [old, 'https://media008.example.co.uk/', current]);
});

test('an unnumbered hostname may follow a redirect within its own address family', async (t) => {
  mockDns(t, new Set(['media.example', 'media2.example']));
  mockRequests(t, new Map([
    ['https://media.example/', redirect('https://media2.example/')],
    ['https://media2.example/', page('Media')],
  ]));
  const { results: [result] } = await findCurrentSites({ site: 'media.example' });
  assert.equal(result.url, 'https://media2.example/');
});

test('a numbered domain with www checks later numbers on that same hostname pattern', async (t) => {
  mockDns(t, new Set(['www.media8.example']));
  mockRequests(t, new Map([['https://www.media8.example/', page('Media')]]));
  const { results: [result] } = await findCurrentSites({ site: 'www.media7.example' });
  assert.equal(result.url, 'https://www.media8.example/');
});

test('a trusted film redirect can report an access-denied target without caching it', async (t) => {
  mockDns(t, new Set(['dizipal1607.com', 'dizipal1609.com']));
  const target = 'https://dizipal1609.com/';
  mockRequests(t, new Map([
    ['https://dizipal1607.com/', redirect(target)],
    [target, page('Access denied', { status: 403 })],
  ]));

  const { results: [result] } = await findCurrentSites({ site: 'film' });
  assert.equal(result.url, target);
  assert.equal(result.status, 'access-denied');
  assert.equal(result.httpStatus, 403);

  const { results: [next] } = await findCurrentSites({ site: 'film' });
  assert.equal(next.scannedRange[0], 1607);
});

test('a verified film address outranks a restricted redirect target', async (t) => {
  mockDns(t, new Set(['dizipal1607.com', 'dizipal1609.com', 'dizipal1610.com']));
  mockRequests(t, new Map([
    ['https://dizipal1607.com/', redirect('https://dizipal1610.com/')],
    ['https://dizipal1609.com/', page('Dizipal')],
    ['https://dizipal1610.com/', page('Access denied', { status: 403 })],
  ]));

  const { results: [result] } = await findCurrentSites({ site: 'film' });
  assert.equal(result.status, 'resolved');
  assert.equal(result.domain, 'dizipal1609.com');
});

test('a generic film redirect from an unlisted candidate cannot verify an access-denied target', async (t) => {
  mockDns(t, new Set(['dizipal1608.com', 'dizipal1609.com']));
  mockRequests(t, new Map([
    ['https://dizipal1608.com/', redirect('https://dizipal1609.com/')],
    ['https://dizipal1609.com/', page('Access denied', { status: 403 })],
  ]));

  const { results: [result] } = await findCurrentSites({ site: 'film' });
  assert.equal(result.status, 'not-found');
  assert.equal(result.url, undefined);
});
