import { createHash } from 'node:crypto';
import { mkdtemp, open, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod';
import { EXTENSIONS } from './content-types.js';
import { CHATGPT_FILE_HOSTS, downloadToFile, type Download } from './download.js';
import { sniffContentType } from './sniff.js';
import type { FileStorage } from './storage.js';
import { UploadError, useTargets, type TargetOptions, type UploadTool } from './target.js';

export interface AttachmentToolOptions extends TargetOptions {
  storage: FileStorage;
  allowedHosts?: readonly RegExp[];
  download?: Download;
}

/** The exact shape ChatGPT requires of a file input: all four properties, two of them required. */
const FILE = z.strictObject({
  download_url: z.string(),
  file_id: z.string(),
  mime_type: z.string().optional(),
  file_name: z.string().optional(),
});

/** UUID-shaped and stable, so a repeated call for the same file lands on the same object. */
function stableName(...parts: string[]): string {
  const hex = createHash('sha256').update(JSON.stringify(parts)).digest('hex');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20, 32)].join('-');
}

async function readHead(path: string): Promise<Buffer> {
  const file = await open(path);
  try {
    const { buffer, bytesRead } = await file.read(Buffer.alloc(16), 0, 16, 0);
    return buffer.subarray(0, bytesRead);
  } finally {
    await file.close();
  }
}

/**
 * For hosts that give the server a chat attachment as a temporary link (ChatGPT's `openai/fileParams`),
 * so the agent's sandbox needs no network.
 */
export function createAttachmentTool({
  storage,
  allowedHosts = CHATGPT_FILE_HOSTS,
  download = downloadToFile,
  ...options
}: AttachmentToolOptions): UploadTool {
  const { targets } = options;
  const { idSchema, targetInput, fieldsShape, list, folderOf, fieldsOf } = useTargets(options);
  const inputShape: z.ZodRawShape = {
    ...fieldsShape,
    file: FILE.describe('The file the user added to the chat'),
    target: targetInput.describe('What the file is for'),
    id: idSchema.describe('Id of the thing the file is attached to'),
  };
  const inputSchema = z.object(inputShape);

  return {
    name: 'upload_attachment',
    title: 'Upload Attachment',
    description:
      'ChatGPT only: attaches a file the user added to the chat, in one call. Prefer it over create_upload in ChatGPT. ' +
      `Targets: ${list}.`,
    inputShape,
    meta: { 'openai/fileParams': ['file'] },
    handler: async (args) => {
      const input = inputSchema.parse(args) as Record<string, unknown>;
      const name = input.target as string;
      const id = input.id as string;
      const file = input.file as z.infer<typeof FILE>;
      const target = targets[name]!;

      const directory = await mkdtemp(join(tmpdir(), 'upload-'));
      try {
        const path = join(directory, 'file');
        const size = await download(file.download_url, { allowedHosts, maxBytes: target.maxBytes, destination: path });
        const contentType = sniffContentType(await readHead(path));
        if (!contentType || !target.contentTypes.includes(contentType)) {
          throw new UploadError(`"${name}" takes ${target.contentTypes.join(', ')}, and the file is not one of them`);
        }
        const key = `${folderOf(target, id)}/${stableName(name, id, file.file_id)}.${EXTENSIONS[contentType]}`;
        await storage.put({ key, path, size, contentType });
        const url = storage.publicUrl(key);
        return { url, result: await target.attach(id, { url, contentType }, fieldsOf(target, input)) };
      } finally {
        await rm(directory, { recursive: true, force: true });
      }
    },
  };
}
