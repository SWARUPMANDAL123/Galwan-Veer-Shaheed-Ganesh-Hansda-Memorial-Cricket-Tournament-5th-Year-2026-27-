"use client";

import { signOut } from "next-auth/react";

export function SignOutButton() {
  return (
    <button className="button secondary small" onClick={() => signOut({ callbackUrl: "/" })} type="button">
      Sign out
    </button>
  );
}
