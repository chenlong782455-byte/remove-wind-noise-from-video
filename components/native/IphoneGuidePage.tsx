import { SiteHeader, SiteFooter } from "../site/SiteChrome";
import { LimitCard, PaywallMoments } from "../Paywall";
import { entry } from "../../lib/paywall-offer";
import { uiStringsFor } from "../../lib/ui-strings";
import { renderRich } from "../../lib/rich-text";
import { siteConfig } from "../../lib/site-config";
import content from "../../content/remove-wind-noise-from-video-iphone.json";

/** The route's recorded lastModified, so the visible marker and the JSON-LD
 *  dateModified stay one date across builds. */
const UPDATED_ISO = siteConfig.routes.find((r) => r.path === "/remove-wind-noise-from-video-iphone/")?.lastModified ?? "";
const UPDATED = UPDATED_ISO
  ? new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric" }).format(new Date(`${UPDATED_ISO}T00:00:00Z`))
  : "";

const t = uiStringsFor(siteConfig.language);

type GuideSection = {
  id: string;
  title: string;
  body: string;
  items?: { title: string; body: string }[];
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
              <p>{renderRich(s.body)}</p>
              {s.items ? (
                <ul className="point-list">
                  {s.items.map((item) => (
                    <li key={item.title}>
                      <h3>{item.title}</h3>
                      <p>{renderRich(item.body)}</p>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          </section>
        ))}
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
            <PaywallMoments>
              <LimitCard
                offer={entry.paywall.cards.offer}
                title={t.payLimitTitle}
                limit={{ free: 3, paid: 10, unit: "minute" }}
                freeLabel={t.payLimitFreeLabel}
                paidLabel={t.payLimitPaidLabel}
                workaround={t.payLimitWorkaround}
                lang={siteConfig.language}
              />
            </PaywallMoments>
            <a className="btn-primary" href="/">Open the wind cleaner</a>
          </div>
        </section>
      </main>
      <SiteFooter config={siteConfig} />
    </>
  );
}
