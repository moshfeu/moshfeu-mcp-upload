# moshfeu-mcp-upload

Signed-URL file upload tools for MCP servers. File bytes never pass through the agent.

1. `create_upload` returns a signed URL.
2. The agent PUTs the file to it.
3. `finalize_upload` checks the file and attaches it.

## Use

```ts
import { createUploadTools } from 'moshfeu-mcp-upload';
import { S3UploadStorage } from 'moshfeu-mcp-upload/s3';

const tools = createUploadTools({
  storage: new S3UploadStorage(() => ({ region, bucket, credentials })),
  keyPrefix: 'my-app',
  targets: {
    cover: {
      description: "a trip's cover picture; id is the trip id",
      folder: (id) => `trips/${id}`,
      contentTypes: ['image/jpeg', 'image/png'],
      maxBytes: 8 * 1024 * 1024,
      attach: (id, { url }) => setCover(id, url),
    },
  },
});
```

Each tool is `{ name, title, description, inputShape, handler }`, with `inputShape` as a Zod shape. Register them with your MCP server, and show the message of an `UploadError` to the caller.

Other storage: implement `UploadStorage`.

## Chat attachments (ChatGPT)

ChatGPT's sandbox may have no network, so it cannot PUT to a signed URL. `createAttachmentTool` takes the same `targets` and returns one tool, `upload_attachment`: ChatGPT passes a temporary link to the chat attachment ([`openai/fileParams`](https://developers.openai.com/plugins/reference)) and your server downloads and stores it.

```ts
const attachmentTool = createAttachmentTool({ storage: new S3UploadStorage(loadConfig), keyPrefix: 'my-app', targets });
```

Register the tool's `meta` as its `_meta`. The server fetches only from `allowedHosts` (default: `CHATGPT_FILE_HOSTS`), without redirects, and judges the type by the file's bytes.

## S3 setup

- IAM: `s3:PutObject` on your folder.
- Bucket policy: public `s3:GetObject` on your folder.

## Install

```bash
npm install github:moshfeu/moshfeu-mcp-upload#<commit>
```

`dist/` is committed so installing needs no build step. Keep the script named `compile`: a `build` script makes npm install devDependencies on every install. Run `npm test` and commit `dist/` with every change.
