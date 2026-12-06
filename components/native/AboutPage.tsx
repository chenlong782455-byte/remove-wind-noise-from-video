import { SiteFooter, SiteHeader } from '../site/SiteChrome';
import { imageDerivatives } from '../../lib/images';
import { uiStringsFor } from '../../lib/ui-strings';
import { renderCopy, SectionText, Updated, type PageProps } from './HomePage';

export default function AboutPage({ content, config, route }: PageProps) {
  const picture = '/images/line-under-wind.png';
  const derived = imageDerivatives(picture);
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
        <header className="about-intro">
          <div className="inner-head">
            <h1>{content.h1}</h1>
            <p className="lede">{renderCopy(content.heroText)}</p>
            <Updated label={u.updated} />
          </div>
          <figure className="proof">
            <picture>
              {derived?.sources.map(source => <source key={source.type} {...source} sizes="(max-width: 800px) 90vw, 440px" />)}
              <img src={picture} alt="Illustration of wind noise in an outdoor recording" width={derived?.width ?? 960} height={derived?.height ?? 540} />
            </picture>
            <figcaption>Wind hitting the microphone can mask the lower notes of a voice.</figcaption>
          </figure>
        </header>
        {content.sections.map((section) => <section className="story" key={section.id} id={section.id}><SectionText s={section} /></section>)}
        {content.faq?.map((item) => <details key={item.question}><summary>{item.question}</summary><p>{renderCopy(item.answer)}</p></details>)}
        <p className="return-row"><a className="return" href="/#tool">{u.cleanVideo}</a></p>
      </main>
      <SiteFooter config={chromeConfig} />
    </>
  );
}
