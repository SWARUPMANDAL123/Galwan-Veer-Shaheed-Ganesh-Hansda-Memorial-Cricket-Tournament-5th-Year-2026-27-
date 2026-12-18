"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  BookOpen,
  CircleDot,
  LayoutDashboard,
  Menu,
  ShieldCheck,
  Trophy,
  Users,
  UserRound,
  X,
} from "lucide-react";
import type { Role } from "@prisma/client";
import { useState } from "react";
import { SignOutButton } from "@/components/sign-out-button";

const links: { href: string; label: string; icon: typeof LayoutDashboard; roles: Role[] }[] = [
  { href: "/admin", label: "Overview", icon: LayoutDashboard, roles: ["SUPER_ADMIN", "TOURNAMENT_ADMIN", "SCORER"] },
  { href: "/admin/tournaments", label: "Tournaments", icon: Trophy, roles: ["SUPER_ADMIN", "TOURNAMENT_ADMIN"] },
  { href: "/admin/teams", label: "Teams & rosters", icon: Users, roles: ["SUPER_ADMIN", "TOURNAMENT_ADMIN"] },
  { href: "/admin/players", label: "Players", icon: UserRound, roles: ["SUPER_ADMIN", "TOURNAMENT_ADMIN"] },
  { href: "/admin/matches", label: "Matches & scoring", icon: Activity, roles: ["SUPER_ADMIN", "TOURNAMENT_ADMIN", "SCORER"] },
  { href: "/admin/users", label: "Access control", icon: ShieldCheck, roles: ["SUPER_ADMIN"] },
  { href: "/admin/content", label: "Website content", icon: BookOpen, roles: ["SUPER_ADMIN"] },
  { href: "/admin/security", label: "Account security", icon: ShieldCheck, roles: ["SUPER_ADMIN", "TOURNAMENT_ADMIN", "SCORER"] },
];

export function AdminShell({
  children,
  user,
}: {
  children: React.ReactNode;
  user: { name?: string | null; email?: string | null; role: Role };
}) {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  return (
    <div className="admin-shell">
      <aside className={`admin-side${menuOpen ? " is-open" : ""}`}>
        <div className="admin-side-head">
          <Link href="/" className="brand"><span className="brand-mark"><CircleDot size={18} /></span>boundary<span className="admin-brand-label">ADMIN</span></Link>
          <button
            className="admin-mobile-toggle"
            type="button"
            aria-label={menuOpen ? "Close admin navigation" : "Open admin navigation"}
            aria-expanded={menuOpen}
            aria-controls="admin-navigation"
            onClick={() => setMenuOpen((open) => !open)}
          >
            {menuOpen ? <X size={19} /> : <Menu size={19} />}
          </button>
        </div>
        <div className="side-label">Workspace</div>
        <nav id="admin-navigation" className="side-links" aria-label="Admin navigation">
          {links.filter((link) => link.roles.includes(user.role)).map(({ href, label, icon: Icon }) => (
            <Link href={href} key={href} onClick={() => setMenuOpen(false)} className={pathname === href || (href !== "/admin" && pathname.startsWith(`${href}/`)) ? "active" : ""}>
              <Icon size={15} />{label}
            </Link>
          ))}
        </nav>
        <div className="side-spacer" />
        <div className="admin-footer">
          <div>{user.name || user.email}</div>
          <div style={{ color: "#718279", marginTop: 4 }}>{user.role.replace("_", " ")}</div>
          <div style={{ marginTop: 12 }}><SignOutButton /></div>
        </div>
      </aside>
      <section className="admin-main">
        <div className="admin-top">
          <div className="breadcrumb"><Link href="/">Public website</Link>　/　 Admin workspace</div>
          <div className="user-chip">{user.name || user.email}</div>
        </div>
        <main className="admin-content">{children}</main>
      </section>
    </div>
  );
}
