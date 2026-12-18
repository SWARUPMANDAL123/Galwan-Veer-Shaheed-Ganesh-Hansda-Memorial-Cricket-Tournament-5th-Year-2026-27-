import { Role, TournamentFormat } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/auth";
import { canManageTournament } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";

const updateSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  description: z.string().max(5000).optional(),
  format: z.nativeEnum(TournamentFormat).optional(),
  overs: z.number().int().min(1).max(100).optional(),
  startDate: z.coerce.date().optional(),
  endDate: z.coerce.date().optional(),
  venue: z.string().max(200).optional(),
  rules: z.string().max(5000).optional(),
  prize: z.string().max(1000).optional(),
  logoUrl: z.union([z.string().url().max(2048), z.literal("")]).optional(),
  bannerUrl: z.union([z.string().url().max(2048), z.literal("")]).optional(),
  published: z.boolean().optional(),
  featured: z.boolean().optional(),
});

type RouteContext = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, { params }: RouteContext) {
  const user = (await auth())?.user;
  if (!user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  if (!(await canManageTournament(user.id, user.role, id))) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const parsed = updateSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid data" }, { status: 400 });
  }
  const data = {
    ...parsed.data,
    ...(parsed.data.logoUrl !== undefined ? { logoUrl: parsed.data.logoUrl || null } : {}),
    ...(parsed.data.bannerUrl !== undefined ? { bannerUrl: parsed.data.bannerUrl || null } : {}),
  };
  const current = await prisma.tournament.findUnique({
    where: { id },
    select: { startDate: true, endDate: true },
  });
  if (!current) return NextResponse.json({ error: "Tournament not found" }, { status: 404 });
  const nextStartDate = data.startDate ?? current.startDate;
  const nextEndDate = data.endDate ?? current.endDate;
  if (nextEndDate < nextStartDate) {
    return NextResponse.json({ error: "End date must be on or after the start date" }, { status: 400 });
  }
  const updated = await prisma.$transaction(async (tx) => {
    const tournament = await tx.tournament.update({ where: { id }, data });
    await tx.activityLog.create({
      data: { actorId: user.id, action: "UPDATE", entityType: "Tournament", entityId: id },
    });
    return tournament;
  });
  return NextResponse.json(updated);
}

export async function DELETE(_request: Request, { params }: RouteContext) {
  const user = (await auth())?.user;
  if (!user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (user.role !== Role.SUPER_ADMIN) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const { id } = await params;
  await prisma.$transaction(async (tx) => {
    const tournament = await tx.tournament.findUniqueOrThrow({ where: { id }, select: { name: true } });
    await tx.match.deleteMany({ where: { tournamentId: id } });
    await tx.team.deleteMany({ where: { tournamentId: id } });
    await tx.tournament.delete({ where: { id } });
    await tx.activityLog.create({
      data: { actorId: user.id, action: "DELETE", entityType: "Tournament", entityId: id, details: tournament.name },
    });
  });
  return NextResponse.json({ ok: true });
}
