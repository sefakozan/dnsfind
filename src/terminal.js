import { env, stdout, stderr } from 'node:process';

const interactive = stdout.isTTY && env.TERM !== 'dumb';
const extended = /256color|direct/.test(env.TERM) || /^(truecolor|24bit)$/.test(env.COLORTERM);
const green = stdout.hasColors?.(2 ** 24) ? '1;38;2;105;240;136' : '1;92';
const color = (text, code, reset = 0) => env.NO_COLOR ? text : `\x1b[${code}m${text}\x1b[${reset}m`;
const bullet = color('•', extended ? '38;5;245' : '90');

function link(url) {
  const label = `\x1b[4m${url}\x1b[24m`;
  return env.TERM_PROGRAM === 'Apple_Terminal' ? label : `\x1b]8;;${url}\x1b\\${label}\x1b]8;;\x1b\\`;
}

export function output(sites) {
  const width = Math.max(8, ...sites.map(({ site }) => site.length));
  const frames = '⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏';
  let frame = 0;
  let printed = false;
  let timer;

  function draw() {
    stderr.write('\r' + color(frames[frame++ % frames.length] + ' Aranıyor...', '90', 39));
  }

  function clear() {
    if (timer) stderr.write('\r\x1b[2K');
  }

  function print({ site, url, status }) {
    if (!url && !interactive) return;
    if (!interactive) {
      console.log(sites.length > 1 ? site.padEnd(width + 2) + url : url);
      if (status === 'access-denied') console.error('Adres yönlendirme ile bulundu. Site erişimi kısıtlıyor.');
      return;
    }
    clear();
    if (!printed) console.log();
    const name = color(site[0].toUpperCase() + site.slice(1), url ? green : '90');
    const missing = status === 'timeout' ? 'Zaman aşımı' : 'Adres bulunamadı';
    const notice = status === 'access-denied' ? ' (erişim kısıtlı)' : '';
    const value = url ? link(url) + notice : missing;
    console.log(`  ${bullet} ${name}${' '.repeat(width + 2 - site.length)}${value}`);
    printed = true;
  }

  function interrupt() {
    clear();
    process.exit(130);
  }

  if (interactive && stderr.isTTY) {
    timer = setInterval(draw, 80).unref();
    process.once('SIGINT', interrupt);
    draw();
  }

  function stop() {
    clearInterval(timer);
    process.off('SIGINT', interrupt);
    clear();
    if (printed) console.log();
  }
  return { print, stop };
}
