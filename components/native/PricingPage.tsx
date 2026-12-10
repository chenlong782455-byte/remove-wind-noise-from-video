'use client';

import { useEffect, useState } from 'react';
import { uiStringsFor } from '../../lib/ui-strings';
import { SiteFooter, SiteHeader } from '../site/SiteChrome';
import { renderCopy, SectionText, Updated, type PageProps } from './HomePage';

const PLANS = [
  {
    id: 'free',
    name: 'Free',
    month: 0,
    year: 0,
    lead: 'Hear the difference on your own clip, and keep a short one.',
    points: ['Up to one minute per clip', 'No sign-in for a short export', 'No watermark'],
  },
  {
    id: 'editor',
    name: 'Editor',
    month: 8,
    year: 80,
    lead: 'Bring the whole interview back to your edit without uploading it.',
    points: ['Up to 30 minutes per clip', '360 minutes a month', 'Cancel anytime'],
  },
  {
    id: 'studio',
    name: 'Studio',
    month: 29,
    year: 290,
    lead: 'Finish longer interviews without splitting them across exports.',
    points: ['Up to 60 minutes per video', '1,800 minutes a month', 'Cancel anytime'],
  },
];

export default function PricingPage({ content, config, route }: PageProps) {
  const u = uiStringsFor(config.language);
  const [yearly, setYearly] = useState(false);
  // Real, measured count from this site's own event log — never a placeholder number.
  const [results7d, setResults7d] = useState<number | null>(null);
  useEffect(() => {
    let live = true;
    fetch('/api/_site/stats').then((r) => (r.ok ? r.json() : null)).then((d) => {
      if (live && d && Number.isFinite(d.results7d)) setResults7d(d.results7d);
    }).catch(() => {});
    return () => { live = false; };
  }, []);
  return (
    <>
      <SiteHeader config={config} route={route} />
      <main id="main-content" className="wrap inner pricing">
        <div className="inner-head">
          <h1>{content.h1}</h1>
          <p className="lede">{renderCopy(content.heroText)}</p>
          <Updated label={u.updated} />
        </div>
        <div className="billing" role="group" aria-label={u.billingPeriod}>
          <button type="button" aria-pressed={!yearly} onClick={() => setYearly(false)}>{u.monthly}</button>
          <button type="button" aria-pressed={yearly} onClick={() => setYearly(true)}>{u.yearlySave}</button>
        </div>
        <div className="plan-row">
          {PLANS.map((plan) => {
            const figure = plan.id === 'free' ? 0 : yearly ? Math.round(plan.year / 12) : plan.month;
            return (
              <article className={plan.id === 'editor' ? 'plan recommended' : 'plan'} key={plan.id}>
                <h2>{plan.name}</h2>
                {plan.id === 'editor' ? <p className="mark">{u.recommended}</p> : null}
                <p className="lead">{plan.lead}</p>
                <p className="figure">${figure}{plan.id === 'free' ? '' : <span> /mo</span>}</p>
                {plan.id !== 'free' && yearly ? <p className="terms">Save about 17%. Billed ${plan.year} yearly.</p> : null}
                {plan.id !== 'free' && !yearly ? <p className="terms">Billed ${plan.month} each month.</p> : null}
                <ul>{plan.points.map((point) => <li key={point}>{point}</li>)}</ul>
                {plan.id === 'free'
                  ? <a className="quiet" href="/#tool">{u.startFree}</a>
                  : <span className="soon">{u.billingSoon}</span>}
              </article>
            );
          })}
        </div>
        <div className="offer-trust">
          <p className="terms">Cancel at any time from your account: no further charge is made, and what you paid for stays available until the end of the period already paid. Within 14 days of a charge, if you have not used the paid allowance that charge covers, ask for a full refund through the <a href="/contact/">contact page</a>. Full terms: <a href="/refund/">refund policy</a>.</p>
          {results7d !== null ? <p className="terms" data-results-7d>Clips cleaned on this site in the last 7 days: {results7d}.</p> : null}
        </div>
        {content.sections.map((section) => (
          <section className="story" key={section.id} id={section.id}>
            <SectionText s={section} />
          </section>
        ))}
        {content.faq?.length ? content.faq.map((item) => <details key={item.question}><summary>{item.question}</summary><p>{renderCopy(item.answer)}</p></details>) : null}
        <p className="trust"><a href="/refund/">{u.refundPolicy}</a> · <a href="/contact/">{u.contactUs}</a></p>
      </main>
      <SiteFooter config={config} />
    </>
  );
}
