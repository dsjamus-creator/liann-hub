import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {APPS,NAV} from '../src/config.js';
import {vHub} from '../src/views.js';
test('Apps & Updates preserves app catalogue and exposes truthful update views',()=>{
 assert.equal(NAV.find(x=>x[0]==='apps')[1],'Apps & Updates');
 assert(APPS.some(a=>a.id==='readreveal'&&a.st==='ok'));
 assert.equal(APPS.find(a=>a.id==='dash').st,'ok');
 const markup=vHub({view:'hub',page:'apps',appsTab:'updates',theme:{ds:'liann',t:'light'},user:{email:'qa@example.invalid'},recent:[],progress:{},admin:null});
 assert.match(markup,/id="apps-updates"/);
 assert.match(markup,/School management/);
 assert.doesNotMatch(markup,/data-apps-tab="releases"/);
});
test('shared updater defers failed saving and busy sessions, then safely requests a reload',async()=>{
 const events=new Map(),data=new Map([['draft','unsent'],['gps','pending'],['game','checkpoint'],['document','saved']]);let reloads=0,durable=false,active=false;
 const win={fetch:async()=>({ok:true,json:async()=>({status:'available',target:{buildId:'b'.repeat(40)}})}),localStorage:{getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)},location:{reload:()=>reloads++},
 setInterval:()=>1,clearInterval(){},setTimeout:()=>1,clearTimeout(){},addEventListener:(k,fn)=>events.set(k,fn),removeEventListener(){},
 document:{body:{classList:{contains:()=>false}},addEventListener:(k,fn)=>events.set(k,fn),removeEventListener(){},querySelector:()=>null}};
 vm.runInNewContext(fs.readFileSync(new URL('../src/updates-runtime.js',import.meta.url),'utf8'),{window:win,console,Math,Date,Event,Promise,Set,Map,Error,JSON});
 const client=win.LiannUpdates.create({window:win,product:'liann-hub',buildId:'a'.repeat(40),trackNetwork:false,adapter:{getState:async()=>({safeToSwitch:!active,reason:'lesson'}),checkpoint:async()=>({durable,targetCanReadPendingData:true})}});
 await client.check();assert.equal(await client.apply(),false);assert.equal(reloads,0);
 durable=true;active=true;await client.check();assert.equal(await client.apply(),false);
 active=false;await client.check();assert.equal(await client.apply(),true);assert.equal(reloads,1);
 assert.deepEqual([...data.values()],['unsent','pending','checkpoint','saved']);client.dispose();
});

