import { redirect } from "next/navigation";
import { Role } from "@prisma/client";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { ContentManager } from "@/components/content-manager";

export const dynamic = "force-dynamic";

export default async function ContentAdminPage() {
  const user = (await auth())!.user;
  if (user.role !== Role.SUPER_ADMIN) redirect("/admin");
  const [posts, sponsors, settings] = await Promise.all([
    prisma.sitePost.findMany({ orderBy: { updatedAt: "desc" } }),
    prisma.sponsor.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }] }),
    prisma.siteSettings.findUnique({ where: { id: "main" } }),
  ]);
  return <ContentManager posts={posts} sponsors={sponsors} settings={settings || { contactEmail: "", contactPhone: "", contactLocation: "" }} />;
}
