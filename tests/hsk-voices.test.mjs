// Learners choose a female or male voice; the Play button follows the choice, and it is remembered per account.
import assert from 'node:assert/strict'
const mem=new Map();globalThis.localStorage={getItem:k=>mem.get(k)??null,setItem:(k,v)=>mem.set(k,String(v))}
const {voicePlayer,saveVoice,loadVoice,dialogueAudioView}=await import('../src/hsk.js')
const voices={female:'f-1',male:'m-1'}
loadVoice({email:'a@x.test'});let html=voicePlayer(voices,'Play')
assert.ok(html.includes('data-hsk-recording="f-1"'));assert.ok(html.includes('data-hsk-voice="female" aria-pressed="true"'));assert.ok(html.includes('data-hsk-voice="male" aria-pressed="false"'))
saveVoice({email:'a@x.test'},'male');html=voicePlayer(voices,'Play');assert.ok(html.includes('data-hsk-recording="m-1"'));assert.ok(html.includes('in the male voice'))
loadVoice({email:'b@x.test'});assert.ok(voicePlayer(voices,'Play').includes('data-hsk-recording="f-1"'),'another account starts on female')
loadVoice({email:'a@x.test'});assert.ok(voicePlayer(voices,'Play').includes('data-hsk-recording="m-1"'),'choice remembered for the account')
const plan={status:'published',course_unit:{session:{dialogueAudio:{assetId:'f-1',voices},teaching:{dialogue:'甲：你好！\n乙：你好！',dialoguePinyin:'Jiǎ: Nǐ hǎo!\nYǐ: Nǐ hǎo!',dialogueEnglish:'A: Hello!\nB: Hello!'}}}}
const d=dialogueAudioView(plan);assert.ok(d.includes('Model dialogue'));assert.ok(d.includes('Nǐ hǎo'));assert.ok(d.includes('A: Hello!'));assert.ok(d.includes('data-hsk-voice="male"'));assert.ok(d.includes('Play dialogue'))
assert.equal(dialogueAudioView({...plan,status:'draft'}),'','drafts show no dialogue audio')
console.log('PASS learner voice choice: switch, play the chosen voice, remembered per account; dialogue panel shows both voices')
