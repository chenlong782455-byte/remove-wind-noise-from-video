import { Fragment } from "react";
import type { ReactNode } from "react";

import { SiteHeader, SiteFooter } from "../site/SiteChrome";
import { renderRich } from "../../lib/rich-text";
import { uiStringsFor } from "../../lib/ui-strings";
import { WindTool } from "./WindTool";
import { siteConfig } from "../../lib/site-config";
import content from "../../content/remove-wind-noise-from-vlog-video.json";

/** The route's recorded lastModified, so the visible marker and the JSON-LD
 *  dateModified stay one date across builds. */
const UPDATED_ISO = siteConfig.routes.find((r) => r.path === "/remove-wind-noise-from-vlog-video/")?.lastModified ?? "";
const UPDATED = UPDATED_ISO
  ? new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric" }).format(new Date(`${UPDATED_ISO}T00:00:00Z`))
  : "";

type LandingSection = {
  id: string;
  title: string;
  body: string;
  items?: { title: string; body: string }[];
};

/** The approved copy names the sibling guides without markup; these exact
 *  phrases are turned into links at render time — not a word of the copy
 *  changes. */
const GUIDE_LINKS: Record<string, string> = {
  "our iPhone guide": "/remove-wind-noise-from-video-iphone/",
  "the GoPro page": "/remove-wind-noise-from-gopro-video/",
  "the drone page": "/remove-wind-noise-from-drone-video/",
};

function withGuideLinks(body: string): ReactNode[] {
  return body
    .split(/(our iPhone guide|the GoPro page|the drone page)/)
    .map((part, i) => {
      const href = GUIDE_LINKS[part];
      return href ? (
        <a key={i} href={href}>{part}</a>
      ) : (
        <Fragment key={i}>{renderRich(part)}</Fragment>
      );
    });
}

/** The travel-vlog landing variant: the same tool loop as the homepage, opened
 *  with the travel strength preset already checked. */
export function VlogLandingPage() {
  const u = uiStringsFor(siteConfig.language);
  const sections = content.sections as LandingSection[];
  return (
    <>
      <SiteHeader config={siteConfig} />
      <main id="main-content">
        <section className="page-hero">
          <div className="wrap">
            <h1>{content.h1 ?? content.title}</h1>
            <p className="lede">{renderRich(content.heroText)}</p>
            <div className="hero-ctas">
              {(content.ctas ?? []).map((cta) => (
                <a key={cta.href + cta.label} className="btn-primary" href={cta.href}>{cta.label}</a>
              ))}
            </div>
          </div>
        </section>
        {sections.map((s) =>
          s.id === "clean-it-now" ? (
            <section className="closing" key={s.id} aria-labelledby={`${s.id}-title`}>
              <div className="wrap">
                <h2 id={`${s.id}-title`}>{s.title}</h2>
                <p>{renderRich(s.body)}</p>
                <a className="btn-primary" href="#tool">Clean the wind now</a>
              </div>
            </section>
          ) : (
            <section className="page-section" key={s.id} id={s.id} aria-labelledby={`${s.id}-title`}>
              <div className="wrap about-wrap">
                <h2 id={`${s.id}-title`}>{s.title}</h2>
                <p>{s.id === "other-cameras" ? withGuideLinks(s.body) : renderRich(s.body)}</p>
                {s.id === "tool" ? <WindTool u={u} initialStrength={4} /> : null}
                {s.items ? (
                  <ul className="point-list">
                    {s.items.map((item) => (
                      <li key={item.title}>
                        <h3>{item.title}</h3>
                        {(item.body ?? "")
                          .split(/(?<=[.!?])\s+/)
                          .map((line) => line.trim())
                          .filter(Boolean)
                          .map((line, i) => (
                            <p className="check-line" key={i}>{renderRich(line)}</p>
                          ))}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            </section>
          ),
        )}
        {(content.faq ?? []).length ? (
          <section className="page-section" aria-labelledby="vlog-landing-faq-title">
            <div className="wrap about-wrap">
              <div className="section-head">
                <h2 id="vlog-landing-faq-title">Frequently asked questions</h2>
                <p className="small">Last updated: <time dateTime={UPDATED_ISO}>{UPDATED}</time></p>
              </div>
              <div className="faq-list">
                {(content.faq ?? []).map((f) => (
                  <details key={f.question}>
                    <summary>{f.question}</summary>
                    <p>{renderRich(f.answer)}</p>
                  </details>
                ))}
              </div>
            </div>
          </section>
        ) : null}
      </main>
      <SiteFooter config={siteConfig} />
    </>
  );
}
