import { redirect } from "next/navigation";
import { Role } from "@prisma/client";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { UserManager } from "@/components/user-manager";

export const dynamic = "force-dynamic";

export default async function UsersAdminPage() {
  const current = (await auth())!.user;
  if (current.role !== Role.SUPER_ADMIN) redirect("/admin");
  const [users, tournaments, matches] = await Promise.all([
    prisma.user.findMany({
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        tournamentRoles: { select: { tournamentId: true, tournament: { select: { name: true } } } },
        scoringMatches: { select: { matchId: true } },
      },
      orderBy: { name: "asc" },
    }),
    prisma.tournament.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
    prisma.match.findMany({
      select: { id: true, teamA: { select: { shortName: true } }, teamB: { select: { shortName: true } }, scheduledAt: true },
      orderBy: { scheduledAt: "desc" },
      take: 200,
    }),
  ]);
  return <UserManager
    users={users}
    tournaments={tournaments}
    matches={matches.map((match) => ({ ...match, scheduledAt: match.scheduledAt.toISOString() }))}
    currentUserId={current.id}
  />;
}
