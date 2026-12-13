import {printablePack} from './hsk.js'
import {keepInView} from './keep-in-view.js'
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
 return `<div class="hsk-clip" data-hsk-clip="${esc(x.id)}"><p><b>${who}</b> · <span data-hsk-clip-state>${decision(x)}</span>${x.rejected_at&&x.rejection_note?` — ${esc(x.rejection_note)}`:''}${x.rejected_at?` <span class="muted">(remake: ${[x.remake_options?.slower?'slower':'',x.remake_options?.alternate?'other '+esc(x.voice)+' voice':''].filter(Boolean).join(', ')||'as before'})</span>`:''}</p><button class="btn ghost" data-hsk-content-audio="${esc(x.id)}" aria-label="Play ${label}">Play</button><div data-hsk-content-player="${esc(x.id)}"></div>${decidable?`<form class="hsk-clip-decision" data-hsk-listen-approve="${esc(x.id)}"><fieldset><legend class="muted">Checked</legend>${v.checks.map(k=>`<label class="hsk-choice"><input type="checkbox" name="${esc(k)}" required> ${esc(checkLabels[k]||k)}</label>`).join('')}</fieldset><button class="btn" ${busy?'disabled':''} aria-label="Approve ${label}">${x.approved_at?'Approved ✓':'Approve'}</button></form><button type="button" class="btn ghost" data-hsk-listen-reject="${esc(x.id)}" data-voice="${esc(x.voice)}" ${busy?'disabled':''} aria-label="Not approved: ${label}">Not approved…</button>`:''}</div>`
}
// Owner panel: create a secret review link for a helper, copy it once, and switch links off.
function reviewLinksPanel(h){
 const links=h.reviewLinks||[],fresh=h.newReviewLink,link=fresh?`${location.origin}/hsk-review#t=${fresh.token}`:''
 return `<section class="c"><h3>Review links for a helper</h3><p class="muted">A review link lets someone without a Hub account play every HSK 1 clip and approve it or mark it not approved, with notes. Their decisions are saved under the name you give the link.</p>${fresh?`<div class="hsk-review-link" role="status"><p><b>Link for ${esc(fresh.label)}</b>. Copy it now; it is shown only once.</p><input readonly value="${esc(link)}" aria-label="Review link for ${esc(fresh.label)}" data-hsk-link-value><button class="btn" data-hsk-link-copy>Copy link</button></div>`:''}<form class="workspace-actions" data-hsk-link-create><label>Helper's name<input name="label" required maxlength="80" placeholder="e.g. Wei"></label><label>Works for (days)<input name="days" type="number" min="1" max="60" value="14" required></label><button class="btn" ${h.listenBusy?'disabled':''}>Create review link</button></form>${links.length?`<ul>${links.map(l=>`<li>${esc(l.label)} · ${l.revoked_at?'switched off':new Date(l.expires_at)<new Date()?'expired':'works until '+esc(new Date(l.expires_at).toLocaleDateString('en-GB'))}${!l.revoked_at&&new Date(l.expires_at)>new Date()?` <button class="btn ghost" data-hsk-link-revoke="${esc(l.id)}">Switch off</button>`:''}</li>`).join('')}</ul>`:''}</section>`
}
const purposeLabel={model_dialogue:'Model dialogue',practice_listening:'Practice listening',review_listening:'Review listening'}
// Every audio script of one level on a single page, with whatever preview or recording each has.
// Release steps for one session, each marked done or still needed, with who can do it.
function checklistView(list){
 if(!Array.isArray(list)||!list.length)return ''
 const done=list.filter(c=>c.done).length
 return `<details class="hsk-checklist"><summary>Release steps: ${done} of ${list.length} done</summary><ul>${list.map(c=>`<li class="${c.done?'done':'todo'}"><span aria-hidden="true">${c.done?'✓':'○'}</span> ${esc(c.label)}${c.done?'':` <span class="muted">— ${esc(c.who)}</span>`}</li>`).join('')}</ul></details>`
}
function listenView(h,level,shown){
 const data=h.listen?.[level]||{},done=shown.filter(x=>data[x.id]).length
 const status=done<shown.length?`<p role="status">Loading sessions… ${done} of ${shown.length}</p>`:''
 const all=Object.values(data).flatMap(x=>x.scripts.flatMap(a=>(a.assets||[]).filter(y=>y.voice))),approved=all.filter(y=>y.approved_at).length,rejected=all.filter(y=>y.rejected_at).length,clips=Object.values(data).reduce((n,x)=>n+x.scripts.filter(a=>a.assets?.length).length,0),total=Object.values(data).reduce((n,x)=>n+x.scripts.length,0)
 const canRemake=Object.values(data).some(x=>x.canManage),pendingOnly=!!h.listenPendingOnly
 return (h.error?`<p class="err" role="alert">${esc(h.error)}</p>`:'')+(h.canManage&&level==='1'?reviewLinksPanel(h):'')+`<section class="c"><h2>Listen to HSK ${esc(level)} audio</h2><p>${clips} of ${total} scripts have a preview or recording so far.${all.length?` Azure clips: ${approved} approved · ${rejected} not approved · ${all.length-approved-rejected} awaiting your decision.`:''} Synthetic previews are for staff checking only and are not approved audio.</p>${status}<div class="workspace-actions"><label class="hsk-choice"><input type="checkbox" data-hsk-listen-pending ${pendingOnly?'checked':''}> Show only awaiting my decision</label>${canRemake&&rejected?`<button class="btn" data-hsk-listen-remake ${h.listenBusy?'disabled':''}>Remake ${rejected} not-approved clip${rejected===1?'':'s'}</button>`:''}</div>${h.listenProgress?`<p role="status">${esc(h.listenProgress)}</p>`:''}</section>`+
  (()=>{
  // One session at a time keeps the page light on phones and lets the reviewer move forward session by session.
  const loaded=shown.filter(x=>data[x.id]),pend=x=>data[x.id].scripts.some(a=>(a.assets||[]).some(y=>y.voice&&!y.approved_at&&!y.rejected_at))
  if(!loaded.length)return ''
  const want=h.listenAt?.[level],cur=loaded.find(x=>x.id===want)||loaded.find(pend)||loaded[0],i=loaded.indexOf(cur)
  if(loaded.length===shown.length)h.listenAt={...(h.listenAt||{}),[level]:cur.id} // once every session has loaded, stay on this one after decisions until the reviewer moves on
  const nextPend=loaded.slice(i+1).find(pend)||loaded.slice(0,i).find(pend)
  const pager=where=>`<nav class="workspace-actions hsk-listen-pager" aria-label="Choose session (${where})"><button class="btn ghost" data-hsk-listen-go="${esc(loaded[i-1]?.id||'')}" ${i?'':'disabled'}>‹ Previous</button><select data-hsk-listen-pick aria-label="Session">${loaded.map(x=>`<option value="${esc(x.id)}" ${x===cur?'selected':''}>Session ${Number(x.number)}${pend(x)?'':' ✓'} · ${esc(x.title)}</option>`).join('')}</select><button class="btn ghost" data-hsk-listen-go="${esc(loaded[i+1]?.id||'')}" ${loaded[i+1]?'':'disabled'}>Next ›</button>${nextPend?`<button class="btn" data-hsk-listen-go="${esc(nextPend.id)}">Next awaiting: Session ${Number(nextPend.number)}</button>`:''}</nav>`
  const x=cur,v=pendingOnly?{...data[x.id],scripts:data[x.id].scripts.map(a=>({...a,assets:(a.assets||[]).filter(y=>y.voice&&!y.approved_at&&!y.rejected_at)})).filter(a=>a.assets.length)}:data[x.id]
  const body=pendingOnly&&!v.scripts.length?'<p class="muted">Nothing awaiting your decision in this session.</p>':v.scripts.map(a=>`<div class="hsk-listen-item"><p class="hsk-eyebrow">${esc(purposeLabel[a.purpose]||a.purpose)}</p><p lang="zh-CN" class="hsk-passage">${esc(a.text).replaceAll('\n','<br>')}</p>${a.pinyin?`<p class="muted">${esc(a.pinyin).replaceAll('\n','<br>')}</p>`:''}${a.english?`<p class="muted" lang="en">${esc(a.english).replaceAll('\n','<br>')}</p>`:''}${(a.assets||[]).map(y=>clipRow(y,a,v,h)).join('')||'<p class="muted">Not generated yet.</p>'}</div>`).join('')
  return `<section class="c" id="hsk-listen-session">${pager('top')}<h3>Session ${Number(x.number)} · ${esc(x.title)}</h3>${body}${pager('bottom')}</section>`
  })()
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
 if(!d)return header+`<div class="grid">${shown.filter(x=>tab==='sessions'||tab==='reviews'&&(h.canManage||x.assigned)||tab==='audio'||tab==='pilots'&&x.pilotReady).map(x=>`<article class="c"><p class="hsk-eyebrow">Session ${Number(x.number)} · ${esc(labels[x.status]||x.status)}</p><h2>${esc(x.title)}</h2><p>${esc(x.outcome)}</p>${checklistView(x.checklist)||`<p>${Number(x.pilotCount)} of 3 learner pilots complete · ${Number(x.blockingIssues)} blocking issues</p>`}<button class="btn ghost" data-hsk-content-session="${esc(x.id)}">Open session</button></article>`).join('')||'<p class="muted">No sessions in this view. Use Sessions to inspect your available materials.</p>'}</div>`
 const identity=`<button class="btn ghost" id="hsk-content-back">Back to sessions</button><section class="c"><p class="hsk-eyebrow">HSK ${esc(bandOf(pack))} · Session ${Number(pack.number)} · ${esc(labels[d.state.status])}</p><h2>${esc(pack.title)}</h2><p>${esc(pack.outcome)}</p><p>${Number(d.state.pilotCount)} of 3 different learners have completed reviewed practice and seven-day review. Revision ${esc(pack.revision.slice(0,12))}.</p></section>`
 let body=''
 if(tab==='sessions')body=`<section class="c"><h3>Session resources</h3><p>${pack.vocabulary.length} new-word cards · ${pack.retrievalVocabulary.length} retrieval cards · ${pack.grammar.length} grammar groups · four practice and four reserved-review activities.</p><p>${esc(pack.teacherNotes.boundaries)}</p><div class="workspace-actions"><button class="btn" data-hsk-content-print="tutor">Print tutor pack</button><button class="btn ghost" data-hsk-content-print="learner">Print learner pack</button></div><h3>Model dialogue</h3><p lang="zh-CN" class="hsk-passage">${esc(pack.dialogue)}</p><p lang="zh-Latn">${esc(pack.dialoguePinyin)}</p><h3>Teaching stages</h3>${Object.entries(pack.stages).map(([k,v])=>`<h4>${esc(k)}</h4><p>${esc(v)}</p>`).join('')}<h3>Focus words</h3><div class="hsk-word-grid">${pack.vocabulary.map(w=>`<div><b lang="zh-CN">${esc(w.word)}</b> ${esc(w.pinyin)} · ${esc(w.meaning)}</div>`).join('')}</div><h3>Grammar and transfer</h3>${pack.grammar.map(g=>`<h4>${esc(g.title)}</h4><p lang="zh-CN">${esc(g.example)}</p><p>${esc(g.transferCheck)} · syllabus p. ${Number(g.printedPage)}</p>`).join('')}</section>`
 if(tab==='reviews')body=`${d.manager?form('assign',field('email','Active tutor email','email')+field('qualification','Relevant Mandarin teaching qualifications and HSK experience','textarea'),'Assign qualified reviewer',h.busy):''}<section class="c"><h3>Assigned reviewers</h3>${d.assignments.map(a=>`<p>${esc(a.full_name)} · ${esc(a.qualification)} ${d.manager?`<button class="btn ghost" data-hsk-content-unassign="${esc(a.tutor_id)}">Remove assignment</button>`:''}</p>`).join('')||'<p>No qualified reviewer assigned yet.</p>'}</section>${d.assigned?form('approve_tutor','<h3>Approve this session revision</h3><p>Confirm only after checking the complete tutor and learner packs.</p>'+checks(d.tutorChecks),'Record tutor approval',h.busy):'<p class="muted">Only an assigned active tutor can provide qualified sign-off.</p>'}${d.manager||d.assigned?form('request_changes','<h3>Request changes</h3>'+field('note','Describe the blocking issue','textarea'),'Request changes',h.busy):''}<section class="c"><h3>Issues and resolutions</h3>${d.state.issues.map(i=>`<article><p>${esc(i.description)}</p>${i.resolved_at?`<p>Resolved: ${esc(i.resolution)}</p>`:(d.manager||d.assigned)?form('resolve:'+i.id,field('note','Resolution and recheck evidence','textarea'),'Resolve issue',h.busy):'<p>Unresolved</p>'}</article>`).join('')||'<p>No issues recorded yet; this is not an approval.</p>'}</section>`
 if(tab==='audio')body=`<p>Draft synthetic previews are for staff checking only. Human recordings need speaker permission and qualified approval. Upload WAV or MP3, up to 25 MB per clip.</p>${pack.audioScripts.map(a=>{const assets=d.state.assets.filter(x=>x.script_id===a.id);return `<section class="c"><h3>${esc(a.purpose.replaceAll('_',' '))}${a.mandatoryHumanApproval?' · required for pilot':''}</h3><p lang="zh-CN" class="hsk-passage">${esc(a.text).replaceAll('\n','<br>')}</p>${a.pinyin?`<p class="muted">${esc(a.pinyin).replaceAll('\n','<br>')}</p>`:''}${a.english?`<p class="muted" lang="en">${esc(a.english).replaceAll('\n','<br>')}</p>`:''}${assets.map(asset=>`<p>${asset.source==='synthetic'?(asset.voice?(asset.voice==='male'?'Male':'Female')+' voice · Azure clip · '+(asset.approved_at?'approved for learners':'awaiting approval'):'Synthetic preview only'):asset.approved_at?'Approved human recording':'Human recording awaiting approval'} · ${esc(asset.speaker)}</p><button class="btn ghost" data-hsk-content-audio="${esc(asset.id)}">Play recording</button><div data-hsk-content-player="${esc(asset.id)}"></div>${!asset.approved_at&&(d.assigned&&asset.source==='human'||(d.assigned||d.manager)&&asset.voice)?form('audio_approve:'+asset.id,checks(asset.voice?(d.azureChecks||d.audioChecks):d.audioChecks),asset.voice?'Approve '+asset.voice+' voice for learners':'Approve human recording',h.busy):''}`).join('')||'<p>No recording uploaded.</p>'}${assets.some(x=>x.voice)?'<p class="muted">Learners hear this script once both the female and the male voice are approved, or once a human recording is approved.</p>':''}</section>`}).join('')}${d.manager||d.assigned?form('upload','<h3>Upload a recording</h3><label>Script<select name="scriptId">'+pack.audioScripts.map(a=>`<option value="${esc(a.id)}">${esc(a.purpose)}</option>`).join('')+'</select></label><label>Source<select name="source"><option value="human">Human recording</option><option value="synthetic">Synthetic staff preview</option></select></label>'+field('speaker','Speaker or engine name')+'<label>Audio file<input type="file" name="audio" accept="audio/wav,audio/mpeg,.wav,.mp3"></label><label><input type="checkbox" name="rightsAttested"> I confirm the human speaker permits this programme use.</label>','Upload recording',h.busy):''}`
 if(tab==='pilots')body=`<section class="c"><h3>Pilot readiness</h3><p>${d.state.pilotReady?'Tutor and required human audio approvals are complete. You may invite learners to pilot this revision.':'Tutor approval, approved human listening recordings and resolution of blocking issues are required before inviting learners.'}</p></section>${form('invite','<h3>Invite a learner through an existing lesson</h3><p>The learner must consent in their own account. A verified guardian must also consent for a learner under 18. Learners must be at least 13 for these packs.</p>'+field('lessonId','Lesson ID'),'Create pilot invitation',h.busy||!d.state.pilotReady)}<section class="c"><h3>Pilot participation</h3>${d.pilots.map(p=>`<p>${esc(p.learnerCode)} · student consent ${p.student_consented_at?'recorded':'pending'} · guardian consent ${p.guardian_consented_at?'recorded':'not recorded'}${p.withdrawn_at?' · withdrawn':''}</p>`).join('')||'<p>No learners enrolled. No pilot evidence has been recorded.</p>'}<p>Use Preparation and Assessment for the real lesson submissions, live speaking and handwriting observations. A blank form or enrolment is not a completed pilot.</p></section>${d.manager?form('publish','<h3>Release this session</h3>'+field('note','Pilot findings, changes and recheck evidence','textarea')+'<label><input type="checkbox" name="pilotEvidenceReviewed" required> I have reviewed the evidence and resolved blocking issues.</label>','Publish approved revision',h.busy||d.state.pilotCount<3||!d.state.pilotReady):''}${d.manager&&d.state.published?'<button class="btn ghost" id="hsk-content-withdraw">Withdraw wider release</button>':''}`
 return header+identity+body
}
const errors={azure_speech_not_configured:'Azure Speech is not set up on the server, so clips cannot be remade yet.',audio_storage_not_configured:'Private audio storage is not set up on the server.',clip_not_awaiting_remake:'That clip is no longer marked not approved. Refresh the page.',hsk_reviewer_only:'This workspace is available to authorized staff and assigned tutor reviewers.',hsk_changed_reload:'This record changed. Refresh it before making another decision.',session_revision_changed:'The materials changed. Reopen the latest revision.',assigned_qualified_reviewer_required:'An assigned active qualified tutor must provide this approval.',complete_three_learner_pilots:'Three different learners must complete both reviewed practice and the seven-day review.',human_audio_with_permission_required:'Only a human recording with speaker permission can be approved.',r2_not_configured:'Private audio storage is unavailable. The recording was not saved.',pilot_consent_required:'Learner consent, and verified guardian consent where required, must be recorded first.'}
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
    h.listen[level][x.id]={revision:d.pack.revision,version:d.state.release.version||0,canDecide:!!(d.manager||d.assigned),canManage:!!d.manager,checks:d.azureChecks||['scriptMatch','pronunciation','pace','clarity'],scripts:d.pack.audioScripts.map(a=>({...a,assets:d.state.assets.filter(y=>y.script_id===a.id&&y.active!==false).sort((p,q)=>String(p.voice||'').localeCompare(String(q.voice||'')))}))};render()}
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
  const lvOf=()=>currentLevel(h)
  const sessionOf=assetId=>{const lv=lvOf();return Object.keys(h.listen?.[lv]||{}).find(id=>h.listen[lv][id].scripts.some(a=>(a.assets||[]).some(x=>x.id===assetId)))}
  const refresh=async(sid,c)=>{const lv=lvOf(),v=h.listen[lv][sid],d=await account.hskRequest('/content/sessions/'+sid);if(!current(c))return false
   h.listen[lv][sid]={revision:d.pack.revision,version:d.state.release.version||0,canDecide:!!(d.manager||d.assigned),canManage:!!d.manager,checks:d.azureChecks||v.checks,scripts:d.pack.audioScripts.map(a=>({...a,assets:d.state.assets.filter(y=>y.script_id===a.id&&y.active!==false).sort((p,q)=>String(p.voice||'').localeCompare(String(q.voice||'')))}))};return true}
  async function decide(assetId,body){
   const sid=sessionOf(assetId);if(!sid||h.listenBusy)return
   const v=h.listen[lvOf()][sid],c=context(),sel='[data-hsk-clip="'+CSS.escape(assetId)+'"]';let restore=keepInView(sel);h.listenBusy=assetId;h.error='';render();restore()
   try{await account.hskRequest('/content/sessions/'+sid+'/action',{...body,assetId,revision:v.revision,version:v.version});await refresh(sid,c)}
   catch(err){if(!current(c))return;h.error=errors[err.code]||err.message}
   restore=keepInView(sel);h.listenBusy=null;render();restore()
  }
  const go=id=>{if(!id)return;h.listenAt={...(h.listenAt||{}),[lvOf()]:id};render();document.getElementById('hsk-listen-session')?.scrollIntoView({block:'start'})}
  document.querySelectorAll('[data-hsk-listen-go]').forEach(b=>b.onclick=()=>go(b.dataset.hskListenGo))
  document.querySelectorAll('[data-hsk-listen-pick]').forEach(sel=>sel.onchange=()=>go(sel.value))
  document.querySelectorAll('[data-hsk-listen-approve]').forEach(f=>f.onsubmit=e=>{e.preventDefault();const sid=sessionOf(f.dataset.hskListenApprove);if(!sid)return
   decide(f.dataset.hskListenApprove,{action:'approve_audio',checklist:Object.fromEntries(h.listen[lvOf()][sid].checks.map(k=>[k,!!f.elements[k]?.checked]))})})
  // "Not approved…" opens a dialog for the note and how the clip should be remade.
  document.querySelectorAll('[data-hsk-listen-reject]').forEach(b=>b.onclick=()=>{
   const id=b.dataset.hskListenReject,voice=b.dataset.voice,dlg=document.createElement('dialog');dlg.className='hsk-notes-dialog';dlg.setAttribute('aria-label','Not approved: notes')
   dlg.innerHTML=`<form method="dialog"><h3>Not approved</h3><label>Notes: what's wrong?<textarea name="note" rows="5" maxlength="1000" placeholder="For example: tone on 好 is wrong; too fast; wrong word"></textarea></label><fieldset><legend>When this clip is remade</legend><label class="hsk-choice"><input type="checkbox" name="slower"> Speak slower</label><label class="hsk-choice"><input type="checkbox" name="alternate"> Use the other ${voice==='male'?'male':'female'} voice</label></fieldset><div class="workspace-actions"><button class="btn" value="save">Save as not approved</button><button class="btn ghost" value="cancel" formnovalidate>Cancel</button></div></form>`
   document.body.append(dlg);dlg.addEventListener('close',()=>{const f=dlg.querySelector('form');if(dlg.returnValue==='save')decide(id,{action:'reject_audio',note:f.elements.note.value.trim(),remake:{slower:f.elements.slower.checked,alternate:f.elements.alternate.checked}});dlg.remove()})
   if(typeof dlg.showModal==='function')dlg.showModal();else dlg.setAttribute('open','');dlg.querySelector('textarea').focus()})
  if(h.tab==='listen'&&h.canManage&&!h.reviewLinksLoaded){h.reviewLinksLoaded=true;account.hskRequest('/content/review-links').then(r=>{h.reviewLinks=r.links;render()}).catch(()=>{})}
  document.querySelectorAll('[data-hsk-link-create]').forEach(f=>f.onsubmit=async e=>{e.preventDefault();if(h.listenBusy)return;h.listenBusy='link';h.error='';render()
   try{const r=await account.hskRequest('/content/review-links',{label:f.elements.label.value.trim(),days:Number(f.elements.days.value)});h.newReviewLink=r;h.reviewLinks=(await account.hskRequest('/content/review-links')).links}catch(err){h.error=errors[err.code]||err.message}
   h.listenBusy=null;render()})
  document.querySelectorAll('[data-hsk-link-copy]').forEach(b=>b.onclick=async()=>{const v=document.querySelector('[data-hsk-link-value]');try{await navigator.clipboard.writeText(v.value);b.textContent='Copied'}catch{v.select()}})
  document.querySelectorAll('[data-hsk-link-revoke]').forEach(b=>b.onclick=async()=>{try{await account.hskRequest('/content/review-links/'+b.dataset.hskLinkRevoke+'/revoke',{});h.reviewLinks=(await account.hskRequest('/content/review-links')).links;if(h.newReviewLink)h.newReviewLink=null}catch(err){h.error=errors[err.code]||err.message}render()})
  document.querySelectorAll('[data-hsk-listen-pending]').forEach(x=>x.onchange=()=>{h.listenPendingOnly=x.checked;render()})
  document.querySelectorAll('[data-hsk-listen-remake]').forEach(b=>b.onclick=async()=>{
   if(h.listenBusy)return;const lv=lvOf(),c=context(),todo=[]
   for(const [sid,v] of Object.entries(h.listen?.[lv]||{}))for(const a of v.scripts)for(const x of a.assets||[])if(x.voice&&x.rejected_at)todo.push([sid,x.id])
   h.listenBusy='remake';h.error='';let done=0
   for(const [sid,assetId] of todo){h.listenProgress=`Remaking ${done+1} of ${todo.length}…`;render()
    try{const v=h.listen[lv][sid];await account.hskRequest('/content/sessions/'+sid+'/action',{action:'remake_audio',assetId,revision:v.revision,version:v.version});if(!await refresh(sid,c))return;done++}
    catch(err){if(!current(c))return;h.error=errors[err.code]||err.message;break}}
   h.listenBusy=null;h.listenProgress=`${done} clip${done===1?'':'s'} remade; they are back as awaiting your decision.`;render()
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
