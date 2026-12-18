import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { canManageTournament } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { uploadToStorage } from "@/lib/storage";

export const runtime = "nodejs";

const imageTypes = new Map([
  [
    "image/jpeg",
    {
      extension: "jpg",
      signature: (bytes: Buffer) =>
        bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff,
    },
  ],
  [
    "image/png",
    {
      extension: "png",
      signature: (bytes: Buffer) =>
        bytes.subarray(0, 8).equals(
          Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
        ),
    },
  ],
  [
    "image/gif",
    {
      extension: "gif",
      signature: (bytes: Buffer) =>
        ["GIF87a", "GIF89a"].includes(bytes.subarray(0, 6).toString()),
    },
  ],
  [
    "image/webp",
    {
      extension: "webp",
      signature: (bytes: Buffer) =>
        bytes.subarray(0, 4).toString() === "RIFF" &&
        bytes.subarray(8, 12).toString() === "WEBP",
    },
  ],
]);

export async function POST(request: Request) {
  const user = (await auth())?.user;
  if (!user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const form = await request.formData();
  const file = form.get("file");
  const tournamentIdValue = form.get("tournamentId");
  const teamIdValue = form.get("teamId");
  const tournamentId =
    typeof tournamentIdValue === "string" ? tournamentIdValue : "";
  const teamId =
    typeof teamIdValue === "string" ? teamIdValue : undefined;

  if (!(file instanceof File) || !tournamentId) {
    return NextResponse.json(
      { error: "An image file and tournament are required" },
      { status: 400 },
    );
  }

  if (!(await canManageTournament(user.id, user.role, tournamentId))) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  if (
    teamId &&
    !(await prisma.team.findFirst({
      where: { id: teamId, tournamentId },
      select: { id: true },
    }))
  ) {
    return NextResponse.json(
      { error: "Team does not belong to this tournament" },
      { status: 400 },
    );
  }

  if (file.size < 1 || file.size > 5 * 1024 * 1024) {
    return NextResponse.json(
      { error: "Images must be 5 MB or smaller" },
      { status: 400 },
    );
  }

  const image = imageTypes.get(file.type);
  if (!image) {
    return NextResponse.json(
      { error: "Use a JPEG, PNG, GIF or WebP image" },
      { status: 400 },
    );
  }

  const bytes = Buffer.from(await file.arrayBuffer());
  if (!image.signature(bytes)) {
    return NextResponse.json(
      { error: "Image file contents do not match its format" },
      { status: 400 },
    );
  }

  const filename = `${randomUUID()}.${image.extension}`;

  // Upload to Neon object storage (S3-compatible)
  const url = await uploadToStorage(filename, bytes, file.type);

  if (teamId) {
    await prisma.team.update({ where: { id: teamId }, data: { logoUrl: url } });
  }
  if (!teamId && form.get("tournamentLogo") === "true") {
    await prisma.tournament.update({
      where: { id: tournamentId },
      data: { logoUrl: url },
    });
  }
  if (!teamId && form.get("tournamentBanner") === "true") {
    await prisma.tournament.update({
      where: { id: tournamentId },
      data: { bannerUrl: url },
    });
  }

  await prisma.activityLog.create({
    data: {
      actorId: user.id,
      action: "UPLOAD_IMAGE",
      entityType: teamId ? "Team" : "Tournament",
      entityId: teamId || tournamentId,
    },
  });

  return NextResponse.json({ url }, { status: 201 });
}
