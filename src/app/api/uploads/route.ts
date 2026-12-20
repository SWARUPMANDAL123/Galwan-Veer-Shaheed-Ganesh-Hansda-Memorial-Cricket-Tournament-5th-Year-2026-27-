import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { canManageTournament } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { uploadToStorage } from "@/lib/storage";
import { uploadTeamLogo } from "@/lib/vercel-blob";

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

  if (teamId && !process.env.BLOB_READ_WRITE_TOKEN) {
    return NextResponse.json(
      { error: "Team logo uploads are not configured. Set BLOB_READ_WRITE_TOKEN." },
      { status: 503 },
    );
  }

  const maxSize = teamId ? 4 * 1024 * 1024 : 5 * 1024 * 1024;
  if (file.size < 1 || file.size > maxSize) {
    return NextResponse.json(
      {
        error: teamId
          ? "Team logos must be 4 MB or smaller"
          : "Images must be 5 MB or smaller",
      },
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

  const url = teamId
    ? await uploadTeamLogo(`team-logos/${teamId}/${filename}`, bytes, file.type)
    : await uploadToStorage(filename, bytes, file.type);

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

export async function DELETE(request: Request) {
  const user = (await auth())?.user;
  if (!user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const teamId = new URL(request.url).searchParams.get("teamId");
  if (!teamId) {
    return NextResponse.json({ error: "A team is required" }, { status: 400 });
  }

  const team = await prisma.team.findUnique({
    where: { id: teamId },
    select: { tournamentId: true },
  });
  if (!team || !(await canManageTournament(user.id, user.role, team.tournamentId))) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  await prisma.team.update({ where: { id: teamId }, data: { logoUrl: null } });
  await prisma.activityLog.create({
    data: {
      actorId: user.id,
      action: "DELETE_LOGO",
      entityType: "Team",
      entityId: teamId,
    },
  });

  return NextResponse.json({ ok: true });
}
