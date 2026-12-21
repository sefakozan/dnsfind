import assert from 'node:assert/strict';
import { Resolver } from 'node:dns/promises';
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
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(options.redirect, 'manual');
    requested.push(url.href);
    const response = responses.get(url.href);
    if (typeof response === 'function') return response();
    return response ?? new Response(null, { status: 404 });
  });
  return requested;
}

function mockDns(t, addresses) {
  const lookup = t.mock.method(Resolver.prototype, 'resolve4', async (domain) => {
    if (addresses.has(domain)) return ['192.0.2.20'];
    throw Object.assign(new Error('No address'), { code: 'ENOTFOUND' });
  });
  t.mock.method(Resolver.prototype, 'resolve6', async () => {
    throw Object.assign(new Error('No address'), { code: 'ENODATA' });
  });
  return lookup;
}

test('finds one current address for each registered site', async (t) => {
  const old = 'https://dizipal1606.com/';
  const dizipal = 'https://dizipal1607.com/';
  const mikispor = 'https://mikispor16.com/';
  mockRequests(t, new Map([
    [DIZIPAL_ENTRY, redirect(old)],
    [old, redirect(dizipal)],
    [dizipal, page('Dizipal | Güncel Giriş')],
    [MIKISPOR_ENTRY, redirect(mikispor)],
    [mikispor, page('Miki TV | Canlı Maç')],
  ]));
  const lookup = mockDns(t, new Set(['dizipal1606.com', 'dizipal1607.com', 'mikispor16.com']));

  const { results } = await findCurrentSites({ dns: 'system' });

  assert.deepEqual(results.map(({ site, url, httpStatus }) => [site, url, httpStatus]), [
    ['dizipal', dizipal, 200],
    ['mikispor', mikispor, 200],
  ]);
  assert.deepEqual(lookup.mock.calls.map(({ arguments: [domain] }) => domain).sort(), [
    'dizipal1607.com', 'dizipal1608.com', 'mikispor16.com', 'mikispor17.com',
  ]);
  assert.ok(results.every(({ method }) => method === 'number-scan'));
});

test('checks only the selected service and requires a DNS address', async (t) => {
  const mikispor = 'https://mikispor17.com/';
  const requested = mockRequests(t, new Map([
    [MIKISPOR_ENTRY, redirect(mikispor)],
    [mikispor, page('Miki TV | Canlı Maç')],
  ]));
  mockDns(t, new Set());

  const { results } = await findCurrentSites({ site: 'mikispor', dns: 'system' });

  assert.deepEqual(requested, [MIKISPOR_ENTRY, mikispor]);
  assert.deepEqual(results[0].scannedRange, [16, 35]);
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
  assert.deepEqual(results, [{ site: 'mikispor', status: 'not-found', scannedRange: [16, 35] }]);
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
  const mikispor = 'https://mikispor16.com/';
  mockRequests(t, new Map([
    [blocked, page('Just a moment...', { status: 403, headers: { 'cf-mitigated': 'challenge' } })],
    [dizipal, page('Dizipal | Güncel Giriş')],
    [MIKISPOR_ENTRY, redirect(mikispor)],
    [mikispor, page('Miki TV | Canlı Maç')],
  ]));
  mockDns(t, new Set(['dizipal1607.com', 'dizipal1627.com', 'mikispor16.com']));
  const found = [];

  const { results } = await findCurrentSites({
    dns: 'system',
    keepSearching: true,
    onResult: ({ site }) => found.push(site),
  });

  assert.deepEqual(found, ['mikispor', 'dizipal']);
  assert.equal(results[0].url, dizipal);
  assert.deepEqual(results[0].scannedRange, [1607, 1632]);
});

test('skips a bad certificate, retries a reset once and accepts only an explicit browser challenge', async (t) => {
  const lookup = mockDns(t, new Set(['dizipal1607.com', 'dizipal1608.com']));
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (url) => {
    requests.push(url.hostname);
    if (url.hostname === 'dizipal1607.com') {
      throw new TypeError('fetch failed', { cause: { code: 'DEPTH_ZERO_SELF_SIGNED_CERT' } });
    }
    if (requests.filter((host) => host === 'dizipal1608.com').length === 1) {
      throw new TypeError('fetch failed', { cause: { code: 'ECONNRESET' } });
    }
    return new Response(null, { status: 403, headers: { 'cf-mitigated': 'challenge' } });
  });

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
  t.mock.method(globalThis, 'fetch', async (url, { signal }) => {
    queueMicrotask(() => deadline.abort());
    return new Promise((resolve, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason), { once: true });
    });
  });
  const { results: [miss] } = await findCurrentSites({
    site: 'dizipal', dns: 'system', keepSearching: true,
  });
  assert.equal(miss.status, 'timeout');
  assert.equal(lookup.mock.callCount(), 2);
  assert.equal(miss.url, undefined);
});
