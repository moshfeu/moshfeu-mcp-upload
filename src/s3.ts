import { createReadStream } from 'node:fs';
import { HeadObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import type { FileStorage, SignedUpload, StoredFile, UploadRequest, UploadStorage } from './storage.js';

export interface S3Config {
  region: string;
  bucket: string;
  credentials?: { accessKeyId: string; secretAccessKey: string };
}

/** Objects must be publicly readable (bucket policy) for `publicUrl` to work. */
export class S3UploadStorage implements UploadStorage, FileStorage {
  private cached?: { config: S3Config; client: S3Client };

  /** `loadConfig` runs on first use, so an app can start without S3 settings. */
  constructor(private readonly loadConfig: () => S3Config) {}

  private get s3() {
    if (!this.cached) {
      const config = this.loadConfig();
      const client = new S3Client({
        region: config.region,
        credentials: config.credentials,
        // Otherwise the signed URL demands the checksum of an empty body.
        requestChecksumCalculation: 'WHEN_REQUIRED',
      });
      this.cached = { config, client };
    }
    return this.cached;
  }

  async signUpload({ key, contentType, size, expiresInSeconds }: UploadRequest): Promise<SignedUpload> {
    const { client, config } = this.s3;
    const command = new PutObjectCommand({
      Bucket: config.bucket,
      Key: key,
      ContentType: contentType,
      ContentLength: size,
    });
    const url = await getSignedUrl(client, command, {
      expiresIn: expiresInSeconds,
      signableHeaders: new Set(['content-type', 'content-length']),
    });
    return { url, headers: { 'Content-Type': contentType } };
  }

  async stat(key: string): Promise<StoredFile | null> {
    const { client, config } = this.s3;
    try {
      const head = await client.send(new HeadObjectCommand({ Bucket: config.bucket, Key: key }));
      return { size: head.ContentLength ?? 0, contentType: head.ContentType ?? '' };
    } catch (err) {
      // Without s3:ListBucket, S3 answers 403 rather than 404 for a missing key.
      const status = (err as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode;
      if (status === 404 || status === 403) return null;
      throw err;
    }
  }

  async put({ key, path, size, contentType }: { key: string; path: string; size: number; contentType: string }) {
    const { client, config } = this.s3;
    const body = createReadStream(path);
    // A failed send reports it; without a listener a late stream error would end the process.
    body.on('error', () => {});
    try {
      await client.send(
        new PutObjectCommand({ Bucket: config.bucket, Key: key, Body: body, ContentLength: size, ContentType: contentType }),
      );
    } finally {
      body.destroy();
    }
  }

  publicUrl(key: string): string {
    const { bucket, region } = this.s3.config;
    return `https://${bucket}.s3.${region}.amazonaws.com/${key}`;
  }
}
