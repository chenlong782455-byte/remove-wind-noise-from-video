import { SiteHeader, SiteFooter } from "../site/SiteChrome";
import { richParagraphs, renderRich } from "../../lib/rich-text";
import { GuideFigure } from "./GuideFigures";
import { siteConfig } from "../../lib/site-config";
import content from "../../content/how-local-video-cleanup-works.json";

/** The route's recorded lastModified, so the visible marker and the JSON-LD
 *  dateModified stay one date across builds — never the build time. */
const UPDATED_ISO = siteConfig.routes.find((r) => r.path === "/how-local-video-cleanup-works/")?.lastModified ?? "";
const UPDATED = UPDATED_ISO
  ? new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric" }).format(new Date(`${UPDATED_ISO}T00:00:00Z`))
  : "";

type GuideSection = {
  id: string;
  title: string;
  body: string;
  items?: { title: string; body?: string }[];
  figure?: string;
  table?: { caption?: string; columns: string[]; rows: { cells: string[] }[] };
};

export function HowLocalVideoCleanupWorksPage() {
  const c = content as typeof content & { h1?: string; heroText?: string; ctas?: { label: string; href: string; primary?: boolean }[]; faq?: { question: string; answer: string }[] };
  return (
    <>
      <SiteHeader config={siteConfig} />
      <main id="main-content">
        <section className="page-hero">
          <div className="wrap">
            <h1>{c.h1 ?? c.title}</h1>
            <p className="lede">{c.heroText}</p>
            <div className="hero-ctas">
              {(c.ctas ?? []).map((cta) => (
                <a key={cta.href + cta.label} className="btn-primary" href={cta.href}>{cta.label}</a>
              ))}
            </div>
          </div>
        </section>
        {(content.sections as GuideSection[]).map((s) => (
          <section className="page-section" key={s.id} aria-labelledby={`${s.id}-title`}>
            <div className="wrap about-wrap">
              <h2 id={`${s.id}-title`}>{s.title}</h2>
              {richParagraphs(s.body)}
              {s.table ? (
                <figure className="cmp-figure">
                  <div className="cmp-scroll ss-scroll" role="region" aria-label={s.table.caption || "Data table"} tabIndex={0}>
                    <table className="cmp-table">
                      {s.table.caption ? <caption>{s.table.caption}</caption> : null}
                      <thead>
                        <tr>
                          {s.table.columns.map((col) => (
                            <th key={col} scope="col">{col}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {s.table.rows.map((row) => (
                          <tr key={row.cells[0]}>
                            {row.cells.map((cell, i) =>
                              i === 0 ? (
                                <th key={cell} scope="row">{cell}</th>
                              ) : (
                                <td key={cell}>{cell}</td>
                              ),
                            )}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </figure>
              ) : null}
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
              {s.figure ? <GuideFigure kind={s.figure} /> : null}
            </div>
          </section>
        ))}
        {(c.faq ?? []).length ? (
          <section className="page-section" aria-labelledby="how-cleanup-works-faq-title">
            <div className="wrap about-wrap">
              <div className="section-head">
                <h2 id="how-cleanup-works-faq-title">Frequently asked questions</h2>
                <p className="small">Last updated: <time dateTime={UPDATED_ISO}>{UPDATED}</time></p>
              </div>
              <div className="faq-list">
                {(c.faq ?? []).map((f) => (
                  <details key={f.question}>
                    <summary>{f.question}</summary>
                    <p>{renderRich(f.answer)}</p>
                  </details>
                ))}
              </div>
            </div>
          </section>
        ) : null}
        <section className="page-section" aria-labelledby="related-guides-title">
          <div className="wrap about-wrap">
            <div className="section-head">
              <h2 id="related-guides-title">Related guides</h2>
            </div>
            <p>For a device-specific walkthrough of the same filter, read <a href="/remove-wind-noise-from-video-iphone/">Remove Wind Noise From iPhone Video</a>. For footage you have already shot, follow the step-by-step guide to <a href="/how-to-remove-wind-noise-from-video/">removing wind noise from a video you've already shot</a>.</p>
          </div>
        </section>
        <section className="closing">
          <div className="wrap about-wrap">
            <h2>Verify it on your own footage</h2>
            <p>Load one real clip into the free tool, listen to the loudness-matched before-and-after, and export a no-watermark MP4 — nothing uploads at any point, so the result you hear is the one your file produced.</p>
            <a className="btn-primary" href="/">Open the wind cleaner</a>
          </div>
        </section>
      </main>
      <SiteFooter config={siteConfig} />
    </>
  );
}
