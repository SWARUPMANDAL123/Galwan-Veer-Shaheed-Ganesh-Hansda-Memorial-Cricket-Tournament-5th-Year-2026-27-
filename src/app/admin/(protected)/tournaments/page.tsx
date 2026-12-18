import { redirect } from "next/navigation";
import { Role } from "@prisma/client";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { TournamentManager } from "@/components/tournament-manager";

export const dynamic = "force-dynamic";

export default async function TournamentsAdminPage() {
  const user = (await auth())!.user;
  if (user.role !== Role.SUPER_ADMIN && user.role !== Role.TOURNAMENT_ADMIN) redirect("/admin");
  const tournaments = await prisma.tournament.findMany({
    where: user.role === Role.SUPER_ADMIN ? {} : { admins: { some: { userId: user.id } } },
    include: { _count: { select: { teams: true, matches: true } } },
    orderBy: { startDate: "desc" },
  });
  return <TournamentManager tournaments={tournaments.map((tournament) => ({
    ...tournament,
    startDate: tournament.startDate.toISOString(),
    endDate: tournament.endDate.toISOString(),
    teams: tournament._count.teams,
    matches: tournament._count.matches,
  }))} canCreate={user.role === Role.SUPER_ADMIN} canDelete={user.role === Role.SUPER_ADMIN} />;
}
