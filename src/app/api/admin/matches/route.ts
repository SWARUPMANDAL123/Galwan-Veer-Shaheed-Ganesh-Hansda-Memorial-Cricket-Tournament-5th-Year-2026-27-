import { Role } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/auth";
import { canManageTournament } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";

const matchSchema = z.object({
  tournamentId: z.string().min(1),
  teamAId: z.string().min(1),
  teamBId: z.string().min(1),
  scheduledAt: z.coerce.date(),
  venue: z.string().max(200).default(""),
  overs: z.coerce.number().int().min(1).max(100),
  featured: z.boolean().default(false),
});

export async function GET() {
  const user = (await auth())?.user;
  if (!user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (user.role === Role.VIEWER) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const where = user.role === Role.SUPER_ADMIN
    ? {}
    : user.role === Role.TOURNAMENT_ADMIN
      ? { tournament: { admins: { some: { userId: user.id } } } }
      : { scorers: { some: { userId: user.id } } };
  const matches = await prisma.match.findMany({
    where,
    include: {
      tournament: { select: { id: true, name: true } },
      teamA: { select: { id: true, name: true, shortName: true } },
      teamB: { select: { id: true, name: true, shortName: true } },
      innings: { include: { deliveries: true }, orderBy: { number: "asc" } },
    },
    orderBy: { scheduledAt: "desc" },
  });
  return NextResponse.json(matches);
}

export async function POST(request: Request) {
  const user = (await auth())?.user;
  if (!user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const parsed = matchSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid data" }, { status: 400 });
  }
  const data = parsed.data;
  if (data.teamAId === data.teamBId) {
    return NextResponse.json({ error: "Choose two different teams" }, { status: 400 });
  }
  if (!(await canManageTournament(user.id, user.role, data.tournamentId))) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const teams = await prisma.team.findMany({
    where: { id: { in: [data.teamAId, data.teamBId] }, tournamentId: data.tournamentId },
    select: { id: true },
  });
  if (teams.length !== 2) {
    return NextResponse.json({ error: "Both teams must belong to the selected tournament" }, { status: 400 });
  }
  const match = await prisma.$transaction(async (tx) => {
    const created = await tx.match.create({
      data,
      include: { teamA: true, teamB: true, tournament: true },
    });
    await tx.activityLog.create({
      data: { actorId: user.id, action: "CREATE", entityType: "Match", entityId: created.id },
    });
    return created;
  });
  return NextResponse.json(match, { status: 201 });
}
