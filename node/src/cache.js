import { createHash } from 'node:crypto';
import { mkdir, open, readdir, readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, posix, win32 } from 'node:path';

export function cacheDirectory(platform = process.platform, env = process.env, home = homedir()) {
  const path = platform === 'win32' ? win32 : posix;
  if (path.isAbsolute(env.XDG_CACHE_HOME ?? '')) return path.join(env.XDG_CACHE_HOME, 'dnsfind');
  if (platform === 'darwin') return path.join(home, 'Library', 'Caches', 'dnsfind');
  if (platform === 'win32' && path.isAbsolute(env.LOCALAPPDATA ?? '')) return path.join(env.LOCALAPPDATA, 'dnsfind');
  return path.join(home, '.cache', 'dnsfind');
}

function seriesDirectory(root, key) {
  const digest = createHash('sha256').update(key).digest('hex');
  return join(root, 'series', digest);
}

async function ifPresent(read, fallback) {
  try {
    return await read();
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return fallback;
  }
}

export async function lastNumber(root, key, legacyName) {
  const entries = await ifPresent(() => readdir(seriesDirectory(root, key), { withFileTypes: true }), []);
  let highest = -1;
  for (const entry of entries) {
    if (entry.isFile() && /^[0-9]{1,12}$/.test(entry.name)) highest = Math.max(highest, Number(entry.name));
  }
  if (legacyName) {
    const history = await ifPresent(() => readFile(join(root, legacyName + '.txt'), 'utf8'), '');
    for (const line of history.split(/\r?\n/)) {
      if (/^[0-9]{1,12}$/.test(line)) highest = Math.max(highest, Number(line));
    }
  }
  return highest;
}

export async function saveNumber(root, key, number) {
  const dir = seriesDirectory(root, key);
  await mkdir(dir, { recursive: true });
  // Each success has its own file, so concurrent processes cannot replace a higher record.
  const marker = await open(join(dir, String(number)), 'a');
  await marker.close();
}
