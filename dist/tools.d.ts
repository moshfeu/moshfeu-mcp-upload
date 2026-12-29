import type { UploadStorage } from './storage.js';
import { type TargetOptions, type UploadTool } from './target.js';
export interface UploadToolsOptions extends TargetOptions {
    storage: UploadStorage;
    expiresInSeconds?: number;
}
export declare function createUploadTools({ storage, expiresInSeconds, ...options }: UploadToolsOptions): UploadTool[];
