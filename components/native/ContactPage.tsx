import { SiteFooter, SiteHeader } from '../site/SiteChrome';
import { uiStringsFor } from '../../lib/ui-strings';
import { ContactForm } from './ContactForm';
import { renderCopy, SectionText, Updated, type PageProps } from './HomePage';

export default function ContactPage({ content, config, route }: PageProps) {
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
      <main id="main-content" className="wrap inner contact">
        <div className="inner-head">
          <h1>{content.h1}</h1>
          <p className="lede">{renderCopy(content.heroText)}</p>
          <Updated label={u.updated} />
        </div>
        <ContactForm u={u} />
        {content.sections.map((section) => <section className="story" key={section.id} id={section.id}><SectionText s={section} /></section>)}
        {content.faq?.map((item) => <details key={item.question}><summary>{item.question}</summary><p>{renderCopy(item.answer)}</p></details>)}
      </main>
      <SiteFooter config={chromeConfig} />
    </>
  );
}
