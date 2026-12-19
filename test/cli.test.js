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
