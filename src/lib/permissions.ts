import { Role } from "@prisma/client";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";

export async function requireUser() {
  const session = await auth();
  if (!session?.user?.id) throw new Error("Unauthorized");
  return session.user;
}

export async function requireAdmin() {
  const user = await requireUser();
  if (user.role !== Role.SUPER_ADMIN && user.role !== Role.TOURNAMENT_ADMIN) {
    throw new Error("Forbidden");
  }
  return user;
}

export async function canManageTournament(userId: string, role: Role, tournamentId: string) {
  if (role === Role.SUPER_ADMIN) return true;
  if (role !== Role.TOURNAMENT_ADMIN) return false;
  return Boolean(
    await prisma.tournamentAdmin.findUnique({
      where: { userId_tournamentId: { userId, tournamentId } },
      select: { userId: true },
    }),
  );
}

export async function canScoreMatch(userId: string, role: Role, matchId: string) {
  if (role === Role.SUPER_ADMIN) return true;
  const match = await prisma.match.findUnique({
    where: { id: matchId },
    select: { tournamentId: true },
  });
  if (!match) return false;
  if (role === Role.TOURNAMENT_ADMIN) {
    return canManageTournament(userId, role, match.tournamentId);
  }
  if (role !== Role.SCORER) return false;
  return Boolean(
    await prisma.matchScorer.findUnique({
      where: { userId_matchId: { userId, matchId } },
      select: { userId: true },
    }),
  );
}
