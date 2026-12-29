import { z } from 'zod';
import { EXTENSIONS } from './content-types.js';
/** A mistake the caller can fix; its message is safe to show them. */
export class UploadError extends Error {
    name = 'UploadError';
}
const SAFE_ID = z.string().regex(/^[A-Za-z0-9_-]+$/);
export function useTargets({ targets, keyPrefix, idSchema = SAFE_ID }) {
    const names = Object.keys(targets);
    if (!names.length)
        throw new Error('At least one target is needed');
    for (const [name, target] of Object.entries(targets)) {
        const unknown = target.contentTypes.filter((type) => !Object.hasOwn(EXTENSIONS, type));
        if (unknown.length)
            throw new Error(`Target "${name}" has unsupported content types: ${unknown.join(', ')}`);
    }
    const fieldShapes = Object.assign({}, ...Object.values(targets).map((t) => t.fields ?? {}));
    return {
        idSchema,
        targetInput: z.enum(names),
        /** Every target's extra inputs, all optional. */
        fieldsShape: Object.fromEntries(Object.entries(fieldShapes).map(([key, schema]) => [key, z.optional(schema)])),
        list: Object.entries(targets)
            .map(([name, t]) => `"${name}": ${t.description} (${t.contentTypes.join(', ')}; max ${t.maxBytes} bytes)`)
            .join('. '),
        folderOf: (target, id) => [keyPrefix, target.folder(id)].filter(Boolean).join('/'),
        /** The inputs that belong to this target. */
        fieldsOf: (target, input) => Object.fromEntries(Object.keys(target.fields ?? {})
            .filter((key) => input[key] !== undefined)
            .map((key) => [key, input[key]])),
    };
}
