import { z } from 'zod';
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
export interface UploadTool {
    name: string;
    title: string;
    description: string;
    inputShape: z.ZodRawShape;
    /** Host-specific tool metadata, to register as `_meta`. */
    meta?: Record<string, unknown>;
    handler: (args: unknown) => Promise<unknown>;
}
/** What every tool factory needs to know about the targets. */
export interface TargetOptions {
    targets: Record<string, UploadTarget>;
    /** Prepended to every folder. */
    keyPrefix?: string;
    idSchema?: z.ZodType<string>;
}
export declare function useTargets({ targets, keyPrefix, idSchema }: TargetOptions): {
    idSchema: z.ZodType<string, unknown, z.core.$ZodTypeInternals<string, unknown>>;
    targetInput: z.ZodEnum<{
        [x: string]: string;
    }>;
    /** Every target's extra inputs, all optional. */
    fieldsShape: z.ZodRawShape;
    list: string;
    folderOf: (target: UploadTarget, id: string) => string;
    /** The inputs that belong to this target. */
    fieldsOf: (target: UploadTarget, input: Record<string, unknown>) => {
        [k: string]: unknown;
    };
};
