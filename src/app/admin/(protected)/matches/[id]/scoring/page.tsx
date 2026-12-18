import { notFound, redirect } from "next/navigation";
import { auth } from "@/auth";
import { canScoreMatch } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { ScoringDashboard } from "@/components/scoring-dashboard";

export const dynamic = "force-dynamic";
type PageProps = { params: Promise<{ id: string }> };

export default async function ScoringPage({ params }: PageProps) {
  const user = (await auth())!.user;
  const { id } = await params;
  if (!(await canScoreMatch(user.id, user.role, id))) redirect("/admin/matches");
  const match = await prisma.match.findUnique({
    where: { id },
    include: {
      teamA: { include: { players: { include: { player: { select: { id: true, name: true } } } } } },
      teamB: { include: { players: { include: { player: { select: { id: true, name: true } } } } } },
    },
  });
  if (!match) notFound();
  const teams = [match.teamA, match.teamB].map((team) => ({
    id: team.id,
    name: team.name,
    shortName: team.shortName,
    players: team.players.map((member) => ({
      id: member.player.id,
      name: member.player.name,
      playingXI: member.playingXI,
      substitute: member.substitute,
    })),
  }));
  return <ScoringDashboard matchId={id} initialTeams={teams} />;
}
