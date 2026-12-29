import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { downloadToFile, UploadError } from '../dist/index.js';

const directory = mkdtempSync(join(tmpdir(), 'download-test-'));
const run = (destination = join(directory, 'file')) =>
  downloadToFile('https://files.example/x', { allowedHosts: [/^files\.example$/], maxBytes: 10, destination });
const respond = (make: () => Promise<Response>) => void (globalThis.fetch = make as typeof fetch);

test('a failed or dropped download is an UploadError', async () => {
  respond(async () => Promise.reject(new TypeError('redirect')));
  await assert.rejects(run(), UploadError);
  respond(async () => new Response(new ReadableStream({ pull: (c) => c.error(new TypeError('dropped')) })));
  await assert.rejects(run(), UploadError);
});

test('a local write failure is not', async () => {
  respond(async () => new Response('abc'));
  await assert.rejects(run(join(directory, 'missing', 'file')), (err) => !(err instanceof UploadError));
});
