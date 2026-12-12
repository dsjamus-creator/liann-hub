// The HSK Content workspace lists HSK 1 and HSK 2 sessions separately and opens on HSK 1.
import assert from 'node:assert/strict'
import {hskContentPage,sessionTeaching} from '../src/hsk-content.js'
const card=(id,band,number)=>({id,band,number,title:'T'+id,outcome:'O',status:'tutor_review_pending',pilotCount:0,blockingIssues:0})
const sessions=[card('hsk1-s01','1',1),card('hsk1-s02','1',2),card('hsk2-u1-s1','2',1)]
const base={user:'u',hskContent:{status:'ok',owner:'u',sessions,canManage:true}}
let html=hskContentPage(base)
assert.ok(html.includes('<h1>HSK 1 Content</h1>'));assert.ok(html.includes('2 session drafts'));assert.ok(html.includes('data-hsk-content-level="2"'));assert.ok(!html.includes('Thsk2-u1-s1'))
html=hskContentPage({...base,hskContent:{...base.hskContent,level:'2'}})
assert.ok(html.includes('<h1>HSK 2 Content</h1>'));assert.ok(html.includes('Thsk2-u1-s1'));assert.ok(!html.includes('Thsk1-s01'))
const only2=hskContentPage({...base,hskContent:{...base.hskContent,sessions:[card('hsk2-u1-s1',undefined,1)]}})
assert.ok(only2.includes('<h1>HSK 2 Content</h1>'));assert.ok(!only2.includes('data-hsk-content-level'))
const t=sessionTeaching({band:'1',outcome:'o',stages:{},vocabulary:[],grammar:[{id:'g',title:'x'}],patterns:[{pattern:'是 shì',examples:[{hanzi:'我是学生。',english:"I'm a student."}]}]})
assert.equal(t.band,'1');assert.deepEqual(t.grammar,[{pattern:'是 shì',explanation:"I'm a student.",example:'我是学生。'}])
console.log('PASS HSK Content lists HSK 1 and HSK 2 separately, opens on HSK 1, and uses HSK 1 patterns as grammar')
// Listen view: every script of the level, with a Play button where a preview exists.
{
 const listen={'1':{'hsk1-s01':{scripts:[{id:'a',purpose:'model_dialogue',text:'甲：你好！',pinyin:'Jiǎ: Nǐ hǎo!',assets:[{id:'x1',source:'synthetic',voice:'female'},{id:'x2',source:'synthetic',voice:'male'}]},{id:'b',purpose:'practice_listening',text:'我是安娜。',pinyin:'Wǒ shì Ānnà.'}]}}}
 const page=hskContentPage({...base,hskContent:{...base.hskContent,tab:'listen',listen}})
 assert.ok(page.includes('Listen to HSK 1 audio'));assert.ok(page.includes('1 of 2 scripts have a preview'));assert.ok(page.includes('data-hsk-content-audio="x1"'));assert.ok(page.includes('data-hsk-content-audio="x2"'));assert.ok(page.includes('Male voice'));assert.ok(page.includes('Female voice'));assert.ok(page.includes('Not generated yet'));assert.ok(page.includes('Nǐ hǎo'));assert.ok(page.includes('Loading sessions… 1 of 2'))
 console.log('PASS Listen view lists every HSK 1 script with its preview')
}
assert.ok(hskContentPage(base).includes('>Listen to HSK audio</button>'),'header has a Listen button')
console.log('PASS header Listen button')
// Audio tab: each voiced Azure clip gets its own approval form for the assigned reviewer.
{
 const {readFileSync}=await import('node:fs'),fixture=JSON.parse(readFileSync(new URL('./fixtures/hsk-content.json',import.meta.url)))
 const d=structuredClone(fixture);d.assigned=true;const sid=d.pack.audioScripts[0].id
 d.state.assets=[{id:'f1',script_id:sid,source:'synthetic',voice:'female',speaker:'Azure',active:true},{id:'m1',script_id:sid,source:'synthetic',voice:'male',speaker:'Azure',active:true,approved_at:'2026-12-12'}]
 const page=hskContentPage({...base,hskContent:{...base.hskContent,tab:'audio',detail:d}})
 assert.ok(page.includes('Approve female voice for learners'));assert.ok(!page.includes('Approve male voice for learners'),'approved clip has no form')
 assert.ok(page.includes('Male voice · Azure clip · approved for learners'))
 const asManager={...d,assigned:false,manager:true};asManager.state={...d.state,assets:[...d.state.assets,{id:'h1',script_id:sid,source:'human',speaker:'Tutor',active:true}]}
 const mp=hskContentPage({...base,hskContent:{...base.hskContent,tab:'audio',detail:asManager}})
 assert.ok(mp.includes('Approve female voice for learners'),'content manager approves Azure clips');assert.ok(!mp.includes('Approve human recording'),'human recordings stay with the assigned reviewer')
 console.log('PASS reviewers approve each Azure voice separately; content managers approve Azure clips')
}
