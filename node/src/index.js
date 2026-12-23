import { Resolver } from 'node:dns/promises';
import catalog from '../catalog.json' with { type: 'json' };
import { cacheDirectory, lastNumber, saveNumber } from './cache.js';
import { MAX_NUMBER, parseSeries } from './series.js';

const SEARCH_COUNT = 40;
const SEARCH_MS = 10_000;
const known = new Map(Object.entries(catalog).flatMap(([category, domains]) =>
  domains.map((domain) => {
    const series = parseSeries(domain);
    return [series.key, { ...series, category }];
  })));

function dnsLookup() {
  const resolver = new Resolver({ timeout: 1500, tries: 1 });
  return async (domain, signal) => {
    if (signal.aborted) return false;
    const cancel = () => resolver.cancel();
    signal.addEventListener('abort', cancel, { once: true });
    try {
      const records = await Promise.allSettled([
        resolver.resolve4(domain + '.'), resolver.resolve6(domain + '.'),
      ]);
      return records.some(({ status, value }) => status === 'fulfilled' && value.length > 0);
    } finally {
      signal.removeEventListener('abort', cancel);
    }
  };
}

export async function findResults(input, { root = cacheDirectory(), lookup } = {}) {
  const series = input === undefined ? [...known.values()] : [parseSeries(input)];
  const results = await Promise.all(series.map(async ({ key, first, domainAt, category }) => {
    const legacyName = known.has(key) ? key.split('.')[0] : undefined;
    let highest = await lastNumber(root, key, legacyName);
    const start = Math.max(first, highest);
    const resolve = lookup ?? dnsLookup();
    const signal = AbortSignal.timeout(SEARCH_MS);
    let result;
    for (let number = start; number < start + SEARCH_COUNT && number <= MAX_NUMBER; number++) {
      const domain = domainAt(number);
      if (!domain || signal.aborted) break;
      if (!await resolve(domain, signal) || signal.aborted) continue;

      result = domain;
      if (number > highest) {
        await saveNumber(root, key, number);
        highest = number;
      }
    }
    if (result) return { domain: result, category };
  }));
  return results.filter(Boolean);
}

export async function findCurrentSites(input, options) {
  const results = await findResults(input, options);
  return results.map(({ domain }) => domain);
}
