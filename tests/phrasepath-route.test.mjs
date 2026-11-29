import test from 'node:test'
import assert from 'node:assert/strict'
import worker from '../worker/index.js'

test('PhrasePath entry routes preserve selected trip and reject writes', async()=>{
 const env={ASSETS:{fetch:async()=>new Response('notes')}}
 for(const path of ['/phrasepath','/phrasepath/']){
  const response=await worker.fetch(new Request('https://app.lwliann.com'+path+'?trip=qa-trip'),env,{})
  assert.equal(response.status,302)
  assert.equal(response.headers.get('location'),'https://lwl-backend-mhgo.onrender.com/phrasepath?trip=qa-trip')
  assert.equal(response.headers.get('cache-control'),'no-store')
 }
 assert.equal((await worker.fetch(new Request('https://app.lwliann.com/phrasepath',{method:'POST'}),env,{})).status,405)
 assert.equal(await (await worker.fetch(new Request('https://app.lwliann.com/phrasepath/notes'),env,{})).text(),'notes')
})
