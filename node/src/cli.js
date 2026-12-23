#!/usr/bin/env node
import manifest from '../package.json' with { type: 'json' };
import { findCurrentSites } from './index.js';

const args = process.argv.slice(2);
try {
  if (args.length > 1) throw new Error('Kullanım dnsfind [FQDN]');
  const [input] = args;
  if (input === '-v' || input === '--version') {
    console.log(manifest.version);
  } else {
    const domains = await findCurrentSites(input);
    for (const domain of domains) console.log(domain);
    if (!domains.length) {
      console.error('DNS kaydı bulunamadı.');
      process.exitCode = 1;
    }
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
