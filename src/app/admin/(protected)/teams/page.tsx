import { redirect } from "next/navigation";
import { Role } from "@prisma/client";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { TeamManager } from "@/components/team-manager";

export const dynamic = "force-dynamic";

export default async function TeamsAdminPage() {
  const user = (await auth())!.user;
  if (user.role !== Role.SUPER_ADMIN && user.role !== Role.TOURNAMENT_ADMIN) redirect("/admin");
  const tournamentWhere = user.role === Role.SUPER_ADMIN ? {} : { admins: { some: { userId: user.id } } };
  const [tournaments, teams, players] = await Promise.all([
    prisma.tournament.findMany({ where: tournamentWhere, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    prisma.team.findMany({
      where: user.role === Role.SUPER_ADMIN ? {} : { tournament: tournamentWhere },
      include: { tournament: { select: { name: true } }, players: { include: { player: { select: { id: true, name: true } } } } },
      orderBy: { name: "asc" },
    }),
    prisma.player.findMany({
      where: user.role === Role.SUPER_ADMIN ? {} : { teams: { some: { team: { tournament: tournamentWhere } } } },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
  ]);
  return <TeamManager teams={teams} tournaments={tournaments} players={players} />;
}
