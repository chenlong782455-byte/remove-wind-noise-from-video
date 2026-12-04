import { SiteFooter, SiteHeader } from '../site/SiteChrome.tsx';
import { uiStringsFor } from '../../lib/ui-strings.ts';
import { ContactForm } from './ContactForm.tsx';
import { renderCopy, SectionText, type PageProps } from './HomePage.tsx';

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
        </div>
        <ContactForm u={u} />
        {content.sections.map((section) => <section className="story" key={section.id} id={section.id}><SectionText s={section} /></section>)}
        {content.faq?.map((item) => <details key={item.question}><summary>{item.question}</summary><p>{renderCopy(item.answer)}</p></details>)}
      </main>
      <SiteFooter config={chromeConfig} />
    </>
  );
}
