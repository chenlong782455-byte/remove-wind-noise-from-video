import { chromium, webkit } from 'playwright';
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
const url=process.env.SHIPSITE_URL, engine=process.env.SHIPSITE_BROWSER, browser=await ({chromium,webkit}[engine]).launch();
const manifest=JSON.parse(await fs.readFile(process.env.SHIPSITE_FIXTURES||'.cache/fixtures/manifest.json','utf8')), {fixture,tool}=manifest.assignments[0], sample=manifest.fixtures[fixture];
const result={controls:[],downloads:[],realInput:[],overflow:[],consoleErrors:[],failedRequests:[]};
try {for(const mobile of engine==='chromium'?[false,true]:[false]){
 const page=await browser.newPage({viewport:mobile?{width:390,height:844}:{width:1440,height:900},isMobile:mobile,hasTouch:mobile});
 if(mobile) await page.addInitScript(()=>{delete Navigator.prototype.gpu});
 page.on('console',m=>{if(m.type()==='error'&&!/report.only/i.test(m.text()))result.consoleErrors.push(m.text())});page.on('pageerror',e=>result.consoleErrors.push(e.message));page.on('response',r=>{if(r.url().startsWith(url)&&r.status()>=400)result.failedRequests.push(r.url())});page.on('requestfailed',r=>{if(r.url().startsWith(url))result.failedRequests.push(r.url())});
 await page.goto(url); const t=Date.now();await page.locator('[data-tool-input=video]').setInputFiles(path.resolve(manifest.dir,sample.file));await page.locator('[data-tool-primary]:not([aria-disabled=true])').click();const download=page.locator('a.download');await download.waitFor({timeout:480000});
 const event=page.waitForEvent('download');await download.click();const bytes=await fs.readFile(await (await event).path());assert.equal(bytes.toString('ascii',4,8),'ftyp');result.downloads.push({name:'cleaned MP4',ok:true,type:'MP4',bytes:bytes.length});
 await page.waitForFunction(s=>Math.abs(document.querySelector('video').duration-s)<0.3,sample.truth.seconds);result.realInput.push({tool,fixtures:[fixture],ok:true,finished:true,seconds:(Date.now()-t)/1000,detail:'Full-length MP4 export'});
 for(const mode of ['Original','Cleaned']){await page.getByRole('radio',{name:mode,exact:true}).check();await page.locator('.play').click();await page.waitForFunction(()=>{const v=document.querySelector('video');return !v.paused&&v.currentTime>0.2});await page.locator('.play').click();assert(await page.locator('video').evaluate(v=>v.paused));result.controls.push({name:mode,ok:true,detail:'Played then paused'});}
 const seek=page.locator('.player-row input[type=range]');await seek.fill('17');assert(Math.abs(await page.locator('video').evaluate(v=>v.currentTime)-17)<.25);
 for(const route of ['/','/pricing/','/about/','/terms/','/privacy/','/refund/','/contact/']){await page.goto(new URL(route,url).href);if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth))result.overflow.push(route);}
 const form=page.locator('[data-shipsite-contact]');await form.locator('[name=email]').fill('qa@example.org');await form.locator('[name=message]').fill('Automated preview verification of the support form.');await form.locator('button[type=submit]').click();await page.waitForFunction(()=>/sent|received|stored/i.test(document.querySelector('[data-shipsite-status]').textContent));await page.close();
 }}catch(e){result.controls.push({name:'visitor flow',ok:false,detail:e.message});process.exitCode=1;}finally{await browser.close();if(result.consoleErrors.length||result.failedRequests.length||result.overflow.length)process.exitCode=1;console.log('VERIFY_LIVE '+JSON.stringify(result));}
