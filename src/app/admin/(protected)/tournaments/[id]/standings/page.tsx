import { notFound, redirect } from "next/navigation";
import { auth } from "@/auth";
import { canManageTournament } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { getTournamentStandingsById } from "@/lib/standings";
import { StandingsManager } from "@/components/standings-manager";

export const dynamic = "force-dynamic";
type PageProps = { params: Promise<{ id: string }> };

export default async function TournamentStandingsPage({ params }: PageProps) {
  const user = (await auth())!.user;
  const { id } = await params;
  if (!(await canManageTournament(user.id, user.role, id))) redirect("/admin/tournaments");
  const data = await getTournamentStandingsById(id);
  if (!data) notFound();
  const overrides = await prisma.standingOverride.findMany({ where: { tournamentId: id }, orderBy: { createdAt: "desc" } });
  return <StandingsManager data={{
    ...data,
    overrides: overrides.map((override) => ({ ...override, createdAt: override.createdAt.toISOString() })),
  }} />;
}
