import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { auth } from "@/auth";
import { AdminShell } from "@/components/admin-shell";

export default async function ProtectedAdminLayout({ children }: { children: ReactNode }) {
  const session = await auth();
  if (!session?.user?.id) redirect("/admin/login");
  if (session.user.role === "VIEWER") redirect("/");
  return <AdminShell user={session.user}>{children}</AdminShell>;
}
