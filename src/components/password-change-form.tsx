"use client";

import { useState, type FormEvent } from "react";

export function PasswordChangeForm() {
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    setPending(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/auth/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          currentPassword: values.get("currentPassword"),
          newPassword: values.get("newPassword"),
        }),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(data.error || "Could not change password");
      form.reset();
      setMessage("Password changed successfully.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not change password");
    } finally {
      setPending(false);
    }
  }

  return <form className="panel" onSubmit={submit}>
    <div className="panel-head"><div><h2>Change password</h2><p>Use a unique password with at least 12 characters.</p></div></div>
    <div className="panel-body">
      <div className="form-grid">
        <label className="form-field">Current password<input name="currentPassword" type="password" autoComplete="current-password" required maxLength={128} /></label>
        <label className="form-field">New password<input name="newPassword" type="password" autoComplete="new-password" required minLength={12} maxLength={128} /></label>
      </div>
      {error && <div className="form-error" role="alert">{error}</div>}
      {message && <div className="form-success" role="status">{message}</div>}
      <div className="form-actions"><button className="button" disabled={pending}>{pending ? "Updating..." : "Update password"}</button></div>
    </div>
  </form>;
}
