/** Where ChatGPT's attachment links point. */
export declare const CHATGPT_FILE_HOSTS: readonly RegExp[];
export interface DownloadOptions {
    /** The server fetches the URL itself, so only these hosts are allowed. */
    allowedHosts: readonly RegExp[];
    maxBytes: number;
    destination: string;
}
/** Saves the file at `rawUrl` to `destination` and returns its size. */
export type Download = (rawUrl: string, options: DownloadOptions) => Promise<number>;
export declare const downloadToFile: Download;
