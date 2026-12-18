"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

type Post = { id: string; type: "ANNOUNCEMENT" | "NEWS"; title: string; body: string; published: boolean };
type Sponsor = { id: string; name: string; logoUrl: string | null; websiteUrl: string | null; active: boolean; sortOrder: number };
type Settings = { contactEmail: string; contactPhone: string; contactLocation: string };

async function request(method: string, body: unknown) {
  const response = await fetch("/api/admin/content", {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await response.json()) as { error?: string };
  if (!response.ok) throw new Error(data.error || "Request failed");
}

export function ContentManager({
  posts,
  sponsors,
  settings,
}: {
  posts: Post[];
  sponsors: Sponsor[];
  settings: Settings;
}) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>, kind: "post" | "sponsor" | "settings", id?: string) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const body = kind === "post" ? {
      kind,
      type: values.get("type"),
      title: values.get("title"),
      body: values.get("body"),
      published: values.get("published") === "on",
    } : kind === "sponsor" ? {
      kind,
      name: values.get("name"),
      logoUrl: values.get("logoUrl"),
      websiteUrl: values.get("websiteUrl"),
      active: values.get("active") === "on",
      sortOrder: Number(values.get("sortOrder")),
    } : {
      kind,
      contactEmail: values.get("contactEmail"),
      contactPhone: values.get("contactPhone"),
      contactLocation: values.get("contactLocation"),
    };
    setPending(true);
    setError("");
    setMessage("");
    try {
      await request(id ? "PATCH" : "POST", id ? { ...body, id } : body);
      if (!id && kind !== "settings") form.reset();
      setMessage(kind === "settings" ? "Contact details saved." : `${kind === "post" ? "Content" : "Sponsor"} saved.`);
      router.refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not save content");
    } finally {
      setPending(false);
    }
  }

  async function remove(kind: "post" | "sponsor", id: string, name: string) {
    if (!window.confirm(`Delete "${name}"?`)) return;
    setPending(true);
    setError("");
    try {
      await request("DELETE", { kind, id });
      router.refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not delete item");
    } finally {
      setPending(false);
    }
  }

  return <>
    <div className="page-title"><div><span className="eyebrow">Website content</span><h1>Homepage & content</h1><p>Manage public announcements, news, sponsors, and contact information.</p></div></div>
    <section className="panel">
      <div className="panel-head"><div><h2>Contact information</h2><p>Displayed in the footer of the public website.</p></div></div>
      <form className="panel-body" onSubmit={(event) => void submit(event, "settings")}>
        <div className="form-grid">
          <label className="form-field">Contact email<input type="email" name="contactEmail" defaultValue={settings.contactEmail} /></label>
          <label className="form-field">Phone<input name="contactPhone" defaultValue={settings.contactPhone} /></label>
          <label className="form-field wide">Location<input name="contactLocation" defaultValue={settings.contactLocation} /></label>
        </div>
        {error && <div className="form-error" role="alert">{error}</div>}
        {message && <div className="form-success" role="status">{message}</div>}
        <div className="form-actions"><button className="button small" disabled={pending}>Save contact details</button></div>
      </form>
    </section>
    <div className="admin-grid">
      <section className="panel">
        <div className="panel-head"><div><h2>News & announcements</h2><p>Write public updates for your cricket community.</p></div></div>
        <form className="panel-body" onSubmit={(event) => void submit(event, "post")}>
          <div className="form-grid">
            <label className="form-field">Content type<select name="type"><option value="ANNOUNCEMENT">Announcement</option><option value="NEWS">News update</option></select></label>
            <label className="form-field">Title<input name="title" required minLength={2} maxLength={120} /></label>
            <label className="form-field wide">Message<textarea name="body" required minLength={2} maxLength={5000} /></label>
            <label className="form-field" style={{ display: "flex", flexDirection: "row", alignItems: "center" }}><input name="published" type="checkbox" style={{ width: "auto" }} /> Publish now</label>
          </div>
          <div className="form-actions"><button className="button small" disabled={pending}>Add update</button></div>
        </form>
        {posts.map((post) => <details className="details-editor" key={post.id}>
          <summary>{post.type} · {post.title} · {post.published ? "Published" : "Draft"}</summary>
          <form onSubmit={(event) => void submit(event, "post", post.id)} style={{ marginTop: 14 }}>
            <div className="form-grid">
              <label className="form-field">Type<select name="type" defaultValue={post.type}><option value="ANNOUNCEMENT">Announcement</option><option value="NEWS">News update</option></select></label>
              <label className="form-field">Title<input name="title" defaultValue={post.title} required /></label>
              <label className="form-field wide">Message<textarea name="body" defaultValue={post.body} required /></label>
              <label className="form-field" style={{ display: "flex", flexDirection: "row", alignItems: "center" }}><input name="published" type="checkbox" defaultChecked={post.published} style={{ width: "auto" }} /> Published</label>
            </div>
            <div className="form-actions"><button className="button small" disabled={pending}>Save update</button><button type="button" className="button danger small" onClick={() => void remove("post", post.id, post.title)} disabled={pending}>Delete</button></div>
          </form>
        </details>)}
      </section>
      <section className="panel">
        <div className="panel-head"><div><h2>Sponsors</h2><p>Manage partner names, logos and links.</p></div></div>
        <form className="panel-body" onSubmit={(event) => void submit(event, "sponsor")}>
          <div className="form-grid">
            <label className="form-field">Sponsor name<input name="name" required minLength={2} maxLength={100} /></label>
            <label className="form-field">Order<input name="sortOrder" type="number" min={0} defaultValue={0} /></label>
            <label className="form-field">Logo URL<input name="logoUrl" type="url" /></label>
            <label className="form-field">Website URL<input name="websiteUrl" type="url" /></label>
            <label className="form-field" style={{ display: "flex", flexDirection: "row", alignItems: "center" }}><input name="active" type="checkbox" defaultChecked style={{ width: "auto" }} /> Active</label>
          </div>
          <div className="form-actions"><button className="button small" disabled={pending}>Add sponsor</button></div>
        </form>
        {sponsors.map((sponsor) => <details className="details-editor" key={sponsor.id}>
          <summary>{sponsor.name} · {sponsor.active ? "Active" : "Hidden"}</summary>
          <form onSubmit={(event) => void submit(event, "sponsor", sponsor.id)} style={{ marginTop: 14 }}>
            <div className="form-grid">
              <label className="form-field">Name<input name="name" defaultValue={sponsor.name} required /></label>
              <label className="form-field">Order<input name="sortOrder" type="number" min={0} defaultValue={sponsor.sortOrder} /></label>
              <label className="form-field">Logo URL<input name="logoUrl" type="url" defaultValue={sponsor.logoUrl || ""} /></label>
              <label className="form-field">Website URL<input name="websiteUrl" type="url" defaultValue={sponsor.websiteUrl || ""} /></label>
              <label className="form-field" style={{ display: "flex", flexDirection: "row", alignItems: "center" }}><input name="active" type="checkbox" defaultChecked={sponsor.active} style={{ width: "auto" }} /> Active</label>
            </div>
            <div className="form-actions"><button className="button small" disabled={pending}>Save sponsor</button><button className="button danger small" type="button" onClick={() => void remove("sponsor", sponsor.id, sponsor.name)} disabled={pending}>Delete</button></div>
          </form>
        </details>)}
      </section>
    </div>
  </>;
}
