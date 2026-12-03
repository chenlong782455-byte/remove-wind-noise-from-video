'use client';
import {useState} from 'react';
import type {PageContent} from '../../lib/content';
import type {SiteConfig,Route} from '../../lib/site-config';
import {uiStringsFor} from '../../lib/ui-strings';
import {SiteHeader,SiteFooter} from '../site/SiteChrome';
import {Inline,renderCopy} from './HomePage';

type Plan={id:string;name:string;price:string;charged:string;body:string;href:string};
const monthly:Plan[]=[
 {id:'free',name:'Free',price:'$0',charged:'',body:'$0. Save a complete short clip without signing in.',href:'/#tool'},
 {id:'editor',name:'Editor',price:'$8',charged:'per month',body:'Bring a full interview back into your weekly edit. $8 today, then $8 a month until canceled.',href:'/pricing/'},
 {id:'studio',name:'Studio',price:'$29',charged:'per month',body:'Finish long takes without splitting them across exports. $29 today, then $29 a month until canceled.',href:'/pricing/'}
];
const annual:Plan[]=[
 {id:'free',name:'Free',price:'$0',charged:'',body:'$0. Save a complete short clip without signing in.',href:'/#tool'},
 {id:'editor-annual',name:'Editor',price:'$6.67',charged:'per month · $80 billed yearly · save 17%',body:'$6.67 per month equivalent. Pay $80 today, then $80 a year until canceled.',href:'/pricing/'},
 {id:'studio-annual',name:'Studio',price:'$24.17',charged:'per month · $290 billed yearly · save 17%',body:'$24.17 per month equivalent. Pay $290 today, then $290 a year until canceled.',href:'/pricing/'}
];
function Cards({plans,u}:{plans:Plan[];u:ReturnType<typeof uiStringsFor>}){
 return <div className="plan-grid">{plans.map(p=><article className={'plan-card'+(p.id.startsWith('editor')?' recommended':'')} key={p.id}>
  {p.id.startsWith('editor')&&<p className="recommendation">{u.recommended}</p>}
  <h3>{p.name}</h3><p className="price">{p.price}</p>{p.charged&&<p className="billing-terms">{p.charged}</p>}
  <p><Inline text={p.body}/></p>
  {p.id==='free'?<a className="secondary" href="/#tool">{u.startFree}</a>:<span className="soon">{u.comingSoon}</span>}
 </article>)}</div>
}
export default function PricingPage({content,config,route}:{content:PageContent;config:SiteConfig;route:Route}){
 const u=uiStringsFor(config.language);const [yearly,setYearly]=useState(false);
 return <><SiteHeader config={config} route={route}/><main className="wrap pricing-page" id="main-content">
  <header className="page-intro"><h1>{content.h1}</h1><p className="lede">{renderCopy(content.heroText)}</p></header>
  {content.sections.map(s=><section id={s.id} className={'pricing-'+s.id} key={s.id}>
   <h2>{s.title}</h2><p><Inline text={s.body}/></p>
   {s.id==='plans'&&<><div className="billing-toggle" role="group" aria-label={u.billingPeriod}><button type="button" aria-pressed={!yearly} onClick={()=>setYearly(false)}>{u.monthly}</button><button type="button" aria-pressed={yearly} onClick={()=>setYearly(true)}>{u.yearlySave}</button></div><div hidden={yearly}><Cards plans={monthly} u={u}/></div><div hidden={!yearly}><Cards plans={annual} u={u}/></div></>}
   {s.table&&<div className="table-scroll"><table><caption>{s.table.caption}</caption><thead><tr>{s.table.columns.map(c=><th key={c} scope="col">{c}</th>)}</tr></thead><tbody>{s.table.rows.map((r,i)=><tr key={i}>{r.cells.map((c,j)=>j===0?<th scope="row" key={j}>{c}</th>:<td key={j}>{c}</td>)}</tr>)}</tbody></table>{s.table.lastCheckedAt&&<p className="smallprint">{u.checkedOn} <time dateTime={s.table.lastCheckedAt}>{s.table.lastCheckedAt.slice(0,10)}</time></p>}</div>}
   {s.id==='faq'&&<div className="faq-list">{content.faq?.map(f=><details key={f.question}><summary>{f.question}</summary><p><Inline text={f.answer}/></p></details>)}</div>}
  </section>)}
  <p className="pricing-support"><Inline text={content.ctas?.[0]?.label||''}/> <a href="/refund/">{u.refundPolicy}</a> · <a href="/contact/">{u.contactUs}</a></p>
 </main><SiteFooter config={config}/></>
}
