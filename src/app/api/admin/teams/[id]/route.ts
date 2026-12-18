import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/auth";
import { canManageTournament } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";

const updateSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  shortName: z.string().trim().min(2).max(8).optional(),
  logoUrl: z.union([z.string().url().max(2048), z.literal("")]).optional(),
});

type RouteContext = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, { params }: RouteContext) {
  const user = (await auth())?.user;
  if (!user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const team = await prisma.team.findUnique({ where: { id }, select: { tournamentId: true } });
  if (!team || !(await canManageTournament(user.id, user.role, team.tournamentId))) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const parsed = updateSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid data" }, { status: 400 });
  }
  const data = {
    ...parsed.data,
    ...(parsed.data.logoUrl !== undefined ? { logoUrl: parsed.data.logoUrl || null } : {}),
  };
  const updated = await prisma.team.update({ where: { id }, data });
  await prisma.activityLog.create({
    data: { actorId: user.id, action: "UPDATE", entityType: "Team", entityId: id },
  });
  return NextResponse.json(updated);
}

export async function DELETE(_request: Request, { params }: RouteContext) {
  const user = (await auth())?.user;
  if (!user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const team = await prisma.team.findUnique({ where: { id }, select: { tournamentId: true } });
  if (!team || !(await canManageTournament(user.id, user.role, team.tournamentId))) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const appearances = await prisma.match.count({
    where: { OR: [{ teamAId: id }, { teamBId: id }] },
  });
  if (appearances) return NextResponse.json({ error: "Remove or reschedule this team's matches before deleting it" }, { status: 409 });
  await prisma.$transaction(async (tx) => {
    await tx.team.delete({ where: { id } });
    await tx.activityLog.create({
      data: { actorId: user.id, action: "DELETE", entityType: "Team", entityId: id },
    });
  });
  return NextResponse.json({ ok: true });
}
