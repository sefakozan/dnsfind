#!/usr/bin/env node
import { parseArgs } from 'node:util';
import manifest from '../package.json' with { type: 'json' };
import { findCurrentSites, findSites } from './index.js';

const HELP = `Kullanım
  dnsfind               Yardımı göster.
  dnsfind all           Kayıtlı tüm siteleri ara.
  dnsfind dizipal       Dizipal adresini ara.
  dnsfind mikispor      Mikispor adresini ara.

  --dns MODE          auto (varsayılan), kablonet veya system
  --server IP         Özel DNS sunucusu. Tekrarlanabilir.
  --scan              DNS kaydı olan adayları listele.
  --from N --to N     Tek site için DNS tarama aralığı. Uçlar dahil.
  --domain ALAN_ADI   Tek site için ek aday. Tekrarlanabilir.
  --json              Sonuçları ve DNS durumlarını JSON olarak yaz.
  -v, --version       Paket sürümünü göster.
  -h, --help          Yardımı göster.`;

try {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      dns: { type: 'string' },
      server: { type: 'string', multiple: true },
      scan: { type: 'boolean' },
      from: { type: 'string' },
      to: { type: 'string' },
      domain: { type: 'string', multiple: true },
      json: { type: 'boolean' },
      version: { type: 'boolean', short: 'v' },
      help: { type: 'boolean', short: 'h' },
    },
  });

  if (values.version) {
    console.log(manifest.version);
  } else if (values.help || process.argv.length === 2) {
    console.log(HELP);
  } else {
    if (positionals.length > 1) throw new Error('En fazla bir site adı belirtin.');
    const customRange = values.from !== undefined || values.to !== undefined;
    if (customRange && ![values.from, values.to].every((value) => /^\d+$/.test(value ?? ''))) {
      throw new Error('--from ve --to birlikte pozitif tam sayı olarak verilmelidir.');
    }

    const scanMode = values.scan || customRange || Boolean(values.domain?.length);
    const find = scanMode ? findSites : findCurrentSites;
    const site = positionals[0] ?? 'all';
    const scan = await find({
      site,
      dns: values.dns,
      servers: values.server,
      range: customRange ? [Number(values.from), Number(values.to)] : undefined,
      domains: values.domain,
      keepSearching: !scanMode,
      onResult: scanMode || values.json ? undefined : (result) => printCurrentSite(result, site === 'all'),
    });

    if (values.json) {
      console.log(JSON.stringify(scan, null, 2));
    } else if (scanMode) {
      if (scan.fallbackReason) {
        console.error('Kablonet DNS kontrolü başarısız (' + scan.fallbackReason + ').');
      }
      console.error('Kullanılan DNS: ' + scan.source + ' (' + scan.servers.join(', ') + ')');
      const resolved = scan.results.filter((result) => result.status === 'resolved');
      for (const { site, domain, ipv4, ipv6 } of resolved) {
        console.log([site, domain, [...ipv4, ...ipv6].join(', ')].join('\t'));
      }
      console.error(resolved.length + '/' + scan.results.length + ' adayın adres kaydı bulundu.');
      const errors = scan.results.filter((result) => result.errors).length;
      if (errors) console.error(errors + ' adayda DNS sorgu hatası var. Ayrıntılar için --json kullanın.');
    }

    const failed = scanMode
      ? scan.results.every(({ status }) => status === 'error')
      : scan.results.some(({ url }) => !url);
    if (failed) process.exitCode = 1;
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}

function printCurrentSite(result, includeSite) {
  if (!result.url) return;
  const label = terminalLink(result.url);
  console.log(includeSite ? [result.site, label].join('\t') : label);
  if (result.status === 'browser-check') {
    console.error(result.site + ' bağlantısı tarayıcı doğrulaması gerektiriyor.');
  }
}

function terminalLink(url) {
  if (!process.stdout.isTTY || process.env.TERM === 'dumb'
      || process.env.TERM_PROGRAM === 'Apple_Terminal') return url;
  const start = '\x1b]8;;';
  const end = '\x1b\\';
  return start + url + end + url + start + end;
}
