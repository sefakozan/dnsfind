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
  -h, --help          Yardımı göster.

Kablonet yanıt vermezse sistem DNS’i kullanılır.
Apple Terminal’de URL’yi açmak için ⌘ tuşuna basılı tutup çift tıklayın.`;

const SITE_NAME_WIDTH = 8;
const COLORS = {
  bullet: { standard: '90', indexed: '38;5;245' },
  site: { standard: '1;92', trueColor: '1;38;2;105;240;136' },
  warning: { standard: '1;33', indexed: '1;38;5;179' },
  error: { standard: '1;31', indexed: '1;38;5;210' },
};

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
    const preferKablonet = values.dns === 'kablonet';
    if (preferKablonet && values.server?.length) {
      throw new Error('Özel DNS ile DNS modu aynı anda seçilemez.');
    }

    const interactive = isInteractive(process.stdout);
    const warnings = [];
    const reportWarning = (message) => {
      if (interactive) warnings.push(message);
      else console.error(message);
    };
    const indicator = values.json ? undefined : startSearchIndicator(() => printWarnings(warnings));
    let printedResult = false;
    let scan;
    try {
      scan = await find({
        site,
        dns: preferKablonet ? 'auto' : values.dns,
        servers: values.server,
        range: customRange ? [Number(values.from), Number(values.to)] : undefined,
        domains: values.domain,
        keepSearching: !scanMode,
        onResult: scanMode || values.json ? undefined : (result) => {
          if (!result.url) return;

          indicator?.clear();
          if (interactive && !printedResult) console.log();
          printCurrentSite(result, site === 'all');
          printedResult = true;
          if (result.status === 'browser-check') {
            reportWarning(result.site + ' bağlantısı tarayıcı doğrulaması gerektiriyor.');
          }
        },
      });
    } finally {
      indicator?.stop();
    }

    if (!values.json && preferKablonet && scan.fallbackReason) {
      reportWarning('Kablonet DNS yanıt vermedi. Sistem DNS’i kullanıldı.');
    }

    if (values.json) {
      console.log(JSON.stringify(scan, null, 2));
    } else if (scanMode) {
      console.error('Kullanılan DNS: ' + scan.source + ' (' + scan.servers.join(', ') + ')');
      const resolved = scan.results.filter((result) => result.status === 'resolved');
      for (const { site, domain, ipv4, ipv6 } of resolved) {
        console.log([site, domain, [...ipv4, ...ipv6].join(', ')].join('\t'));
      }
      console.error(resolved.length + '/' + scan.results.length + ' adayın adres kaydı bulundu.');
      const errors = scan.results.filter((result) => result.errors).length;
      if (errors) console.error(errors + ' adayda DNS sorgu hatası var. Ayrıntılar için --json kullanın.');
    }

    printWarnings(warnings);

    const failed = scanMode
      ? scan.results.every(({ status }) => status === 'error')
      : scan.results.some(({ url }) => !url);
    if (failed) process.exitCode = 1;
  }
} catch (error) {
  const prefix = isInteractive(process.stderr) ? style('Hata:', COLORS.error, process.stderr) + ' ' : '';
  console.error(prefix + error.message);
  process.exitCode = 1;
}

function printCurrentSite({ site, url }, includeSite) {
  const link = terminalLink(url);
  if (!isInteractive(process.stdout)) {
    console.log(includeSite ? site.padEnd(SITE_NAME_WIDTH) + '  ' + link : link);
    return;
  }

  const bullet = style('•', COLORS.bullet, process.stdout);
  const displayName = site[0].toUpperCase() + site.slice(1);
  const name = style(displayName, COLORS.site, process.stdout);
  const padding = ' '.repeat(Math.max(0, SITE_NAME_WIDTH - displayName.length) + 2);
  console.log('  ' + bullet + ' ' + name + padding + link);
}

function printWarnings(warnings) {
  if (!warnings.length) return;

  console.error();
  const label = style('Uyarı:', COLORS.warning, process.stderr);
  for (const warning of warnings) console.error('  ' + label + ' ' + warning);
}

function isInteractive(stream) {
  return stream.isTTY && process.env.TERM !== 'dumb';
}

function style(text, { standard, indexed, trueColor }, stream) {
  if (!isInteractive(stream) || process.env.NO_COLOR) return text;

  const extended = /256color|direct/.test(process.env.TERM ?? '')
    || /^(?:truecolor|24bit)$/.test(process.env.COLORTERM ?? '');
  const sgr = trueColor && stream.hasColors?.(2 ** 24)
    ? trueColor
    : (extended ? indexed ?? standard : standard);
  return '\x1b[' + sgr + 'm' + text + '\x1b[0m';
}

function terminalLink(url) {
  if (!isInteractive(process.stdout)) return url;
  const label = '\x1b[4m' + url + '\x1b[24m';
  if (process.env.TERM_PROGRAM === 'Apple_Terminal') return label;

  const start = '\x1b]8;;';
  const end = '\x1b\\';
  return start + url + end + label + start + end;
}

function startSearchIndicator(onInterrupt) {
  if (!isInteractive(process.stdout) || !isInteractive(process.stderr)) return;

  const frames = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'];
  const muted = process.env.NO_COLOR ? '' : '\x1b[90m';
  const reset = muted ? '\x1b[39m' : '';
  let frame = 0;
  let visible = false;

  function draw() {
    process.stderr.write('\r' + muted + frames[frame] + ' Aranıyor...' + reset);
    frame = (frame + 1) % frames.length;
    visible = true;
  }

  function clear() {
    if (!visible) return;
    process.stderr.write('\r\x1b[2K');
    visible = false;
  }

  function stop() {
    clearInterval(timer);
    process.removeListener('SIGINT', interrupt);
    clear();
  }

  function interrupt() {
    stop();
    onInterrupt();
    process.exit(130);
  }

  const timer = setInterval(draw, 80);
  timer.unref();
  process.once('SIGINT', interrupt);
  draw();

  return { clear, stop };
}
