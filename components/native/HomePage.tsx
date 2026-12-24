import type { ReactNode } from "react";
import { Fragment } from "react";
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

/** Frequency-band sketch for the "one knob" section: the strength knob reduces
 *  the low wind-rumble band; the speech band above it is left alone. */
function WindBandDiagram() {
  return (
    <figure className="band-figure">
      <svg viewBox="0 0 560 158" role="img" aria-label="Diagram of two frequency bands: a speech band that stays untouched, above a wind-rumble band that the strength knob reduces.">
        <rect x="40" y="18" width="480" height="46" rx="6" fill="var(--surface-2)" stroke="var(--edge)" />
        <text x="280" y="46" textAnchor="middle" fontSize="14" fill="currentColor">Speech band — left alone</text>
        <rect x="40" y="102" width="480" height="46" rx="6" fill="var(--surface)" stroke="var(--accent)" />
        <text x="280" y="130" textAnchor="middle" fontSize="14" fill="currentColor">Wind rumble — reduced by the knob</text>
        <path d="M 280 96 L 280 74 M 274 80 L 280 72 L 286 80" fill="none" stroke="var(--accent)" strokeWidth="2" />
        <text x="8" y="71" fontSize="11" fill="var(--muted)">high</text>
        <text x="8" y="131" fontSize="11" fill="var(--muted)">low</text>
        <text x="530" y="131" fontSize="11" fill="var(--muted)">Hz</text>
      </svg>
      <figcaption>The strength knob sets how much of the wind band is reduced; the speech band above it is left alone.</figcaption>
    </figure>
  );
}

/** Three-step export sketch for the formats section: clean, re-align, download. */
function ExportFlowDiagram() {
  return (
    <figure className="flow-figure">
      <div className="flow-diagram">
        <span className="flow-step">Clean (one strength knob)</span>
        <span className="flow-arrow" aria-hidden="true">→</span>
        <span className="flow-step">Loudness re-aligned</span>
        <span className="flow-arrow" aria-hidden="true">→</span>
        <span className="flow-step">Watermark-free MP4, audio in sync</span>
      </div>
      <figcaption>The cleaned audio is written back onto the same timeline, so speech and picture stay in sync in the downloaded file.</figcaption>
    </figure>
  );
}

/** One-pass sketch for the direct-answer section: the whole job, start to export. */
function CleanupFlowDiagram() {
  return (
    <figure className="flow-figure">
      <div className="flow-diagram">
        <span className="flow-step">Select your video</span>
        <span className="flow-arrow" aria-hidden="true">→</span>
        <span className="flow-step">Set one strength knob</span>
        <span className="flow-arrow" aria-hidden="true">→</span>
        <span className="flow-step">Loudness-matched before-and-after</span>
        <span className="flow-arrow" aria-hidden="true">→</span>
        <span className="flow-step">Export a no-watermark MP4</span>
      </div>
      <figcaption>One continuous pass through the stages above: the finished file appears beside the tool, ready to export.</figcaption>
    </figure>
  );
}

/** Two-lane sketch for the AI-label section: where the work runs on this page
 *  versus a typical cloud remover — the same low-band cut, a different place. */
