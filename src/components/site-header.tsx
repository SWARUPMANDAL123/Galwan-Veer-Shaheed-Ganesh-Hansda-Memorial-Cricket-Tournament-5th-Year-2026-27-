"use client";

import Link from "next/link";
import { useState } from "react";
import { CircleDot, Menu, X } from "lucide-react";

export function SiteHeader() {
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <header className="site-header">
      <Link href="/" className="brand"><span className="brand-mark"><CircleDot size={18} /></span>boundary</Link>
      <button
        className="mobile-nav-toggle"
        type="button"
        aria-label={menuOpen ? "Close navigation menu" : "Open navigation menu"}
        aria-expanded={menuOpen}
        aria-controls="public-navigation"
        onClick={() => setMenuOpen((open) => !open)}
      >
        {menuOpen ? <X size={20} /> : <Menu size={20} />}
      </button>
      <nav id="public-navigation" className={`site-nav${menuOpen ? " is-open" : ""}`} aria-label="Main navigation">
        <Link href="/" onClick={() => setMenuOpen(false)}>Home</Link>
        <Link href="/matches" onClick={() => setMenuOpen(false)}>Live & fixtures</Link>
        <Link href="/tournaments" onClick={() => setMenuOpen(false)}>Tournaments</Link>
        <Link href="/admin/login" className="login">Admin login</Link>
      </nav>
    </header>
  );
}
