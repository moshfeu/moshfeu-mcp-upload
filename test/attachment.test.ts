import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { z } from 'zod';
import { createAttachmentTool, UploadError, type FileStorage } from '../dist/index.js';

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]);
const HOST = 'https://files.oaiusercontent.com';
const FILES: Record<string, Buffer> = {
  '/png': PNG,
  '/heic': Buffer.from('\0\0\0\x18ftypheic', 'latin1'),
  '/big': Buffer.concat([PNG, Buffer.alloc(100)]),
};

globalThis.fetch = (async (url: URL) => new Response(new Uint8Array(FILES[url.pathname]!))) as typeof fetch;

function setup() {
  const stored: { key: string; size: number; bytes: Buffer }[] = [];
  const attached: unknown[] = [];
  const storage: FileStorage = {
    put: async ({ key, path, size }) => void stored.push({ key, size, bytes: readFileSync(path) }),
    publicUrl: (key) => `https://public/${key}`,
  };
  const tool = createAttachmentTool({
    storage,
    targets: {
      media: {
        description: 'media',
        folder: (id) => `media/${id}`,
        contentTypes: ['image/png', 'video/mp4'],
        maxBytes: 50,
        fields: { caption: z.string() },
        attach: async (id, file, fields) => attached.push({ id, ...file, ...fields }),
      },
    },
  });
  const send = (download_url: string, file_id = 'file_1') =>
    tool.handler({ target: 'media', id: 't1', caption: 'hi', file: { download_url, file_id } });
  return { tool, stored, attached, send };
}

test('downloads, stores and attaches a file, under the same key when repeated', async () => {
  const { tool, stored, attached, send } = setup();
  await send(`${HOST}/png`);
  await send(`${HOST}/png`);
  await send(`${HOST}/png`, 'file_2');
  const [first, again, other] = stored;
  assert.match(first!.key, /^media\/t1\/[0-9a-f-]{36}\.png$/);
  assert.deepEqual(first!.bytes, PNG);
  assert.equal(again!.key, first!.key);
  assert.notEqual(other!.key, first!.key);
  assert.deepEqual(attached[0], { id: 't1', url: `https://public/${first!.key}`, contentType: 'image/png', caption: 'hi' });
  assert.deepEqual(tool.meta, { 'openai/fileParams': ['file'] });
});

test('refuses other hosts, plain http, a wrong type and a large file', async () => {
  const { stored, send } = setup();
  await assert.rejects(send('https://169.254.169.254/png'), /not allowed/);
  await assert.rejects(send('https://someoneelse.blob.core.windows.net/png'), /not allowed/);
  await assert.rejects(send('http://files.oaiusercontent.com/png'), /https/);
  await assert.rejects(send(`${HOST}/heic`), /not one of them/);
  await assert.rejects(send(`${HOST}/big`), (err) => err instanceof UploadError && /too large/.test(err.message));
  assert.equal(stored.length, 0);
});
