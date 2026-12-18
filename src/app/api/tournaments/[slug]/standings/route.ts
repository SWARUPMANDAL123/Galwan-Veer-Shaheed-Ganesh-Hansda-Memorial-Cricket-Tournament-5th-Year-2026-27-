import { NextResponse } from "next/server";
import { getPublishedStandings } from "@/lib/standings";

type RouteContext = { params: Promise<{ slug: string }> };

export async function GET(_request: Request, { params }: RouteContext) {
  const { slug } = await params;
  const data = await getPublishedStandings(slug);
  return data
    ? NextResponse.json(data)
    : NextResponse.json({ error: "Tournament not found" }, { status: 404 });
}
