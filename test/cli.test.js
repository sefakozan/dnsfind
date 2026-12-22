import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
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
    if (process.env.DNSFIND_TEST_NO_NETWORK) process.exit(99);
    if (domain === 'example.com') {
      throw Object.assign(new Error('DNS unavailable'), { code: 'ETIMEOUT' });
    }
    const current = process.env.DNSFIND_TEST_CURRENT ?? 'dizipal1607.com';
    const sports = ['mikispor17.com', 'otobettv99.com', 'birazcikspor44.xyz', 'bosssports1089.com'];
    if (domain !== current && domain !== process.env.DNSFIND_TEST_CUSTOM && !sports.includes(domain)) {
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
    const titles = {
      mikispor: 'Miki TV', otobettv: 'OtoBet TV', birazcikspor: 'Birazcık Spor',
      bosssports: 'Boss Sports', dizipal: 'Dizipal', demoyayin: 'Demo Yayin',
    };
    const site = url.hostname.match(/^[a-z]+/)[0];
    return new Response('<title>' + titles[site] + '</title>', { headers: { 'content-type': 'text/html' } });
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
  const { stdout, stderr } = runWithFixture(['spor']);
  assert.equal(stderr, '');
  assert.ok(stdout.endsWith('\n') && !stdout.endsWith('\n\n'));
  assert.deepEqual(stdout.trimEnd().split('\n').sort(), [
    'birazcikspor  https://birazcikspor44.xyz/',
    'bosssports    https://bosssports1089.com/',
    'mikispor      https://mikispor17.com/',
    'otobettv      https://otobettv99.com/',
  ]);
});

test('underlines Apple Terminal URLs and emits OSC 8 links for compatible terminals', () => {
  const args = ['spor'];
  const apple = runWithFixture(args, {
    DNSFIND_TEST_TTY: '1', TERM_PROGRAM: 'Apple_Terminal', NO_COLOR: '',
  });
  assert.ok(apple.stdout.includes('  \x1b[38;5;245m•\x1b[0m \x1b[1;92mMikispor\x1b[0m      \x1b[4mhttps://mikispor17.com/\x1b[24m\n'));

  const iterm = runWithFixture(args, { DNSFIND_TEST_TTY: '1', TERM_PROGRAM: 'iTerm.app' });
  assert.match(iterm.stdout, /\x1b\]8;;https:\/\/mikispor17\.com\/\x1b\\/);
  assert.ok(iterm.stdout.endsWith('\x1b]8;;\x1b\\\n\n'));
});

