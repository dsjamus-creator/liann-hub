import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
const { chromium } = createRequire(import.meta.url)('playwright-core')
import { serve } from '../scripts/serve.mjs'
const server=await serve(0),url='http://127.0.0.1:'+server.address().port
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'/opt/pw-browsers/chromium'})
try{
 for(const viewport of [{width:1280,height:860},{width:390,height:844}]){
  const context=await browser.newContext({viewport}),errors=[]
  await context.addInitScript(()=>{localStorage.setItem('liann-hub-tour-done','true');localStorage.setItem('liann-hub-session-v1',JSON.stringify({access_token:'qa-token',refresh_token:'qa-refresh',expires_at:Math.floor(Date.now()/1000)+3600,email:'qa@example.invalid'}))})
  await context.route(/fonts\.(googleapis|gstatic)\.com/,r=>r.fulfill({body:'',contentType:'text/css'}))
  await context.route('https://api.pinyintiles.com/**',r=>r.fulfill({json:{authentication:{enabled:true,supabaseUrl:'https://qa.supabase.co',publishableKey:'qa-key'}}}))
  await context.route('https://qa.supabase.co/**',r=>r.fulfill({json:{email:'qa@example.invalid',email_confirmed_at:'2026-01-01T00:00:00Z'}}))
  const submitted=[]
  const catalog={products:[{id:'phrasepath',name:'PhrasePath',launchUrl:'https://app.lwliann.com/phrasepath',release:{buildId:'a'.repeat(40)}}],artifacts:[],management:{connected:false,reason:'No authorised school management connection is configured.'}}
  await context.route('https://lwl-backend-mhgo.onrender.com/**',r=>{
   const p=new URL(r.request().url()).pathname
   if(p==='/api/app-updates/catalog')return r.fulfill({json:catalog})
   if(p==='/api/app-updates/state')return r.fulfill({json:{memberships:[],policies:[],observations:[]}})
   if(p==='/admin/app-updates')return r.fulfill({json:{releases:[],audit:[]}})
   if(p==='/admin/app-updates/releases'){submitted.push(r.request().postDataJSON());return r.fulfill({status:201,json:{ok:true}})}
   if(p==='/admin/whoami')return r.fulfill({json:{superAdmin:false}})
   if(p==='/learning/workspace')return r.fulfill({json:{roles:[]}})
   if(p==='/learning/setlists')return r.fulfill({json:{setlists:[]}})
   if(p==='/learning/progress')return r.fulfill({json:{words:[],masteredWords:0,milestones:[]}})
   return r.fulfill({status:404,json:{error:'not_enabled'}})
  })
  const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message))
  await page.goto(url+'/#apps/updates')
  await page.locator('#apps-updates h2').filter({hasText:'Updates'}).waitFor()
  assert.match(await page.locator('#apps-updates').innerText(),/Unknown/)
  await page.locator('[data-apps-tab=school]').click()
  await page.getByRole('heading',{name:'School management'}).waitFor()
  assert.match(await page.locator('#apps-updates').innerText(),/No institution administrator/)
  assert.equal(await page.locator('[data-apps-tab=releases]').count(),0)
  await page.locator('[data-apps-tab=all]').click()
  await page.getByRole('heading',{name:'Games & apps'}).waitFor()
  assert.match(await page.locator('#main').innerText(),/ReadReveal/)
  const width=await page.evaluate(()=>({scroll:document.documentElement.scrollWidth,width:innerWidth}))
  assert(width.scroll<=width.width,'Apps & Updates must not overflow')
  await page.evaluate(async()=>{const {mountAppsUpdates}=await import('/src/updates.js');const root=document.createElement('section');root.id='qa-release-form';document.body.replaceChildren(root);await mountAppsUpdates(root,{account:{accessToken:async()=>'qa-token'},tab:'releases',superAdmin:true})})
  const candidate=page.locator('#release-candidate')
  await candidate.locator('[name=id]').fill('qa-phrasepath-web')
  await candidate.locator('[name=version]').fill('QA 1')
  await candidate.locator('[name=sourceCommit]').fill('a'.repeat(40))
  await candidate.locator('[name=artifactUrl]').fill('https://app.lwliann.com/build-info.json')
  await candidate.locator('[name=sha256]').fill('b'.repeat(64))
  await candidate.getByRole('button',{name:'Register candidate'}).click()
  await page.waitForFunction(()=>!document.querySelector('[name=id]')?.value)
  assert.equal(submitted.length,1)
  assert.equal(submitted[0].product,'phrasepath')
  assert.equal(submitted[0].signingVerified,false)
  assert.equal(submitted[0].sourceCommit,'a'.repeat(40))
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'release form must not overflow')
  assert.deepEqual(errors,[])
  await context.close()
  console.log('PASS '+viewport.width+': Apps & Updates tabs, catalogue, unknown device state and role visibility')
 }
}finally{await browser.close();await new Promise(r=>server.close(r))}

