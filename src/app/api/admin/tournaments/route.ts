import { Role, TournamentFormat } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";

const tournamentSchema = z.object({
  name: z.string().trim().min(2).max(100),
  description: z.string().max(5000).default(""),
  format: z.nativeEnum(TournamentFormat),
  overs: z.coerce.number().int().min(1).max(100),
  startDate: z.coerce.date(),
  endDate: z.coerce.date(),
  venue: z.string().max(200).default(""),
  rules: z.string().max(5000).default(""),
  prize: z.string().max(1000).default(""),
  logoUrl: z.union([z.string().url().max(2048), z.literal("")]).optional(),
  bannerUrl: z.union([z.string().url().max(2048), z.literal("")]).optional(),
  published: z.boolean().default(false),
  featured: z.boolean().default(false),
}).refine((value) => value.endDate >= value.startDate, {
  message: "End date must be on or after the start date",
});

function slugify(value: string) {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 80);
}

export async function GET() {
  const user = (await auth())?.user;
  if (!user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (user.role === Role.VIEWER || user.role === Role.SCORER) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const where = user.role === Role.SUPER_ADMIN
    ? {}
    : { admins: { some: { userId: user.id } } };
  const tournaments = await prisma.tournament.findMany({
    where,
    include: { _count: { select: { teams: true, matches: true } } },
    orderBy: { startDate: "desc" },
  });
  return NextResponse.json(tournaments);
}

export async function POST(request: Request) {
  const user = (await auth())?.user;
  if (!user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (user.role !== Role.SUPER_ADMIN) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const parsed = tournamentSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid data" }, { status: 400 });
  }
  const baseSlug = slugify(parsed.data.name);
  if (!baseSlug) return NextResponse.json({ error: "Tournament name must contain letters or numbers" }, { status: 400 });
  const slug = `${baseSlug}-${crypto.randomUUID().slice(0, 8)}`;
  const tournament = await prisma.$transaction(async (tx) => {
    const created = await tx.tournament.create({
      data: {
        ...parsed.data,
        slug,
        logoUrl: parsed.data.logoUrl || null,
        bannerUrl: parsed.data.bannerUrl || null,
      },
    });
    await tx.activityLog.create({
      data: {
        actorId: user.id,
        action: "CREATE",
        entityType: "Tournament",
        entityId: created.id,
        details: created.name,
      },
    });
    return created;
  });
  return NextResponse.json(tournament, { status: 201 });
}
