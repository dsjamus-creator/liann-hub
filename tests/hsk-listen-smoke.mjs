// #hskcontent/listen/1 opens a page that loads every HSK 1 session and lists its audio with Play buttons.
import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {chromium} from 'playwright-core';import {serve} from '../scripts/serve.mjs';
const fixture=JSON.parse(readFileSync(new URL('./fixtures/hsk-content.json',import.meta.url)));const server=await serve(0),origin=`http://127.0.0.1:${server.address().port}`;const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'/usr/bin/chromium'})
try{const page=await browser.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto(origin+'/#hskcontent/listen/1')
 await page.evaluate(async fixture=>{const {hskContentPage,createHskContentController}=await import('/src/hsk-content.js')
  const state={user:{email:'r@example.test'},page:'hskcontent',workspaceRole:'tutor'};let c
  const mk=(id,band,n)=>({...fixture.pack,id,band,number:n,title:'S'+n,status:'tutor_review_pending',pilotCount:0,blockingIssues:0})
  const sessions=[mk('hsk1-s01','1',1),mk('hsk1-s02','1',2),mk('hsk2-u1-s1','2',1)]
  const detail=id=>{const d=structuredClone(fixture);d.pack={...d.pack,id,band:id.startsWith('hsk1')?'1':'2'};d.state.assets=['female','male'].map(v=>({id:'asset-'+v+'-'+id,script_id:d.pack.audioScripts[0].id,source:'synthetic',voice:v,active:true}));return d}
  const render=()=>{document.body.innerHTML='<main>'+hskContentPage(state)+'</main>';c.bind()}
  c=createHskContentController({state,render,account:{hskRequest:async p=>p==='/content'?{canManage:true,sessions}:p.startsWith('/content/audio/')?{url:'https://example.test/a.mp3'}:detail(p.split('/').pop())}});render()},fixture)
 await page.getByRole('heading',{name:'Listen to HSK 1 audio'}).waitFor({timeout:10000})
 await page.getByText('Session 2 · S2').waitFor()
 assert.equal(await page.getByRole('button',{name:/^Play /}).count(),4);assert.equal(errors.length,0,errors.join())
 await page.getByRole('button',{name:'HSK 2'}).click();await page.getByRole('heading',{name:'Listen to HSK 2 audio'}).waitFor();await page.getByText('Session 1 · S1').waitFor()
 console.log('PASS listen link opens HSK 1 listen view; loads every session; level switch works')}finally{await browser.close();server.close()}
