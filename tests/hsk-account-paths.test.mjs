// The account layer only forwards known HSK paths. HSK 1 sessions and review links must pass;
// unknown paths must still be refused before any request is made.
import assert from 'node:assert/strict'
import {createAccount} from '../src/account.js'
const store=new Map(),storage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)}
let calls=0
const account=createAccount({pinyinApi:'https://api.test',backend:'https://backend.test',storage,origin:'https://app.test',fetchImpl:async()=>{calls++;return new Response('{}',{status:401})}})
const code=async(p,b)=>{try{await account.hskRequest(p,b);return 'ok'}catch(e){return e.code||'other'}}
const allowed=['/content','/content/sessions/hsk1-s01','/content/sessions/hsk1-s36/action','/content/sessions/hsk2-u6-s6','/content/review-links','/content/review-links/0b6c3c1e-1111-4222-8333-444455556666/revoke','/content/audio/0b6c3c1e-1111-4222-8333-444455556666']
for(const p of allowed)assert.notEqual(await code(p),'bad_hsk_path',p)
for(const p of ['/content/sessions/hsk1-s37','/content/sessions/hsk1-s00','/content/sessions/hsk3-s01','/content/review-links/x/revoke','/content/../admin'])assert.equal(await code(p),'bad_hsk_path',p)
const up=async p=>{try{await account.hskUpload(p,{name:'a.mp3',type:'audio/mpeg'},{});return 'ok'}catch(e){return e.code}}
assert.notEqual(await up('/content/sessions/hsk1-s12/audio'),'bad_hsk_path')
assert.equal(await up('/content/sessions/hsk1-s99/audio'),'bad_hsk_path')
console.log('hsk account paths ok')
