import { Role } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/auth";
import { canManageTournament } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";

const playerSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.union([z.string().email().max(254), z.literal("")]).optional(),
  phone: z.string().max(30).default(""),
  battingStyle: z.string().max(60).default(""),
  bowlingStyle: z.string().max(60).default(""),
  teamId: z.string().min(1),
});

export async function GET() {
  const user = (await auth())?.user;
  if (!user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (user.role === Role.VIEWER || user.role === Role.SCORER) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const players = await prisma.player.findMany({
    where: user.role === Role.SUPER_ADMIN
      ? {}
      : { teams: { some: { team: { tournament: { admins: { some: { userId: user.id } } } } } } },
    include: { teams: { include: { team: { select: { id: true, name: true, tournamentId: true } } } } },
    orderBy: { name: "asc" },
  });
  return NextResponse.json(players);
}

export async function POST(request: Request) {
  const user = (await auth())?.user;
  if (!user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const parsed = playerSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid data" }, { status: 400 });
  }
  const team = await prisma.team.findUnique({
    where: { id: parsed.data.teamId },
    select: { id: true, tournamentId: true },
  });
  if (!team || !(await canManageTournament(user.id, user.role, team.tournamentId))) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const { teamId, ...playerData } = parsed.data;
  const player = await prisma.$transaction(async (tx) => {
    const created = await tx.player.create({
      data: {
        ...playerData,
        email: playerData.email || null,
        teams: { create: { teamId } },
      },
      include: { teams: true },
    });
    await tx.activityLog.create({
      data: { actorId: user.id, action: "CREATE", entityType: "Player", entityId: created.id, details: created.name },
    });
    return created;
  });
  return NextResponse.json(player, { status: 201 });
}
