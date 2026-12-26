import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { EXTENSIONS } from './content-types.js';
import type { UploadStorage } from './storage.js';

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

const SAFE_ID = z.string().regex(/^[A-Za-z0-9_-]+$/);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function createUploadTools({
  storage,
  targets,
  keyPrefix,
  idSchema = SAFE_ID,
  expiresInSeconds = 600,
}: UploadToolsOptions): UploadTool[] {
  const names = Object.keys(targets);
  if (!names.length) throw new Error('createUploadTools needs at least one target');
  for (const [name, target] of Object.entries(targets)) {
    const unknown = target.contentTypes.filter((type) => !Object.hasOwn(EXTENSIONS, type));
    if (unknown.length) throw new Error(`Target "${name}" has unsupported content types: ${unknown.join(', ')}`);
  }

  const targetInput = z.enum(names as [string, ...string[]]);
  const folderOf = (target: UploadTarget, id: string) =>
    [keyPrefix, target.folder(id)].filter(Boolean).join('/');
  const targetList = Object.entries(targets)
    .map(([name, t]) => `"${name}": ${t.description} (${t.contentTypes.join(', ')}; max ${t.maxBytes} bytes)`)
    .join('. ');

  const createShape = {
    target: targetInput.describe('What the file is for'),
    id: idSchema.describe('Id of the thing the file is attached to'),
    content_type: z.string().describe("The file's MIME type"),
    size: z.number().int().positive().describe("The file's exact size in bytes"),
  };
  const createInput = z.object(createShape);

  const createUpload: UploadTool = {
    name: 'create_upload',
    title: 'Create Upload',
    description:
      'Step 1 of 3 for uploading a file the user sent or that you have locally (never paste file bytes into a tool call). ' +
      'Returns a signed uploadUrl, the headers to send and a path. Step 2: HTTP PUT the raw bytes to uploadUrl with those headers ' +
      '(a shell: curl --upload-file). Step 3: call finalize_upload with the same target and id, and the path. ' +
      `If you cannot PUT bytes, tell the user. Targets: ${targetList}.`,
    inputShape: createShape,
    handler: async (args) => {
      const { target: name, id, content_type, size } = createInput.parse(args);
      const target = targets[name]!;
      if (!target.contentTypes.includes(content_type)) {
        throw new UploadError(`"${name}" takes ${target.contentTypes.join(', ')}, not ${content_type}`);
      }
      if (size > target.maxBytes) {
        throw new UploadError(`File is too large: ${size} bytes (max ${target.maxBytes})`);
      }
      const path = `${folderOf(target, id)}/${randomUUID()}.${EXTENSIONS[content_type]}`;
      const signed = await storage.signUpload({ key: path, contentType: content_type, size, expiresInSeconds });
      return { uploadUrl: signed.url, method: 'PUT', headers: signed.headers, path, expiresInSeconds };
    },
  };

  const fieldShapes: z.ZodRawShape = Object.assign(
    {},
    ...Object.values(targets).map((t) => t.fields ?? {}),
  );
  const finalizeShape: z.ZodRawShape = {
    ...Object.fromEntries(Object.entries(fieldShapes).map(([key, schema]) => [key, z.optional(schema)])),
    target: targetInput.describe('Same as in create_upload'),
    id: idSchema.describe('Same as in create_upload'),
    path: z.string().describe('path returned by create_upload'),
  };
  const finalizeInput = z.object(finalizeShape);

  const finalizeUpload: UploadTool = {
    name: 'finalize_upload',
    title: 'Finalize Upload',
    description: 'Step 3 of create_upload: after the file was PUT to uploadUrl, checks it and attaches it.',
    inputShape: finalizeShape,
    handler: async (args) => {
      const input = finalizeInput.parse(args) as Record<string, unknown>;
      const name = input.target as string;
      const id = input.id as string;
      const path = input.path as string;
      const target = targets[name]!;

      // Only a file create_upload could have named for this very target and id.
      const prefix = `${folderOf(target, id)}/`;
      const [stem, extension, ...rest] = path.slice(prefix.length).split('.');
      const contentType = target.contentTypes.find((type) => EXTENSIONS[type] === extension);
      if (!path.startsWith(prefix) || rest.length || !UUID.test(stem ?? '') || !contentType) {
        throw new UploadError('path was not returned by create_upload for this target and id');
      }

      const stored = await storage.stat(path);
      if (!stored) throw new UploadError('No file found at that path (did the PUT succeed?)');
      if (stored.contentType !== contentType || stored.size > target.maxBytes) {
        throw new UploadError('The uploaded file does not match what was requested');
      }

      const fields = Object.fromEntries(
        Object.keys(target.fields ?? {})
          .filter((key) => input[key] !== undefined)
          .map((key) => [key, input[key]]),
      );
      const url = storage.publicUrl(path);
      return { url, result: await target.attach(id, { url, contentType }, fields) };
    },
  };

  return [createUpload, finalizeUpload];
}
