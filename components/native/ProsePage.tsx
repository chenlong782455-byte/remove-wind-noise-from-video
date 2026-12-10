import type { ReactNode } from "react";
import { SiteHeader, SiteFooter } from "../site/SiteChrome";
import { siteConfig } from "../../lib/site-config";
import { richParagraphs } from "../../lib/rich-text";

/** A legal / policy page: the document reads first, one column, calm. */
export function ProsePage({
  c,
  children,
}: {
  c: {
    title: string;
    description: string;
    h1: string;
    heroText?: string;
    sections?: { id: string; title: string; body: string }[];
  };
  children?: ReactNode;
}) {
  return (
    <>
      <SiteHeader config={siteConfig} />
      <main id="main-content" className="prose-page">
        <div className="wrap">
          <div className="prose-head">
            <h1>{c.h1}</h1>
            {c.heroText ? <p className="prose-lede">{c.heroText}</p> : null}
          </div>
          <div className="prose-body">
            {(c.sections ?? []).map((s) => (
              <section key={s.id} id={s.id}>
                <h2>{s.title}</h2>
                {richParagraphs(s.body)}
              </section>
            ))}
            {children}
          </div>
        </div>
      </main>
      <SiteFooter config={siteConfig} />
    </>
  );
}
