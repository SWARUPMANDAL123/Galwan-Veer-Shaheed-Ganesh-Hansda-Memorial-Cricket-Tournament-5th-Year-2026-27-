import { NextResponse } from "next/server";
import type { Role } from "@prisma/client";
import { z } from "zod";
import { auth } from "@/auth";
import { canManageTournament } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";

const updateSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  email: z.union([z.string().email().max(254), z.literal("")]).nullable().optional(),
  phone: z.string().max(30).optional(),
  battingStyle: z.string().max(60).optional(),
  bowlingStyle: z.string().max(60).optional(),
});

type RouteContext = { params: Promise<{ id: string }> };

async function playerIsManageable(userId: string, role: Role, playerId: string) {
  if (role === "SUPER_ADMIN") return true;
  const memberships = await prisma.teamPlayer.findMany({
    where: { playerId },
    select: { team: { select: { tournamentId: true } } },
  });
  return memberships.length > 0 && (await Promise.all(
    memberships.map(({ team }) => canManageTournament(userId, role, team.tournamentId)),
  )).some(Boolean);
}

export async function PATCH(request: Request, { params }: RouteContext) {
  const user = (await auth())?.user;
  if (!user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  if (!(await playerIsManageable(user.id, user.role, id))) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const parsed = updateSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid data" }, { status: 400 });
  }
  const data = {
    ...parsed.data,
    ...(parsed.data.email !== undefined ? { email: parsed.data.email || null } : {}),
  };
  const player = await prisma.$transaction(async (tx) => {
    const updated = await tx.player.update({ where: { id }, data });
    await tx.activityLog.create({
      data: { actorId: user.id, action: "UPDATE", entityType: "Player", entityId: id },
    });
    return updated;
  });
  return NextResponse.json(player);
}

export async function DELETE(_request: Request, { params }: RouteContext) {
  const user = (await auth())?.user;
  if (!user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  if (!(await playerIsManageable(user.id, user.role, id))) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const hasMatchData = await prisma.delivery.count({ where: { OR: [{ batterId: id }, { bowlerId: id }, { dismissedPlayerId: id }] } });
  const currentMatchData = await prisma.innings.count({
    where: { OR: [{ strikerId: id }, { nonStrikerId: id }, { bowlerId: id }] },
  });
  if (hasMatchData || currentMatchData) {
    return NextResponse.json({ error: "This player appears in a scorecard and cannot be deleted" }, { status: 409 });
  }
  await prisma.$transaction(async (tx) => {
    await tx.player.delete({ where: { id } });
    await tx.activityLog.create({
      data: { actorId: user.id, action: "DELETE", entityType: "Player", entityId: id },
    });
  });
  return NextResponse.json({ ok: true });
}
