import { SiteHeader, SiteFooter } from "../site/SiteChrome";
import { renderRich } from "../../lib/rich-text";
import { siteConfig } from "../../lib/site-config";
import content from "../../content/about.json";
import { GuideFigure } from "./GuideFigures";

export function AboutPage() {
  const c = content as typeof content & { h1?: string; heroText?: string; ctas?: { label: string; href: string; primary?: boolean }[] };
  return (
    <>
      <SiteHeader config={siteConfig} />
      <main id="main">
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
        {content.sections.map((s) => (
          <section className="page-section" key={s.id} aria-labelledby={`${s.id}-title`}>
            <div className="wrap about-wrap">
              <h2 id={`${s.id}-title`}>{s.title}</h2>
              <p>{renderRich(s.body)}</p>
              {"steps" in s && s.steps ? (
                <ol className="step-list as-strip">
                  {s.steps.map((step) => (
                    <li key={step.title}>
                      <h3>{step.title}</h3>
                      {step.body
                        .split(/\n+/)
                        .map((line) => line.trim())
                        .filter(Boolean)
                        .map((line, i) => (
                          <p className="check-line" key={i}>{renderRich(line)}</p>
                        ))}
                    </li>
                  ))}
                </ol>
              ) : null}
              {"note" in s && s.note ? <p className="ss-hint">{renderRich(s.note)}</p> : null}
              {"items" in s && s.items ? (
                <ul className="point-list">
                  {s.items.map((item) => (
                    <li key={item.title}>
                      <h3>{item.title}</h3>
                      <p>{renderRich(item.body)}</p>
                    </li>
                  ))}
                </ul>
              ) : null}
              {"figure" in s && s.figure === "result-flow" ? (
                <GuideFigure kind="result-flow" />
              ) : null}
            </div>
          </section>
        ))}
        <section className="closing">
          <div className="wrap">
            <h2>Clean a video now</h2>
            <p>Load your clip into the free tool and hear the difference before you export.</p>
            <a className="btn-primary" href="/">Open the wind cleaner</a>
          </div>
        </section>
      </main>
      <SiteFooter config={siteConfig} />
    </>
  );
}
