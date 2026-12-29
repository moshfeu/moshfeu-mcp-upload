import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sniffContentType } from '../dist/sniff.js';

const mp4 = (brand: string) => Buffer.from(`\0\0\0\x18ftyp${brand}`, 'latin1');

test('takes camera MP4 brands, not picture ones', () => {
  for (const brand of ['isom', 'mp42', 'XAVC', 'M4VH', 'M4VP']) assert.equal(sniffContentType(mp4(brand)), 'video/mp4', brand);
  for (const brand of ['heic', 'avif']) assert.equal(sniffContentType(mp4(brand)), null, brand);
});
