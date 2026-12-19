#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { findCurrentSites, findSites } from './index.js';

const HELP = `Kullanım
  dnsfind [dizipal|mikispor|all] [seçenekler]

  --dns MODE          auto (varsayılan), kablonet veya system
  --server IP         Özel DNS sunucusu. Tekrarlanabilir.
  --scan              DNS kaydı olan adayları listele.
  --from N --to N     Tek site için DNS tarama aralığı. Uçlar dahil.
  --domain ALAN_ADI   Tek site için ek aday. Tekrarlanabilir.
  --json              Sonuçları ve DNS durumlarını JSON olarak yaz.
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
      help: { type: 'boolean', short: 'h' },
    },
  });

  if (values.help) {
    console.log(HELP);
  } else {
    if (positionals.length > 1) throw new Error('En fazla bir site adı belirtin.');
    const customRange = values.from !== undefined || values.to !== undefined;
    if (customRange && ![values.from, values.to].every((value) => /^\d+$/.test(value ?? ''))) {
      throw new Error('--from ve --to birlikte pozitif tam sayı olarak verilmelidir.');
    }

    const scanMode = values.scan || customRange || Boolean(values.domain?.length);
    const find = scanMode ? findSites : findCurrentSites;
    const scan = await find({
      site: positionals[0],
      dns: values.dns,
      servers: values.server,
      range: customRange ? [Number(values.from), Number(values.to)] : undefined,
      domains: values.domain,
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
    } else {
      const single = scan.results.length === 1;
      for (const result of scan.results) {
        if (result.status === 'resolved') {
          console.log(single ? result.url : [result.site, result.url].join('\t'));
        } else {
          const range = result.scannedRange?.join('–');
          const detail = range ? ' (' + range + ' tarandı)' : '';
          console.error(result.site + ' için açılan bir adres bulunamadı' + detail + '.');
        }
      }
    }

    const failed = scanMode
      ? scan.results.every(({ status }) => status === 'error')
      : scan.results.some(({ status }) => status !== 'resolved');
    if (failed) process.exitCode = 1;
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
