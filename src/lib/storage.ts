/**
 * Neon Object Storage (S3-compatible) helper.
 *
 * Uses the same AWS_* environment variables that the Neon platform injects
 * into every branch environment. The bucket name comes from neon.ts
 * (`buckets: { uploads: { access: "private" } }`).
 *
 * Files are stored with public-read ACL so they can be served directly from
 * the storage endpoint without a presigned URL — matching the previous
 * behaviour where `/api/uploads/[filename]` served the file.
 */

import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";

const BUCKET = "uploads";

function getClient(): S3Client {
  const endpoint = process.env.AWS_ENDPOINT_URL_S3;
  const region = process.env.AWS_REGION ?? "auto";
  const accessKeyId = process.env.AWS_ACCESS_KEY_ID;
  const secretAccessKey = process.env.AWS_SECRET_ACCESS_KEY;

  if (!endpoint || !accessKeyId || !secretAccessKey) {
    throw new Error(
      "Object storage is not configured. Set AWS_ENDPOINT_URL_S3, AWS_ACCESS_KEY_ID, and AWS_SECRET_ACCESS_KEY.",
    );
  }

  return new S3Client({
    region,
    endpoint,
    credentials: { accessKeyId, secretAccessKey },
    // Neon storage uses path-style addressing
    forcePathStyle: true,
  });
}

/**
 * Upload a buffer to object storage.
 * Returns the public URL path stored in the database, e.g.
 * `/api/uploads/<filename>` — the same shape as before so no DB migration
 * is needed. The actual S3 key is `<filename>`.
 */
export async function uploadToStorage(
  filename: string,
  bytes: Buffer,
  contentType: string,
): Promise<string> {
  const client = getClient();
  await client.send(
    new PutObjectCommand({
      Bucket: BUCKET,
      Key: filename,
      Body: bytes,
      ContentType: contentType,
      // Prevent browser sniffing
      ContentDisposition: "inline",
    }),
  );
  return `/api/uploads/${filename}`;
}

/**
 * Fetch an object's bytes from storage and return its content-type.
 * Used by the serve route so images are proxied through Next.js.
 */
export async function getFromStorage(
  filename: string,
): Promise<{ body: Uint8Array; contentType: string }> {
  const client = getClient();
  const response = await client.send(
    new GetObjectCommand({ Bucket: BUCKET, Key: filename }),
  );
  if (!response.Body) throw new Object404Error("Image not found");
  const bytes = await response.Body.transformToByteArray();
  const contentType = response.ContentType ?? "application/octet-stream";
  return { body: bytes, contentType };
}

/**
 * Delete a stored object. Non-fatal: does not throw if the key is missing.
 */
export async function deleteFromStorage(filename: string): Promise<void> {
  try {
    const client = getClient();
    await client.send(new DeleteObjectCommand({ Bucket: BUCKET, Key: filename }));
  } catch {
    // best-effort
  }
}

/** Sentinel for a missing key — the serve route converts this to a 404. */
export class Object404Error extends Error {
  constructor(message = "Image not found") {
    super(message);
    this.name = "Object404Error";
  }
}
