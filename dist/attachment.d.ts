import { type Download } from './download.js';
import type { FileStorage } from './storage.js';
import { type TargetOptions, type UploadTool } from './target.js';
export interface AttachmentToolOptions extends TargetOptions {
    storage: FileStorage;
    allowedHosts?: readonly RegExp[];
    download?: Download;
}
/**
 * For hosts that give the server a chat attachment as a temporary link (ChatGPT's `openai/fileParams`),
 * so the agent's sandbox needs no network.
 */
export declare function createAttachmentTool({ storage, allowedHosts, download, ...options }: AttachmentToolOptions): UploadTool;
