import { lastKnownNumber, rememberNumber } from './cache.js';
import { withDns } from './dns.js';
import { createProbe } from './redirect.js';
import { selectSites } from './sites.js';

const BATCH = 8;

export async function findCurrentSites({ site, onResult } = {}) {
  const sites = selectSites(site);
  const signal = AbortSignal.timeout(10_000);
  return withDns((lookup) => Promise.all(sites.map(async (entry) => {
    const result = await current(entry, { lookup, signal });
    onResult?.(result);
    return result;
  })), signal);
}

async function current(entry, context) {
  const { signal } = context;
  const { site, seed, domainAt, links, hostname } = entry;
  const probe = createProbe(entry, context);
  const sports = entry.category === 'spor';
  const start = await lastKnownNumber(site, seed);
  let end = start - 1;
  let remaining = 40;
  let best;
  let failure = { site, status: 'not-found' };
  const finished = () => signal.aborted || best?.status === 'resolved' || best?.number > seed;

  async function check(entryPoint, number) {
    const direct = number !== undefined;
    const retry = sports ? number === start : direct && end === start + 1;
    const result = await probe(entryPoint, retry);
    if (!result || signal.aborted) return;
    if (!result.url) {
      if (!direct && hostname.test(result.domain)) failure = { ...result, entryPoint };
      return;
    }
    if (!direct && result.domain === new URL(entryPoint).hostname) return;
    const target = Number(hostname.exec(result.domain)[1]);
    if (target && target < start) return;
    if (best?.status === 'resolved' && result.status !== 'resolved') return;
    if (best?.status === result.status && best.number >= target) return;
    best = { ...result, number: target, entryPoint, method: direct ? 'number-scan' : 'redirect' };
  }

  while (!signal.aborted && remaining > 0) {
    const follow = sports && best?.status === 'resolved' && best.number === end;
    if (finished() && !follow) break;
    const from = end + 1;
    const size = follow ? 1 : from === start ? 2 : BATCH;
    const batch = Math.min(size, remaining);
    end += batch;
    remaining -= batch;
    await Promise.all(Array.from({ length: batch }, (_, i) => {
      const n = from + i;
      return check(`https://${domainAt(n)}/`, n);
    }));
  }
  for (const link of links) {
    if (finished()) break;
    await check(link);
  }

  const scannedRange = [start, end];
  if (!best) return { ...failure, scannedRange, ...(signal.aborted && { status: 'timeout' }) };
  const { number, ...result } = best;
  await rememberNumber(site, start, number);
  return { ...result, scannedRange };
}
