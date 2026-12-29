import type { FileStorage, SignedUpload, StoredFile, UploadRequest, UploadStorage } from './storage.js';
export interface S3Config {
    region: string;
    bucket: string;
    credentials?: {
        accessKeyId: string;
        secretAccessKey: string;
    };
}
/** Objects must be publicly readable (bucket policy) for `publicUrl` to work. */
export declare class S3UploadStorage implements UploadStorage, FileStorage {
    private readonly loadConfig;
    private cached?;
    /** `loadConfig` runs on first use, so an app can start without S3 settings. */
    constructor(loadConfig: () => S3Config);
    private get s3();
    signUpload({ key, contentType, size, expiresInSeconds }: UploadRequest): Promise<SignedUpload>;
    stat(key: string): Promise<StoredFile | null>;
    put({ key, path, size, contentType }: {
        key: string;
        path: string;
        size: number;
        contentType: string;
    }): Promise<void>;
    publicUrl(key: string): string;
}
