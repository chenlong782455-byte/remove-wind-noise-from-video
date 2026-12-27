import { SiteHeader, SiteFooter } from "../site/SiteChrome";
import { richParagraphs, renderRich } from "../../lib/rich-text";
import { siteConfig } from "../../lib/site-config";
import content from "../../content/how-to-remove-wind-noise-from-video.json";

/** The route's recorded lastModified, so the visible marker matches the
 *  last-updated promise in the site settings. */
const UPDATED_ISO = siteConfig.routes.find((r) => r.path === "/how-to-remove-wind-noise-from-video/")?.lastModified ?? "";
const UPDATED = UPDATED_ISO
  ? new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric" }).format(new Date(`${UPDATED_ISO}T00:00:00Z`))
  : "";

type GuideSection = {
  id: string;
  title: string;
  body: string;
  items?: { title: string; body: string }[];
};

type FaqItem = { question: string; answer: string };

export function HowToRemoveWindNoisePage() {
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
              {s.items ? (
                <ul className="point-list">
                  {s.items.map((item) => (
                    <li key={item.title}>
                      <h3>{item.title}</h3>
                      <p className="check-line">{renderRich(item.body)}</p>
                    </li>
                  ))}
                </ul>
              ) : null}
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
                <strong>Where your files go while you work</strong> — the zero-upload guarantee behind every step above: <a href="/how-local-video-cleanup-works/">how local video cleanup works</a>.
              </li>
              <li>
                <strong>Shooting with a GoPro?</strong> Wind behaves differently on an action camera — <a href="/remove-wind-noise-from-gopro-video/">remove wind noise from gopro video</a> covers it.
              </li>
            </ul>
          </div>
        </section>
        {faq.length ? (
          <section className="page-section" aria-labelledby="wind-guide-faq-title">
            <div className="wrap about-wrap">
              <div className="section-head">
                <h2 id="wind-guide-faq-title">Frequently asked questions</h2>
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
            <p>Load your clip into the free tool, judge it on the loudness-matched before-and-after, and export a watermark-free MP4 — nothing uploads at any point.</p>
            <a className="btn-primary" href="/">Open the wind cleaner</a>
          </div>
        </section>
      </main>
      <SiteFooter config={siteConfig} />
    </>
  );
}
