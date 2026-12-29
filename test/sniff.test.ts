import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sniffContentType } from '../dist/sniff.js';

const mp4 = (brand: string) => Buffer.from(`\0\0\0\x18ftyp${brand}`, 'latin1');

test('takes camera MP4 brands, not picture ones', () => {
  for (const brand of ['isom', 'mp42', 'XAVC', 'M4VH', 'M4VP', '3gp4', '3gp5', 'mp71']) assert.equal(sniffContentType(mp4(brand)), 'video/mp4', brand);
  for (const brand of ['heic', 'avif']) assert.equal(sniffContentType(mp4(brand)), null, brand);
});

test('takes WebM, not Matroska', () => {
  const ebml = (docType: string) => Buffer.from(`\x1a\x45\xdf\xa3\x01\0\0\x42\x82\x84${docType}`, 'latin1');
  assert.equal(sniffContentType(ebml('webm')), 'video/webm');
  assert.equal(sniffContentType(ebml('matroska')), null);
});
