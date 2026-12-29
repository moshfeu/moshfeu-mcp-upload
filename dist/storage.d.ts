export interface UploadRequest {
    key: string;
    contentType: string;
    size: number;
    expiresInSeconds: number;
}
export interface SignedUpload {
    url: string;
    headers: Record<string, string>;
}
export interface StoredFile {
    size: number;
    contentType: string;
}
/** Where uploaded files live. Implement this to use another storage. */
export interface UploadStorage {
    signUpload(request: UploadRequest): Promise<SignedUpload>;
    /** null when nothing was uploaded at `key`. */
    stat(key: string): Promise<StoredFile | null>;
    publicUrl(key: string): string;
}
/** Stores a file the server itself holds, for hosts that hand it over instead of uploading it. */
export interface FileStorage {
    put(request: {
        key: string;
        path: string;
        size: number;
        contentType: string;
    }): Promise<void>;
    publicUrl(key: string): string;
}
