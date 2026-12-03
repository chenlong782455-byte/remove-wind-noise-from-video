import {SiteHeader,SiteFooter} from '../site/SiteChrome';
import {SectionText,renderCopy,type PageProps} from './HomePage';
import {ContactForm} from './ContactForm';
import {uiStringsFor} from '../../lib/ui-strings';
export default function ContactPage({content,config,route}:PageProps){return <><SiteHeader config={config} route={route}/><main id="main-content" className="wrap inner contact"><div className="inner-head"><h1>{content.h1}</h1><p className="lede">{renderCopy(content.heroText)}</p></div><ContactForm u={uiStringsFor(config.language)}/>{content.sections.map(s=><section className="story" key={s.id} id={s.id}><SectionText s={s}/></section>)}{content.faq?.map(q=><details key={q.question}><summary>{q.question}</summary><p>{renderCopy(q.answer)}</p></details>)}{content.ctas.map(c=><a key={c.href} href={c.href}>{c.label}</a>)}</main><SiteFooter config={config}/></>}
