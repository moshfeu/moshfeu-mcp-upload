import { z } from 'zod';
import { EXTENSIONS } from './content-types.js';

/** A mistake the caller can fix; its message is safe to show them. */
export class UploadError extends Error {
  override name = 'UploadError';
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

const SAFE_ID = z.string().regex(/^[A-Za-z0-9_-]+$/);

export function useTargets({ targets, keyPrefix, idSchema = SAFE_ID }: TargetOptions) {
  const names = Object.keys(targets);
  if (!names.length) throw new Error('At least one target is needed');
  for (const [name, target] of Object.entries(targets)) {
    const unknown = target.contentTypes.filter((type) => !Object.hasOwn(EXTENSIONS, type));
    if (unknown.length) throw new Error(`Target "${name}" has unsupported content types: ${unknown.join(', ')}`);
  }
  const fieldShapes: z.ZodRawShape = Object.assign({}, ...Object.values(targets).map((t) => t.fields ?? {}));

  return {
    idSchema,
    targetInput: z.enum(names as [string, ...string[]]),
    /** Every target's extra inputs, all optional. */
    fieldsShape: Object.fromEntries(
      Object.entries(fieldShapes).map(([key, schema]) => [key, z.optional(schema)]),
    ) as z.ZodRawShape,
    list: Object.entries(targets)
      .map(([name, t]) => `"${name}": ${t.description} (${t.contentTypes.join(', ')}; max ${t.maxBytes} bytes)`)
      .join('. '),
    folderOf: (target: UploadTarget, id: string) => [keyPrefix, target.folder(id)].filter(Boolean).join('/'),
    /** The inputs that belong to this target. */
    fieldsOf: (target: UploadTarget, input: Record<string, unknown>) =>
      Object.fromEntries(
        Object.keys(target.fields ?? {})
          .filter((key) => input[key] !== undefined)
          .map((key) => [key, input[key]]),
      ),
  };
}
