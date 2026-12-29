import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { downloadToFile, UploadError } from '../dist/index.js';

const directory = mkdtempSync(join(tmpdir(), 'download-test-'));
const run = (destination = join(directory, 'file'), maxBytes = 10) =>
  downloadToFile('https://files.example/x', { allowedHosts: [/^files\.example$/], maxBytes, destination });
const respond = (make: () => Promise<Response>) => void (globalThis.fetch = make as typeof fetch);

test('a failed or dropped download is an UploadError', async () => {
  respond(async () => Promise.reject(new TypeError('redirect')));
  await assert.rejects(run(), (err) => err instanceof UploadError && err.cause instanceof TypeError);
  respond(async () => new Response(new ReadableStream({ pull: (c) => c.error(new TypeError('dropped')) })));
  await assert.rejects(run(), UploadError);
});

test('a redirect is not worth a retry', async () => {
  respond(async () => Promise.reject(new TypeError('fetch failed', { cause: new Error('unexpected redirect') })));
  await assert.rejects(run(), /redirects/);
});

test('a local write failure is not', async () => {
  // Many chunks, so the body is still being read when the write fails.
  respond(async () => new Response(new ReadableStream({ pull: (c) => c.enqueue(new Uint8Array(2)) })));
  await assert.rejects(run(join(directory, 'missing', 'file'), 1e9), (err) => !(err instanceof UploadError));
});
