import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/auth";
import { canManageTournament } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { getTournamentStandingsById } from "@/lib/standings";

const overrideSchema = z.object({
  teamId: z.string().min(1),
  pointsDelta: z.number().int().min(-100).max(100),
  reason: z.string().trim().min(5).max(500),
});

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_request: Request, { params }: RouteContext) {
  const user = (await auth())?.user;
  if (!user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  if (!(await canManageTournament(user.id, user.role, id))) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const data = await getTournamentStandingsById(id);
  if (!data) return NextResponse.json({ error: "Tournament not found" }, { status: 404 });
  const overrides = await prisma.standingOverride.findMany({
    where: { tournamentId: id },
    orderBy: { createdAt: "desc" },
  });
  return NextResponse.json({ ...data, overrides });
}

export async function POST(request: Request, { params }: RouteContext) {
  const user = (await auth())?.user;
  if (!user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id: tournamentId } = await params;
  if (!(await canManageTournament(user.id, user.role, tournamentId))) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const parsed = overrideSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid data" }, { status: 400 });
  }
  const team = await prisma.team.findFirst({
    where: { id: parsed.data.teamId, tournamentId },
    select: { id: true },
  });
  if (!team) return NextResponse.json({ error: "Team does not belong to this tournament" }, { status: 400 });
  const override = await prisma.$transaction(async (tx) => {
    const created = await tx.standingOverride.create({
      data: { ...parsed.data, tournamentId, actorId: user.id },
    });
    await tx.activityLog.create({
      data: {
        actorId: user.id,
        action: "STANDINGS_OVERRIDE",
        entityType: "Tournament",
        entityId: tournamentId,
        details: `${parsed.data.teamId}: ${parsed.data.pointsDelta}; ${parsed.data.reason}`,
      },
    });
    return created;
  });
  return NextResponse.json(override, { status: 201 });
}
