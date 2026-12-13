import type { ReactNode } from "react";
import { SiteHeader, SiteFooter } from "../site/SiteChrome";
import { siteConfig } from "../../lib/site-config";
import { uiStringsFor } from "../../lib/ui-strings";
import { WindTool } from "./WindTool";
import home from "../../content/home.json";

/** The page's own last-updated date: the route's recorded lastModified, so the
 *  visible marker and the JSON-LD dateModified stay one date across builds. */
const UPDATED_ISO = siteConfig.routes.find((r) => r.path === "/")?.lastModified ?? "";
const UPDATED = UPDATED_ISO
  ? new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric" }).format(new Date(`${UPDATED_ISO}T00:00:00Z`))
  : "";

function lede(text: string): string {
  const first = text.split(/(?<=\.)\s/)[0];
  return first.length > 24 ? first : text;
}

/** Render the copy's markdown links ([text](url)) as real anchors, the rest as text. */
function richText(text: string): ReactNode[] {
  const parts = text.split(/(\[[^\]]+\]\([^)]+\))/g);
  return parts.map((part, i) => {
    const m = part.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
    if (m) {
      return (
        <a key={i} href={m[2]}>
          {m[1]}
        </a>
      );
    }
    return <span key={i}>{part}</span>;
  });
}

export function HomePage() {
  const config = siteConfig;
  const u = uiStringsFor(config.language);
  const sections = home.sections ?? [];
  const faq = home.faq ?? [];
  return (
    <>
      <SiteHeader config={config} currentPath="/" />
      <main id="main-content">
        <section className="hero">
          <div className="hero-copy">
            <h1>{home.h1}</h1>
            <p className="lede">{lede(home.heroText)}</p>
          </div>
          <WindTool u={u} />
        </section>
        {sections.map((section) => (
          <section key={section.id} id={section.id} className="page-section">
            <div className="section-head">
              <h2>{section.title}</h2>
              <p>{richText(section.body)}</p>
            </div>
            {section.steps ? (
              <ol className="step-list">
                {section.steps.map((step) => (
                  <li key={step.title}>
                    <h3>{step.title}</h3>
                    <p>{richText(step.body)}</p>
                  </li>
                ))}
              </ol>
            ) : null}
            {section.items ? (
              <div className="point-grid">
                {section.items.map((item) => (
                  <div key={item.title} className="point">
                    <h3>{item.title}</h3>
                    <p>{richText(item.body)}</p>
                  </div>
                ))}
              </div>
            ) : null}
            {section.image ? (
              <figure className="section-figure">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={section.image.src} alt={section.image.alt} loading="lazy" />
                <figcaption>{section.image.caption}</figcaption>
              </figure>
            ) : null}
          </section>
        ))}
        {faq.length ? (
          <section className="page-section faq" id="faq">
            <div className="section-head">
              <h2>{u.faqTitle}</h2>
              <p className="small">Last updated: <time dateTime={UPDATED_ISO}>{UPDATED}</time></p>
            </div>
            <div className="faq-list">
              {faq.map((item) => (
                <details key={item.question}>
                  <summary>{item.question}</summary>
                  <p>{richText(item.answer.replace(/\n/g, " "))}</p>
                </details>
              ))}
            </div>
          </section>
        ) : null}
        <section className="closing">
          <h2>{u.closingTitle}</h2>
          <a className="btn-primary" href="#wind-tool">
            {u.removeWind}
          </a>
        </section>
      </main>
      <SiteFooter config={config} />
    </>
  );
}
