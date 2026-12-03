import type {PageContent} from '../../lib/content';
import type {SiteConfig,Route} from '../../lib/site-config';
import {uiStringsFor} from '../../lib/ui-strings';
import {SiteHeader,SiteFooter} from '../site/SiteChrome';
import {WindTool} from './WindTool';
export type PageProps={content:PageContent;config:SiteConfig;route:Route};
export function renderCopy(text:string){return text.split(/(\[[^\]]+\]\([^)]+\)|\*\*[^*]+\*\*)/g).map((v,i)=>{const m=v.match(/^\[([^\]]+)\]\(([^)]+)\)$/);return m?<a href={m[2]} key={i}>{m[1]}</a>:v.startsWith('**')?<strong key={i}>{v.slice(2,-2)}</strong>:v})}
export function Inline({text}:{text:string}){return <>{renderCopy(text)}</>}
export function SectionText({s}:{s:PageContent['sections'][number]}){return <><h2>{s.title}</h2><p><Inline text={s.body}/></p>{s.items?.map((v,i)=><div key={i}><h3>{v.title}</h3><p><Inline text={v.body}/></p></div>)}{s.steps&&<ol>{s.steps.map((v,i)=><li key={i}><strong>{v.title}</strong><p><Inline text={v.body}/></p></li>)}</ol>}{s.image&&<figure><img src={s.image.src} alt={s.image.alt}/><figcaption>{s.image.caption}</figcaption></figure>}</>}
export default function HomePage({content,config,route}:PageProps){const u=uiStringsFor(config.language);return <><SiteHeader config={config} route={route}/><main className="wrap home" id="main-content"><h1>{content.h1}</h1><p className="lede">{renderCopy(content.heroText)}</p><WindTool u={u}/>{content.hero?<figure className="hero-proof"><img src={content.hero.src} alt={content.hero.alt}/><figcaption>{content.hero.caption}</figcaption></figure>:null}{content.sections.map((s,i)=><section key={s.id} id={s.id} className="story"><SectionText s={s}/>{i===content.sections.length-1&&<a className="primary" href="#tool">{u.cleanVideo}</a>}</section>)}</main><SiteFooter config={config}/></>}