test('animates a muted search indicator and clears it after a result', () => {
  const { stdout, stderr } = runWithFixture(['spor'], {
    DNSFIND_TEST_TTY: '1', DNSFIND_TEST_SLOW: '1', NO_COLOR: '',
  });
  const frames = [...stderr.matchAll(/\x1b\[90m(.) Aranıyor\.\.\.\x1b\[39m/gu)];
  assert.ok(new Set(frames.map(([, frame]) => frame)).size >= 2);
  assert.ok(stderr.endsWith('\r\x1b[2K'));
  assert.doesNotMatch(stdout, /Aranıyor/);
});

test('shows an aligned terminal list with one trailing blank line and no warnings', () => {
  const { stdout, stderr } = runWithFixture(['spor'], {
    DNSFIND_TEST_TTY: '1', DNSFIND_TEST_CHALLENGE: '1', TERM_PROGRAM: 'Apple_Terminal', NO_COLOR: '',
  });

  assert.ok(stdout.endsWith('\n\n') && !stdout.endsWith('\n\n\n'));
  assert.deepEqual(stdout.replace(/\x1b\[[\d;]+m/g, '').trimEnd().split('\n').slice(1).sort(), [
    '  • Birazcikspor  https://birazcikspor44.xyz/',
    '  • Bosssports    https://bosssports1089.com/',
    '  • Mikispor      https://mikispor17.com/',
    '  • Otobettv      https://otobettv99.com/',
  ]);
  assert.match(stdout, /\x1b\[1;92mMikispor\x1b\[0m/);
  const messages = stderr.replace(/\r(?:\x1b\[90m)?[\u2800-\u28ff] Aranıyor\.\.\.(?:\x1b\[39m)?|\r\x1b\[2K/gu, '');
  assert.equal(messages, '');
});

test('uses the bright-green fallback on a terminal with standard colors', () => {
  const { stdout } = runWithFixture(['spor'], {
    DNSFIND_TEST_TTY: '1', TERM_PROGRAM: 'Apple_Terminal', TERM: 'xterm', COLORTERM: '', NO_COLOR: '',
  });
  assert.match(stdout, /\x1b\[90m•\x1b\[0m \x1b\[1;92mMikispor\x1b\[0m/);
  assert.doesNotMatch(stdout, /\x1b\[[\d;]*38;5;/);
});

test('uses the ytsave progress green on a true-color terminal', () => {
  const { stdout } = runWithFixture(['spor'], {
    DNSFIND_TEST_TTY: '1', DNSFIND_TEST_TRUECOLOR: '1', TERM_PROGRAM: 'iTerm.app', NO_COLOR: '',
  });
  assert.match(stdout, /\x1b\[1;38;2;105;240;136mMikispor\x1b\[0m/);
});

test('film prints only Dizipal and preserves its last known number across invocations', () => {
  const first = runWithFixture(['film'], {
    DNSFIND_TEST_CURRENT: 'dizipal1608.com', DNSFIND_TEST_CHALLENGE: '1', DNSFIND_TEST_LINGER: '1',
  });
  assert.equal(first.stdout, 'https://dizipal1608.com/\n');
  assert.equal(readFileSync(join(cacheHome, 'dnsfind', 'dizipal.txt'), 'utf8'), '1608\n');
  assert.equal(runWithFixture(['film'], { DNSFIND_TEST_CURRENT: 'dizipal1609.com' }).stdout,
    'https://dizipal1609.com/\n');
});

test('removed commands and search flags are rejected before DNS lookup', () => {
  for (const args of [
    ['mikispor'], ['otobettv'], ['birazcikspor'], ['bosssports'], ['dizipal'],
    ['https://mikispor17.com/'], ['127.0.0.1'], ['all'], ['dizi'], ['spor', 'film'], ['film', '--scan'],
    ['spor', '--dns', 'system'], ['film', '--json'], ['--domain', 'example.com'],
  ]) {
    const { stdout, stderr } = runWithFixture(args, { DNSFIND_TEST_NO_NETWORK: '1' }, 1);
    assert.equal(stdout, '');
    assert.match(stderr, /dnsfind spor/);
    assert.match(stderr, /dnsfind film/);
  }
});

test('all help entry points show the category and old-address searches', () => {
  const { stdout } = runWithFixture([]);
  assert.deepEqual(stdout.match(/dnsfind \S+/g), ['dnsfind spor', 'dnsfind film', 'dnsfind mikispor7.com']);
  assert.match(stdout, /dnsfind spor\s+Canlı maç siteleri/);
  assert.match(stdout, /dnsfind film\s+Film ve dizi siteleri/);
  for (const flag of ['-h', '--help']) assert.equal(runWithFixture([flag]).stdout, stdout);
});

test('Ctrl+C clears the search indicator and exits with code 130', () => {
  const { stdout, stderr } = runWithFixture(['spor'], {
    DNSFIND_TEST_TTY: '1', DNSFIND_TEST_INTERRUPT: '1',
  }, 130);
  assert.equal(stdout, '');
  assert.ok(stderr.endsWith('\r\x1b[2K'));
});

test('an old address can find an updated number even outside the catalog', () => {
  const { stdout } = runWithFixture(['demoyayin10.example'], { DNSFIND_TEST_CUSTOM: 'demoyayin12.example' });
  assert.equal(stdout, 'https://demoyayin12.example/\n');
  assert.equal(runWithFixture(['mikispor7.com']).stdout, 'https://mikispor17.com/\n');
});
