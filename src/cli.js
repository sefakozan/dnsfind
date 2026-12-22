#!/usr/bin/env node
import manifest from '../package.json' with { type: 'json' };
import { findCurrentSites } from './index.js';
import { selectSites } from './sites.js';
import { output } from './terminal.js';

const HELP = `Kullanım
  dnsfind spor            Canlı maç sitelerinin güncel adreslerini gösterir.
  dnsfind film            Film ve dizi sitelerinin güncel adreslerini gösterir.
  dnsfind mikispor7.com    Eski bir alan adından güncel adresi ara.

Adresler değiştiğinde aynı komutu tekrar çalıştırın.`;

const args = process.argv.slice(2);

async function main() {
  const [command] = args;
  if (!args.length || (args.length === 1 && ['-h', '--help'].includes(command))) {
    console.log(HELP);
    return;
  }
  if (args.length === 1 && ['-v', '--version'].includes(command)) {
    console.log(manifest.version);
    return;
  }

  if (args.length !== 1) throw new Error('Tek bir arama komutu girin.');
  const terminal = output(selectSites(command));
  try {
    const { results } = await findCurrentSites({ site: command, onResult: terminal.print });
    if (!results.some(({ url }) => url)) {
      if (!process.stdout.isTTY) console.error('Güncel adres bulunamadı.');
      process.exitCode = 1;
    }
  } finally {
    terminal.stop();
  }
}

try {
  await main();
} catch (error) {
  console.error(error.message);
  console.error(HELP);
  process.exitCode = 1;
}

// Flush both pipes before exiting, even when a network handle is still open.
await Promise.all([process.stdout, process.stderr].map((stream) =>
  new Promise((resolve) => stream.write('', resolve))));
process.exit(process.exitCode ?? 0);
