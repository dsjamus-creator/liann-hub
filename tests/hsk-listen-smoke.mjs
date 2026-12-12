// #hskcontent/listen/1 opens a page that loads every HSK 1 session and lists its audio with Play buttons.
import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {chromium} from 'playwright-core';import {serve} from '../scripts/serve.mjs';
const fixture=JSON.parse(readFileSync(new URL('./fixtures/hsk-content.json',import.meta.url)));const server=await serve(0),origin=`http://127.0.0.1:${server.address().port}`;const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'/usr/bin/chromium'})
try{const page=await browser.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto(origin+'/#hskcontent/listen/1')
 await page.evaluate(async fixture=>{const {hskContentPage,createHskContentController}=await import('/src/hsk-content.js')
  const state={user:{email:'r@example.test'},page:'hskcontent',workspaceRole:'tutor'};let c
  const mk=(id,band,n)=>({...fixture.pack,id,band,number:n,title:'S'+n,status:'tutor_review_pending',pilotCount:0,blockingIssues:0})
  const sessions=[mk('hsk1-s01','1',1),mk('hsk1-s02','1',2),mk('hsk2-u1-s1','2',1)]
  const detail=id=>{const d=structuredClone(fixture);d.pack={...d.pack,id,band:id.startsWith('hsk1')?'1':'2'};d.pack.audioScripts=d.pack.audioScripts.map((a,i)=>i?a:{...a,pinyin:'Nǐ hǎo.',english:'Hello ('+id+').'});d.state.assets=['female','male'].map(v=>({id:'asset-'+v+'-'+id,script_id:d.pack.audioScripts[0].id,source:'synthetic',voice:v,active:true}));return d}
  const render=()=>{document.body.innerHTML='<main>'+hskContentPage(state)+'</main>';c.bind()}
  const decided={};window.actions=[]
  const detail2=id=>{const d=detail(id);d.manager=true;d.azureChecks=['scriptMatch','pronunciation','pace','clarity'];d.state.assets=d.state.assets.map(a=>({...a,...decided[a.id]}));return d}
  c=createHskContentController({state,render,account:{hskRequest:async(p,body)=>{if(body){window.actions.push(body);decided[body.assetId]=body.action==='approve_audio'?{approved_at:'now',rejected_at:null}:body.action==='remake_audio'?{rejected_at:null,approved_at:null,rejection_note:null,remake_options:null}:{rejected_at:'now',approved_at:null,rejection_note:body.note,remake_options:body.remake};return {ok:true}}return p==='/content'?{canManage:true,sessions}:p.startsWith('/content/audio/')?{url:'https://example.test/a.mp3'}:detail2(p.split('/').pop())}}});render()},fixture)
 await page.getByRole('heading',{name:'Listen to HSK 1 audio'}).waitFor({timeout:10000})
 await page.getByRole('heading',{name:'Session 1 · S1'}).waitFor()
 assert.equal(await page.getByRole('button',{name:/^Play /}).count(),2,'one session at a time');assert.equal(await page.getByText('Nǐ hǎo.').count(),1);assert.ok(await page.getByText(/^Hello \(hsk1-/).count());assert.equal(errors.length,0,errors.join())
 const clip=page.locator('[data-hsk-clip]').first();for(const box of await clip.getByRole('checkbox').all())await box.check()
 await clip.getByRole('button',{name:/^Approve /}).click();await page.getByText('Approved',{exact:true}).first().waitFor()
 const second=page.locator('[data-hsk-clip]').nth(1);await second.getByRole('button',{name:/^Not approved/}).click()
 const dlg=page.getByRole('dialog',{name:'Not approved: notes'});await dlg.getByLabel("Notes: what's wrong?").fill('Tone on 好 is wrong');await dlg.getByLabel('Speak slower').check();if(process.env.SHOTS){const {mkdirSync}=await import('node:fs');mkdirSync(process.env.SHOTS,{recursive:true});await page.screenshot({path:process.env.SHOTS+'/hsk-notes-dialog.png'})}await dlg.getByRole('button',{name:'Save as not approved'}).click()
 await page.getByText('Tone on 好 is wrong').first().waitFor();await page.getByText('(remake: slower)').first().waitFor()
 const sent=await page.evaluate(()=>window.actions);assert.equal(sent[0].action,'approve_audio');assert.deepEqual(Object.keys(sent[0].checklist).sort(),['clarity','pace','pronunciation','scriptMatch']);assert.equal(sent[1].action,'reject_audio');assert.equal(sent[1].note,'Tone on 好 is wrong');assert.deepEqual(sent[1].remake,{slower:true,alternate:false})
 assert.ok(await page.getByText(/1 approved · 1 not approved/).count())
 const before=await page.locator('[data-hsk-clip]').count();await page.getByLabel('Show only awaiting my decision').check();const pendingCount=await page.locator('[data-hsk-clip]').count();assert.equal(pendingCount,before-2,'decided clips are hidden');await page.getByLabel('Show only awaiting my decision').uncheck()
 await page.getByRole('button',{name:'Next ›'}).first().click();await page.getByRole('heading',{name:'Session 2 · S2'}).waitFor();assert.equal(await page.getByRole('heading',{name:'Session 1 · S1'}).count(),0)
 await page.getByRole('combobox',{name:'Session'}).first().selectOption({index:0});await page.getByRole('heading',{name:'Session 1 · S1'}).waitFor()
 await page.getByRole('button',{name:'Remake 1 not-approved clip'}).click();await page.getByText(/1 clip remade/).waitFor()
 const remade=(await page.evaluate(()=>window.actions)).at(-1);assert.equal(remade.action,'remake_audio')
 await page.getByRole('button',{name:'HSK 2'}).click();await page.getByRole('heading',{name:'Listen to HSK 2 audio'}).waitFor();await page.getByRole('heading',{name:'Session 1 · S1'}).waitFor()

 // Sessions load one by one: a fully decided Session 1 must not pin the view; it opens on the first session awaiting a decision.
 {const page2=await browser.newPage();await page2.goto(origin+'/#hskcontent/listen/1');const page_=page;{const page=page2;
 await page.evaluate(async fixture=>{const {hskContentPage,createHskContentController}=await import('/src/hsk-content.js')
  const state={user:{email:'r@example.test'},page:'hskcontent',workspaceRole:'tutor'};let c
  const mk=(id,band,n)=>({...fixture.pack,id,band,number:n,title:'S'+n,status:'tutor_review_pending',pilotCount:0,blockingIssues:0})
  const sessions=[mk('hsk1-s01','1',1),mk('hsk1-s02','1',2),mk('hsk2-u1-s1','2',1)]
  const detail=id=>{const d=structuredClone(fixture);d.pack={...d.pack,id,band:id.startsWith('hsk1')?'1':'2'};d.pack.audioScripts=d.pack.audioScripts.map((a,i)=>i?a:{...a,pinyin:'Nǐ hǎo.',english:'Hello ('+id+').'});d.state.assets=['female','male'].map(v=>({id:'asset-'+v+'-'+id,script_id:d.pack.audioScripts[0].id,source:'synthetic',voice:v,active:true}));return d}
  const render=()=>{document.body.innerHTML='<main>'+hskContentPage(state)+'</main>';c.bind()}
  const decided={'asset-female-hsk1-s01':{approved_at:'now'},'asset-male-hsk1-s01':{approved_at:'now'}};window.actions=[]
  const detail2=id=>{const d=detail(id);d.manager=true;d.azureChecks=['scriptMatch','pronunciation','pace','clarity'];d.state.assets=d.state.assets.map(a=>({...a,...decided[a.id]}));return d}
  c=createHskContentController({state,render,account:{hskRequest:async(p,body)=>{if(body){window.actions.push(body);decided[body.assetId]=body.action==='approve_audio'?{approved_at:'now',rejected_at:null}:body.action==='remake_audio'?{rejected_at:null,approved_at:null,rejection_note:null,remake_options:null}:{rejected_at:'now',approved_at:null,rejection_note:body.note,remake_options:body.remake};return {ok:true}}return p==='/content'?{canManage:true,sessions}:p.startsWith('/content/audio/')?{url:'https://example.test/a.mp3'}:new Promise(r=>setTimeout(()=>r(detail2(p.split('/').pop())),60))}}});render()},fixture)
 await page.getByRole('heading',{name:'Session 2 · S2'}).waitFor({timeout:10000});await page.getByText(/Loading sessions/).waitFor({state:'detached'})
 await page.waitForTimeout(300);assert.equal(await page.getByRole('heading',{name:'Session 2 · S2'}).count(),1)}}
 console.log('PASS listen link opens HSK 1 listen view; loads every session; approve, not-approved notes dialog, pending filter and remake are submitted and shown; level switch works')}finally{await browser.close();server.close()}
