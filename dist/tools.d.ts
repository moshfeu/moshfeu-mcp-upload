import { z } from 'zod';
import type { UploadStorage } from './storage.js';
/** A mistake the caller can fix; its message is safe to show them. */
export declare class UploadError extends Error {
    name: string;
}
export interface UploadedFile {
    url: string;
    contentType: string;
}
/** Something files can be attached to. */
export interface UploadTarget {
    /** Shown to the agent: what this is and whose id it takes. */
    description: string;
    folder: (id: string) => string;
    contentTypes: readonly string[];
    maxBytes: number;
    /** Extra optional inputs of `finalize_upload`, passed to `attach`. */
    fields?: z.ZodRawShape;
    attach: (id: string, file: UploadedFile, fields: Record<string, unknown>) => Promise<unknown>;
}
export interface UploadToolsOptions {
    storage: UploadStorage;
    targets: Record<string, UploadTarget>;
    /** Prepended to every folder. */
    keyPrefix?: string;
    idSchema?: z.ZodType<string>;
    expiresInSeconds?: number;
}
export interface UploadTool {
    name: string;
    title: string;
    description: string;
    inputShape: z.ZodRawShape;
    handler: (args: unknown) => Promise<unknown>;
}
export declare function createUploadTools({ storage, targets, keyPrefix, idSchema, expiresInSeconds, }: UploadToolsOptions): UploadTool[];
