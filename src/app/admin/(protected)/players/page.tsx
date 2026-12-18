import { redirect } from "next/navigation";
import { Role } from "@prisma/client";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { PlayerManager } from "@/components/player-manager";

export const dynamic = "force-dynamic";

export default async function PlayersAdminPage() {
  const user = (await auth())!.user;
  if (user.role !== Role.SUPER_ADMIN && user.role !== Role.TOURNAMENT_ADMIN) redirect("/admin");
  const tournamentScope = user.role === Role.SUPER_ADMIN ? {} : { admins: { some: { userId: user.id } } };
  const [players, teams] = await Promise.all([
    prisma.player.findMany({
      where: user.role === Role.SUPER_ADMIN ? {} : { teams: { some: { team: { tournament: tournamentScope } } } },
      include: { teams: { include: { team: { select: { id: true, name: true, tournamentId: true } } } } },
      orderBy: { name: "asc" },
    }),
    prisma.team.findMany({
      where: user.role === Role.SUPER_ADMIN ? {} : { tournament: tournamentScope },
      include: { tournament: { select: { name: true } } },
      orderBy: { name: "asc" },
    }),
  ]);
  return <PlayerManager players={players} teams={teams} />;
}
