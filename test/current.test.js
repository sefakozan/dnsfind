import assert from 'node:assert/strict';
import { Resolver } from 'node:dns/promises';
import test from 'node:test';
import { findCurrentSites } from '../src/index.js';

const DIZIPAL_ENTRY = 'https://t.ly/dizipalgiris';
const MIKISPOR_ENTRY = 'https://zupi.cc/mikispor/';

function redirect(location) {
  return new Response(null, { status: 302, headers: { location } });
}

function mockRequests(t, responses) {
  const requested = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(options.redirect, 'manual');
    requested.push(url.href);
    return responses.get(url.href) ?? new Response(null, { status: 404 });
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
    [dizipal, new Response(null, { status: 403, headers: { 'cf-mitigated': 'challenge' } })],
    [MIKISPOR_ENTRY, redirect(mikispor)],
    [mikispor, new Response(null)],
  ]));
  const lookup = mockDns(t, new Set(['dizipal1606.com', 'dizipal1607.com', 'mikispor16.com']));

  const { results } = await findCurrentSites({ dns: 'system' });

  assert.deepEqual(results.map(({ site, url, httpStatus }) => [site, url, httpStatus]), [
    ['dizipal', dizipal, 403],
    ['mikispor', mikispor, 200],
  ]);
  assert.equal(lookup.mock.callCount(), 2);
});

test('checks only the selected service and requires a DNS address', async (t) => {
  const mikispor = 'https://mikispor17.com/';
  const requested = mockRequests(t, new Map([
    [MIKISPOR_ENTRY, redirect(mikispor)],
    [mikispor, new Response(null)],
  ]));
  mockDns(t, new Set());

  const { results } = await findCurrentSites({ site: 'mikispor', dns: 'system' });

  assert.deepEqual(requested, [MIKISPOR_ENTRY, mikispor]);
  assert.equal(results.length, 1);
  assert.equal(results[0].status, 'no-address');
  assert.equal(results[0].url, undefined);
});

test('does not follow an unrelated redirect', async (t) => {
  const requested = mockRequests(t, new Map([
    [MIKISPOR_ENTRY, redirect('https://mikispor16.com.example.org/')],
  ]));
  const { results } = await findCurrentSites({ site: 'mikispor', dns: 'system' });

  assert.deepEqual(requested, [MIKISPOR_ENTRY]);
  assert.deepEqual(results, [{ site: 'mikispor', status: 'not-found' }]);
});

test('tries another entry point when the short link is unavailable', async (t) => {
  const old = 'https://dizipal1606.com/';
  const current = 'https://dizipal1641.com/';
  mockRequests(t, new Map([
    [DIZIPAL_ENTRY, new Response(null, { status: 503 })],
    [old, redirect(current)],
    [current, new Response(null)],
  ]));
  mockDns(t, new Set(['dizipal1641.com']));

  const { results } = await findCurrentSites({ site: 'dizipal', dns: 'system' });

  assert.equal(results[0].url, current);
  assert.equal(results[0].entryPoint, old);
});
