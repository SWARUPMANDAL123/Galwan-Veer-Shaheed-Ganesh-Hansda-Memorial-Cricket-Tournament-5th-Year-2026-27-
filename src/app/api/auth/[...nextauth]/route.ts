import { type NextRequest, NextResponse } from "next/server";
import { handlers } from "@/auth";
import { checkRateLimit } from "@/lib/rate-limit";

export const { GET } = handlers;

/**
 * Wrap the NextAuth POST handler with per-email and per-IP rate limiting.
 *
 * We apply limiting only to the credentials callback path
 * (`/api/auth/callback/credentials`) to avoid affecting other NextAuth
 * POST endpoints (e.g. sign-out).
 */
export async function POST(request: NextRequest): Promise<Response> {
  const url = new URL(request.url);

  if (url.pathname.endsWith("/callback/credentials")) {
    // Clone the request so we can read the body without consuming it.
    const cloned = request.clone();
    let email = "";
    try {
      const form = await cloned.formData();
      email = (form.get("email") as string | null ?? "").trim().toLowerCase();
    } catch {
      // If we can't parse the body, let NextAuth handle the error.
    }

    // Rate limit by email (primary key — an attacker targeting one account)
    if (email) {
      const emailCheck = checkRateLimit(`login:${email}`);
      if (!emailCheck.allowed) {
        return NextResponse.json(
          { error: "Too many login attempts. Please try again later." },
          {
            status: 429,
            headers: {
              "Retry-After": String(emailCheck.retryAfterSeconds ?? 900),
            },
          },
        );
      }
    }

    // Rate limit by IP (secondary key — credential stuffing from one source)
    const ip =
      request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
      request.headers.get("x-real-ip") ??
      "unknown";
    const ipCheck = checkRateLimit(`login-ip:${ip}`);
    if (!ipCheck.allowed) {
      return NextResponse.json(
        { error: "Too many login attempts. Please try again later." },
        {
          status: 429,
          headers: {
            "Retry-After": String(ipCheck.retryAfterSeconds ?? 900),
          },
        },
      );
    }
  }

  return handlers.POST(request);
}
