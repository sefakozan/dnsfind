import assert from 'node:assert/strict';
import test from 'node:test';
import { cacheDirectory } from '../src/cache.js';

test('uses Windows local app data and handles paths with spaces', () => {
  const home = 'C:\\Users\\Test User';
  const local = home + '\\AppData\\Local';
  assert.equal(cacheDirectory('win32', { LOCALAPPDATA: local }, home), local + '\\dnsfind');
  assert.equal(cacheDirectory('win32', { LOCALAPPDATA: 'relative' }, home), home + '\\.cache\\dnsfind');
  assert.equal(cacheDirectory('win32', { XDG_CACHE_HOME: 'D:\\Cache', LOCALAPPDATA: local }, home),
    'D:\\Cache\\dnsfind');
});

test('uses the macOS user cache and respects an absolute override', () => {
  const home = '/Users/Test User';
  assert.equal(cacheDirectory('darwin', {}, home), home + '/Library/Caches/dnsfind');
  assert.equal(cacheDirectory('darwin', { XDG_CACHE_HOME: '/tmp/cache' }, home), '/tmp/cache/dnsfind');
});
