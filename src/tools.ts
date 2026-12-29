import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { EXTENSIONS } from './content-types.js';
import type { UploadStorage } from './storage.js';
import { UploadError, useTargets, type TargetOptions, type UploadTool } from './target.js';

export interface UploadToolsOptions extends TargetOptions {
  storage: UploadStorage;
  expiresInSeconds?: number;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function createUploadTools({ storage, expiresInSeconds = 600, ...options }: UploadToolsOptions): UploadTool[] {
  const { targets } = options;
  const { idSchema, targetInput, fieldsShape, list: targetList, folderOf, fieldsOf } = useTargets(options);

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

  const finalizeShape: z.ZodRawShape = {
    ...fieldsShape,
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

      const fields = fieldsOf(target, input);
      const url = storage.publicUrl(path);
      return { url, result: await target.attach(id, { url, contentType }, fields) };
    },
  };

  return [createUpload, finalizeUpload];
}
