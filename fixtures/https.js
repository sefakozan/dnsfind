import { EventEmitter } from 'node:events';
import { Readable } from 'node:stream';

// Adapt a test Response to the subset of node:https used by the CLI.
export function fakeGet(respond) {
  return (url, options, done) => {
    const request = new EventEmitter();
    Promise.resolve().then(() => respond(url, options)).then((page) => {
      const stream = page.body ? Readable.fromWeb(page.body) : Readable.from([]);
      done(Object.assign(stream, { statusCode: page.status, headers: Object.fromEntries(page.headers) }));
    }).catch((error) => request.emit('error', error));
    return request;
  };
}