function AiLabelFlowDiagram() {
  return (
    <figure className="flow-figure">
      <div className="ai-flow-rows">
        <div className="ai-flow-row">
          <span className="ai-flow-label">This page — in your browser</span>
          <div className="flow-diagram">
            <span className="flow-step">Pick a video</span>
            <span className="flow-arrow" aria-hidden="true">→</span>
            <span className="flow-step">One strength knob (high-pass)</span>
            <span className="flow-arrow" aria-hidden="true">→</span>
            <span className="flow-step">Loudness-matched listen</span>
            <span className="flow-arrow" aria-hidden="true">→</span>
            <span className="flow-step">Export MP4, nothing uploaded</span>
          </div>
        </div>
        <div className="ai-flow-row">
          <span className="ai-flow-label">Typical cloud “AI” remover</span>
          <div className="flow-diagram">
            <span className="flow-step">Upload the full video</span>
            <span className="flow-arrow" aria-hidden="true">→</span>
            <span className="flow-step">Queue on a server</span>
            <span className="flow-arrow" aria-hidden="true">→</span>
            <span className="flow-step">The same low-band cut</span>
            <span className="flow-arrow" aria-hidden="true">→</span>
            <span className="flow-step">Download — often watermarked</span>
          </div>
        </div>
      </div>
      <figcaption>Both do the same low-band cut; the difference is where the work runs and what leaves your device.</figcaption>
    </figure>
  );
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
            {home.heroHint ? <p className="ss-hint">{home.heroHint}</p> : null}
          </div>
          <WindTool u={u} />
        </section>
        {sections.map((section) => {
          const layout = section.layout;
          const diagram = section.diagram === "wind-band" ? <WindBandDiagram /> : section.diagram === "export-flow" ? <ExportFlowDiagram /> : section.diagram === "cleanup-flow" ? <CleanupFlowDiagram /> : section.diagram === "ai-label-flow" ? <AiLabelFlowDiagram /> : null;
          return (
          <section key={section.id} id={section.id} className={"page-section" + ((layout === "split" && diagram) || section.id === "reduce-direct-answer" ? "" : " prose-center")}>
            {layout === "split" && diagram ? (
              <div className="split-feature">
                <div className="section-head">
                  <h2>{section.title}</h2>
                  <p>{richText(section.body)}</p>
                </div>
                <div className="split-figure">{diagram}</div>
              </div>
            ) : section.id === "reduce-direct-answer" ? (
              <div className="section-split">
                <div className="section-head">
                  <h2>{section.title}</h2>
                  {home.heroText ? <p className="lede">{home.heroText}</p> : null}
                  {section.body ? <p>{richText(section.body)}</p> : null}
                </div>
                <aside className="section-aside ss-flow" aria-label="Key numbers for the cut">
                  <h3>The cut in numbers</h3>
                  <dl>
                    <div>
                      <dt>≈200 Hz</dt>
                      <dd>Where wind lives; the voice sits above it</dd>
                    </div>
                    <div>
                      <dt>+60 Hz / step</dt>
                      <dd>How far each strength step moves the cutoff</dd>
                    </div>
                    <div>
                      <dt>−8.2 dB</dt>
                      <dd>Wind band at the default strength 3 on the sample clip; speech band −0.3 dB</dd>
                    </div>
                    <div>
                      <dt>0 files</dt>
                      <dd>Uploaded — the whole cut runs in your browser</dd>
                    </div>
                  </dl>
                </aside>
              </div>
            ) : (
              <div className="section-head">
                <h2>{section.title}</h2>
                {section.body ? <p>{richText(section.body)}</p> : null}
              </div>
            )}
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
            {section.items && layout === "split" ? (
              <div className="split-notes">
                {section.items.map((item) => (
                  <div key={item.title} className="split-note">
                    <h3>{item.title}</h3>
                    <p>{richText(item.body)}</p>
                  </div>
                ))}
              </div>
            ) : section.items && layout === "rows" ? (
              <div className="point-rows">
                {section.items.map((item) => (
                  <div key={item.title} className="point-row">
                    <h3>{item.title}</h3>
                    <p>{richText(item.body)}</p>
                  </div>
                ))}
              </div>
            ) : section.items && layout === "offset" ? (
              <div className="offset-list">
                {section.items.map((item) => (
                  <div key={item.title} className="offset-note">
                    <h3>{item.title}</h3>
                    <p>{richText(item.body)}</p>
                  </div>
                ))}
              </div>
            ) : section.items && layout === "spec" ? (
              <dl className="spec-list">
                {section.items.map((item) => (
                  <div key={item.title} className="spec-row">
                    <dt>{item.title}</dt>
                    <dd>{richText(item.body)}</dd>
                  </div>
                ))}
              </dl>
            ) : section.items ? (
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
            {section.table ? (
              <figure className="cmp-figure">
                <div className="cmp-scroll ss-scroll">
                  <table className="cmp-table">
                    {section.table.caption ? <caption>{section.table.caption}</caption> : null}
                    <thead>
                      <tr>
                        {section.table.columns.map((col) => (
                          <th key={col} scope="col">{col}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {section.table.rows.map((row) => (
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
            {layout !== "split" ? diagram : null}
          </section>
          );
        })}
        {faq.length ? (
          <section className="page-section faq prose-center" id="faq">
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
