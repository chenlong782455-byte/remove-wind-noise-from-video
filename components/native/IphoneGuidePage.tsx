import { SiteHeader, SiteFooter } from "../site/SiteChrome";
import { richParagraphs, renderRich } from "../../lib/rich-text";
import { GuideFigure } from "./GuideFigures";
import { siteConfig } from "../../lib/site-config";
import content from "../../content/remove-wind-noise-from-video-iphone.json";

/** The route's recorded lastModified, so the visible marker and the JSON-LD
 *  dateModified stay one date across builds. */
const UPDATED_ISO = siteConfig.routes.find((r) => r.path === "/remove-wind-noise-from-video-iphone/")?.lastModified ?? "";
const UPDATED = UPDATED_ISO
  ? new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric" }).format(new Date(`${UPDATED_ISO}T00:00:00Z`))
  : "";

/** A body written as **Label:** text runs becomes label/text rows, so each
 *  label is a scan anchor instead of a 50-word prose wall. Bodies without at
 *  least two such labels keep the plain line-per-sentence rendering. */
function labelledSteps(body: string): { label: string; text: string }[] | null {
  const matches = [...body.matchAll(/\*\*([^*]+):\*\*/g)];
  if (matches.length < 2) return null;
  return matches.map((m, i) => ({
    label: m[1],
    text: body
      .slice(m.index! + m[0].length, i + 1 < matches.length ? matches[i + 1].index! : undefined)
      .trim(),
  }));
}

type GuideSection = {
  id: string;
  title: string;
  body: string;
  items?: { title: string; body: string }[];
  figure?: string;
  table?: { caption?: string; columns: string[]; rows: { cells: string[] }[] };
};

export function IphoneGuidePage() {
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
                      {(() => {
                        const steps = labelledSteps(item.body ?? "");
                        if (!steps) {
                          return (item.body ?? "")
                            .split(/(?<=[.!?])\s+/)
                            .map((line) => line.trim())
                            .filter(Boolean)
                            .map((line, i) => (
                              <p className="check-line" key={i}>{renderRich(line)}</p>
                            ));
                        }
                        return (
                          <dl className="step-defs">
                            {steps.map((step) => (
                              <div className="step-def" key={step.label}>
                                <dt>{step.label}</dt>
                                <dd>{renderRich(step.text)}</dd>
                              </div>
                            ))}
                          </dl>
                        );
                      })()}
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
              <h2 id="related-guides-title">Related guide</h2>
            </div>
            <p>The companion reading for this page: <a href="/how-local-video-cleanup-works/">How local video cleanup works (and where your files go)</a>. It pays off most after your first cleaned clip, when the before-and-after difference is still fresh in your ears. And if the noise came off a drone — a constant propeller rumble running under the wind — the <a href="/remove-wind-noise-from-drone-video/">drone wind-noise guide</a> covers that variant step by step.</p>
          </div>
        </section>
        {(c.faq ?? []).length ? (
          <section className="page-section" aria-labelledby="iphone-guide-faq-title">
            <div className="wrap about-wrap">
              <div className="section-head">
                <h2 id="iphone-guide-faq-title">Frequently asked questions</h2>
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
        <section className="closing">
          <div className="wrap">
            <h2>Clean the wind out now</h2>
            <p>Load your iPhone clip into the free tool and hear the difference before you export — a single file up to three minutes and 100 MB is covered by the free tier.</p>
            <a className="btn-primary" href="/">Open the wind cleaner</a>
          </div>
        </section>
      </main>
      <SiteFooter config={siteConfig} />
    </>
  );
}
