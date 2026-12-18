import type { Role } from "@prisma/client";
import type { DefaultSession } from "next-auth";

declare module "next-auth" {
  interface Session {
    user: {
      id: string;
      role: Role;
      authVersion: number;
    } & DefaultSession["user"];
  }

  interface User {
    role: Role;
    authVersion: number;
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    id: string;
    role: Role;
    authVersion: number;
  }
}
