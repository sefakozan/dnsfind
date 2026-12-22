import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { beforeEach, afterEach } from 'node:test';
import { fileURLToPath } from 'node:url';
import manifest from '../package.json' with { type: 'json' };

let cacheHome;
beforeEach(() => { cacheHome = mkdtempSync(join(tmpdir(), 'dnsfind-cli-')); });
afterEach(() => rmSync(cacheHome, { recursive: true, force: true }));

test('prints the package version for --version and -v', () => {
  const cli = fileURLToPath(new URL('../src/cli.js', import.meta.url));
  for (const flag of ['--version', '-v']) {
    const result = spawnSync(process.execPath, [cli, flag], { encoding: 'utf8', timeout: 5000 });
    assert.equal(result.status, 0, result.stderr || result.error?.message);
    assert.equal(result.stdout.trim(), manifest.version);
    assert.equal(result.stderr, '');
  }
});

const networkFixture = Buffer.from(`
  import { Resolver } from 'node:dns/promises';
  import https from 'node:https';
  import { fakeGet } from '${new URL('../fixtures/https.js', import.meta.url).href}';
  import { setTimeout as delay } from 'node:timers/promises';

  Resolver.prototype.resolve4 = async function (domain) {
    if (process.env.DNSFIND_TEST_INTERRUPT) process.emit('SIGINT');
    const unavailable = process.env.DNSFIND_TEST_QUERY_FAILURE
      ? domain !== 'example.com'
      : domain === 'example.com';
    if (unavailable && this.getServers().includes('62.248.80.161')) {
      throw Object.assign(new Error('DNS unavailable'), { code: 'ETIMEOUT' });
    }
    const current = process.env.DNSFIND_TEST_CURRENT ?? 'dizipal1607.com';
    if (!['example.com', current, 'mikispor17.com'].includes(domain)) {
      throw Object.assign(new Error('No address'), { code: 'ENOTFOUND' });
    }
    return ['192.0.2.20'];
  };
  Resolver.prototype.resolve6 = async () => {
    throw Object.assign(new Error('No IPv6 record'), { code: 'ENODATA' });
  };

  if (process.env.DNSFIND_TEST_LINGER) setInterval(() => {}, 10000);
  https.get = fakeGet(async (url) => {
    if (process.env.DNSFIND_TEST_SLOW) await delay(160);
    const redirects = {
      't.ly': 'https://dizipal1607.com/',
      'zupi.cc': 'https://mikispor17.com/',
    };
    if (Object.hasOwn(redirects, url.hostname)) {
      return new Response(null, { status: 302, headers: { location: redirects[url.hostname] } });
    }
    if (process.env.DNSFIND_TEST_CHALLENGE && url.hostname.startsWith('dizipal')) {
      return new Response(null, { status: 403, headers: { 'cf-mitigated': 'challenge' } });
    }
    return new Response(
      url.hostname.startsWith('dizipal') ? '<title>Dizipal</title>' : '<title>Miki TV</title>',
      { headers: { 'content-type': 'text/html' } },
    );
  });

  if (process.env.DNSFIND_TEST_TTY) {
    Object.defineProperty(process.stdout, 'isTTY', { value: true });
    Object.defineProperty(process.stderr, 'isTTY', { value: true });
    if (process.env.DNSFIND_TEST_TRUECOLOR) {
      Object.defineProperty(process.stdout, 'hasColors', { value: (count) => count <= 2 ** 24 });
    }
  }
`).toString('base64');

function runWithFixture(args, env = {}, exitCode = 0) {
  const result = spawnSync(
    process.execPath,
    ['--import', 'data:text/javascript;base64,' + networkFixture,
      fileURLToPath(new URL('../src/cli.js', import.meta.url)), ...args],
    {
      encoding: 'utf8',
      env: { ...process.env, XDG_CACHE_HOME: cacheHome, TERM: 'xterm-256color', ...env },
      timeout: 5000,
    },
  );
  assert.equal(result.status, exitCode, result.stderr || result.error?.message);
  return result;
}

test('aligns links and preserves plain output when piped', () => {
  const { stdout, stderr } = runWithFixture(['all', '--dns', 'system']);
  assert.equal(stderr, '');
  assert.ok(stdout.endsWith('\n') && !stdout.endsWith('\n\n'));
  assert.deepEqual(stdout.trimEnd().split('\n').sort(), [
    'dizipal       https://dizipal1607.com/',
    'mikispor      https://mikispor17.com/',
  ]);
});

test('underlines Apple Terminal URLs and emits OSC 8 links for compatible terminals', () => {
  const args = ['mikispor', '--dns', 'system'];
  const apple = runWithFixture(args, {
    DNSFIND_TEST_TTY: '1', TERM_PROGRAM: 'Apple_Terminal', NO_COLOR: '',
  });
  assert.equal(apple.stdout, '\n  \x1b[38;5;245m•\x1b[0m \x1b[1;92mMikispor\x1b[0m  \x1b[4mhttps://mikispor17.com/\x1b[24m\n\n');

  const iterm = runWithFixture(args, { DNSFIND_TEST_TTY: '1', TERM_PROGRAM: 'iTerm.app' });
  assert.match(iterm.stdout, /\x1b\]8;;https:\/\/mikispor17\.com\/\x1b\\/);
  assert.ok(iterm.stdout.endsWith('\x1b]8;;\x1b\\\n\n'));
});

