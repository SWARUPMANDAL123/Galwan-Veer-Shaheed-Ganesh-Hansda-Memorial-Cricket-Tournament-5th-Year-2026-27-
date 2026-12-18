import { Role } from "@prisma/client";
import bcrypt from "bcryptjs";
import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";

const createSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().email().max(254),
  password: z.string().min(12).max(128),
  role: z.nativeEnum(Role),
  tournamentIds: z.array(z.string()).max(100).default([]),
  matchIds: z.array(z.string()).max(500).default([]),
});

export async function GET() {
  const user = (await auth())?.user;
  if (!user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (user.role !== Role.SUPER_ADMIN) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const users = await prisma.user.findMany({
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      tournamentRoles: { select: { tournamentId: true, tournament: { select: { name: true } } } },
      scoringMatches: { select: { matchId: true } },
      createdAt: true,
    },
    orderBy: { createdAt: "desc" },
  });
  return NextResponse.json(users);
}

export async function POST(request: Request) {
  const user = (await auth())?.user;
  if (!user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (user.role !== Role.SUPER_ADMIN) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const parsed = createSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid data" }, { status: 400 });
  }
  const { tournamentIds, matchIds, ...userData } = parsed.data;
  if (new Set(tournamentIds).size !== tournamentIds.length || new Set(matchIds).size !== matchIds.length) {
    return NextResponse.json({ error: "Assignments cannot contain duplicates" }, { status: 400 });
  }
  if (userData.role !== Role.TOURNAMENT_ADMIN && tournamentIds.length) {
    return NextResponse.json({ error: "Only tournament admins can be assigned tournaments" }, { status: 400 });
  }
  if (userData.role !== Role.SCORER && matchIds.length) {
    return NextResponse.json({ error: "Only scorers can be assigned matches" }, { status: 400 });
  }
  const email = userData.email.trim().toLowerCase();
  if (await prisma.user.findUnique({ where: { email }, select: { id: true } })) {
    return NextResponse.json({ error: "An account with this email already exists" }, { status: 409 });
  }
  const created = await prisma.$transaction(async (tx) => {
    const newUser = await tx.user.create({
      data: {
        ...userData,
        email,
        passwordHash: await bcrypt.hash(userData.password, 12),
      },
      select: { id: true, name: true, email: true, role: true },
    });
    if (tournamentIds.length) {
      const valid = await tx.tournament.findMany({ where: { id: { in: tournamentIds } }, select: { id: true } });
      if (valid.length !== new Set(tournamentIds).size) throw new Error("One or more tournaments were not found");
      for (const tournamentId of tournamentIds) {
        await tx.tournamentAdmin.create({ data: { userId: newUser.id, tournamentId } });
      }
    }
    if (matchIds.length) {
      const valid = await tx.match.findMany({ where: { id: { in: matchIds } }, select: { id: true } });
      if (valid.length !== new Set(matchIds).size) throw new Error("One or more matches were not found");
      for (const matchId of matchIds) await tx.matchScorer.create({ data: { userId: newUser.id, matchId } });
    }
    await tx.activityLog.create({
      data: { actorId: user.id, action: "CREATE_USER", entityType: "User", entityId: newUser.id, details: newUser.role },
    });
    return newUser;
  });
  return NextResponse.json(created, { status: 201 });
}

export async function PATCH(request: Request) {
  const actor = (await auth())?.user;
  if (!actor?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (actor.role !== Role.SUPER_ADMIN) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const updateSchema = z.object({
    id: z.string().min(1),
    role: z.nativeEnum(Role),
    tournamentIds: z.array(z.string()).max(100).default([]),
    matchIds: z.array(z.string()).max(500).default([]),
  });
  const parsed = updateSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid data" }, { status: 400 });
  }
  const { id, role, tournamentIds, matchIds } = parsed.data;
  if (new Set(tournamentIds).size !== tournamentIds.length || new Set(matchIds).size !== matchIds.length) {
    return NextResponse.json({ error: "Assignments cannot contain duplicates" }, { status: 400 });
  }
  if (id === actor.id && role !== Role.SUPER_ADMIN) {
    return NextResponse.json({ error: "You cannot remove your own Super Admin access" }, { status: 400 });
  }
  if (role !== Role.TOURNAMENT_ADMIN && tournamentIds.length) {
    return NextResponse.json({ error: "Only tournament admins can be assigned tournaments" }, { status: 400 });
  }
  if (role !== Role.SCORER && matchIds.length) {
    return NextResponse.json({ error: "Only scorers can be assigned matches" }, { status: 400 });
  }
  const target = await prisma.user.findUnique({ where: { id }, select: { role: true } });
  if (!target) return NextResponse.json({ error: "User not found" }, { status: 404 });
  if (target.role === Role.SUPER_ADMIN && role !== Role.SUPER_ADMIN) {
    const superAdmins = await prisma.user.count({ where: { role: Role.SUPER_ADMIN } });
    if (superAdmins < 2) {
      return NextResponse.json({ error: "At least one Super Admin must remain active" }, { status: 409 });
    }
  }
  const updated = await prisma.$transaction(async (tx) => {
    const existing = await tx.user.findUniqueOrThrow({ where: { id }, select: { id: true } });
    const validTournaments = await tx.tournament.findMany({ where: { id: { in: tournamentIds } }, select: { id: true } });
    const validMatches = await tx.match.findMany({ where: { id: { in: matchIds } }, select: { id: true } });
    if (validTournaments.length !== new Set(tournamentIds).size || validMatches.length !== new Set(matchIds).size) {
      throw new Error("One or more assigned records were not found");
    }
    await tx.user.update({ where: { id: existing.id }, data: { role } });
    await tx.tournamentAdmin.deleteMany({ where: { userId: id } });
    await tx.matchScorer.deleteMany({ where: { userId: id } });
    for (const tournamentId of tournamentIds) {
      await tx.tournamentAdmin.create({ data: { userId: id, tournamentId } });
    }
    for (const matchId of matchIds) {
      await tx.matchScorer.create({ data: { userId: id, matchId } });
    }
    await tx.activityLog.create({
      data: { actorId: actor.id, action: "UPDATE_PERMISSIONS", entityType: "User", entityId: id, details: role },
    });
    return tx.user.findUniqueOrThrow({ where: { id }, select: { id: true, name: true, email: true, role: true } });
  });
  return NextResponse.json(updated);
}
