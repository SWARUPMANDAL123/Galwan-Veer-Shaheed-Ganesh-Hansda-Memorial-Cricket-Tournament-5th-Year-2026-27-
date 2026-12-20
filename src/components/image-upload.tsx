"use client";

import { useRef, useState } from "react";
import { Trash2, Upload } from "lucide-react";

export function ImageUpload({
  tournamentId,
  teamId,
  field,
  hasLogo = false,
  onUploaded,
}: {
  tournamentId: string;
  teamId?: string;
  field: "logo" | "banner";
  hasLogo?: boolean;
  onUploaded?: (url: string) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function upload(file?: File) {
    if (!file) return;
    setBusy(true);
    setMessage("");
    const form = new FormData();
    form.set("file", file);
    form.set("tournamentId", tournamentId);
    if (teamId) form.set("teamId", teamId);
    else form.set(field === "logo" ? "tournamentLogo" : "tournamentBanner", "true");
    try {
      const response = await fetch("/api/uploads", { method: "POST", body: form });
      const data = (await response.json().catch(() => null)) as
        | { url?: string; error?: string }
        | null;
      if (!response.ok || !data?.url) throw new Error(data?.error || "Upload failed");
      onUploaded?.(data.url);
      setMessage("Image uploaded.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Upload failed");
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  async function removeLogo() {
    if (!teamId || !window.confirm("Remove this team's logo?")) return;
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch(
        `/api/uploads?teamId=${encodeURIComponent(teamId)}`,
        { method: "DELETE" },
      );
      const data = (await response.json().catch(() => null)) as
        | { error?: string }
        | null;
      if (!response.ok) throw new Error(data?.error || "Could not remove logo");
      onUploaded?.("");
      setMessage("Logo removed.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not remove logo");
    } finally {
      setBusy(false);
    }
  }

  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/gif,image/webp"
        hidden
        onChange={(event) => void upload(event.target.files?.[0])}
      />
      <button className="button secondary small" disabled={busy} onClick={() => inputRef.current?.click()} type="button">
        <Upload size={13} />{busy ? "Uploading..." : `Upload ${field}`}
      </button>
      {teamId && hasLogo && (
        <button
          className="button secondary small"
          disabled={busy}
          onClick={() => void removeLogo()}
          type="button"
        >
          <Trash2 size={13} />Remove logo
        </button>
      )}
      {message && <span className={message.endsWith(".") ? "form-success" : "form-error"} style={{ margin: 0 }}>{message}</span>}
    </span>
  );
}
