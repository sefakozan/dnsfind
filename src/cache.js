import { appendFile, mkdir, readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { isAbsolute, join } from 'node:path';

function cacheDirectory() {
  const configured = process.env.XDG_CACHE_HOME ?? '';
  if (isAbsolute(configured)) return join(configured, 'dnsfind');

  if (process.platform === 'darwin') return join(homedir(), 'Library', 'Caches', 'dnsfind');

  const localAppData = process.env.LOCALAPPDATA ?? '';
  if (process.platform === 'win32' && isAbsolute(localAppData)) {
    return join(localAppData, 'dnsfind');
  }
  return join(homedir(), '.cache', 'dnsfind');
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
