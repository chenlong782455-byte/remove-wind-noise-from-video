import type { ReactNode } from 'react';
import type { PageContent } from '../../lib/content';
import type { SiteConfig } from '../../lib/site-config';
import { uiStringsFor } from '../../lib/ui-strings';
import { SiteFooter, SiteHeader } from '../site/SiteChrome';
import type { NativeRouteProps } from './registry';
import { WindTool } from './WindTool';

type Section = NonNullable<PageContent['sections']>[number];

export type PageProps = NativeRouteProps;

export function renderCopy(text: string): ReactNode[] {
  return text.split(/(\[[^\]]+\]\([^)]+\))/g).map((part, index) => {
    const match = part.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
    return match ? <a key={index} href={match[2]}>{match[1]}</a> : part;
  });
}

export function SectionText({ s }: { s: Section }) {
  return (
    <>
      <h2>{s.title}</h2>
      <p>{renderCopy(s.body)}</p>
      {s.items?.length ? <ul>{s.items.map((item) => <li key={item.title}><strong>{item.title}.</strong> {renderCopy(item.body)}</li>)}</ul> : null}
      {s.steps?.length ? <ol>{s.steps.map((step) => <li key={step.title}><strong>{step.title}.</strong> {renderCopy(step.body)}</li>)}</ol> : null}
    </>
  );
}

export default function HomePage({ content, config, route }: PageProps) {
  const u = uiStringsFor(config.language);
  const tool = content.sections[0];
  const rest = content.sections.slice(1);
  const last = rest.at(-1);
  const body = last ? rest.slice(0, -1) : rest;
  return (
    <>
      <SiteHeader config={config} route={route} />
      <main id="main-content" className="home">
        <section className="wrap hero" id="tool">
          <div className="hero-copy">
            <h1>{content.h1}</h1>
            <p className="updated"><time dateTime="2026-12-03">{u.updated}</time></p>
            <p className="lede">{renderCopy(content.heroText)}</p>
          </div>
          <WindTool u={u} />
        </section>
        {body.map((section) => (
          <section className="wrap story" key={section.id} id={section.id}>
            <SectionText s={section} />
          </section>
        ))}
        {content.faq?.length ? (
          <section className="wrap story" id="questions">
            {content.faq.map((item) => <details key={item.question}><summary>{item.question}</summary><p>{renderCopy(item.answer)}</p></details>)}
          </section>
        ) : null}
        {last ? (
          <section className="wrap story close" id={last.id}>
            <SectionText s={last} />
            <a className="return" href="#tool">{u.cleanVideo}</a>
          </section>
        ) : null}
      </main>
      <SiteFooter config={config} />
    </>
  );
}
