import { Role } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/auth";
import { canManageTournament } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";

const teamSchema = z.object({
  tournamentId: z.string().min(1),
  name: z.string().trim().min(2).max(80),
  shortName: z.string().trim().min(2).max(8),
  logoUrl: z.union([z.string().url().max(2048), z.literal("")]).optional(),
});

export async function GET() {
  const user = (await auth())?.user;
  if (!user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (user.role === Role.VIEWER || user.role === Role.SCORER) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const where = user.role === Role.SUPER_ADMIN
    ? {}
    : { tournament: { admins: { some: { userId: user.id } } } };
  const teams = await prisma.team.findMany({
    where,
    include: {
      tournament: { select: { id: true, name: true } },
      players: { include: { player: true } },
      _count: { select: { homeMatches: true, awayMatches: true } },
    },
    orderBy: { name: "asc" },
  });
  return NextResponse.json(teams);
}

export async function POST(request: Request) {
  const user = (await auth())?.user;
  if (!user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const parsed = teamSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid data" }, { status: 400 });
  }
  if (!(await canManageTournament(user.id, user.role, parsed.data.tournamentId))) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const team = await prisma.$transaction(async (tx) => {
    const created = await tx.team.create({
      data: {
        ...parsed.data,
        logoUrl: parsed.data.logoUrl || null,
      },
    });
    await tx.activityLog.create({
      data: { actorId: user.id, action: "CREATE", entityType: "Team", entityId: created.id, details: created.name },
    });
    return created;
  });
  return NextResponse.json(team, { status: 201 });
}
