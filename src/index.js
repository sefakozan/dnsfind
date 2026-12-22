import { lastKnownNumber, rememberNumber } from './cache.js';
import { withDns } from './dns.js';
import { createProbe } from './redirect.js';
import { selectSites } from './sites.js';

const BATCH = 8;
const rank = { 'access-denied': 0, 'browser-check': 1, resolved: 2 };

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
  const followNumbers = sports || seed === undefined;
  const initial = entry.start ?? await lastKnownNumber(site, seed);
  const start = Math.max(initial, seed ?? 0);
  let end = start - 1;
  const oldDomain = initial < start ? entry.domain : undefined;
  let remaining = oldDomain ? 39 : 40;
  let best;
  let failure = { site, status: 'not-found' };
  const finished = () => signal.aborted || best?.status === 'resolved' ||
    (best?.status === 'browser-check' && best.number > seed);

  async function check(entryPoint, number) {
    const direct = number !== undefined;
    const retry = sports ? number === start : direct && end === start + 1;
    const result = await probe(entryPoint, retry);
    if (!result || signal.aborted) return;
    if (!result.url) {
      if (!direct && hostname.test(result.domain)) failure = { ...result, entryPoint };
      return;
    }
    if (seed === undefined && result.status !== 'resolved') return;
    if (!direct && result.domain === new URL(entryPoint).hostname) return;
    const target = Number(hostname.exec(result.domain)[1]);
    if (target && target < start) return;
    if (best && rank[best.status] > rank[result.status]) return;
    if (best?.status === result.status && best.number >= target) return;
    best = { ...result, number: target, entryPoint, method: direct ? 'number-scan' : 'redirect' };
  }

  if (!domainAt && !signal.aborted) await check(`https://${entry.domain}/`, start);

  while (domainAt && !signal.aborted && remaining > 0) {
    const firstBatch = end < start;
    const follow = followNumbers && best?.status === 'resolved' && best.number === end;
    if (!firstBatch && finished() && !follow) break;
    const from = end + 1;
    const size = firstBatch ? 2 : follow ? 1 : BATCH;
    const batch = Math.min(size, remaining);
    end += batch;
    remaining -= batch;
    const checks = Array.from({ length: batch }, (_, i) => {
      const n = from + i;
      const domain = n === entry.start ? entry.domain : domainAt(n);
      if (domain) return check(`https://${domain}/`, n);
    });
    if (firstBatch && oldDomain) checks.push(check(`https://${oldDomain}/`, initial));
    await Promise.all(checks);
  }
  for (const link of links) {
    if (finished()) break;
    await check(link);
  }

  const scannedRange = [start, Math.max(start, end)];
  if (!best) return { ...failure, scannedRange, ...(signal.aborted && { status: 'timeout' }) };
  const { number, ...result } = best;
  if (!entry.domain && result.status !== 'access-denied') await rememberNumber(site, start, number);
  return { ...result, scannedRange };
}
