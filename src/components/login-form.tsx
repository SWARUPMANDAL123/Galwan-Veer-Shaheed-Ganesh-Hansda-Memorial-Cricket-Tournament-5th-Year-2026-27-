"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { signIn } from "next-auth/react";
import { CircleDot } from "lucide-react";

export function LoginForm() {
  const router = useRouter();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError("");
    const form = new FormData(event.currentTarget);
    const result = await signIn("credentials", {
      email: form.get("email"),
      password: form.get("password"),
      redirect: false,
    });
    setPending(false);
    if (result?.error) {
      setError("Email or password is incorrect.");
      return;
    }
    router.push("/admin");
  }

  return (
    <main className="login-page">
      <section className="login-brand">
        <Link href="/" className="brand"><span className="brand-mark"><CircleDot size={18} /></span>boundary</Link>
        <div>
          <span className="eyebrow">Boundary control room</span>
          <h1>Run the game from one place.</h1>
          <p>Manage your tournaments, teams, fixtures and live scoring with a workspace built for the people behind the game.</p>
        </div>
        <div className="login-security-note">Secure access for tournament administrators and scorers.</div>
      </section>
      <section className="login-card-wrap">
        <form className="login-card" onSubmit={submit}>
          <span className="eyebrow">Welcome back</span>
          <h2>Admin sign in</h2>
          <p>Use your administrator account to continue.</p>
          <label className="form-field">Email address<input name="email" type="email" autoComplete="username" required maxLength={254} /></label>
          <label className="form-field">Password<input name="password" type="password" autoComplete="current-password" required maxLength={128} /></label>
          {error && <div className="form-error" role="alert">{error}</div>}
          <button className="button" type="submit" disabled={pending} style={{ width: "100%", marginTop: 9 }}>
            {pending ? "Signing in..." : "Sign in securely"}
          </button>
          <div className="login-return-link">
            <Link href="/" style={{ color: "#0c8b55", fontWeight: 700 }}>Return to the public website</Link>
          </div>
        </form>
      </section>
    </main>
  );
}
