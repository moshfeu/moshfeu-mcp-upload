const startsWith = (bytes: Buffer, ...values: number[]) => values.every((value, i) => bytes[i] === value);
const text = (bytes: Buffer, from: number, to: number) => bytes.toString('latin1', from, to);

/** MP4 shares its container with HEIC and AVIF pictures, so only video brands count. */
const MP4_BRANDS = /^(isom|iso[2-9]|mp4[12]|avc1|M4V |M4VH|M4VP|MSNV|XAVC|dash|3gp\d|mp71)$/;

const SIGNATURES: Record<string, (bytes: Buffer) => boolean> = {
  'image/jpeg': (b) => startsWith(b, 0xff, 0xd8, 0xff),
  'image/png': (b) => startsWith(b, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a),
  'image/webp': (b) => text(b, 0, 4) === 'RIFF' && text(b, 8, 12) === 'WEBP',
  'image/gif': (b) => /^GIF8[79]a/.test(text(b, 0, 6)),
  'video/mp4': (b) => text(b, 4, 8) === 'ftyp' && MP4_BRANDS.test(text(b, 8, 12)),
  'video/quicktime': (b) => text(b, 4, 8) === 'ftyp' && text(b, 8, 12) === 'qt  ',
  // Matroska starts the same way; only the DocType that follows tells them apart.
  'video/webm': (b) => startsWith(b, 0x1a, 0x45, 0xdf, 0xa3) && b.includes('webm'),
  'application/pdf': (b) => text(b, 0, 5) === '%PDF-',
};

/** Judges by the first bytes: the type a client declares is not trusted. */
export function sniffContentType(head: Buffer): string | null {
  return Object.keys(SIGNATURES).find((type) => SIGNATURES[type]!(head)) ?? null;
}
