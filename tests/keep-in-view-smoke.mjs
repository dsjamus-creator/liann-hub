// Deciding on a clip re-renders the whole list; the clip must stay where it was on screen instead of the
// page jumping back to Session 1. Checked for a window-scrolled page and an inner scrolling panel.
import assert from 'node:assert/strict';import {chromium} from 'playwright-core';import {serve} from '../scripts/serve.mjs'
const server=await serve(0),origin=`http://127.0.0.1:${server.address().port}`,browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'/usr/bin/chromium'})
try{const page=await browser.newPage({viewport:{width:500,height:400}});await page.goto(origin+'/hsk-review.html')
 for(const inner of [false,true]){
  const r=await page.evaluate(async inner=>{const {keepInView}=await import('/src/keep-in-view.js')
   document.body.innerHTML=inner?'<main id="m" style="height:300px;overflow:auto"></main>':'<main id="m"></main>';const m=document.getElementById('m')
   const draw=()=>{m.innerHTML=Array.from({length:60},(_,i)=>`<div class="hsk-clip" data-hsk-clip="c${i}" style="height:80px">clip ${i}</div>`).join('');if(inner)m.scrollTop=0;else window.scrollTo(0,0)} // a re-render that loses the place
   draw();const el=document.querySelector('[data-hsk-clip="c40"]');el.scrollIntoView({block:'center'});const top=el.getBoundingClientRect().top
   const restore=keepInView('[data-hsk-clip="c40"]');draw();const lost=document.querySelector('[data-hsk-clip="c40"]').getBoundingClientRect().top;restore()
   return {top,lost,after:document.querySelector('[data-hsk-clip="c40"]').getBoundingClientRect().top}},inner)
  assert.notEqual(Math.round(r.lost),Math.round(r.top),'the re-render does lose the place');assert.ok(Math.abs(r.after-r.top)<2,JSON.stringify(r))
 }
 console.log('PASS clip stays in place after a re-render (window and inner panel)')
}finally{await browser.close();server.close()}