test('uses system DNS when the explicit Kablonet choice is unavailable', () => {
  const { stdout, stderr } = runWithFixture(['mikispor', '--dns', 'kablonet', '--json']);
  const scan = JSON.parse(stdout);
  assert.equal(scan.source, 'system');
  assert.equal(scan.fallbackReason, 'ETIMEOUT');
  assert.equal(scan.results[0].url, 'https://mikispor17.com/');
  assert.equal(stderr, '');
});

test('animates a muted search indicator and clears it after a result', () => {
  const { stdout, stderr } = runWithFixture(['mikispor', '--dns', 'system'], {
    DNSFIND_TEST_TTY: '1', DNSFIND_TEST_SLOW: '1', NO_COLOR: '',
  });
  const frames = [...stderr.matchAll(/\x1b\[90m(.) Aranıyor\.\.\.\x1b\[39m/gu)];
  assert.ok(new Set(frames.map(([, frame]) => frame)).size >= 2);
  assert.ok(stderr.endsWith('\r\x1b[2K'));
  assert.doesNotMatch(stdout, /Aranıyor/);
});

test('keeps JSON output free of a search indicator in a terminal', () => {
  const { stdout, stderr } = runWithFixture(['mikispor', '--dns', 'system', '--json'], {
    DNSFIND_TEST_TTY: '1',
  });
  assert.equal(JSON.parse(stdout).results[0].url, 'https://mikispor17.com/');
  assert.ok(stdout.endsWith('}\n'));
  assert.equal(stderr, '');
});

test('shows an aligned terminal list with one trailing blank line and no warnings', () => {
  const { stdout, stderr } = runWithFixture(['all', '--dns', 'system'], {
    DNSFIND_TEST_TTY: '1', DNSFIND_TEST_CHALLENGE: '1', TERM_PROGRAM: 'Apple_Terminal', NO_COLOR: '',
  });

  assert.ok(stdout.endsWith('\n\n') && !stdout.endsWith('\n\n\n'));
  assert.deepEqual(stdout.replace(/\x1b\[[\d;]+m/g, '').trimEnd().split('\n').slice(1).sort(), [
    '  • Birazcikspor  Adres bulunamadı',
    '  • Bosssports    Adres bulunamadı',
    '  • Dizipal       https://dizipal1607.com/',
    '  • Mikispor      https://mikispor17.com/',
    '  • Otobettv      Adres bulunamadı',
  ]);
  assert.match(stdout, /\x1b\[1;92mDizipal\x1b\[0m/);
  const messages = stderr.replace(/\r(?:\x1b\[90m)?[\u2800-\u28ff] Aranıyor\.\.\.(?:\x1b\[39m)?|\r\x1b\[2K/gu, '');
  assert.equal(messages, '');
});

test('keeps browser-check details in JSON', () => {
  const { stdout, stderr } = runWithFixture(['dizipal', '--dns', 'system', '--json'], {
    DNSFIND_TEST_CHALLENGE: '1',
  });
  assert.equal(JSON.parse(stdout).results[0].status, 'browser-check');
  assert.equal(stderr, '');
});

test('reports invalid input through the exit code and opt-in JSON only', () => {
  const args = ['unknown-site', '--dns', 'system'];
  const plain = runWithFixture(args, { DNSFIND_TEST_TTY: '1' }, 1);
  assert.equal(plain.stdout, '');
  assert.doesNotMatch(plain.stderr, /Site adı|Hata|Uyarı/);

  const json = runWithFixture([...args, '--json'], {}, 1);
  assert.match(JSON.parse(json.stdout).error.message, /Site adı/);
  assert.equal(json.stderr, '');
});

test('prints only matching rows in scan mode', () => {
  const { stdout, stderr } = runWithFixture(['mikispor', '--from', '17', '--to', '17', '--dns', 'system']);
  assert.match(stdout, /^mikispor\tmikispor17\.com\t192\.0\.2\.20/m);
  assert.equal(stderr, '');
});

test('recovers from a candidate DNS error after the Kablonet probe succeeds', () => {
  const { stdout, stderr } = runWithFixture(['mikispor', '--dns', 'auto', '--json'], {
    DNSFIND_TEST_QUERY_FAILURE: '1',
  });
  const scan = JSON.parse(stdout);
  assert.equal(scan.source, 'kablonet');
  assert.equal(scan.results[0].source, 'system');
  assert.equal(scan.results[0].fallbackReason, 'ETIMEOUT');
  assert.equal(scan.results[0].url, 'https://mikispor17.com/');
  assert.equal(stderr, '');
});

test('uses the bright-green fallback on a terminal with standard colors', () => {
  const { stdout } = runWithFixture(['mikispor', '--dns', 'system'], {
    DNSFIND_TEST_TTY: '1', TERM_PROGRAM: 'Apple_Terminal', TERM: 'xterm', COLORTERM: '', NO_COLOR: '',
  });
  assert.match(stdout, /\x1b\[90m•\x1b\[0m \x1b\[1;92mMikispor\x1b\[0m/);
  assert.doesNotMatch(stdout, /\x1b\[[\d;]*38;5;/);
});

test('uses the ytsave progress green on a true-color terminal', () => {
  const { stdout } = runWithFixture(['mikispor', '--dns', 'system'], {
    DNSFIND_TEST_TTY: '1', DNSFIND_TEST_TRUECOLOR: '1', TERM_PROGRAM: 'iTerm.app', NO_COLOR: '',
  });
  assert.match(stdout, /\x1b\[1;38;2;105;240;136mMikispor\x1b\[0m/);
});

test('resumes from a new browser-check address across CLI processes', () => {
  const args = ['dizipal', '--dns', 'system', '--json'];
  const first = runWithFixture(args, {
    DNSFIND_TEST_CURRENT: 'dizipal1608.com', DNSFIND_TEST_CHALLENGE: '1', DNSFIND_TEST_LINGER: '1',
  });
  const [match] = JSON.parse(first.stdout).results;
  assert.equal(match.status, 'browser-check');
  assert.equal(match.url, 'https://dizipal1608.com/');
  assert.deepEqual(match.scannedRange, [1607, 1608]);

  const second = runWithFixture(args, { DNSFIND_TEST_CURRENT: 'dizipal1609.com' });
  const [next] = JSON.parse(second.stdout).results;
  assert.equal(next.url, 'https://dizipal1609.com/');
  assert.deepEqual(next.scannedRange, [1608, 1609]);

  const third = runWithFixture(args, { DNSFIND_TEST_CURRENT: 'dizipal1609.com' });
  assert.deepEqual(JSON.parse(third.stdout).results[0].scannedRange, [1609, 1610]);
});

test('stops after a bounded search when no candidate resolves', () => {
  const result = runWithFixture(['dizipal', '--dns', 'system', '--json'], {
    DNSFIND_TEST_CURRENT: 'none',
  }, 1);
  const [miss] = JSON.parse(result.stdout).results;
  assert.equal(miss.url, undefined);
  assert.deepEqual(miss.scannedRange, [1607, 1646]);
});

test('spor selects four sports sites and film and dizi select only Dizipal', () => {
  const sites = (category) => JSON.parse(runWithFixture([category, '--json', '--dns', 'system']).stdout)
    .results.map((r) => r.site);
  assert.deepEqual(sites('spor'), ['mikispor', 'otobettv', 'birazcikspor', 'bosssports']);
  assert.deepEqual(sites('all'), ['dizipal', ...sites('spor')]);
  assert.deepEqual(sites('film'), ['dizipal']);
  assert.deepEqual(sites('dizi'), ['dizipal']);
});

test('accepts a positional FQDN and supports exact DNS lookups', () => {
  const args = ['MIKISPOR17.COM.', '--dns', 'system'];
  assert.equal(runWithFixture(args).stdout, 'https://mikispor17.com/\n');
  const { results } = JSON.parse(runWithFixture([...args, '--scan', '--json']).stdout);
  assert.deepEqual(results.map((r) => r.domain), ['mikispor17.com']);
  assert.match(runWithFixture(['example.com', '--dns', 'system']).stdout, /example\.com\t192\.0\.2\.20/);
});

test('help explains categories and full domain names', () => {
  const { stdout } = runWithFixture([]);
  for (const word of ['spor', 'film', 'dizi', 'mikispor7.com', 'FQDN']) assert.ok(stdout.includes(word));
});

test('a single-number scan queries only the requested domain', () => {
  const result = runWithFixture(['mikispor', '--from', '17', '--to', '17', '--dns', 'system', '--json']);
  assert.deepEqual(JSON.parse(result.stdout).results.map((r) => r.domain), ['mikispor17.com']);
});

test('invalid DNS modes, incompatible options and incomplete ranges return JSON errors', () => {
  for (const args of [['--from', '1'], ['--to', '2'], ['--dns', 'bad'],
    ['--dns', 'system', '--server', '192.0.2.1'], ['--dns', 'kablonet', '--server', '192.0.2.1']]) {
    const { stdout } = runWithFixture(['mikispor', ...args, '--json'], {}, 1);
    const { results, error } = JSON.parse(stdout);
    assert.deepEqual(results, []);
    assert.ok(error.message);
  }
});

test('Ctrl+C clears the search indicator and exits with code 130', () => {
  const { stdout, stderr } = runWithFixture(['spor', '--dns', 'system'], {
    DNSFIND_TEST_TTY: '1', DNSFIND_TEST_INTERRUPT: '1',
  }, 130);
  assert.equal(stdout, '');
  assert.ok(stderr.endsWith('\r\x1b[2K'));
});
