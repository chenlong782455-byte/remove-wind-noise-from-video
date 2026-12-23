import { SiteHeader, SiteFooter } from "../site/SiteChrome";
import { renderRich } from "../../lib/rich-text";
import { siteConfig } from "../../lib/site-config";
import content from "../../content/remove-wind-noise-from-drone-video.json";

/** The route's recorded lastModified, so the visible marker matches the
 *  last-updated promise in the site settings. */
const UPDATED_ISO = siteConfig.routes.find((r) => r.path === "/remove-wind-noise-from-drone-video/")?.lastModified ?? "";
const UPDATED = UPDATED_ISO
  ? new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric" }).format(new Date(`${UPDATED_ISO}T00:00:00Z`))
  : "";

type GuideSection = {
  id: string;
  title: string;
  body: string;
  items?: { title: string; body: string }[];
  table?: { caption?: string; columns: string[]; rows: { cells: string[] }[] };
};

type FaqItem = { question: string; answer: string };

/** The frozen jump targets this guide is deep-linked by (post-launch re-check:
 *  its sections had no rendered anchors — only the headings carried ids). Each
 *  section takes the anchor its role is linked by; the sections the seven names
 *  do not cover keep their own content id, so every section is linkable.
 *  "move-to-iphone" shares the delivery section, which is the step that walks
 *  the footage from the card onto the device you edit on. */
const SECTION_ANCHORS: Record<string, string> = {
  "two-noise-sources": "why-drone-audio-is-different",
  "straight-from-card": "nothing-uploaded",
  "strength-two-passes": "step-by-step",
  "sync-check": "export-and-verify",
  "honest-limits": "limits",
  "other-cameras": "neighbouring-guides",
};
const EXTRA_SECTION_ANCHORS: Record<string, string[]> = {
  "straight-from-card": ["move-to-iphone"],
};

export function DroneGuidePage() {
  const c = content as typeof content & { h1?: string; heroText?: string; ctas?: { label: string; href: string; primary?: boolean }[]; faq?: FaqItem[] };
  const faq = (c.faq ?? []) as FaqItem[];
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
            <p className="small">Last updated: <time dateTime={UPDATED_ISO}>{UPDATED}</time></p>
          </div>
        </section>
        {(content.sections as GuideSection[]).map((s) => (
          <section className="page-section" key={s.id} id={SECTION_ANCHORS[s.id] ?? s.id} aria-labelledby={`${s.id}-title`}>
            <div className="wrap about-wrap">
              {(EXTRA_SECTION_ANCHORS[s.id] ?? []).map((a) => (
                <span key={a} id={a} />
              ))}
              <h2 id={`${s.id}-title`}>{s.title}</h2>
              <p>{renderRich(s.body)}</p>
              {s.table ? (
                <figure className="cmp-figure">
                  <div className="cmp-scroll ss-scroll">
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
            </div>
          </section>
        ))}
        {faq.length ? (
          <section className="page-section" aria-labelledby="drone-guide-faq-title">
            <div className="wrap about-wrap">
              <div className="section-head">
                <h2 id="drone-guide-faq-title">Frequently asked questions</h2>
              </div>
              <div className="faq-list">
                {faq.map((f) => (
                  <details key={f.question}>
                    <summary>{f.question}</summary>
                    <p>{renderRich(f.answer)}</p>
                  </details>
                ))}
              </div>
            </div>
          </section>
        ) : null}
        <section className="closing">
          <div className="wrap">
            <h2>Clean the wind out now</h2>
            <p>Load your drone clip into the tool on the home page and judge the cut on your own footage — the settings guidance above is written for exactly that moment. If the windy file is travel-vlog narration rather than propeller rumble, the <a href="/remove-wind-noise-from-vlog-video/">travel vlog page</a> opens the cleaner with the travel strength already checked.</p>
            <a className="btn-primary" href="/">Open the wind cleaner</a>
          </div>
        </section>
      </main>
      <SiteFooter config={siteConfig} />
    </>
  );
}
