import { appendFile, mkdir, readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, posix, win32 } from 'node:path';

export function cacheDirectory(platform = process.platform, env = process.env, home = homedir()) {
  const path = platform === 'win32' ? win32 : posix;
  if (path.isAbsolute(env.XDG_CACHE_HOME ?? '')) return path.join(env.XDG_CACHE_HOME, 'dnsfind');
  if (platform === 'darwin') return path.join(home, 'Library', 'Caches', 'dnsfind');
  if (platform === 'win32' && path.isAbsolute(env.LOCALAPPDATA ?? '')) {
    return path.join(env.LOCALAPPDATA, 'dnsfind');
  }
  return path.join(home, '.cache', 'dnsfind');
}

export async function lastKnownNumber(site, initial) {
  try {
    const history = await readFile(join(cacheDirectory(), site + '.txt'), 'utf8');
    let latest = initial;
    for (const [number] of history.matchAll(/^\d{1,12}$/gm)) {
      latest = Math.max(latest, Number(number));
    }
    return latest;
  } catch {
    return initial;
  }
}

export async function rememberNumber(site, previous, current) {
  if (current <= previous) return;

  const directory = cacheDirectory();
  try {
    await mkdir(directory, { recursive: true });
    // Append updates so concurrent runs cannot overwrite a newer number.
    await appendFile(join(directory, site + '.txt'), String(current) + '\n');
  } catch {
    // A cache write failure does not invalidate the current result.
  }
}
