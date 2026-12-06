import { SiteFooter, SiteHeader } from '../site/SiteChrome';
import { uiStringsFor } from '../../lib/ui-strings';
import { renderCopy, SectionText, Updated, type PageProps } from './HomePage';

export default function AboutPage({ content, config, route }: PageProps) {
  const u = uiStringsFor(config.language);
  const chromeConfig = config.publicSalesAllowed === true ? config : {
    ...config,
    publicSalesAllowed: false,
    runtimeRequirements: config.runtimeRequirements && {
      ...config.runtimeRequirements,
      requiresAuth: false,
      requiresBilling: false,
    },
  };
  return (
    <>
      <SiteHeader config={chromeConfig} route={route} />
      <main id="main-content" className="wrap inner about">
        <div className="inner-head">
          <h1>{content.h1}</h1>
          <p className="lede">{renderCopy(content.heroText)}</p>
          <Updated label={u.updated} />
        </div>
        <figure className="proof">
          <img src="/images/line-under-wind.png" alt="A spoken line drawn under a gust, with the low rumble lifted away from the words." width={960} height={540} />
          <figcaption>The low gust sits under the spoken line. The cleanup lifts that rumble so the words stay.</figcaption>
        </figure>
        {content.sections.map((section) => <section className="story" key={section.id} id={section.id}><SectionText s={section} /></section>)}
        {content.faq?.map((item) => <details key={item.question}><summary>{item.question}</summary><p>{renderCopy(item.answer)}</p></details>)}
        <p className="return-row"><a className="return" href="/#tool">{u.cleanVideo}</a></p>
      </main>
      <SiteFooter config={chromeConfig} />
    </>
  );
}
