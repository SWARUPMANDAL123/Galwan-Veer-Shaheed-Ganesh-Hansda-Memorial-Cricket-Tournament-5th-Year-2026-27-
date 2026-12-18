import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/auth";
import { canManageTournament } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";

const membershipSchema = z.object({
  playerId: z.string().min(1),
  jerseyNumber: z.number().int().min(0).max(999).nullable().optional(),
  isCaptain: z.boolean().optional(),
  isWicketkeeper: z.boolean().optional(),
  playingXI: z.boolean().optional(),
  substitute: z.boolean().optional(),
});

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(request: Request, { params }: RouteContext) {
  const user = (await auth())?.user;
  if (!user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id: teamId } = await params;
  const team = await prisma.team.findUnique({ where: { id: teamId }, select: { tournamentId: true } });
  if (!team || !(await canManageTournament(user.id, user.role, team.tournamentId))) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const parsed = membershipSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid data" }, { status: 400 });
  }
  const { playerId, ...updates } = parsed.data;
  const player = await prisma.player.findUnique({ where: { id: playerId }, select: { id: true } });
  if (!player) return NextResponse.json({ error: "Player not found" }, { status: 404 });
  if (updates.playingXI) {
    const existing = await prisma.teamPlayer.findUnique({
      where: { teamId_playerId: { teamId, playerId } },
      select: { playingXI: true },
    });
    const selectedCount = await prisma.teamPlayer.count({ where: { teamId, playingXI: true } });
    if (!existing?.playingXI && selectedCount >= 11) {
      return NextResponse.json({ error: "A playing XI can contain at most 11 players" }, { status: 409 });
    }
  }
  const rosterUpdates = {
    ...updates,
    ...(updates.playingXI ? { substitute: false } : {}),
    ...(updates.substitute ? { playingXI: false } : {}),
  };

  const membership = await prisma.$transaction(async (tx) => {
    if (rosterUpdates.isCaptain) await tx.teamPlayer.updateMany({ where: { teamId }, data: { isCaptain: false } });
    if (rosterUpdates.isWicketkeeper) await tx.teamPlayer.updateMany({ where: { teamId }, data: { isWicketkeeper: false } });
    const result = await tx.teamPlayer.upsert({
      where: { teamId_playerId: { teamId, playerId } },
      create: { teamId, playerId, ...rosterUpdates },
      update: rosterUpdates,
      include: { player: true },
    });
    await tx.activityLog.create({
      data: { actorId: user.id, action: "UPDATE_ROSTER", entityType: "Team", entityId: teamId, details: playerId },
    });
    return result;
  });
  return NextResponse.json(membership);
}

export async function DELETE(request: Request, { params }: RouteContext) {
  const user = (await auth())?.user;
  if (!user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id: teamId } = await params;
  const team = await prisma.team.findUnique({ where: { id: teamId }, select: { tournamentId: true } });
  if (!team || !(await canManageTournament(user.id, user.role, team.tournamentId))) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const playerId = new URL(request.url).searchParams.get("playerId");
  if (!playerId) return NextResponse.json({ error: "playerId is required" }, { status: 400 });
  await prisma.$transaction(async (tx) => {
    await tx.teamPlayer.delete({ where: { teamId_playerId: { teamId, playerId } } });
    await tx.activityLog.create({
      data: { actorId: user.id, action: "REMOVE_PLAYER", entityType: "Team", entityId: teamId, details: playerId },
    });
  });
  return NextResponse.json({ ok: true });
}
