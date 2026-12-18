import { MatchStatus } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/auth";
import { canManageTournament, canScoreMatch } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";

const matchUpdateSchema = z.object({
  scheduledAt: z.coerce.date().optional(),
  venue: z.string().max(200).optional(),
  overs: z.number().int().min(1).max(100).optional(),
  featured: z.boolean().optional(),
  tossWinnerId: z.string().nullable().optional(),
  battingFirstId: z.string().nullable().optional(),
  status: z.nativeEnum(MatchStatus).optional(),
  winnerId: z.string().nullable().optional(),
  result: z.string().max(500).optional(),
});

type RouteContext = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, { params }: RouteContext) {
  const user = (await auth())?.user;
  if (!user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const match = await prisma.match.findUnique({
    where: { id },
    select: {
      tournamentId: true,
      teamAId: true,
      teamBId: true,
      status: true,
      winnerId: true,
      innings: { select: { status: true } },
    },
  });
  if (!match) return NextResponse.json({ error: "Match not found" }, { status: 404 });

  const parsed = matchUpdateSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid data" }, { status: 400 });
  }
  const changesStatus = parsed.data.status !== undefined;
  const allowed = parsed.data.status === MatchStatus.CANCELLED
    ? await canManageTournament(user.id, user.role, match.tournamentId)
    : changesStatus
      ? await canScoreMatch(user.id, user.role, id)
      : await canManageTournament(user.id, user.role, match.tournamentId);
  if (!allowed) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const allowedTransitions: Record<MatchStatus, MatchStatus[]> = {
    SCHEDULED: [MatchStatus.CANCELLED],
    LIVE: [MatchStatus.PAUSED, MatchStatus.COMPLETED, MatchStatus.CANCELLED],
    PAUSED: [MatchStatus.LIVE, MatchStatus.COMPLETED, MatchStatus.CANCELLED],
    COMPLETED: [],
    CANCELLED: [],
  };
  if (parsed.data.status && parsed.data.status !== match.status) {
    if (!allowedTransitions[match.status].includes(parsed.data.status)) {
      return NextResponse.json({ error: `Cannot change match from ${match.status} to ${parsed.data.status}` }, { status: 409 });
    }
  }
  if (parsed.data.tossWinnerId && ![match.teamAId, match.teamBId].includes(parsed.data.tossWinnerId)) {
    return NextResponse.json({ error: "Toss winner must be one of the match teams" }, { status: 400 });
  }
  if (parsed.data.battingFirstId && ![match.teamAId, match.teamBId].includes(parsed.data.battingFirstId)) {
    return NextResponse.json({ error: "Batting team must be one of the match teams" }, { status: 400 });
  }
  if (parsed.data.winnerId && ![match.teamAId, match.teamBId].includes(parsed.data.winnerId)) {
    return NextResponse.json({ error: "Winner must be one of the match teams" }, { status: 400 });
  }
  if (
    parsed.data.status === MatchStatus.COMPLETED &&
    match.innings.some((innings) => innings.status === "IN_PROGRESS")
  ) {
    return NextResponse.json({ error: "End the current innings before completing the match" }, { status: 409 });
  }
  const winnerId = parsed.data.winnerId === undefined ? match.winnerId : parsed.data.winnerId;
  const resultText = parsed.data.result ?? "";
  if (
    parsed.data.status === MatchStatus.COMPLETED &&
    !winnerId &&
    !/no result|tie/i.test(resultText)
  ) {
    return NextResponse.json({ error: "Set a winner or provide a no-result/tied result" }, { status: 400 });
  }
  const updated = await prisma.$transaction(async (tx) => {
    const result = await tx.match.update({ where: { id }, data: parsed.data });
    await tx.activityLog.create({
      data: {
        actorId: user.id,
        action: changesStatus ? `STATUS_${parsed.data.status}` : "UPDATE",
        entityType: "Match",
        entityId: id,
      },
    });
    return result;
  });
  return NextResponse.json(updated);
}

export async function DELETE(_request: Request, { params }: RouteContext) {
  const user = (await auth())?.user;
  if (!user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const match = await prisma.match.findUnique({ where: { id }, select: { tournamentId: true } });
  if (!match || !(await canManageTournament(user.id, user.role, match.tournamentId))) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  await prisma.$transaction(async (tx) => {
    await tx.match.delete({ where: { id } });
    await tx.activityLog.create({
      data: { actorId: user.id, action: "DELETE", entityType: "Match", entityId: id },
    });
  });
  return NextResponse.json({ ok: true });
}
