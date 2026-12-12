// HSK content inside the Super Admin layout must keep every card at full height and scroll, on a phone-sized
// screen too (the Galaxy Z Fold showed squashed cards, overlapping buttons and no way to scroll).
import assert from 'node:assert/strict';import {chromium} from 'playwright-core';import {serve} from '../scripts/serve.mjs'
const server=await serve(0),origin=`http://127.0.0.1:${server.address().port}`,browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'/usr/bin/chromium'})
try{const page=await browser.newPage({viewport:{width:840,height:700}});await page.goto(origin+'/hsk-review.html')
 const r=await page.evaluate(async()=>{const l=document.createElement('link');l.rel='stylesheet';l.href='/styles.css';document.head.append(l);await new Promise(r=>l.onload=r)
  document.body.innerHTML='<div style="height:100vh;display:flex"><main id="main" class="admin-main" style="overflow:auto;flex:1"><div class="wrap fade admin-wrap"><div class="admin-hsk"><div class="sechead"><h1>HSK 1 Content</h1></div><nav class="workspace-actions"><button class="btn">HSK 1</button></nav><p>Intro text</p>'+Array.from({length:3},(_,i)=>`<section class="c"><h2>Card ${i}</h2><div style="height:600px">body</div><button class="btn">Next ›</button></section>`).join('')+'</div></div></main></div>'
  const box=document.querySelector('.admin-hsk'),cards=[...box.querySelectorAll('section')]
  return {clipped:cards.filter(c=>c.scrollHeight>c.clientHeight+1).length,scrolls:box.scrollHeight>box.clientHeight,navBottom:box.querySelector('nav').getBoundingClientRect().bottom,pTop:box.querySelector('p').getBoundingClientRect().top}})
 assert.equal(r.clipped,0,'no card is cut short');assert.ok(r.scrolls,'the HSK column scrolls');assert.ok(r.navBottom<=r.pTop,'level buttons do not overlap the intro')
 console.log('PASS admin HSK column: full-height cards, no overlap, scrolls')
}finally{await browser.close();server.close()}
