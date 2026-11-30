/* Shared LiANN web update client. Never clears user storage or switches automatically. */
(function(root){
 'use strict';
 const VERSION='1.0.0',HEX=/^[a-f0-9]{40}$/;
 function create(options={}){
  const win=options.window||root,doc=win.document,fetcher=options.fetch||win.fetch.bind(win);
  let adapter=options.adapter||win.LiannUpdateAdapter||null,dirty=false,pending=0,checking=false,target=null,lastChecked=null,status='idle',reason='',disposed=false,ownSwitch=false;
  const busy=new Set(),listeners=new Set(),peers=new Map(),id=win.crypto?.randomUUID?.()||String(Math.random());
  let channel=null,notice=null,timer=null,heartbeat=null;
  const sameApp=options.product||'unknown',now=()=>Date.now();
  const nativeFetch=win.fetch;
  const trackedFetch=function(resource,init){const method=String(init?.method||resource?.method||'GET').toUpperCase();if(['GET','HEAD','OPTIONS'].includes(method))return nativeFetch.call(win,resource,init);pending++;publish();return nativeFetch.call(win,resource,init).finally(()=>{pending--;publish();emit();});};
  if(options.trackNetwork!==false&&nativeFetch)win.fetch=trackedFetch;
  let reported='';
  async function report(result){
   if(!result.reportingAllowed||!HEX.test(options.buildId||''))return;
   const signature=options.buildId+':'+dirty+':'+pending;if(reported===signature)return;
   try{
    const key='liann-update-installation:'+sameApp;let installationId=win.localStorage.getItem(key);
    if(!/^[a-f0-9-]{36}$/i.test(installationId||'')){installationId=win.crypto.randomUUID();win.localStorage.setItem(key,installationId);}
    const response=await fetcher((options.apiBase||'')+'/api/app-updates/observations',{method:'POST',credentials:options.credentials||'same-origin',cache:'no-store',headers:await headers(),body:JSON.stringify({eventId:win.crypto.randomUUID(),installationId,product:sameApp,webBuild:options.buildId,pendingWork:dirty||pending>0||busy.size>0})});
    if(response.ok)reported=signature;
   }catch{} // Version telemetry must never block the working app.
  }
  function emit(){for(const fn of listeners)try{fn(snapshot());}catch{}render();}
  function snapshot(){return {product:sameApp,runningBuild:options.buildId||null,targetBuild:target?.buildId||null,status,reason,lastChecked,dirty,pendingWrites:pending,busy:[...busy],clientVersion:VERSION};}
  function activity(){
   if(busy.size)return [...busy][0];
   if(doc?.body?.classList.contains('exporting'))return 'export';
   if(doc?.querySelector('audio:not([data-update-ignore]),video:not([data-update-ignore])')){
    for(const media of doc.querySelectorAll('audio,video'))if(!media.paused&&!media.ended)return 'performance';
   }
   return null;
  }
  async function getState(){
   const active=activity();if(active)return {safeToSwitch:false,reason:active};
   if(pending)return {safeToSwitch:false,reason:'saving'};
   if(!adapter)return {safeToSwitch:options.readOnly===true&&!dirty,reason:dirty?'unsaved_work':'save_adapter_required'};
   const state=await adapter.getState();
   if(!state?.safeToSwitch)return {safeToSwitch:false,reason:state?.reason||'app_busy'};
   if(dirty&&!adapter.handlesForms)return {safeToSwitch:false,reason:'unsaved_work'};
   return state;
  }
  function peerSafe(){
   const recent=[...peers.values()].filter(p=>now()-p.at<15000);
   // Even a clean sibling must explicitly participate before a shared worker activation.
   return !recent.some(p=>p.dirty||p.pending||p.busy||!p.ready);
  }
  function publish(ready=false){try{channel?.postMessage({type:'state',id,at:now(),dirty,pending,busy:busy.size>0,ready});}catch{}}
  if(win.BroadcastChannel){try{
   channel=new win.BroadcastChannel('liann-updates:'+sameApp);
   channel.onmessage=event=>{const v=event.data;if(v?.id===id)return;if(v?.type==='state'&&typeof v.id==='string')peers.set(v.id,{...v,at:now()});if(v?.type==='probe')void getState().then(s=>publish(s.safeToSwitch===true)).catch(()=>publish(false));};
   heartbeat=win.setInterval(()=>{void getState().then(s=>publish(s.safeToSwitch===true)).catch(()=>publish(false));},5000);
   channel.postMessage({type:'probe',id});publish();
  }catch{}}
  function edit(event){
   const t=event.target;
   if(!t||t.closest?.('[data-liann-update-ui]')||t.matches?.('input[type=search],[data-update-ignore]'))return;
   dirty=true;publish();emit();
  }
  doc?.addEventListener('input',edit,true);doc?.addEventListener('change',edit,true);
  function beforeUnload(event){if(!ownSwitch&&(dirty||pending||busy.size)){event.preventDefault();event.returnValue='';}}
  win.addEventListener?.('beforeunload',beforeUnload);
  async function headers(){return {'Content-Type':'application/json',...(await options.getHeaders?.()||{})};}
  async function check(){
   if(checking||disposed)return snapshot();
   checking=true;status='checking';reason='';emit();
   try{
    const response=await fetcher((options.apiBase||'')+'/api/app-updates/resolve',{method:'POST',credentials:options.credentials||'same-origin',cache:'no-store',headers:await headers(),body:JSON.stringify({product:sameApp,currentBuild:options.buildId,localSchema:1,...(options.institutionId?{institutionId:options.institutionId}:{})})});
    if(!response.ok)throw Error(response.status===401?'sign_in_to_check_school_policy':'check_failed');
    const result=await response.json();
    if(result.status==='deferred'||result.status==='unsupported'){status=result.status;reason=result.reason;target=null;}
    else{
     target=result.target;
     if(options.manifestUrl){
      const manifestResponse=await fetcher(options.manifestUrl,{cache:'no-store',credentials:'same-origin'});
      if(!manifestResponse.ok)throw Error('build_not_reported');
      const manifest=await manifestResponse.json();
      target={...target,buildId:manifest.buildId||manifest.commit};
     }
     if(!HEX.test(target?.buildId||'')||!HEX.test(options.buildId||'')){status='unavailable';reason='build_not_reported';}
     else{status=target.buildId===options.buildId?'current':'available';reason='';}
    }
    lastChecked=new Date().toISOString();
    void report(result);
   }catch(error){status='error';reason=error.message||'check_failed';target=null;}
   finally{checking=false;emit();}
   return snapshot();
  }
  function timeout(promise){return Promise.race([promise,new Promise((_,reject)=>win.setTimeout(()=>reject(Error('save_timeout')),15000))]);}
  async function apply(){
   if(!target||status!=='available')return false;
   status='saving';emit();
   try{
    let state=await timeout(getState());
    if(!state.safeToSwitch)throw Error(state.reason||'app_busy');
    if(!peerSafe())throw Error('another_tab_busy');
    const saved=adapter?await timeout(adapter.checkpoint()):{durable:options.readOnly===true,targetCanReadPendingData:true};
    if(!saved?.durable||saved.targetCanReadPendingData===false)throw Error('save_failed');
    state=await timeout(getState());if(!state.safeToSwitch||!peerSafe())throw Error(state.reason||'another_tab_busy');
    // Re-resolve after saving: a paused/withdrawn/newer offer must not be applied.
    const expected=target.buildId;await check();
    if(status!=='available'||target?.buildId!==expected)throw Error('release_changed_check_again');
    if(options.activate)await options.activate();
    ownSwitch=true;status='switching';emit();
    (options.reload||(()=>win.location.reload()))();return true;
   }catch(error){status=target?'available':'error';reason=error.message||'save_failed';emit();return false;}
  }
  function text(code){return ({
   unsaved_work:'Save your changes in the app before updating.',
   save_adapter_required:'Finish your work and reopen this app to update. Automatic switching is unavailable.',
   saving:'Waiting for saving to finish.',gps_capture:'Stop location recording before updating.',
   lesson:'Finish this lesson before updating.',performance:'Finish the performance before updating.',
   recording:'Stop recording before updating.',export:'Finish the export before updating.',
   app_busy:'The app is busy. Finish the current activity before updating.',
   another_tab_busy:'Finish saving in the other app tabs before updating.',
   save_failed:'Your work could not be saved. The update was deferred.',
   save_timeout:'Saving took too long. Your app has stayed open.',
   worker_activation_timeout:'The update could not activate safely. Your app has stayed open.',
   rollout_paused:'Updates are paused by your institution.',
   release_changed_check_again:'The available release changed. Check again.',
   build_not_reported:'This build has not reported its version.',
   check_failed:'Could not check for updates. Try again.',
   sign_in_to_check_school_policy:'Sign in again to check your institution’s update policy.'
  })[code]||code||'';}
  function render(){
   if(!doc?.createElement||!['available','saving','switching'].includes(status)){notice?.remove();notice=null;return;}
   if(!notice){
    notice=doc.createElement('aside');notice.setAttribute('data-liann-update-ui','');notice.setAttribute('aria-label','App update');
    notice.style.cssText='position:fixed;bottom:18px;right:18px;z-index:2147483000;max-width:min(420px,calc(100vw - 36px));padding:14px;border-radius:12px;background:#fffaf2;color:#242622;border:1px solid #b07c2d;box-shadow:0 4px 20px #0003;font:14px system-ui';
    const label=doc.createElement('p');label.dataset.updateLabel='';label.setAttribute('role','status');notice.append(label);
    const button=doc.createElement('button');button.textContent='Save and update';button.style.cssText='padding:10px 14px;min-height:44px';button.onclick=()=>void apply();notice.append(button);
    const later=doc.createElement('button');later.textContent='Later';later.style.cssText='padding:10px;min-height:44px';later.onclick=()=>{notice.remove();notice=null;};notice.append(later);
    doc.body?.append(notice);
   }
   notice.querySelector('[data-update-label]').textContent=reason?text(reason):status==='saving'?'Saving before updating…':'An app update is available.';
   notice.querySelector('button').disabled=status!=='available';
  }
  function start(){void check();timer=win.setInterval(()=>void check(),900000+Math.floor(Math.random()*60000));return api;}
  const foreground=()=>{if(!doc?.hidden&&(!lastChecked||now()-Date.parse(lastChecked)>60000))void check();};
  doc?.addEventListener('visibilitychange',foreground);win.addEventListener?.('online',foreground);
  const api={start,check,apply,snapshot,getState,registerAdapter(a){adapter=a;emit();},markClean(){dirty=false;publish();emit();},
   setBusy(key,on=true){if(on)busy.add(key);else busy.delete(key);publish();emit();},
   async track(promise){pending++;publish();try{return await promise;}finally{pending--;publish();emit();}},
   subscribe(fn){listeners.add(fn);fn(snapshot());return()=>listeners.delete(fn);},message:text,
   dispose(){disposed=true;if(win.fetch===trackedFetch)win.fetch=nativeFetch;win.clearInterval(timer);win.clearInterval(heartbeat);channel?.close();notice?.remove();doc?.removeEventListener('input',edit,true);doc?.removeEventListener('change',edit,true);win.removeEventListener?.('beforeunload',beforeUnload);doc?.removeEventListener('visibilitychange',foreground);win.removeEventListener?.('online',foreground);}};
  return api;
 }
 const shared={version:VERSION,create};root.LiannUpdates=shared;
 const script=root.document?.currentScript;
 // The containing PolyFlow app owns checkpointing its editor/player frames.
 // Nested clients must not independently request a worker activation or veto their parent.
 if(script?.dataset.product&&!(script.dataset.product==='polyflow'&&root.self!==root.top)){
  const client=create({product:script.dataset.product,buildId:script.dataset.build,apiBase:script.dataset.api||'',readOnly:false,activate:async()=>{
   if(script.dataset.product!=='polyflow')return;
   const registration=await root.navigator.serviceWorker?.getRegistration();
   if(!registration?.waiting)return;
   await new Promise((resolve,reject)=>{
    const workers=root.navigator.serviceWorker;
    const cleanup=()=>{root.clearTimeout(timer);workers.removeEventListener('controllerchange',changed);workers.removeEventListener('message',message);};
    const changed=()=>{cleanup();resolve();};
    const message=event=>{if(event.data?.type==='LIANN_UPDATE_DEFERRED'){cleanup();reject(Error('another_tab_busy'));}};
    const timer=root.setTimeout(()=>{cleanup();reject(Error('worker_activation_timeout'));},10000);
    workers.addEventListener('controllerchange',changed);
    workers.addEventListener('message',message);
    registration.waiting.postMessage({type:'LIANN_ACTIVATE_SAVED_RELEASE'});
   });
  }});
  shared.current=client;root.dispatchEvent(new Event('liann-updates-ready'));client.start();
 }
 if(typeof module!=='undefined'&&module.exports)module.exports=shared;
})(typeof window!=='undefined'?window:globalThis);

