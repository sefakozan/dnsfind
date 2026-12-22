#!/usr/bin/env node
import { parseArgs } from 'node:util';
import manifest from '../package.json' with { type: 'json' };
import { findCurrentSites, findSites } from './index.js';
import { selectSites } from './sites.js';
import { output } from './terminal.js';

const HELP = `Kullanım
  dnsfind spor                    Spor sitelerini ara.
  dnsfind film                    Film ve dizi sitelerini ara (dizi de geçerli).
  dnsfind all                     Tüm siteleri ara.
  dnsfind birazcikspor23.xyz      Kayıtlı sitede bu numaradan başla.
  dnsfind mikispor7.com --scan    Yalnızca bu alan adının DNS kayıtlarını göster.

Site kısa adları da geçerli. Kayıtlı olmayan FQDN için yalnızca DNS sorgulanır.

  --dns MODE          auto (varsayılan), kablonet veya system
  --server IP         Özel DNS sunucusu. Tekrarlanabilir.
  --scan              DNS kaydı olan adayları listele.
  --from N --to N     Tek site için DNS tarama aralığı. Uçlar dahil.
  --domain FQDN       Tek site için ek aday. Tekrarlanabilir.
  --json              Sonuçları ve DNS durumlarını JSON olarak yaz.
  -v, --version       Paket sürümünü göster.
  -h, --help          Yardımı göster.

Kablonet yanıt vermezse sistem DNS’i kullanılır.
Otomatik modda spor siteleri için gerekirse Google DNS (DoH) denenir.
Apple Terminal’de URL’yi açmak için ⌘ tuşuna basılı tutup çift tıklayın.`;

const string = { type: 'string' };
const multiple = { ...string, multiple: true };
const boolean = { type: 'boolean' };
const options = {
  dns: string, server: multiple, scan: boolean, from: string, to: string, domain: multiple, json: boolean,
  version: { ...boolean, short: 'v' }, help: { ...boolean, short: 'h' },
};
const json = (value) => console.log(JSON.stringify(value, null, 2));

async function main() {
  const { values, positionals } = parseArgs({ allowPositionals: true, options });
  if (values.version) return console.log(manifest.version);
  if (values.help || process.argv.length === 2) return console.log(HELP);
  if (positionals.length > 1) throw new Error('Tek bir kategori veya alan adı belirtin.');

  const [site = 'all'] = positionals;
  const { dns, server: servers, domain: domains, from, to } = values;
  const custom = from !== undefined || to !== undefined;
  if (custom && ![from, to].every((n) => /^\d+$/.test(n))) {
    throw new Error('--from ve --to birlikte pozitif tam sayı olarak verilmelidir.');
  }
  if (dns === 'kablonet' && servers) throw new Error('Özel DNS ile DNS modu aynı anda seçilemez.');

  const sites = selectSites(site);
  const scan = values.scan || custom || domains?.length || !sites[0].hostname;
  const find = scan ? findSites : findCurrentSites;
  const terminal = values.json ? null : output(sites);
  try {
    const report = await find({
      site, servers, domains, dns: dns === 'kablonet' ? 'auto' : dns,
      range: custom ? [Number(from), Number(to)] : undefined,
      keepSearching: true, publicDns: dns !== 'kablonet', onResult: terminal?.print,
    });
    if (values.json) json(report);
    else if (scan) {
      terminal.clear();
      for (const { site, domain, ipv4, ipv6, status } of report.results) {
        if (status !== 'resolved') continue;
        const label = site === domain ? domain : site + '\t' + domain;
        console.log(label + '\t' + [...ipv4, ...ipv6].join(', '));
      }
    }
    if (!report.results.some((r) => scan ? r.status === 'resolved' : r.url)) process.exitCode = 1;
  } finally {
    terminal?.stop();
  }
}

try {
  await main();
} catch ({ code, message }) {
  if (process.argv.includes('--json', 2)) json({ results: [], error: { code, message } });
  process.exitCode = 1;
}

// Flush both pipes before exiting, even when a network handle is still open.
await Promise.all([process.stdout, process.stderr].map((stream) =>
  new Promise((resolve) => stream.write('', resolve))));
process.exit(process.exitCode ?? 0);
