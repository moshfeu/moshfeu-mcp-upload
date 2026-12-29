import { createWriteStream } from 'node:fs';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { UploadError } from './target.js';
/** Where ChatGPT's attachment links point. */
export const CHATGPT_FILE_HOSTS = [
    /\.oaiusercontent\.com$/,
    /\.openai\.com$/,
    // One Azure storage account per region. The name does not prove who owns it.
    /^oaisdmntpr[a-z0-9]+\.blob\.core\.windows\.net$/,
];
const TIMEOUT_MS = 120_000;
const unreachable = (cause) => {
    // fetch says why it refused only in the cause's message.
    const redirected = cause.cause?.message === 'unexpected redirect';
    const message = redirected ? 'The download link redirects, which is not allowed' : 'Could not download the file, try again';
    return new UploadError(message, { cause });
};
export const downloadToFile = async (rawUrl, { allowedHosts, maxBytes, destination }) => {
    const url = URL.canParse(rawUrl) ? new URL(rawUrl) : null;
    if (url?.protocol !== 'https:')
        throw new UploadError('download_url must be an https URL');
    if (!allowedHosts.some((host) => host.test(url.hostname))) {
        throw new UploadError(`Downloads from ${url.hostname} are not allowed`);
    }
    const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(TIMEOUT_MS) }).catch((err) => {
        throw unreachable(err);
    });
    if (!response.ok || !response.body) {
        throw new UploadError(`Could not download the file (HTTP ${response.status})`);
    }
    let size = 0;
    const limit = new Transform({
        transform(chunk, _encoding, done) {
            size += chunk.length;
            done(size > maxBytes ? new UploadError(`File is too large (max ${maxBytes} bytes)`) : null, chunk);
        },
    });
    const source = Readable.fromWeb(response.body);
    const sink = createWriteStream(destination);
    // Only a failure of the download is the caller's to retry; a full disk is the server's fault.
    // A failing pipeline errors every stream, so what matters is which one failed first.
    let failedFirst;
    source.once('error', () => (failedFirst ??= 'source'));
    sink.once('error', () => (failedFirst ??= 'sink'));
    await pipeline(source, limit, sink).catch((err) => {
        // The size limit also ends the source, so its own error comes first.
        throw err instanceof UploadError || failedFirst !== 'source' ? err : unreachable(err);
    });
    return size;
};
