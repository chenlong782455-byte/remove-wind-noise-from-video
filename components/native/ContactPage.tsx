"use client";

import { useState } from "react";
import { SiteHeader, SiteFooter } from "../site/SiteChrome";
import { richParagraphs, renderRich } from "../../lib/rich-text";
import { siteConfig } from "../../lib/site-config";
import content from "../../content/contact.json";
import { uiStringsFor } from "../../lib/ui-strings";

/** Contact & Support: the form is where the eye lands; what to write about
 * sits beside it, what we cannot help with below. */
export function ContactPage() {
  const config = siteConfig;
  const u = uiStringsFor(config.language);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    setBusy(true);
    setStatus(u.contactSending);
    try {
      const data = new FormData(form);
      const res = await fetch("/api/_site/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          path: "/contact/",
          email: String(data.get("email") || ""),
          subject: String(data.get("subject") || ""),
          message: String(data.get("message") || ""),
        }),
      });
      const body = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (res.ok && body.ok) {
        setStatus(u.contactStored);
        form.reset();
      } else {
        setStatus(body.error === "rate_limited" ? u.contactRateLimited : u.contactFailed);
      }
    } catch {
      setStatus(u.contactFailed);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <SiteHeader config={config} />
      <main id="main-content" className="contact-page">
        <div className="wrap">
          <div className="prose-head">
            <h1>{content.h1}</h1>
            {content.heroText ? <p className="prose-lede">{renderRich(content.heroText)}</p> : null}
          </div>
          <div className="contact-grid">
            <form className="contact-card" data-shipsite-contact onSubmit={submit} aria-busy={busy}>
              <label className="field">
                <span>{u.contactEmailLabel}</span>
                <input type="email" name="email" required autoComplete="email" placeholder={u.contactEmailPlaceholder} />
              </label>
              <label className="field">
                <span>{u.contactSubjectLabel}</span>
                <input type="text" name="subject" placeholder={u.contactSubjectPlaceholder} />
              </label>
              <label className="field">
                <span>{u.contactMessageLabel}</span>
                <textarea name="message" required rows={7} placeholder={u.contactMessagePlaceholder} />
              </label>
              <button type="submit" className="btn-primary" disabled={busy}>
                {busy ? u.contactSending : u.contactSend}
              </button>
              <p data-shipsite-status role="status" aria-live="polite" className="contact-status">
                {status}
              </p>
            </form>
            <div className="contact-aside">
              {content.sections?.map((s) => (
                <section key={s.id} id={s.id}>
                  <h2>{s.title}</h2>
                  {richParagraphs(s.body)}
                  {"items" in s && s.items ? (
                    <ul className="point-list">
                      {(s.items as { title: string; body: string }[]).map((item) => (
                        <li key={item.title}>
                          <strong>{item.title}</strong> {renderRich(item.body)}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </section>
              ))}
            </div>
          </div>
        </div>
      </main>
      <SiteFooter config={config} />
    </>
  );
}
