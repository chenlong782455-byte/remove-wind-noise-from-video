import { SiteHeader, SiteFooter } from "../site/SiteChrome";
import { renderRich } from "../../lib/rich-text";
import { siteConfig } from "../../lib/site-config";
import content from "../../content/pricing.json";

/** The page's own last-updated date: the route's recorded lastModified, so the
 *  visible marker and the JSON-LD dateModified stay one date across builds. */
const UPDATED_ISO = siteConfig.routes.find((r) => r.path === "/pricing/")?.lastModified ?? "";
const UPDATED = UPDATED_ISO
  ? new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric" }).format(new Date(`${UPDATED_ISO}T00:00:00Z`))
  : "";

/** Render the comparison table from approved copy, labelled rows that
    restack on a phone. */
function PlanTable({ table }: { table: { caption: string; columns: string[]; rows: { cells: string[] }[] } }) {
  return (
    <figure className="cmp-figure">
      <div className="cmp-scroll" role="region" aria-label={table.caption} tabIndex={0}>
        <table className="cmp-table">
          <caption>{table.caption}</caption>
          <thead>
            <tr>
              <th scope="col">Limits</th>
              {table.columns.map((c) => (
                <th scope="col" key={c}>{c}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {table.rows.map((r, i) => (
              <tr key={i}>
                {r.cells.map((cell, j) =>
                  j === 0 ? <th scope="row" key={j}>{cell}</th> : <td key={j}>{cell}</td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  );
}

export function PricingPage() {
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
        {content.sections.map((s) => {
          if (s.id === "plans" && "items" in s) {
            return (
              <section className="page-section" key={s.id} aria-labelledby={`${s.id}-title`}>
                <div className="section-head">
                  <h2 id={`${s.id}-title`}>{s.title}</h2>
                  <p>{s.body}</p>
                </div>
                <div className="plan-grid">
                  {s.items!.map((item) => {
                    const plan = item as { title: string; body: string; tier?: string; cta?: string };
                    return (
                      <article className="plan-card" key={item.title}>
                        <h3>{item.title}</h3>
                        <p>{renderRich(item.body)}</p>
                        {plan.tier && plan.cta ? (
                          <p className="plan-cta">
                            <a className="btn-primary" href={`/api/pay/checkout?plan=${plan.tier}`} data-shipsite-checkout data-product={plan.tier}>{plan.cta}</a>
                          </p>
                        ) : null}
                      </article>
                    );
                  })}
                </div>
                <p className="small">{renderRich("Cancel at any time from your account: no further charge is made after the period you have paid for. Within 14 days of a charge, if you have not used the paid allowance that charge covers, ask for a full refund through the [contact page](/contact/); the [refund and cancellation page](/refund/) has the full terms.")}</p>
              </section>
            );
          }
          if (s.id === "comparison" && "table" in s) {
            return (
              <section className="page-section" key={s.id} aria-labelledby={`${s.id}-title`}>
                <div className="section-head">
                  <h2 id={`${s.id}-title`}>{s.title}</h2>
                  <p>{s.body}</p>
                </div>
                <PlanTable table={s.table as never} />
              </section>
            );
          }
          if (s.id === "faq") {
            return (
              <section className="page-section" key={s.id} aria-labelledby={`${s.id}-title`}>
                <div className="section-head">
                  <h2 id={`${s.id}-title`}>{s.title}</h2>
                  <p>{renderRich(s.body)}</p>
                  <p className="small">Last updated: <time dateTime={UPDATED_ISO}>{UPDATED}</time></p>
                </div>
                <p className="plan-cta">
                  <a className="btn-primary" href="/api/pay/portal" data-shipsite-billing-portal>Manage or cancel your plan</a>
                </p>
                <div className="faq-list">
                  {(c.faq ?? []).map((f) => (
                    <details key={f.question}>
                      <summary>{f.question}</summary>
                      <p>{renderRich(f.answer)}</p>
                    </details>
                  ))}
                </div>
              </section>
            );
          }
          return null;
        })}
      </main>
      <SiteFooter config={siteConfig} />
    </>
  );
}
