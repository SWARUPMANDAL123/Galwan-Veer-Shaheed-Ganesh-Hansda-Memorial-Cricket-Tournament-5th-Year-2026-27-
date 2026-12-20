import { put } from "@vercel/blob";

export async function uploadTeamLogo(
  pathname: string,
  bytes: Buffer,
  contentType: string,
): Promise<string> {
  const token = process.env.BLOB_READ_WRITE_TOKEN;
  if (!token) {
    throw new Error("Team logo storage is not configured. Set BLOB_READ_WRITE_TOKEN.");
  }

  const blob = await put(pathname, bytes, {
    access: "public",
    contentType,
    token,
  });

  return blob.url;
}
