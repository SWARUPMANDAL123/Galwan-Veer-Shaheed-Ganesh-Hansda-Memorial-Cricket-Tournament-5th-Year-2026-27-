import { NextResponse } from "next/server";
import { getFromStorage, Object404Error } from "@/lib/storage";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ filename: string }> };

export async function GET(_request: Request, { params }: RouteContext) {
  const { filename } = await params;

  // Validate filename format before hitting storage
  if (!/^[0-9a-f-]{36}\.(jpg|png|gif|webp)$/.test(filename)) {
    return NextResponse.json({ error: "Image not found" }, { status: 404 });
  }

  try {
    const { body, contentType } = await getFromStorage(filename);
    return new NextResponse(Buffer.from(body), {
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "public, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    if (
      error instanceof Object404Error ||
      // S3 NoSuchKey
      (error instanceof Error && error.name === "NoSuchKey")
    ) {
      return NextResponse.json({ error: "Image not found" }, { status: 404 });
    }
    throw error;
  }
}
