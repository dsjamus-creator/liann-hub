// The HSK 1 review page works from the link alone: cover text, play, approve, not approved with notes and text fix, filter.
import assert from 'node:assert/strict';import {mkdirSync} from 'node:fs';import {chromium} from 'playwright-core';import {serve} from '../scripts/serve.mjs'
const server=await serve(0),origin=`http://127.0.0.1:${server.address().port}`,backend='https://lwl-backend-mhgo.onrender.com',token='A'.repeat(43)
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'/usr/bin/chromium'})
try{for(const width of [1280,390]){
 const page=await browser.newPage({viewport:{width,height:1000}}),errors=[],posts=[];page.on('pageerror',e=>errors.push(e.message))
 const clips={f1:{id:'11111111-1111-4111-8111-111111111111',voice:'female'},m1:{id:'22222222-2222-4222-8222-222222222222',voice:'male'}}
 const data=()=>({label:'Wei',expiresAt:'2026-12-26T00:00:00Z',checks:['scriptMatch','pronunciation','pace','clarity'],sessions:[{id:'hsk1-s01',number:1,title:'Names and nationality',revision:'r',scripts:[{id:'hsk1-s01-dialogue',purpose:'model_dialogue',text:'甲：你叫什么名字？',pinyin:'Jiǎ: Nǐ jiào shénme míngzi?',english:"A: What's your name?",clips:Object.values(clips)}]}]})
 await page.route(backend+'/learning/hsk-review**',async r=>{const req=r.request(),url=new URL(req.url());assert.equal(req.headers().authorization,'HSKReview '+token)
  if(req.method()==='POST'){const b=req.postDataJSON();posts.push(b);const c=Object.values(clips).find(x=>x.id===b.assetId);Object.assign(c,b.decision==='approve'?{approved_at:'now',rejected_at:null}:{rejected_at:'now',approved_at:null,rejection_note:b.note,remake_options:b.remake,text_fix:b.textFix||null});return r.fulfill({json:{ok:true}})}
  if(url.pathname.includes('/audio/'))return r.fulfill({json:{url:'https://acct.r2.cloudflarestorage.com/x.mp3'}})
  return r.fulfill({json:data()})})
 await page.goto(origin+'/hsk-review#t='+token)
 await page.getByRole('heading',{name:'HSK 1 audio check'}).waitFor();assert.ok(await page.getByText('What we need from you:').count());assert.ok(await page.getByText(/works until 26 December 2026/).count())
 await page.getByText('Nǐ jiào shénme míngzi?').waitFor();await page.getByText("A: What's your name?").waitFor()
 await page.getByRole('button',{name:/^Play female voice/}).click();await page.locator('audio').first().waitFor({state:'attached'})
 const first=page.locator('.hsk-clip').first();for(const box of await first.getByRole('checkbox').all())await box.check();await first.getByRole('button',{name:'Approve',exact:true}).click();await page.getByText('Female voice').locator('..').getByText(/Approved/).first().waitFor()
 await page.locator('.hsk-clip').nth(1).getByRole('button',{name:'Not approved…'}).click()
 const dlg=page.getByRole('dialog',{name:'Not approved: notes'});await dlg.getByLabel('What is wrong?').fill('Tone on 名 is wrong');await dlg.getByLabel('Speak more slowly').check();await dlg.getByLabel(/Correct the Chinese text/).fill('你叫什么名字？')
 if(process.env.SHOTS&&width===390){mkdirSync(process.env.SHOTS,{recursive:true});await page.screenshot({path:process.env.SHOTS+'/hsk-review-dialog-phone.png'})}
 await dlg.getByRole('button',{name:'Save as not approved'}).click();await page.getByText(/Tone on 名 is wrong/).waitFor()
 assert.equal(posts[0].decision,'approve');assert.equal(posts[1].decision,'reject');assert.equal(posts[1].textFix,'你叫什么名字？');assert.deepEqual(posts[1].remake,{slower:true,alternate:false})
 await page.getByText(/1 approved · 1 not approved · 0 still to check/).waitFor()
 await page.getByLabel('Show only clips still to check').check();await page.getByText('Everything has been checked. Thank you!').waitFor()
 if(process.env.SHOTS&&width===1280){await page.getByLabel('Show only clips still to check').uncheck();await page.screenshot({path:process.env.SHOTS+'/hsk-review-desktop.png',fullPage:true})}
 assert.deepEqual(errors,[]);await page.close()
 const bad=await browser.newPage();await bad.route(backend+'/learning/hsk-review**',r=>r.fulfill({status:401,json:{error:'review_link_invalid'}}));await bad.goto(origin+'/hsk-review#t='+token);await bad.getByText(/not valid, has expired or was switched off/).waitFor();await bad.close()
}
console.log('PASS HSK 1 review link page: cover text, play, approve, not approved with notes/remake/text fix, filter, invalid link message (desktop and phone)')
}finally{await browser.close();server.close()}
