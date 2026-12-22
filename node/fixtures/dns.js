import { Resolver } from 'node:dns/promises';
import { appendFileSync } from 'node:fs';

const hits = new Set((process.env.DNSFIND_TEST_HITS ?? '').split(','));
const timeouts = new Set((process.env.DNSFIND_TEST_TIMEOUTS ?? '').split(','));

Resolver.prototype.resolve4 = async (name) => {
  if (!name.endsWith('.')) throw new Error('Expected an absolute DNS name.');
  const domain = name.slice(0, -1);
  appendFileSync(process.env.DNSFIND_TEST_TRACE, domain + '\n');
  if (timeouts.has(domain)) throw Object.assign(new Error('Fixture timeout'), { code: 'ETIMEOUT' });
  return hits.has(domain) ? ['192.0.2.1'] : [];
};
Resolver.prototype.resolve6 = async () => [];
