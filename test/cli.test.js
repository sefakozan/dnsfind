import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import manifest from '../package.json' with { type: 'json' };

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

  Resolver.prototype.resolve4 = async function (domain) {
    if (domain === 'example.com' && this.getServers().includes('62.248.80.161')) {
      throw Object.assign(new Error('DNS unavailable'), { code: 'ETIMEOUT' });
    }
    return ['192.0.2.20'];
  };
  Resolver.prototype.resolve6 = async () => {
    throw Object.assign(new Error('No IPv6 record'), { code: 'ENODATA' });
  };

  globalThis.fetch = async (url) => {
    const redirects = {
      't.ly': 'https://dizipal1607.com/',
      'zupi.cc': 'https://mikispor16.com/',
    };
    if (Object.hasOwn(redirects, url.hostname)) {
      return new Response(null, { status: 302, headers: { location: redirects[url.hostname] } });
    }
    return new Response(
      url.hostname.startsWith('dizipal') ? '<title>Dizipal</title>' : '<title>Miki TV</title>',
      { headers: { 'content-type': 'text/html' } },
    );
  };

  if (process.env.DNSFIND_TEST_TTY) {
    Object.defineProperty(process.stdout, 'isTTY', { value: true });
  }
`).toString('base64');

function runWithFixture(args, env = {}) {
  const result = spawnSync(
    process.execPath,
    ['--import', 'data:text/javascript;base64,' + networkFixture,
      fileURLToPath(new URL('../src/cli.js', import.meta.url)), ...args],
    {
      encoding: 'utf8',
      env: { ...process.env, TERM: 'xterm-256color', ...env },
      timeout: 5000,
    },
  );
  assert.equal(result.status, 0, result.stderr || result.error?.message);
  return result;
}

test('aligns links and preserves plain output when piped', () => {
  const { stdout } = runWithFixture(['all', '--dns', 'system']);
  assert.deepEqual(stdout.trimEnd().split('\n').sort(), [
    'dizipal   https://dizipal1607.com/',
    'mikispor  https://mikispor16.com/',
  ]);
});

test('underlines Apple Terminal URLs and emits OSC 8 links for compatible terminals', () => {
  const args = ['mikispor', '--dns', 'system'];
  const apple = runWithFixture(args, { DNSFIND_TEST_TTY: '1', TERM_PROGRAM: 'Apple_Terminal' });
  assert.equal(apple.stdout, '\x1b[4mhttps://mikispor16.com/\x1b[24m\n');

  const iterm = runWithFixture(args, { DNSFIND_TEST_TTY: '1', TERM_PROGRAM: 'iTerm.app' });
  assert.match(iterm.stdout, /^\x1b\]8;;https:\/\/mikispor16\.com\/\x1b\\/);
  assert.ok(iterm.stdout.endsWith('\x1b]8;;\x1b\\\n'));
});

test('uses system DNS when the explicit Kablonet choice is unavailable', () => {
  const { stdout, stderr } = runWithFixture(['mikispor', '--dns', 'kablonet', '--json']);
  const scan = JSON.parse(stdout);
  assert.equal(scan.source, 'system');
  assert.equal(scan.fallbackReason, 'ETIMEOUT');
  assert.equal(scan.results[0].url, 'https://mikispor16.com/');
  assert.equal(stderr, '');
});
