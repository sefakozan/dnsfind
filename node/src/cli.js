#!/usr/bin/env node
import manifest from '../package.json' with { type: 'json' };
import { findResults } from './index.js';
import { formatResults, withSearchStatus } from './terminal.js';

const args = process.argv.slice(2);
try {
  if (args.length > 1) throw new Error('Kullanım dnsfind [FQDN]');
  const [input] = args;
  if (input === '-v' || input === '--version') {
    console.log(manifest.version);
  } else {
    const results = await withSearchStatus(() => findResults(input));
    if (results.length) {
      process.stdout.write(formatResults(results));
    } else {
      console.error('DNS kaydı bulunamadı.');
      process.exitCode = 1;
    }
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
