import assert from 'node:assert/strict';
import { test } from 'node:test';
import { z } from 'zod';
import { createUploadTools, UploadError, type StoredFile, type UploadStorage } from '../dist/index.js';
import { S3UploadStorage } from '../dist/s3.js';

function setup() {
  const files = new Map<string, StoredFile>();
  const attached: unknown[] = [];
  const storage: UploadStorage = {
    signUpload: async ({ key }) => ({ url: `https://signed/${key}`, headers: {} }),
    stat: async (key) => files.get(key) ?? null,
    publicUrl: (key) => `https://public/${key}`,
  };
  const [create, finalize] = createUploadTools({
    storage,
    keyPrefix: 'app',
    targets: {
      cover: {
        description: 'a cover',
        folder: (id) => `trips/${id}`,
        contentTypes: ['image/png'],
        maxBytes: 100,
        fields: { caption: z.string() },
        attach: async (id, file, fields) => attached.push({ id, ...file, ...fields }),
      },
    },
  });
  const request = { target: 'cover', id: 't1', content_type: 'image/png', size: 10 };
  return { files, attached, create: create!, finalize: finalize!, request };
}

test('uploads and attaches a file', async () => {
  const { files, attached, create, finalize, request } = setup();
  const { path } = (await create.handler(request)) as { path: string };
  assert.match(path, /^app\/trips\/t1\/[0-9a-f-]{36}\.png$/);
  files.set(path, { size: 10, contentType: 'image/png' });
  await finalize.handler({ target: 'cover', id: 't1', path, caption: 'hi' });
  assert.deepEqual(attached, [{ id: 't1', url: `https://public/${path}`, contentType: 'image/png', caption: 'hi' }]);
});

test('refuses a wrong type, a large file and an unsafe id', async () => {
  const { create, request } = setup();
  await assert.rejects(create.handler({ ...request, content_type: 'image/gif' }), UploadError);
  await assert.rejects(create.handler({ ...request, size: 101 }), UploadError);
  await assert.rejects(create.handler({ ...request, id: '../x' }));
});

test('refuses a path of another id, a missing file and a mismatched one', async () => {
  const { files, attached, create, finalize, request } = setup();
  const { path } = (await create.handler(request)) as { path: string };
  await assert.rejects(finalize.handler({ target: 'cover', id: 't1', path }), /No file found/);
  files.set(path, { size: 10, contentType: 'text/html' });
  await assert.rejects(finalize.handler({ target: 'cover', id: 't1', path }), /does not match/);
  await assert.rejects(finalize.handler({ target: 'cover', id: 't2', path }), /not returned/);
  await assert.rejects(finalize.handler({ target: 'cover', id: 't1', path: `${path}/../x.png` }), /not returned/);
  assert.equal(attached.length, 0);
});

test('S3 signs the type and length, and no checksum', async () => {
  const storage = new S3UploadStorage(() => ({
    region: 'il-central-1',
    bucket: 'b',
    credentials: { accessKeyId: 'k', secretAccessKey: 's' },
  }));
  const { url } = await storage.signUpload({ key: 'a/b.png', contentType: 'image/png', size: 5, expiresInSeconds: 60 });
  const signed = new URL(url);
  assert.equal(signed.searchParams.get('X-Amz-SignedHeaders'), 'content-length;content-type;host');
  assert.doesNotMatch(url, /checksum/i);
});
