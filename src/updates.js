import './updates-runtime.js'
import { HUB_BUILD } from './build-id.js'
import { config } from './config.js'
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
let client
export function startHubUpdates(account,getState) {
 if(client)return client
 client=window.LiannUpdates.create({product:'liann-hub',buildId:HUB_BUILD,apiBase:config.backend,manifestUrl:'/build-info.json',credentials:'omit',
  getHeaders:async()=>{const t=await account.accessToken();return t?{Authorization:'Bearer '+t}:{}},
  adapter:{
   async getState(){const s=getState();const frame=document.querySelector('iframe:not([data-update-ignore])');return {safeToSwitch:!frame&&!s.followupDraft&&!s.followupReviewDraft&&!s.busy&&!s.followupBusy,reason:frame?'app_busy':'unsaved_work'};},
   async checkpoint(){return {durable:true,targetCanReadPendingData:true}}
  }})
 window.LiannUpdates.current=client
 if(/^[a-f0-9]{40}$/.test(HUB_BUILD))client.start()
 return client
}
export async function mountAppsUpdates(root,{account,tab='updates',superAdmin=false}={}) {
 if(!root)return
 root.innerHTML='<p role="status">Checking available releases…</p>'
 async function request(path,method='GET',body){
  const token=await account.accessToken()
  const r=await fetch(config.backend+path,{method,credentials:'omit',cache:'no-store',headers:{...(token?{Authorization:'Bearer '+token}:{}),...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})})
  const data=await r.json();if(!r.ok)throw Error(data.error||'Could not load updates');return data
 }
 try{
  const catalog=await request('/api/app-updates/catalog')
  const hub=catalog.products.find(p=>p.id==='liann-hub')
  if(hub){try{const response=await fetch('/build-info.json',{cache:'no-store'});if(response.ok){const build=await response.json(),id=build.buildId||build.commit;if(/^[a-f0-9]{40}$/.test(id||''))hub.release={...hub.release,buildId:id}}}catch{}}
  let own=null,ownError=''
  try{own=await request('/api/app-updates/state')}catch(e){ownError=e.message}
  if(!root.isConnected)return
  if(tab==='school'){
   const schools=(own?.memberships||[]).filter(m=>m.role==='institution_admin')
   root.innerHTML='<h2>School management</h2><p>'+esc(catalog.management.reason)+'</p><p>Web update pauses are available to institution administrators. Package deployment and release pinning need a connected delivery system.</p>'+
    (schools.length?schools.map(m=>'<section class="c" data-school="'+esc(m.institutionId)+'"><h3>'+esc(m.name)+'</h3><p>Loading policy…</p></section>').join(''):'<p>'+esc(ownError||'No institution administrator membership is available for this account.')+'</p>')
   for(const m of schools){
    const section=root.querySelector('[data-school="'+m.institutionId+'"]')
    try{
     const data=await request('/learning/institutions/'+m.institutionId+'/app-updates'),p=data.policy
     if(!section?.isConnected)continue
     section.innerHTML='<h3>'+esc(m.name)+'</h3><form><label><input type="checkbox" name="paused" '+(p.paused?'checked':'')+'> Pause web update offers</label><p><label>Maintenance preference <input name="maintenance" maxlength="160" value="'+esc(p.maintenance)+'"></label></p><button class="btn" type="submit">Save policy</button><p role="status"></p></form><p>Package management: not connected. Release pinning: unavailable.</p>'
     section.querySelector('form').onsubmit=async event=>{
      event.preventDefault();const form=event.currentTarget,button=form.querySelector('button'),message=form.querySelector('[role=status]');button.disabled=true
      try{const saved=await request('/learning/institutions/'+m.institutionId+'/app-updates','PATCH',{paused:form.elements.paused.checked,maintenance:form.elements.maintenance.value,revision:p.revision});Object.assign(p,saved.policy);message.textContent='Policy saved.'}catch(e){message.textContent=e.message==='revision_conflict'?'The policy changed elsewhere. Reopen this view before saving.':e.message}finally{button.disabled=false}
     }
    }catch(e){section.innerHTML='<h3>'+esc(m.name)+'</h3><p role="alert">'+esc(e.message)+'</p>'}
   }
   return
  }
  if(tab==='releases'){
   if(!superAdmin){root.innerHTML='<p>Release management requires Super Admin access.</p>';return}
   const data=await request('/admin/app-updates')
   const field=(label,name,attrs='')=>'<p><label>'+label+'<input name="'+name+'" '+attrs+' required style="display:block;width:100%;min-height:44px"></label></p>'
   root.innerHTML='<h2>Release management</h2><p>Register candidates with source and artifact evidence. Publication records a release; deployment uses its verified delivery channel.</p><form id="release-candidate">'+
    field('Release ID','id','maxlength="120" placeholder="phrasepath-web-20261130"')+
    '<p><label>App<select name="product" style="display:block;min-height:44px">'+catalog.products.map(p=>'<option value="'+esc(p.id)+'">'+esc(p.name)+'</option>').join('')+'</select></label></p>'+
    field('Version label','version','maxlength="80"')+
    '<p><label>Format<select name="format" style="display:block;min-height:44px">'+['web','android','desktop','extension','ios','content'].map(f=>'<option>'+f+'</option>').join('')+'</select></label></p>'+
    field('Source commit','sourceCommit','pattern="[a-f0-9]{40}" maxlength="40"')+
    field('Artifact URL','artifactUrl','type="url"')+
    field('Artifact SHA-256','sha256','pattern="[a-f0-9]{64}" maxlength="64"')+
    '<p><label><input name="signingVerified" type="checkbox"> Package signature independently verified</label></p><p>Keep unchecked for unsigned previews. Package publication requires verified signing.</p><button class="btn">Register candidate</button><p role="status"></p></form>'+
    data.releases.map(row=>{const r=row.record,next={candidate:'validated',validated:'approved',approved:'published',published:'withdrawn'}[r.state];return '<article class="c"><h3>'+esc(r.product)+' · '+esc(r.version)+'</h3><p>'+esc(r.state)+' · source '+esc(r.sourceCommit.slice(0,12))+'</p>'+(next?'<button class="btn ghost" data-release="'+esc(r.id)+'" data-next="'+next+'" data-revision="'+row.revision+'">'+esc(next)+'</button>':'')+'</article>'}).join('')+
    '<h3>Recent activity</h3>'+data.audit.map(a=>'<p>'+esc(a.action)+' · '+esc(a.entity)+' · '+esc(a.created_at)+'</p>').join('')
   root.querySelector('#release-candidate').onsubmit=async event=>{
    event.preventDefault();const form=event.currentTarget,message=form.querySelector('[role=status]')
    try{const candidate=Object.fromEntries(new FormData(form));candidate.signingVerified=form.elements.signingVerified.checked;await request('/admin/app-updates/releases','POST',candidate);await mountAppsUpdates(root,{account,tab,superAdmin})}catch(e){message.textContent=e.message}
   }
   root.querySelectorAll('[data-release]').forEach(button=>button.onclick=async()=>{
    button.disabled=true
    try{await request('/admin/app-updates/releases/'+encodeURIComponent(button.dataset.release)+'/transition','POST',{state:button.dataset.next,revision:Number(button.dataset.revision)});await mountAppsUpdates(root,{account,tab,superAdmin})}catch(e){button.disabled=false;button.textContent=e.message}
   })
   return
  }
  const reported=own?.observations||[]
  root.innerHTML='<div class="sechead"><h2>Updates</h2><button class="btn ghost" id="check-app-updates">Check again</button></div><p>Web builds, installed packages and content releases are tracked separately. A download does not confirm installation.</p>'+
   '<section class="c"><h3>This Hub session</h3><p id="hub-update-status"></p><button class="btn" id="update-this-hub">Save and update</button></section>'+
   catalog.products.map(p=>{const records=reported.filter(r=>r.product===p.id),r=records.sort((a,b)=>String(b.reported_at).localeCompare(String(a.reported_at)))[0];const build=p.release?.buildId;return '<article class="c"><h3>'+esc(p.name)+'</h3><p>Available web build: '+esc(build?build.slice(0,12):'Not reported')+'</p><p>Last reported on your installations: '+esc(r?r.web_build+' · '+r.reported_at:'Unknown — open the app to report its version')+'</p><a class="btn ghost" href="'+esc(p.launchUrl)+'" target="_blank" rel="noopener">Open app</a></article>'}).join('')+
   '<h2>Package channels</h2>'+catalog.artifacts.map(a=>'<article class="c"><h3>'+esc(a.name)+'</h3><p>Download version '+esc(a.version)+' · installed version unknown</p><p>Manual preview channel. Automatic package updating is unavailable.</p><a class="btn ghost" href="'+esc(a.url)+'" target="_blank" rel="noopener">Download preview</a></article>').join('')+
   (ownError?'<p>Account reports: '+esc(ownError)+'</p>':'')
  const updateStatus=s=>{
   const el=root.querySelector('#hub-update-status'),button=root.querySelector('#update-this-hub')
   if(!el)return
   el.textContent=s.status==='current'?'This session matches the available web build.':s.status==='available'?'An update is available.':client.message(s.reason)||s.status
   button.hidden=s.status!=='available'
  }
  if(client){const unsub=client.subscribe(updateStatus);const cleanup=new MutationObserver(()=>{if(!root.isConnected){unsub();cleanup.disconnect()}});cleanup.observe(document.body,{childList:true,subtree:true})}
  root.querySelector('#update-this-hub').onclick=()=>void client?.apply()
  root.querySelector('#check-app-updates').onclick=()=>void client?.check()
 }catch(error){if(root.isConnected)root.innerHTML='<p role="alert">'+esc(error.message)+'</p><button class="btn ghost" id="retry-updates">Retry</button>';root.querySelector('#retry-updates')?.addEventListener('click',()=>void mountAppsUpdates(root,{account,tab,superAdmin}))}
}

