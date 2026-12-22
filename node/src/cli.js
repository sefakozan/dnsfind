#!/usr/bin/env node
import { findCurrentSites } from './index.js';

const args = process.argv.slice(2);
try {
  if (args.length > 1) throw new Error('Kullanım dnsfind [FQDN]');
  const domains = await findCurrentSites(args[0]);
  for (const domain of domains) console.log(domain);
  if (!domains.length) {
    console.error('DNS kaydı bulunamadı.');
    process.exitCode = 1;
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
