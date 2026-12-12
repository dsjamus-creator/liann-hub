import {printablePack} from './hsk.js'
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const labels={tutor_review_pending:'Tutor review pending',human_audio_pending:'Human audio pending',learner_pilot_pending:'Learner pilot pending',pilot_review_pending:'Pilot evidence awaiting review',changes_requested:'Changes requested',published:'Published'}
const checkLabels={accuracy:'Language accuracy',naturalness:'Natural Mandarin',pinyin:'Pinyin checked',syllabus:'Syllabus alignment',answerKeys:'Keys and ambiguity checked',workload:'Workload and timing',ageSuitability:'Suitable for teens/adults',scriptMatch:'Recording matches this script',pronunciation:'Pronunciation checked',pace:'Pace is suitable',clarity:'Clear audio without clipping/noise',rights:'Speaker permission checked'}
const field=(name,label,type='text',required=true)=>`<label>${esc(label)}<${type==='textarea'?'textarea':'input'} name="${esc(name)}" ${type==='textarea'?'rows="3"':'type="'+type+'"'} ${required?'required':''} maxlength="4000">${type==='textarea'?'</textarea>':''}</label>`
const checks=keys=>keys.map(k=>`<label class="hsk-choice"><input type="checkbox" name="${esc(k)}" required> ${esc(checkLabels[k]||k)}</label>`).join('')
const form=(key,body,label,disabled=false)=>`<form class="c followup-form" data-hsk-content-form="${esc(key)}">${body}<button class="btn" ${disabled?'disabled':''}>${esc(label)}</button></form>`
const bandOf=x=>String(x?.band||'2')
// HSK 1 packs carry their grammar as patterns with worked examples; HSK 2 packs carry grammar entries.
const grammarOf=pack=>bandOf(pack)==='1'&&Array.isArray(pack.patterns)?pack.patterns.map(p=>({pattern:p.pattern,explanation:(p.examples||[]).map(e=>e.english).join(' '),example:(p.examples||[]).map(e=>e.hanzi).join(' ')})):pack.grammar.map(g=>({pattern:g.title,explanation:g.transferCheck,example:g.example}))
export function sessionTeaching(pack){return {...pack,band:bandOf(pack),contentStatus:'prepared_draft',goal:pack.outcome,teachingStages:pack.stages,vocabulary:pack.vocabulary.map(w=>({hz:w.word,pinyin:w.pinyin,meaning:w.meaning,classification:'listed_at_or_below_target',inventoryReference:w})),grammar:grammarOf(pack),sessionPlan:null}}
export function sessionPackHTML(d,teacher=true){
 const unit=sessionTeaching(d.pack),plan={title:unit.title,target_level:Number(unit.band),goal:unit.goal,stages:unit.teachingStages,course_unit:{id:unit.unitId},materials:d.materials,review_materials:teacher?d.reviewMaterials:[]};
 const catalogue={...d.printCatalogue,course:{units:[{...unit,id:unit.unitId}]}};
 const html=printablePack({catalogue,detail:{lesson:{student:d.state?.published?'Approved session revision':d.state?.pilotReady?'Approved for consenting pilot learners':'Session draft — qualified review and pilot required'},plan}},teacher)
 return html.replace('</h1>','</h1><p>Session '+Number(d.pack.number)+' · source revision '+esc(d.pack.revision)+'</p>')
}
const levelsOf=h=>[...new Set((h.sessions||[]).map(bandOf))].sort()
const currentLevel=h=>{const l=levelsOf(h);return l.includes(h.level)?h.level:l.includes('1')?'1':(l[0]||'2')}
const decision=x=>x.approved_at?'Approved':x.rejected_at?'Not approved':'Awaiting your decision'
// One clip on the Listen page: play it, then approve it (four-point check) or mark it not approved.
function clipRow(x,a,v,h){
 const who=x.source==='synthetic'?(x.voice==='male'?'Male voice':x.voice==='female'?'Female voice':'Synthetic preview'):'Human recording'
 const label=esc(x.voice||x.source)+' '+esc(purposeLabel[a.purpose]||a.purpose),busy=h.listenBusy===x.id
 const decidable=v.canDecide&&x.source==='synthetic'&&x.voice
 return `<div class="hsk-clip" data-hsk-clip="${esc(x.id)}"><p><b>${who}</b> · <span data-hsk-clip-state>${decision(x)}</span>${x.rejected_at&&x.rejection_note?` — ${esc(x.rejection_note)}`:''}</p><button class="btn ghost" data-hsk-content-audio="${esc(x.id)}" aria-label="Play ${label}">Play</button><div data-hsk-content-player="${esc(x.id)}"></div>${decidable?`<form class="hsk-clip-decision" data-hsk-listen-approve="${esc(x.id)}"><fieldset><legend class="muted">Checked</legend>${v.checks.map(k=>`<label class="hsk-choice"><input type="checkbox" name="${esc(k)}" required> ${esc(checkLabels[k]||k)}</label>`).join('')}</fieldset><button class="btn" ${busy?'disabled':''} aria-label="Approve ${label}">${x.approved_at?'Approved ✓':'Approve'}</button></form><form class="hsk-clip-decision" data-hsk-listen-reject="${esc(x.id)}"><label>What's wrong (optional)<input name="note" maxlength="1000" value="${esc(x.rejection_note||'')}"></label><button class="btn ghost" ${busy?'disabled':''} aria-label="Not approved: ${label}">Not approved</button></form>`:''}</div>`
}
const purposeLabel={model_dialogue:'Model dialogue',practice_listening:'Practice listening',review_listening:'Review listening'}
// Every audio script of one level on a single page, with whatever preview or recording each has.
function listenView(h,level,shown){
 const data=h.listen?.[level]||{},done=shown.filter(x=>data[x.id]).length
 const status=done<shown.length?`<p role="status">Loading sessions… ${done} of ${shown.length}</p>`:''
 const all=Object.values(data).flatMap(x=>x.scripts.flatMap(a=>(a.assets||[]).filter(y=>y.voice))),approved=all.filter(y=>y.approved_at).length,rejected=all.filter(y=>y.rejected_at).length,clips=Object.values(data).reduce((n,x)=>n+x.scripts.filter(a=>a.assets?.length).length,0),total=Object.values(data).reduce((n,x)=>n+x.scripts.length,0)
 return `<section class="c"><h2>Listen to HSK ${esc(level)} audio</h2><p>${clips} of ${total} scripts have a preview or recording so far.${all.length?` Azure clips: ${approved} approved · ${rejected} not approved · ${all.length-approved-rejected} awaiting your decision.`:''} Synthetic previews are for staff checking only and are not approved audio.</p>${status}</section>`+
  shown.filter(x=>data[x.id]).map(x=>{const v=data[x.id];return `<section class="c"><h3>Session ${Number(x.number)} · ${esc(x.title)}</h3>${v.scripts.map(a=>`<div class="hsk-listen-item"><p class="hsk-eyebrow">${esc(purposeLabel[a.purpose]||a.purpose)}</p><p lang="zh-CN" class="hsk-passage">${esc(a.text).replaceAll('\n','<br>')}</p>${a.pinyin?`<p class="muted">${esc(a.pinyin).replaceAll('\n','<br>')}</p>`:''}${(a.assets||[]).map(x=>clipRow(x,a,v,h)).join('')||'<p class="muted">Not generated yet.</p>'}</div>`).join('')}</section>`}).join('')
}
export function hskContentPage(s){
 if(s.learner||s.institutional)return '<section class="c">Staff review is unavailable in this learner profile.</section>'
 const h=s.hskContent
 if(h?.owner&&h.owner!==s.user)return '<section class="c" role="status">Loading your review workspace…</section>'
 if(!h||h.status==='loading')return '<section class="c" role="status"><h1>HSK Content</h1><p>Loading your review workspace…</p></section>'
 if(h.status==='error')return `<section class="c"><h1>HSK Content</h1><p role="alert">${esc(h.error)}</p><button class="btn ghost" id="hsk-content-reload">Reload</button></section>`
 const d=h.detail,pack=d?.pack,tab=h.tab||'sessions'
 const levels=levelsOf(h),level=d?bandOf(pack):currentLevel(h)
 const shown=(h.sessions||[]).filter(x=>bandOf(x)===level)
 const levelNav=levels.length>1&&!d?`<nav class="workspace-actions" aria-label="HSK levels">${levels.map(b=>`<button class="btn ${b===level?'':'ghost'}" data-hsk-content-level="${esc(b)}" aria-pressed="${b===level}">HSK ${esc(b)}</button>`).join('')}</nav>`:''
 const header=`<div class="sechead"><h1>HSK ${esc(level)} Content</h1>${d?'':`<button class="btn ghost" data-hsk-content-tab="listen" aria-label="Listen to HSK ${esc(level)} audio">Listen to HSK audio</button>`}<button class="btn ghost" id="hsk-content-reload">Refresh</button></div>${levelNav}<p>${shown.length} session drafts for teens and adults. Qualified tutor review, approved human audio and three learner pilots with seven-day reviews are required before wider release.</p>${h.error?`<p class="err" role="alert">${esc(h.error)}</p>`:''}${h.busy?'<p role="status">Saving…</p>':''}<nav class="workspace-actions" aria-label="HSK content views">${['sessions','listen','reviews','audio','pilots'].map(t=>`<button class="btn ${tab===t?'':'ghost'}" data-hsk-content-tab="${t}" aria-pressed="${tab===t}">${t[0].toUpperCase()+t.slice(1)}</button>`).join('')}</nav>`
 if(!d&&tab==='listen')return header+listenView(h,level,shown)
 if(!d)return header+`<div class="grid">${shown.filter(x=>tab==='sessions'||tab==='reviews'&&(h.canManage||x.assigned)||tab==='audio'||tab==='pilots'&&x.pilotReady).map(x=>`<article class="c"><p class="hsk-eyebrow">Session ${Number(x.number)} · ${esc(labels[x.status]||x.status)}</p><h2>${esc(x.title)}</h2><p>${esc(x.outcome)}</p><p>${Number(x.pilotCount)} of 3 learner pilots complete · ${Number(x.blockingIssues)} blocking issues</p><button class="btn ghost" data-hsk-content-session="${esc(x.id)}">Open session</button></article>`).join('')||'<p class="muted">No sessions in this view. Use Sessions to inspect your available materials.</p>'}</div>`
 const identity=`<button class="btn ghost" id="hsk-content-back">Back to sessions</button><section class="c"><p class="hsk-eyebrow">HSK ${esc(bandOf(pack))} · Session ${Number(pack.number)} · ${esc(labels[d.state.status])}</p><h2>${esc(pack.title)}</h2><p>${esc(pack.outcome)}</p><p>${Number(d.state.pilotCount)} of 3 different learners have completed reviewed practice and seven-day review. Revision ${esc(pack.revision.slice(0,12))}.</p></section>`
 let body=''
 if(tab==='sessions')body=`<section class="c"><h3>Session resources</h3><p>${pack.vocabulary.length} new-word cards · ${pack.retrievalVocabulary.length} retrieval cards · ${pack.grammar.length} grammar groups · four practice and four reserved-review activities.</p><p>${esc(pack.teacherNotes.boundaries)}</p><div class="workspace-actions"><button class="btn" data-hsk-content-print="tutor">Print tutor pack</button><button class="btn ghost" data-hsk-content-print="learner">Print learner pack</button></div><h3>Model dialogue</h3><p lang="zh-CN" class="hsk-passage">${esc(pack.dialogue)}</p><p lang="zh-Latn">${esc(pack.dialoguePinyin)}</p><h3>Teaching stages</h3>${Object.entries(pack.stages).map(([k,v])=>`<h4>${esc(k)}</h4><p>${esc(v)}</p>`).join('')}<h3>Focus words</h3><div class="hsk-word-grid">${pack.vocabulary.map(w=>`<div><b lang="zh-CN">${esc(w.word)}</b> ${esc(w.pinyin)} · ${esc(w.meaning)}</div>`).join('')}</div><h3>Grammar and transfer</h3>${pack.grammar.map(g=>`<h4>${esc(g.title)}</h4><p lang="zh-CN">${esc(g.example)}</p><p>${esc(g.transferCheck)} · syllabus p. ${Number(g.printedPage)}</p>`).join('')}</section>`
 if(tab==='reviews')body=`${d.manager?form('assign',field('email','Active tutor email','email')+field('qualification','Relevant Mandarin teaching qualifications and HSK experience','textarea'),'Assign qualified reviewer',h.busy):''}<section class="c"><h3>Assigned reviewers</h3>${d.assignments.map(a=>`<p>${esc(a.full_name)} · ${esc(a.qualification)} ${d.manager?`<button class="btn ghost" data-hsk-content-unassign="${esc(a.tutor_id)}">Remove assignment</button>`:''}</p>`).join('')||'<p>No qualified reviewer assigned yet.</p>'}</section>${d.assigned?form('approve_tutor','<h3>Approve this session revision</h3><p>Confirm only after checking the complete tutor and learner packs.</p>'+checks(d.tutorChecks),'Record tutor approval',h.busy):'<p class="muted">Only an assigned active tutor can provide qualified sign-off.</p>'}${d.manager||d.assigned?form('request_changes','<h3>Request changes</h3>'+field('note','Describe the blocking issue','textarea'),'Request changes',h.busy):''}<section class="c"><h3>Issues and resolutions</h3>${d.state.issues.map(i=>`<article><p>${esc(i.description)}</p>${i.resolved_at?`<p>Resolved: ${esc(i.resolution)}</p>`:(d.manager||d.assigned)?form('resolve:'+i.id,field('note','Resolution and recheck evidence','textarea'),'Resolve issue',h.busy):'<p>Unresolved</p>'}</article>`).join('')||'<p>No issues recorded yet; this is not an approval.</p>'}</section>`
 if(tab==='audio')body=`<p>Draft synthetic previews are for staff checking only. Human recordings need speaker permission and qualified approval. Upload WAV or MP3, up to 25 MB per clip.</p>${pack.audioScripts.map(a=>{const assets=d.state.assets.filter(x=>x.script_id===a.id);return `<section class="c"><h3>${esc(a.purpose.replaceAll('_',' '))}${a.mandatoryHumanApproval?' · required for pilot':''}</h3><p lang="zh-CN" class="hsk-passage">${esc(a.text)}</p>${assets.map(asset=>`<p>${asset.source==='synthetic'?(asset.voice?(asset.voice==='male'?'Male':'Female')+' voice · Azure clip · '+(asset.approved_at?'approved for learners':'awaiting approval'):'Synthetic preview only'):asset.approved_at?'Approved human recording':'Human recording awaiting approval'} · ${esc(asset.speaker)}</p><button class="btn ghost" data-hsk-content-audio="${esc(asset.id)}">Play recording</button><div data-hsk-content-player="${esc(asset.id)}"></div>${!asset.approved_at&&(d.assigned&&asset.source==='human'||(d.assigned||d.manager)&&asset.voice)?form('audio_approve:'+asset.id,checks(asset.voice?(d.azureChecks||d.audioChecks):d.audioChecks),asset.voice?'Approve '+asset.voice+' voice for learners':'Approve human recording',h.busy):''}`).join('')||'<p>No recording uploaded.</p>'}${assets.some(x=>x.voice)?'<p class="muted">Learners hear this script once both the female and the male voice are approved, or once a human recording is approved.</p>':''}</section>`}).join('')}${d.manager||d.assigned?form('upload','<h3>Upload a recording</h3><label>Script<select name="scriptId">'+pack.audioScripts.map(a=>`<option value="${esc(a.id)}">${esc(a.purpose)}</option>`).join('')+'</select></label><label>Source<select name="source"><option value="human">Human recording</option><option value="synthetic">Synthetic staff preview</option></select></label>'+field('speaker','Speaker or engine name')+'<label>Audio file<input type="file" name="audio" accept="audio/wav,audio/mpeg,.wav,.mp3"></label><label><input type="checkbox" name="rightsAttested"> I confirm the human speaker permits this programme use.</label>','Upload recording',h.busy):''}`
 if(tab==='pilots')body=`<section class="c"><h3>Pilot readiness</h3><p>${d.state.pilotReady?'Tutor and required human audio approvals are complete. You may invite learners to pilot this revision.':'Tutor approval, approved human listening recordings and resolution of blocking issues are required before inviting learners.'}</p></section>${form('invite','<h3>Invite a learner through an existing lesson</h3><p>The learner must consent in their own account. A verified guardian must also consent for a learner under 18. Learners must be at least 13 for these packs.</p>'+field('lessonId','Lesson ID'),'Create pilot invitation',h.busy||!d.state.pilotReady)}<section class="c"><h3>Pilot participation</h3>${d.pilots.map(p=>`<p>${esc(p.learnerCode)} · student consent ${p.student_consented_at?'recorded':'pending'} · guardian consent ${p.guardian_consented_at?'recorded':'not recorded'}${p.withdrawn_at?' · withdrawn':''}</p>`).join('')||'<p>No learners enrolled. No pilot evidence has been recorded.</p>'}<p>Use Preparation and Assessment for the real lesson submissions, live speaking and handwriting observations. A blank form or enrolment is not a completed pilot.</p></section>${d.manager?form('publish','<h3>Release this session</h3>'+field('note','Pilot findings, changes and recheck evidence','textarea')+'<label><input type="checkbox" name="pilotEvidenceReviewed" required> I have reviewed the evidence and resolved blocking issues.</label>','Publish approved revision',h.busy||d.state.pilotCount<3||!d.state.pilotReady):''}${d.manager&&d.state.published?'<button class="btn ghost" id="hsk-content-withdraw">Withdraw wider release</button>':''}`
 return header+identity+body
}
const errors={hsk_reviewer_only:'This workspace is available to authorized staff and assigned tutor reviewers.',hsk_changed_reload:'This record changed. Refresh it before making another decision.',session_revision_changed:'The materials changed. Reopen the latest revision.',assigned_qualified_reviewer_required:'An assigned active qualified tutor must provide this approval.',complete_three_learner_pilots:'Three different learners must complete both reviewed practice and the seven-day review.',human_audio_with_permission_required:'Only a human recording with speaker permission can be approved.',r2_not_configured:'Private audio storage is unavailable. The recording was not saved.',pilot_consent_required:'Learner consent, and verified guardian consent where required, must be recorded first.'}
export function createHskContentController({state,account,render}){
 let request=0,players=[]
 const active=()=>!state.learner&&!state.institutional&&(state.page==='hskcontent'||state.page==='admin'&&state.adminSection==='hsk'||state.page==='workspace'&&state.workspaceRole==='tutor'&&state.workspaceSection==='content')
 const context=()=>({user:state.user,learner:state.learner,request:++request})
 const current=c=>c.user===state.user&&c.learner===state.learner&&c.request===request
 function reset(){request++;players.forEach(a=>a.pause());players=[];state.hskContent=null}
 async function load(id){const c=context(),old=state.hskContent;state.hskContent={...old,status:old?.sessions?'ok':'loading',busy:true,error:'',owner:state.user};render();try{const list=await account.hskRequest('/content');let detail=id?await account.hskRequest('/content/sessions/'+id):null;if(!current(c))return;state.hskContent={...list,status:'ok',owner:state.user,detail,tab:old?.tab||'sessions',level:old?.level,drafts:{}}}catch(e){if(!current(c))return;state.hskContent={status:'error',error:errors[e.code]||e.message,owner:state.user}}render()}
 async function save(path,body,upload){const h=state.hskContent,c=context();h.busy=true;h.error='';render();try{if(upload)await account.hskUpload(path,upload.file,upload.meta);else await account.hskRequest(path,body);if(!current(c))return;await load(h.detail?.pack.id)}catch(e){if(!current(c))return;h.busy=false;h.error=errors[e.code]||e.message;render()}}
 async function loadListen(level){
  const h=state.hskContent,c=context();if(!h?.sessions)return
  h.listen||={};h.listen[level]||={}
  for(const x of h.sessions.filter(x=>String(x.band||'2')===level)){
   if(h.listen[level][x.id])continue
   try{const d=await account.hskRequest('/content/sessions/'+x.id);if(!current(c)||state.hskContent!==h)return
    h.listen[level][x.id]={revision:d.pack.revision,version:d.state.release.version||0,canDecide:!!(d.manager||d.assigned),checks:d.azureChecks||['scriptMatch','pronunciation','pace','clarity'],scripts:d.pack.audioScripts.map(a=>({...a,assets:d.state.assets.filter(y=>y.script_id===a.id&&y.active!==false).sort((p,q)=>String(p.voice||'').localeCompare(String(q.voice||'')))}))};render()}
   catch(e){if(!current(c))return;h.error=errors[e.code]||e.message;render();return}
  }
 }
 function bind(){
  if(!active()){if(state.learner&&state.hskContent)reset();return}
  if(state.hskContent?.owner!==state.user){state.hskContent=null}
  if(!state.hskContent){state.hskContent={status:'loading',owner:state.user};queueMicrotask(()=>load());return}
  const h=state.hskContent,$=id=>document.getElementById(id),d=h.detail
  if($('hsk-content-reload'))$('hsk-content-reload').onclick=()=>load(d?.pack.id)
  if($('hsk-content-back'))$('hsk-content-back').onclick=()=>load()
  // #hskcontent/listen/1 opens straight on the Listen view for that level.
  const entry=/^#hskcontent\/listen(?:\/(\d))?/.exec(location.hash)
  if(entry&&!h.listenEntered&&h.status==='ok'&&!d){h.listenEntered=true;h.tab='listen';if(entry[1])h.level=entry[1];queueMicrotask(()=>render())}
  document.querySelectorAll('[data-hsk-content-tab]').forEach(b=>b.onclick=()=>{h.tab=b.dataset.hskContentTab;render()})
  if(h.tab==='listen'&&!d&&h.status==='ok'){const lv=currentLevel(h);if(!h.listenLoading?.[lv]){(h.listenLoading||={})[lv]=true;queueMicrotask(()=>loadListen(lv))}}
  document.querySelectorAll('[data-hsk-listen-approve],[data-hsk-listen-reject]').forEach(f=>f.onsubmit=async e=>{
   e.preventDefault();if(h.listenBusy)return
   const approve=!!f.dataset.hskListenApprove,assetId=f.dataset.hskListenApprove||f.dataset.hskListenReject,lv=currentLevel(h)
   const sid=Object.keys(h.listen?.[lv]||{}).find(id=>h.listen[lv][id].scripts.some(a=>(a.assets||[]).some(x=>x.id===assetId)));if(!sid)return
   const v=h.listen[lv][sid],body={action:approve?'approve_audio':'reject_audio',assetId,revision:v.revision,version:v.version}
   if(approve)body.checklist=Object.fromEntries(v.checks.map(k=>[k,!!f.elements[k]?.checked]));else body.note=f.elements.note.value.trim()
   const c=context();h.listenBusy=assetId;h.error='';render()
   try{await account.hskRequest('/content/sessions/'+sid+'/action',body);const d=await account.hskRequest('/content/sessions/'+sid);if(!current(c))return
    h.listen[lv][sid]={revision:d.pack.revision,version:d.state.release.version||0,canDecide:!!(d.manager||d.assigned),checks:d.azureChecks||v.checks,scripts:d.pack.audioScripts.map(a=>({...a,assets:d.state.assets.filter(y=>y.script_id===a.id&&y.active!==false).sort((p,q)=>String(p.voice||'').localeCompare(String(q.voice||'')))}))}}
   catch(err){if(!current(c))return;h.error=errors[err.code]||err.message}
   h.listenBusy=null;render()
  })
  document.querySelectorAll('[data-hsk-content-level]').forEach(b=>b.onclick=()=>{h.level=b.dataset.hskContentLevel;render()})
  document.querySelectorAll('[data-hsk-content-session]').forEach(b=>b.onclick=()=>load(b.dataset.hskContentSession))
  document.querySelectorAll('[data-hsk-content-audio]').forEach(b=>b.onclick=async()=>{const user=state.user;try{const a=await account.hskRequest('/content/audio/'+b.dataset.hskContentAudio);if(user!==state.user||state.learner)return;const u=new URL(a.url);if(u.protocol!=='https:')throw Error('Invalid audio address');const target=document.querySelector(`[data-hsk-content-player="${b.dataset.hskContentAudio}"]`);if(target){const audio=document.createElement('audio');audio.controls=true;audio.src=u.href;players.push(audio);target.replaceChildren(audio);audio.play().catch(()=>{})}}catch(e){h.error=e.message;render()}})
  if(!d)return
  const base=()=>({revision:d.pack.revision,version:d.state.release.version||0})
  document.querySelectorAll('[data-hsk-content-form]').forEach(f=>{
   const key=f.dataset.hskContentForm,saved=h.drafts?.[key]||{}
   for(const input of f.elements){if(input.name&&input.type!=='file'&&saved[input.name]!==undefined){if(input.type==='checkbox')input.checked=saved[input.name];else input.value=saved[input.name]}}
   f.oninput=()=>{h.drafts||={};h.drafts[key]=Object.fromEntries([...f.elements].filter(x=>x.name&&x.type!=='file').map(x=>[x.name,x.type==='checkbox'?x.checked:x.value]));if(f.elements.audio?.files?.[0])h.pendingFile=f.elements.audio.files[0]}
   f.onsubmit=e=>{e.preventDefault();if(h.busy)return;const values=Object.fromEntries(new FormData(f)),b={...base(),...values};let action=key
    if(key==='upload'){const file=f.elements.audio.files[0]||h.pendingFile;if(!file){h.error='Choose an audio file.';return render()}if(file.size>26214400){h.error='Audio files must be 25 MB or smaller.';return render()}return save('/content/sessions/'+d.pack.id+'/audio',null,{file,meta:{...b,rightsAttested:f.elements.rightsAttested.checked}})}
    if(key==='approve_tutor')b.checklist=Object.fromEntries(d.tutorChecks.map(k=>[k,f.elements[k].checked]))
    if(key.startsWith('audio_approve:')){action='approve_audio';b.assetId=key.split(':')[1];b.checklist=Object.fromEntries([...f.elements].filter(x=>x.type==='checkbox').map(x=>[x.name,x.checked]))}
    if(key.startsWith('resolve:')){action='resolve_issue';b.issueId=key.split(':')[1]}
    if(key==='publish')b.pilotEvidenceReviewed=f.elements.pilotEvidenceReviewed.checked
    if(key==='invite')return save('/content/sessions/'+d.pack.id+'/pilots',b)
    save('/content/sessions/'+d.pack.id+'/action',{...b,action})
   }
  })
  document.querySelectorAll('[data-hsk-content-unassign]').forEach(b=>b.onclick=()=>save('/content/sessions/'+d.pack.id+'/action',{...base(),action:'unassign',tutorId:b.dataset.hskContentUnassign}))
  if($('hsk-content-withdraw'))$('hsk-content-withdraw').onclick=()=>save('/content/sessions/'+d.pack.id+'/action',{...base(),action:'withdraw'})
  document.querySelectorAll('[data-hsk-content-print]').forEach(b=>b.onclick=()=>{const w=window.open('','_blank');if(w){w.document.write(sessionPackHTML(d,b.dataset.hskContentPrint==='tutor'));w.document.close();w.print()}})
 }
 return {bind,load,reset}
}
