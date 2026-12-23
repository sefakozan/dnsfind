import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import manifest from '../package.json' with { type: 'json' };

const node = [process.execPath, '--import', new URL('../fixtures/dns.js', import.meta.url).href,
  fileURLToPath(new URL('../src/cli.js', import.meta.url))];
const dotnet = process.env.DNSFIND_DOTNET && process.env.DNSFIND_DOTNET_FIXTURE
  ? [process.env.DNSFIND_DOTNET, process.env.DNSFIND_DOTNET_FIXTURE]
  : undefined;

function prefix(t) {
  const root = mkdtempSync(join(tmpdir(), 'dnsfind-tests-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
}

function run(tool, root, args, hits = [], timeouts = [], terminal = '', delay = 0) {
  const trace = join(root, 'trace.txt');
  writeFileSync(trace, '');
  const [command, ...required] = tool;
  const output = spawnSync(command, [...required, ...args], {
    encoding: 'utf8', timeout: 12_000,
    env: {
      ...process.env, XDG_CACHE_HOME: root, DNSFIND_TEST_TRACE: trace,
      DNSFIND_TEST_HITS: hits.join(','), DNSFIND_TEST_TIMEOUTS: timeouts.join(','),
      DNSFIND_TEST_TERMINAL: terminal, TERM: 'xterm-256color',
      TERM_PROGRAM: terminal === 'apple' ? 'Apple_Terminal' : '',
      DNSFIND_TEST_DELAY_MS: String(delay), NO_COLOR: '',
    },
  });
  assert.ifError(output.error);
  return { ...output, queries: readFileSync(trace, 'utf8').trim().split(/\r?\n/).filter(Boolean) };
}

const implementations = [['Node.js', node]];
if (dotnet) implementations.push(['.NET', dotnet]);

for (const [name, tool] of implementations) {
  test(name + ' prints its version for -v and --version without querying DNS', (t) => {
    const root = prefix(t);
    for (const flag of ['-v', '--version']) {
      const result = run(tool, root, [flag], [], [], 'apple');
      assert.equal(result.status, 0, result.stderr);
      assert.equal(result.stdout.trim(), manifest.version);
      assert.equal(result.stderr, '');
      assert.deepEqual(result.queries, []);
    }
  });

  test(name + ' starts unnumbered and numbered FQDNs in ascending order', (t) => {
    const bare = run(tool, prefix(t), ['MYNET.COM.'], ['mynet3.com']);
    assert.equal(bare.status, 0, bare.stderr);
    assert.deepEqual(bare.queries.slice(0, 4), ['mynet1.com', 'mynet2.com', 'mynet3.com', 'mynet4.com']);
    assert.equal(bare.stdout.trim(), 'mynet3.com');
    const numbered = run(tool, prefix(t), ['mynet34.com'], ['mynet34.com']);
    assert.equal(numbered.status, 0, numbered.stderr);
    assert.deepEqual(numbered.queries.slice(0, 2), ['mynet34.com', 'mynet35.com']);
    assert.equal(numbered.queries.length, 40);
  });

  test(name + ' restarts at the highest success and ignores DNS misses and timeouts', (t) => {
    const root = prefix(t);
    assert.equal(run(tool, root, ['mynet30.com'], ['mynet31.com', 'mynet34.com']).stdout.trim(), 'mynet34.com');
    const next = run(tool, root, ['mynet.com'], ['mynet35.com'], ['mynet36.com']);
    assert.deepEqual(next.queries.slice(0, 3), ['mynet34.com', 'mynet35.com', 'mynet36.com']);
    assert.equal(next.stdout.trim(), 'mynet35.com');

    const miss = run(tool, root, ['mynet50.com']);
    assert.equal(miss.queries[0], 'mynet50.com');
    assert.equal(miss.status, 1);
    const restart = run(tool, root, ['mynet.com']);
    assert.equal(restart.queries[0], 'mynet35.com');
    assert.equal(run(tool, root, ['mynet50.com'], ['mynet51.com']).stdout.trim(), 'mynet51.com');
    assert.equal(run(tool, root, ['mynet34.com']).queries[0], 'mynet51.com');
  });

  test(name + ' searches every catalog series and resumes each independently', (t) => {
    const root = prefix(t);
    const first = run(tool, root, [], ['mikispor19.com', 'dizipal1612.com']);
    assert.equal(first.status, 0, first.stderr);
    assert.deepEqual(first.stdout.trim().split(/\r?\n/), ['mikispor19.com', 'dizipal1612.com']);
    for (const start of ['mikispor17.com', 'otobettv99.com', 'birazcikspor44.xyz', 'bosssports1089.com', 'dizipal1607.com']) {
      assert.ok(first.queries.includes(start), start);
    }
    const next = run(tool, root, []);
    assert.equal(next.queries.find((domain) => domain.startsWith('mikispor')), 'mikispor19.com');
    assert.equal(next.queries.find((domain) => domain.startsWith('dizipal')), 'dizipal1612.com');
    assert.equal(next.queries.find((domain) => domain.startsWith('otobettv')), 'otobettv99.com');
  });

  test(name + ' rejects categories, URLs and extra arguments before resolving', (t) => {
    const root = prefix(t);
    for (const args of [['spor'], ['film'], ['https://mynet.com/'], ['127.0.0.1'], ['a.com', 'b.com'], ['mynet.com\n']]) {
      const result = run(tool, root, args);
      assert.equal(result.status, 1);
      assert.deepEqual(result.queries, []);
      assert.ok(result.stderr.trim());
    }
  });

  test(name + ' groups interactive results and links only the underlined URLs', (t) => {
    const hits = ['mikispor17.com', 'dizipal1607.com', 'otobettv99.com'];
    const result = run(tool, prefix(t), [], hits, [], 'osc8');
    const title = (label) => '\x1b[1m' + label + '\x1b[0m';
    const link = (domain) => {
      const url = 'https://' + domain;
      return '\x1b]8;;' + url + '\x1b\\\x1b[4m' + url + '\x1b[0m\x1b]8;;\x1b\\';
    };
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout, [
      '', title('Film/Dizi'), '- ' + link(hits[1]),
      '', title('Canlı Maç'), '- ' + link(hits[0]), '- ' + link(hits[2]), '', '',
    ].join('\n'));
  });

  test(name + ' displays a plain URL for Apple Terminal and omits empty sections', (t) => {
    const result = run(tool, prefix(t), [], ['dizipal1607.com'], [], 'apple');
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout, '\n\x1b[1mFilm/Dizi\x1b[0m\n- https://dizipal1607.com\n\n');
  });

  test(name + ' animates interactive searches and clears the status line on completion', (t) => {
    const status = ['⠋', '⠙', '⠹'].map((icon) => '\r\x1b[90m' + icon + ' Aranıyor\x1b[0m').join('');
    const clear = '\r' + ' '.repeat('⠋ Aranıyor'.length) + '\r';
    const found = run(tool, prefix(t), [], ['dizipal1607.com'], [], 'apple', 850);
    assert.equal(found.status, 0, found.stderr);
    assert.ok(found.stderr.startsWith(status));
    assert.ok(found.stderr.endsWith(clear));
    assert.match(found.stdout, /https:\/\/dizipal1607\.com/);

    const miss = run(tool, prefix(t), ['mynet.com'], [], [], 'apple', 850);
    assert.equal(miss.status, 1);
    assert.ok(miss.stderr.startsWith(status));
    assert.ok(miss.stderr.includes(clear + 'DNS kaydı bulunamadı.'));
    assert.equal(miss.stdout, '');
  });
}

test('Node.js and .NET share successful series numbers across processes', { skip: !dotnet }, (t) => {
  const root = prefix(t);
  assert.equal(run(node, root, ['mynet34.com'], ['mynet34.com']).stdout.trim(), 'mynet34.com');
  const next = run(dotnet, root, ['mynet.com'], ['mynet35.com']);
  assert.equal(next.queries[0], 'mynet34.com');
  assert.equal(run(node, root, ['mynet.com']).queries[0], 'mynet35.com');
});
