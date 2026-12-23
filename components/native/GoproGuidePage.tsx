import { SiteHeader, SiteFooter } from "../site/SiteChrome";
import { richParagraphs, renderRich } from "../../lib/rich-text";
import { GuideFigure } from "./GuideFigures";
import { siteConfig } from "../../lib/site-config";
import content from "../../content/remove-wind-noise-from-gopro-video.json";

/** The route's recorded lastModified, so the visible marker matches the
 *  last-updated promise in the site settings. */
const UPDATED_ISO = siteConfig.routes.find((r) => r.path === "/remove-wind-noise-from-gopro-video/")?.lastModified ?? "";
const UPDATED = UPDATED_ISO
  ? new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric" }).format(new Date(`${UPDATED_ISO}T00:00:00Z`))
  : "";

type GuideSection = {
  id: string;
  title: string;
  body: string;
  items?: { title: string; body: string }[];
  figure?: string;
  table?: { caption?: string; columns: string[]; rows: { cells: string[] }[] };
};

type FaqItem = { question: string; answer: string };

export function GoproGuidePage() {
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
          <section className="page-section" key={s.id} aria-labelledby={`${s.id}-title`}>
            <div className="wrap about-wrap">
              <h2 id={`${s.id}-title`}>{s.title}</h2>
              {richParagraphs(s.body)}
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
              {s.figure ? <GuideFigure kind={s.figure} /> : null}
            </div>
          </section>
        ))}
        <section className="page-section" aria-labelledby="related-guides-title">
          <div className="wrap about-wrap">
            <div className="section-head">
              <h2 id="related-guides-title">Related guides</h2>
            </div>
            <ul className="point-list">
              <li>
                <strong>How local video cleanup works (and where your files go)</strong> — the zero-upload guarantee behind every step here: <a href="/how-local-video-cleanup-works/">the mechanism, stage by stage</a>.
              </li>
              <li>
                <strong>Clip from a phone instead of the camera?</strong> The <a href="/remove-wind-noise-from-video-iphone/">iPhone wind-noise guide</a> covers that recording path.
              </li>
              <li>
                <strong>Constant propeller rumble under the wind?</strong> That is its own job — the <a href="/remove-wind-noise-from-drone-video/">drone wind-noise guide</a>.
              </li>
              <li>
                <strong>Wind over road narration?</strong> The <a href="/remove-wind-noise-from-vlog-video/">travel vlog page</a> opens the cleaner with the travel strength preset already checked.
              </li>
            </ul>
          </div>
        </section>
        {faq.length ? (
          <section className="page-section" aria-labelledby="gopro-guide-faq-title">
            <div className="wrap about-wrap">
              <div className="section-head">
                <h2 id="gopro-guide-faq-title">Frequently asked questions</h2>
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
            <p>Load your GoPro clip into the free tool, judge it on the loudness-matched before-and-after, and export a watermark-free MP4 — nothing uploads at any point.</p>
            <a className="btn-primary" href="/">Open the wind cleaner</a>
          </div>
        </section>
      </main>
      <SiteFooter config={siteConfig} />
    </>
  );
}
