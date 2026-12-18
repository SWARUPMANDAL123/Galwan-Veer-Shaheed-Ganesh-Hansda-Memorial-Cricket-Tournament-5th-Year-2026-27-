import { ContentType, Role } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";

const postFields = {
  type: z.nativeEnum(ContentType),
  title: z.string().trim().min(2).max(120),
  body: z.string().trim().min(2).max(5000),
  published: z.boolean().default(false),
};
const postSchema = z.object({ kind: z.literal("post"), ...postFields });
const sponsorSchema = z.object({
  kind: z.literal("sponsor"),
  name: z.string().trim().min(2).max(100),
  logoUrl: z.union([z.string().url().max(2048), z.literal("")]).optional(),
  websiteUrl: z.union([z.string().url().max(2048), z.literal("")]).optional(),
  active: z.boolean().default(true),
  sortOrder: z.number().int().min(0).max(10000).default(0),
});
const settingsSchema = z.object({
  kind: z.literal("settings"),
  contactEmail: z.union([z.string().email().max(254), z.literal("")]),
  contactPhone: z.string().max(30),
  contactLocation: z.string().max(200),
});

async function superAdmin() {
  const user = (await auth())?.user;
  if (!user?.id) return { response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  if (user.role !== Role.SUPER_ADMIN) return { response: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  return { user };
}

export async function GET() {
  const access = await superAdmin();
  if (access.response) return access.response;
  const [posts, sponsors, settings] = await Promise.all([
    prisma.sitePost.findMany({ orderBy: { updatedAt: "desc" } }),
    prisma.sponsor.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }] }),
    prisma.siteSettings.findUnique({ where: { id: "main" } }),
  ]);
  return NextResponse.json({ posts, sponsors, settings });
}

export async function POST(request: Request) {
  const access = await superAdmin();
  if (access.response) return access.response;
  const body: unknown = await request.json();
  if (typeof body !== "object" || body === null || !("kind" in body)) {
    return NextResponse.json({ error: "Invalid content data" }, { status: 400 });
  }
  const kind = body.kind;
  if (kind === "post") {
    const parsed = postSchema.safeParse(body);
    if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid data" }, { status: 400 });
    const created = await prisma.sitePost.create({
      data: {
        type: parsed.data.type,
        title: parsed.data.title,
        body: parsed.data.body,
        published: parsed.data.published,
      },
    });
    await prisma.activityLog.create({ data: { actorId: access.user.id, action: "CREATE", entityType: "SitePost", entityId: created.id } });
    return NextResponse.json(created, { status: 201 });
  }
  if (kind === "sponsor") {
    const parsed = sponsorSchema.safeParse(body);
    if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid data" }, { status: 400 });
    const created = await prisma.sponsor.create({
      data: {
        name: parsed.data.name,
        logoUrl: parsed.data.logoUrl || null,
        websiteUrl: parsed.data.websiteUrl || null,
        active: parsed.data.active,
        sortOrder: parsed.data.sortOrder,
      },
    });
    await prisma.activityLog.create({ data: { actorId: access.user.id, action: "CREATE", entityType: "Sponsor", entityId: created.id } });
    return NextResponse.json(created, { status: 201 });
  }
  const parsed = settingsSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid data" }, { status: 400 });
  const data = {
    contactEmail: parsed.data.contactEmail,
    contactPhone: parsed.data.contactPhone,
    contactLocation: parsed.data.contactLocation,
  };
  const updated = await prisma.siteSettings.upsert({ where: { id: "main" }, create: { id: "main", ...data }, update: data });
  await prisma.activityLog.create({ data: { actorId: access.user.id, action: "UPDATE", entityType: "SiteSettings", entityId: "main" } });
  return NextResponse.json(updated);
}

export async function PATCH(request: Request) {
  const access = await superAdmin();
  if (access.response) return access.response;
  const body = await request.json() as { kind?: unknown; id?: unknown };
  if (typeof body.id !== "string" || !body.id) return NextResponse.json({ error: "Content id is required" }, { status: 400 });
  if (body.kind === "post") {
    const parsed = postSchema.safeParse(body);
    if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid data" }, { status: 400 });
    const updated = await prisma.sitePost.update({
      where: { id: body.id },
      data: {
        type: parsed.data.type,
        title: parsed.data.title,
        body: parsed.data.body,
        published: parsed.data.published,
      },
    });
    await prisma.activityLog.create({ data: { actorId: access.user.id, action: "UPDATE", entityType: "SitePost", entityId: body.id } });
    return NextResponse.json(updated);
  }
  if (body.kind === "sponsor") {
    const parsed = sponsorSchema.safeParse(body);
    if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid data" }, { status: 400 });
    const updated = await prisma.sponsor.update({
      where: { id: body.id },
      data: {
        name: parsed.data.name,
        logoUrl: parsed.data.logoUrl || null,
        websiteUrl: parsed.data.websiteUrl || null,
        active: parsed.data.active,
        sortOrder: parsed.data.sortOrder,
      },
    });
    await prisma.activityLog.create({ data: { actorId: access.user.id, action: "UPDATE", entityType: "Sponsor", entityId: body.id } });
    return NextResponse.json(updated);
  }
  return NextResponse.json({ error: "Unknown content type" }, { status: 400 });
}

export async function DELETE(request: Request) {
  const access = await superAdmin();
  if (access.response) return access.response;
  const schema = z.object({ kind: z.enum(["post", "sponsor"]), id: z.string().min(1) });
  const parsed = schema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: "Invalid delete request" }, { status: 400 });
  if (parsed.data.kind === "post") await prisma.sitePost.delete({ where: { id: parsed.data.id } });
  else await prisma.sponsor.delete({ where: { id: parsed.data.id } });
  await prisma.activityLog.create({
    data: { actorId: access.user.id, action: "DELETE", entityType: parsed.data.kind === "post" ? "SitePost" : "Sponsor", entityId: parsed.data.id },
  });
  return NextResponse.json({ ok: true });
}
