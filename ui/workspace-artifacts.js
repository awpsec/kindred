import {openDocumentPreview,renderMarkdownDocument} from './document-preview.js';
import {isMarkdownArtifact,visualArtifactKind,createArtifactEditor,sheetSource} from './artifact-editors.js';
import {artifactDocument,inferArtifactLanguage,loadArtifactFrame,ARTIFACT_STATE_MAX_BYTES} from './artifacts.js';
const el=(tag,cls,text)=>{const n=document.createElement(tag);n.className=cls||'';if(text!==undefined)n.textContent=text;return n;};
// getRandomValues also works on a deliberately configured HTTP LAN server.
const artifactKey=()=> 'user-'+Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');
const btn=(label,fn)=>{const b=el('button','secondary',label);b.type='button';b.onclick=fn;return b;};
function workspaceIcon(kind){const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('fill','none');svg.setAttribute('stroke','currentColor');svg.setAttribute('stroke-width','1.6');svg.setAttribute('stroke-linecap','round');svg.setAttribute('stroke-linejoin','round');svg.setAttribute('aria-hidden','true');svg.classList.add('artifact-control-icon');const path=document.createElementNS(svg.namespaceURI,'path');path.setAttribute('d',({plus:'M12 5v14M5 12h14',external:'M14 4h6v6 M20 4 10 14 M10 4H5a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-5',search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0 M15 15l6 6',chevron:'m10 6 6 6-6 6',pane:'M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z M9 4v16',pinned:'M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z M7 8v8',refresh:'M20 7v5h-5 M20 12a8 8 0 1 0-2 5 M20 7v5',download:'M12 3v12 M7 10l5 5 5-5 M4 15v5h16v-5',edit:'m15 5 4 4 M4 20l4-1L20 7a2.8 2.8 0 0 0-4-4L4 15z',done:'m5 12 4 4L19 6'})[kind]);svg.append(path);return svg;}
// Card height effects have no fill: cancelling one lands on the natural height.
// Blur, backgrounding, either reduced-motion control or a dropped finish event
// settles every running effect at once.
const sizingEffects=new Map(),motionQuery=matchMedia('(prefers-reduced-motion: reduce)');
const sizingAllowed=()=>!document.hidden&&document.hasFocus()&&document.documentElement.dataset.motion!=='off'&&!motionQuery.matches;
function settleSizing(){for(const effect of [...sizingEffects.keys()])effect.cancel();}
function trackSizing(effect){
 const done=()=>{clearTimeout(sizingEffects.get(effect));sizingEffects.delete(effect);};
 sizingEffects.set(effect,setTimeout(()=>effect.cancel(),effect.effect.getTiming().duration+120));effect.onfinish=effect.oncancel=done;return effect;
}
addEventListener('blur',settleSizing);document.addEventListener('visibilitychange',settleSizing);motionQuery.addEventListener('change',settleSizing);
new MutationObserver(settleSizing).observe(document.documentElement,{attributes:true,attributeFilter:['data-motion']});
function workspaceIconButton(label,icon,fn){const button=btn('',fn);button.setAttribute('aria-label',label);button.title=label;button.append(workspaceIcon(icon));return button;}
export function artifactUpdateBatches(messages){
 const batches=new Map();let pending=[];
 const flush=()=>{if(pending.length>1)batches.set(pending[0].seq,pending);pending=[];};
 for(const message of messages){if(message.workspace_artifact&&message.artifact_action==='updated')pending.push(message);else flush();}flush();return batches;
}
function artifactUrl(value,baseUrl){
 return new URL(value.path||'/artifacts/'+encodeURIComponent(value.id),baseUrl||location.origin).href;
}
function browserLink(href){
 const link=el('a','artifact-browser-link');link.href=href;link.target='_blank';link.rel='noopener noreferrer';
 link.title='Open in browser';link.setAttribute('aria-label',link.title);link.append(workspaceIcon('external'));return link;
}
// Only desktop chat supplies a review host. A normal web link keeps the
// browser's modifier behavior, and the external button always uses the saved URL.
function chatArtifactLink(card,value,{api,markdown,baseUrl,review,openInLibrary}){
 const link=el('a','workspace-artifact-link');
 link.href=artifactUrl(value,baseUrl);link.target='_blank';link.rel='noopener noreferrer';
 if(!review)return link;
 const id=value.id;
 link.title='Toggle beside chat · '+(window.__KINDRED_DESKTOP?.platform==='macos'?'⌘':'Ctrl')+'-click to open in Artifacts';
 link.addEventListener('click',event=>{
  if(event.defaultPrevented||event.button!==0||event.shiftKey||event.altKey)return;
  event.preventDefault();
  if(event.metaKey||event.ctrlKey){openInLibrary(id);return;}
  const opened=review({key:'artifact:'+id,name:value.title,
   card,toggle:true,browserLink:browserLink(link.href),openInLibrary:()=>openInLibrary(id),
   renderInto:async(mount,rename)=>{
    mount.append(el('p','document-status','Opening artifact…'));
    try{
     const latest=await api('/workspace-artifacts/'+encodeURIComponent(id));
     if(!mount.isConnected)return;
     rename(latest.title);
     const reader=workspaceArtifactCard(latest,{api,markdown,baseUrl,studio:true,reviewKind:artifactKind(value),onChange:next=>rename(next.title)});
     reader.classList.add('artifact-studio-preview');mount.replaceChildren(reader);await reader.openArtifact();
    }catch(error){mount.replaceChildren(el('p','document-status',error.message||'Unable to open this artifact.'));}
   }});
  if(!opened)openInLibrary(id);
 });
 return link;
}
export function artifactUpdateRow(value,options={}){
 const row=el('div','artifact-update-row');row.dataset.workspaceArtifact=value.id;
 const link=chatArtifactLink(row,value,options);link.classList.add('artifact-update-link');
 link.setAttribute('aria-label',options.review?'Toggle '+value.title+' beside chat':'Open '+value.title+(value.language==='file'?', '+artifactIdentity(value).split(' · ')[0]:' in Kindred'));
 link.append(el('span','artifact-update-title',value.title));
 const mark=el('span','artifact-update-mark'),meta=el('div','artifact-update-meta');
 mark.dataset.kind=artifactDisplayKind(value);mark.setAttribute('aria-hidden','true');
 mark.append(el('span','chat-artifact-cover'),artifactSymbol(mark.dataset.kind));
 meta.append(el('span','artifact-update-label',options.label||'Updated artifact'));
 if(value.language==='file')meta.append(el('small','artifact-update-identity',artifactIdentity(value)));
 meta.append(el('div','activity-pager-slot'));
 row.append(mark,link,meta);
 if(options.review)row.append(browserLink(link.href));else link.append(workspaceIcon('external'));
 return row;
}
export function artifactIdentity(value){
 if(value.language!=='file')return 'Kindred · '+(artifactKinds[artifactKind(value)]||'Artifact')+(isMarkdownArtifact(value)?' · Markdown':'');
 const file=value.file||{},type=({docx:'Word document',xlsx:'Excel workbook',pdf:'PDF'})[file.extension]||'Original file',size=file.size;
 return type+(file.extension==='pdf'?'':' · '+String(file.extension||'').toUpperCase())+(Number.isFinite(size)?' · '+(size<1024?size+' B':size<1048576?(size/1024).toFixed(1)+' KB':(size/1048576).toFixed(1)+' MB'):'');
}
function compactArtifactRow(value,options){
 const card=el('section','workspace-artifact artifact-file-row');card.dataset.workspaceArtifact=value.id;
 const link=chatArtifactLink(card,value,options),copy=el('span','artifact-file-copy');
 const name=el('strong','artifact-file-name'),status=el('span','workspace-artifact-status');
 copy.append(name,status);link.append(artifactSymbol(artifactDisplayKind(value)),copy);
 const action=options.review?browserLink(link.href):btn('Preview',()=>link.click());
 card.append(link,action);card.hasArtifactDraft=()=>false;card.advanceArtifactTurns=()=>{};
 card.syncArtifact=next=>{
  if(next.id!==card.dataset.workspaceArtifact)return;
  link.href=artifactUrl(next,options.baseUrl);
  name.textContent=next.title;status.textContent=artifactIdentity(next);
  link.setAttribute('aria-label',options.review?'Toggle '+next.title+' beside chat':'Open '+next.title+', '+status.textContent.split(' · ')[0]);
  if(options.review)action.href=link.href;else action.setAttribute('aria-label','Preview '+next.title);
 };
 card.syncArtifact(value);return card;
}
export function workspaceArtifactCard(initial,{api,markdown,baseUrl,onChange=()=>{},onOriginalUnavailable=()=>{},studio=false,reviewKind,review,openInLibrary}){
 if(!studio&&(review||isMarkdownArtifact(initial)||artifactKind(initial)==='document'||visualArtifactKind(initial)==='sheet'||initial.language==='file'))return compactArtifactRow(initial,{api,markdown,baseUrl,review,openInLibrary});
 let documentPreview=null,pendingDocument=null;
 let value=initial,frame=null,timer=null,frameTimer=null,editing=false,busy=false,disposed=false,generation=0,frameDirty=false;
 const card=el('section','workspace-artifact'),head=el('header','workspace-artifact-header'),title=el('strong','',value.title),actions=el('div','workspace-artifact-actions'),stage=el('div','workspace-artifact-stage'),status=el('p','workspace-artifact-status');
 card.dataset.workspaceArtifact=value.id;
 const link=el('a','workspace-artifact-link');link.href=artifactUrl(value,baseUrl);link.target='_blank';link.rel='noopener noreferrer';
 // Tile, loading and preview heights glide from the card's current height, so a
 // quick reopen reverses from where the collapse had reached.
 let sizing=null;
 const resize=update=>{
  const from=card.getBoundingClientRect().height;sizing?.cancel();sizing=null;update();
  if(!card.isConnected||card.classList.contains('artifact-studio-preview')||!sizingAllowed())return;
  const to=card.getBoundingClientRect().height;
  if(from&&Math.abs(to-from)>=2)sizing=trackSizing(card.animate([{height:from+'px'},{height:to+'px'}],{duration:220,easing:'cubic-bezier(.2,.8,.2,1)'}));
 };
 // Every stage replacement ends a refresh, which keeps its old content inert.
 // Replaced content takes its unsaved frame state with it.
 let finishLoading=null,renderFailed=false,previewScroll={x:0,y:0};
 const loading=el('span','artifact-loading');loading.setAttribute('role','status');loading.setAttribute('aria-label','Loading artifact');for(let i=0;i<3;i++)loading.append(el('i'));
 const beginLoading=()=>{finishLoading?.();finishLoading=null;card.classList.add('artifact-loading-active');card.setAttribute('aria-busy','true');if(!loading.isConnected)card.append(loading);};
 const endLoading=()=>{finishLoading?.();finishLoading=null;card.classList.remove('artifact-loading-active');card.removeAttribute('aria-busy');loading.remove();};
 const show=(...content)=>{endLoading();frameDirty=false;stage.inert=false;stage.replaceChildren(...content);};
 const collapse=()=>{pendingDocument?.dispose();pendingDocument=null;documentPreview?.dispose();documentPreview=null;frameDirty=false;generation++;resize(()=>{show();frame=null;toggle.textContent='Preview';toggle.setAttribute('aria-expanded','false');card.classList.remove('is-expanded');});stop();};
 const lifecycle=artifactLifecycle(card,collapse,()=>editing||busy||frameDirty);
 const edit=btn('Edit',()=>editor()),toggle=btn('Preview',async()=>{if(card.classList.contains('is-expanded')){if(frameDirty&&!confirm('Discard your unsaved artifact edits?'))return;collapse();}else {const request=++generation;lifecycle.open();resize(()=>{card.classList.add('is-expanded');toggle.textContent='Close preview';toggle.setAttribute('aria-expanded','true');show('Loading preview…');});try{const next=await api('/workspace-artifacts/'+value.id);if(disposed||request!==generation)return;value=next;await render();}catch(e){if(request===generation){collapse();report(e);}}}});
 const thumbnail=el('span','workspace-artifact-thumbnail'),caption=el('span','workspace-artifact-caption');caption.append(title,status);link.append(thumbnail,caption);link.setAttribute('aria-label','Open '+value.title+' in Kindred');toggle.setAttribute('aria-expanded','false');actions.append(edit,toggle);head.append(link,actions);card.append(head,stage);card.addEventListener('click',e=>{if(!e.target.closest('a,button,.workspace-artifact-stage'))link.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true,ctrlKey:e.ctrlKey,metaKey:e.metaKey,shiftKey:e.shiftKey,altKey:e.altKey}));});
 const report=e=>{status.textContent=e.message||String(e);status.classList.add('error');};
 const stop=()=>{document.removeEventListener('visibilitychange',refreshVisible);clearInterval(timer);clearTimeout(frameTimer);timer=null;};
 const save=async patch=>{if(busy)throw Error('A save is already in progress');busy=true;try{const next=await api('/workspace-artifacts/'+value.id,'PATCH',{expected_revision:value.revision,...patch});value=next;paint();onChange(next);return next;}finally{busy=false;}};
 const paint=()=>{title.textContent=value.title;edit.hidden=!!value.archived||value.language==='file';toggle.hidden=!!value.archived;status.classList.remove('error');status.textContent=value.archived?'Kindred · Offline':artifactIdentity(value);link.setAttribute('aria-label','Open '+value.title+' in Kindred');thumbnail.replaceChildren(documentThumbnail(value));if(value.archived){card.classList.remove('is-expanded');generation++;stop();frame=null;show(btn('Reopen',async()=>{try{await save({reopen:true});lifecycle.open();await render();}catch(e){report(e);}}));}};
 async function render(){
  if(disposed)return;clearTimeout(frameTimer);
  // A document link must not silently turn into a running app on refresh.
  if(reviewKind){
   const interactive=reviewKind==='app'||reviewKind==='slides';
   if(value.archived||(!interactive&&!isMarkdownArtifact(value)&&value.language!=='file'&&!visualArtifactKind(value))){
    stop();show(el('p','document-status',value.archived?'This artifact is offline. Reopen it in Artifacts.':'Open in Artifacts to interact with this app.'));return;
   }
  }
  paint();if(value.archived)return;const current=++generation;toggle.textContent='Close preview';toggle.setAttribute('aria-expanded','true');
  // A newer revision replaces the visible preview when it is ready, rather than
  // flashing the loading text and collapsing the card in between.
  // The old preview stays inert while the newer one prepares: its messages are
  // no longer read, so it must not accept edits.
  const showing=card.classList.contains('is-expanded')&&stage.querySelector(':scope>.artifact-frame,:scope>.markdown-document,:scope>.artifact-document-mount');frame=null;
  renderFailed=false;beginLoading();stage.querySelectorAll('.artifact-frame-pending').forEach(n=>n.remove());
  if(showing&&!stage.inert){stage.inert=true;}
  resize(()=>{card.classList.add('is-expanded');if(!showing)stage.replaceChildren();});
  if(value.language==='file'||visualArtifactKind(value)){
   pendingDocument?.dispose();pendingDocument=null;const snapshot=value,pending=el('div','artifact-document-mount artifact-document-pending');stage.append(pending);
   try{
    const prefix='/workspace-artifacts/'+encodeURIComponent(snapshot.id),revision=snapshot.revision,file=snapshot.file||{},native=visualArtifactKind(snapshot);
    const extension=snapshot.language==='file'?file.extension:native==='sheet'?'xlsx':'docx';
    const next=await openDocumentPreview({card,mount:pending,onMount:handle=>{pendingDocument=handle;},onUnavailable:()=>{if(snapshot.language==='file')onOriginalUnavailable(snapshot.id,revision);},name:file.name||snapshot.title,extension,getBlob:(signal)=>api(prefix+'/file/'+revision,'GET',undefined,{responseType:'blob',signal,maxBlobBytes:8*1024*1024}),getPagePreview:extension==='docx'?(signal)=>api(prefix+'/preview/'+revision,'GET',undefined,{responseType:'blob',signal,timeoutMs:90000,maxBlobBytes:32*1024*1024}):null});
    if(disposed||current!==generation){next?.dispose();pending.remove();return;}
    if(pendingDocument===next)pendingDocument=null;documentPreview?.dispose();documentPreview=next;resize(()=>{show(pending);pending.classList.remove('artifact-document-pending');});
   }catch(e){pending.remove();if(current===generation)report(e);}
  }
  else if(isMarkdownArtifact(value)||inferArtifactLanguage(value.source,value.language)==='markdown'){
   const viewer=renderMarkdownDocument(value.source,value.title,stage.querySelector('.markdown-document'));
   resize(()=>show(viewer));
  }
  else {
   try{
    // Ask the outgoing preview for its actual position. A throttled scroll
    // event can otherwise arrive after a revision has already replaced it.
    if(showing?.contentWindow){
     const position=await new Promise(resolve=>{
      const {port1,port2}=new MessageChannel();
      const finish=point=>{clearTimeout(timeout);port1.close();resolve(point);};
      const timeout=setTimeout(()=>finish(null),500);
      port1.onmessage=({data})=>finish(data);
      showing.contentWindow.postMessage({kind:'kindred-artifact-position'},'*',[port2]);
     });
     if(current!==generation||disposed)return;
     const bound=n=>Math.max(0,Math.min(10000000,n));
     if(Number.isFinite(position?.x)&&Number.isFinite(position?.y))previewScroll={x:bound(position.x),y:bound(position.y)};
    }
    // Opaque-origin code receives only this artifact's JSON state, never auth.
    const bridge=`(()=>{const restoreScroll=${JSON.stringify(previewScroll)};let resolve;const ready=new Promise(r=>resolve=r),pending=new Map();let n=0,dirtyVersion=0;const markDirty=()=>{dirtyVersion++;parent.postMessage({kind:'kindred-artifact-dirty',dirty:true},'*');};addEventListener('input',markDirty);const reportError=error=>parent.postMessage({kind:'kindred-artifact-error',message:String(error?.message||error||'The page could not run.')},'*');addEventListener('error',e=>reportError(e.error||e.message));addEventListener('unhandledrejection',e=>reportError(e.reason));addEventListener('securitypolicyviolation',e=>reportError('A resource needed by this page was blocked ('+e.effectiveDirective+').'));window.kindredArtifact={ready,markDirty,save:state=>new Promise((yes,no)=>{if(new TextEncoder().encode(JSON.stringify(state)).length>${ARTIFACT_STATE_MAX_BYTES})throw Error('Saved artifact data is too large (limit about 2 MB). Clear old entries and try again.');const id=++n;pending.set(id,{yes,no,version:dirtyVersion});parent.postMessage({kind:'kindred-artifact-save',id,state},'*');})};addEventListener('message',e=>{if(e.source!==parent)return;const d=e.data;if(d?.kind==='kindred-artifact-init')resolve(d.state);if(d?.kind==='kindred-artifact-position')e.ports[0]?.postMessage({x:scrollX,y:scrollY});if(d?.kind==='kindred-artifact-saved'){const p=pending.get(d.id);if(p){pending.delete(d.id);if(!d.error&&p.version===dirtyVersion)parent.postMessage({kind:'kindred-artifact-dirty',dirty:false},'*');d.error?p.no(new Error(d.error)):p.yes(d.state);}}});parent.postMessage({kind:'kindred-artifact-ready'},'*');addEventListener('load',async()=>{await Promise.race([document.fonts?.ready,new Promise(r=>setTimeout(r,2000))]);let sent=false;const painted=()=>{if(sent)return;sent=true;clearTimeout(fallback);scrollTo({left:restoreScroll.x,top:restoreScroll.y,behavior:'instant'});parent.postMessage({kind:'kindred-artifact-painted'},'*');};const fallback=setTimeout(painted,250);requestAnimationFrame(()=>requestAnimationFrame(painted));},{once:true});})();`;
    const doc=await artifactDocument(value.source,value.language,bridge,{studio:card.classList.contains('artifact-studio-preview')});if(current!==generation||disposed)return;
    frame=el('iframe','artifact-frame');frame.title=value.title;frame.setAttribute('sandbox','allow-scripts');frame.referrerPolicy='no-referrer';frame.setAttribute('allow',"camera 'none'; microphone 'none'; geolocation 'none'; clipboard-read 'none'; clipboard-write 'none'");frame.classList.add('artifact-frame-pending');stage.append(frame);loadArtifactFrame(frame,doc);frameTimer=setTimeout(()=>{if(disposed||current!==generation)return;endLoading();frame?.remove();frame=null;const error=el('p','artifact-render-error','The artifact did not finish loading. Refresh to try again.');error.setAttribute('role','alert');stage.prepend(error);},15000);await new Promise(resolve=>{finishLoading=resolve;});
   }catch(e){if(current!==generation||disposed)return;const error=el('p','artifact-render-error','Could not render this artifact: '+(e.message||String(e)));error.setAttribute('role','alert');endLoading();if(showing)stage.prepend(error);else resize(()=>show(error));report(e);}
  }
  if(!disposed&&!timer&&card.classList.contains('is-expanded')){
   timer=setInterval(refreshVisible,5000);
   document.addEventListener('visibilitychange',refreshVisible);
  }
 }
 let polling=false;
 async function refreshVisible(){
  if(polling||disposed||document.hidden||editing||busy||frameDirty||!card.classList.contains('is-expanded'))return;
  polling=true;
  try{
   const request=generation,revision=value.revision,next=await api('/workspace-artifacts/'+value.id);
   if(disposed||editing||busy||frameDirty||request!==generation||revision!==value.revision||!card.classList.contains('is-expanded'))return;
   if(next.revision!==revision||next.archived!==value.archived){
    value=next;if(value.language!=='file')onChange(next);await render();
    if(value.language==='file'&&!disposed&&request+1===generation)onChange(next);
   }
  }catch(e){report(e);}finally{polling=false;}
 }
 const receive=async e=>{
  if(!frame||e.source!==frame.contentWindow||e.origin!=='null'||disposed||value.archived)return;
  const d=e.data;if(d?.kind==='kindred-artifact-error'){renderFailed=true;endLoading();clearTimeout(frameTimer);let error=stage.querySelector('.artifact-render-error');if(!error){error=el('p','artifact-render-error');error.setAttribute('role','alert');stage.prepend(error);}error.textContent='This page encountered an error: '+String(d.message||'Unknown error').slice(0,1000);if(frame.classList.contains('artifact-frame-pending')){frame.remove();frame=null;}return;}if(d?.kind==='kindred-artifact-ready'){frame.contentWindow.postMessage({kind:'kindred-artifact-init',state:value.state},'*');return;}
  if(d?.kind==='kindred-artifact-painted'){if(renderFailed)return;clearTimeout(frameTimer);resize(()=>{for(const child of [...stage.children])if(child!==frame)child.remove();frame.classList.remove('artifact-frame-pending');stage.inert=false;frameDirty=false;endLoading();});return;}
  if(d?.kind==='kindred-artifact-dirty'){frameDirty=!!d.dirty;return;}
  if(d?.kind!=='kindred-artifact-save'||!Number.isSafeInteger(d.id)||d.id<1)return;
  const target=frame.contentWindow;try{if(new TextEncoder().encode(JSON.stringify(d.state)).length>ARTIFACT_STATE_MAX_BYTES)throw Error('Saved artifact data is too large (limit about 2 MB). Clear old entries and try again.');const next=await save({state:d.state});target.postMessage({kind:'kindred-artifact-saved',id:d.id,state:next.state},'*');}catch(e){report(e);target.postMessage({kind:'kindred-artifact-saved',id:d.id,error:e.message||String(e)},'*');}
 };
 queueMicrotask(()=>{if(card.isConnected)window.addEventListener('message',receive);});
 async function editor(){
  if(value.source==null){try{value=await api('/workspace-artifacts/'+value.id);}catch(e){report(e);return;}}
  if(visualArtifactKind(value)){
   editing=true;let unsaved=false,committing=false,control=null;const baseline=value.revision,dialog=el('dialog','workspace-artifact-editor artifact-rich-dialog'),header=el('header'),mount=el('div','artifact-editor-mount'),footer=el('footer','artifact-editor-footer'),error=el('p','artifact-save-status','Opening editor…');header.append(el('h2','',value.title));
   const close=btn('Close',()=>{if(!unsaved||confirm('Discard your unsaved artifact edits?'))dialog.close();});header.append(close);footer.append(error);dialog.append(header,mount,footer);document.body.append(dialog);dialog.showModal();
   dialog.oncancel=e=>{if(committing){e.preventDefault();return;}if(unsaved&&!confirm('Discard your unsaved artifact edits?'))e.preventDefault();};dialog.onclose=()=>{control?.destroy();dialog.remove();editing=false;paint();};
   try{control=await createArtifactEditor(value,{onDirty:()=>{unsaved=true;error.textContent='Unsaved changes';}});if(!dialog.open){control.destroy();return;}mount.append(control.root);error.textContent='';const commit=btn('Save changes',async()=>{committing=true;commit.disabled=true;close.disabled=true;try{if(value.revision!==baseline)throw Error('Artifact changed. Reopen it to merge your edits.');await save(control.snapshot());unsaved=false;dialog.close();if(card.classList.contains('is-expanded'))await render();}catch(e){error.textContent='Not saved — '+e.message;}finally{committing=false;commit.disabled=false;close.disabled=false;}});commit.classList.add('primary');footer.append(commit);}catch(e){error.textContent='Could not open editor: '+e.message;}return;
  }
  editing=true;const dialog=el('dialog','workspace-artifact-editor'),heading=el('h2','','Edit '+value.title),name=el('input'),source=el('textarea'),state=el('textarea'),error=el('p','error'),footer=el('footer');name.value=value.title;name.setAttribute('aria-label','Artifact title');source.value=value.source;source.setAttribute('aria-label','Document source');state.value=JSON.stringify(value.state,null,2);state.setAttribute('aria-label','Shared state JSON');
  const baseline=value.revision;
  const reload=btn('Load latest',async()=>{try{value=await api('/workspace-artifacts/'+value.id);dialog.close();editor();}catch(e){error.textContent=e.message;}});
  const confirm=btn('Save',async()=>{confirm.disabled=true;try{if(value.revision!==baseline)throw Error('Artifact changed. Load latest and merge your edits.');await save({title:name.value,language:inferArtifactLanguage(source.value,value.language),source:source.value,state:JSON.parse(state.value)});dialog.close();if(card.classList.contains('is-expanded'))await render();}catch(e){error.textContent=e.message;}finally{confirm.disabled=false;}});
  confirm.className='primary';const advanced=el('details','workspace-artifact-advanced');advanced.append(el('summary','','Shared data'),state);footer.append(btn('Cancel',()=>dialog.close()),reload,confirm);dialog.append(heading,el('label','','Title'),name,el('label','','Content'),source,advanced,error,footer);dialog.onclose=()=>{dialog.remove();editing=!!document.querySelector('.workspace-artifact-editor');paint();};document.body.append(dialog);dialog.showModal();
 }
 const observer=new MutationObserver(()=>{if(!card.isConnected){pendingDocument?.dispose();pendingDocument=null;documentPreview?.dispose();documentPreview=null;disposed=true;generation++;stop();endLoading();sizing?.cancel();window.removeEventListener('message',receive);observer.disconnect();}});queueMicrotask(()=>{if(card.isConnected)observer.observe(document.body,{childList:true,subtree:true});});
 card.openArtifact=()=>render();
 card.beginRefresh=()=>{stage.inert=true;beginLoading();};
 card.cancelRefresh=()=>{stage.inert=!!stage.querySelector('iframe')&&(!frame||frame.classList.contains('artifact-frame-pending'));endLoading();};
 card.refreshArtifact=async next=>{value=next;await render();};
 card.hasArtifactDraft=()=>frameDirty;
 card.isSavingArtifact=()=>busy;
 card.acceptTitleUpdate=next=>{if(next.source===value.source&&JSON.stringify(next.state)===JSON.stringify(value.state)){value=next;paint();}};
 card.syncArtifact=async next=>{if(editing||busy||frameDirty)return;if(next.revision!==value.revision||next.archived!==value.archived){value=next;if(card.classList.contains('is-expanded'))await render();else paint();}};
 card.advanceArtifactTurns=lifecycle.advance;paint();return card;
}
export function openWorkspaceArtifact(value,options){
 const dialog=el('dialog','workspace-artifact-dialog'),card=workspaceArtifactCard(value,options);
 const canClose=()=>!card.hasArtifactDraft()||confirm('Discard your unsaved artifact edits?');
 const close=btn('Close',()=>{if(canClose())dialog.close();});
 dialog.append(close,card);dialog.addEventListener('cancel',event=>{event.preventDefault();if(canClose())dialog.close();});
 dialog.onclose=()=>dialog.remove();document.body.append(dialog);dialog.showModal();
 if(!value.archived)dialog.querySelector('.workspace-artifact-actions button:last-child')?.click();return dialog;
}

// Collapsed cards identify their type without rendering source or loading a frame.
function documentThumbnail(value){return artifactSymbol(artifactKind(value));}
function artifactLifecycle(card,collapse,paused){
 let latest=0,baseline=null;
 return {open(){baseline=latest;},advance(next){latest=Math.max(latest,...next.map(Number).filter(Number.isFinite));if(baseline!==null&&card.classList.contains('is-expanded')&&!paused()&&next.filter(t=>Number(t)>baseline).length>=3){collapse();baseline=null;}}};
}

const artifactKinds={document:'Document',slides:'Slides',sheet:'Sheet',app:'App'};
function artifactSymbol(kind){
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg'),path=document.createElementNS(svg.namespaceURI,'path');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('fill','none');svg.setAttribute('stroke','currentColor');svg.setAttribute('stroke-width','1.5');svg.setAttribute('stroke-linecap','round');svg.setAttribute('stroke-linejoin','round');svg.setAttribute('aria-hidden','true');svg.classList.add('artifact-kind-icon');path.setAttribute('d',({markdown:'M3 5h18v14H3z M6 15V9l3 3 3-3v6 M17 9v6m-2-2 2 2 2-2',document:'M6 3h12a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z M8 8h8 M8 12h8 M8 16h5',sheet:'M4 4h16v16H4z M4 9h16 M4 14h16 M9 4v16 M14 4v16',slides:'M3 4h18v13H3z M12 17v4 M8 21h8 M7 9h10 M7 12h6',app:'m8 7-5 5 5 5 M16 7l5 5-5 5 M14 4l-4 16',folder:'M3 7V5h7l2 2h9v13H3z',pin:'M8 3h8v6l2 2v3H6v-3l2-2z M12 14v7'})[kind]||'M4 4h16v16H4z');svg.append(path);return svg;
}
function libraryType(item){
 if(item.archived)return 'Offline';
 if(item.language==='file')return {pdf:'PDF',docx:'Word',xlsx:'Excel'}[item.file?.extension]||'File';
 return isMarkdownArtifact(item)?'Markdown':artifactKinds[artifactKind(item)]||'Artifact';
}
// Search keeps only the catalog fields used by the palette. Render the
// same type glyph as the library without mounting a document or preview.
export function artifactSearchItem(item,open){
 const {id,title,folder,file,updated}=item,kind=artifactDisplayKind(item);
 const subtitle=[libraryType(item),folder,updated&&artifactModified(updated)].filter(Boolean).join(' · ');
 return {id:'artifact:'+id,title,subtitle,keywords:[file?.name,file?.extension],group:'Artifacts',renderIcon:()=>artifactSymbol(kind),run:()=>open(id)};
}
function artifactDisplayKind(v){return isMarkdownArtifact(v)?'markdown':artifactKind(v);}
function artifactKind(v){return v.kind||(v.language==='markdown'?'document':'app');}
export function artifactTemplate(kind){
 const style='<style>body{font:15px/1.6 var(--font-sans);margin:0;padding:clamp(16px,4vw,32px)}h1{font-size:32px;line-height:1.2}button,input{font:inherit}button{padding:8px 14px;border:1px solid var(--kindred-line,#8886);border-radius:9px;background:transparent;color:inherit;cursor:pointer}button:hover:enabled{background:var(--kindred-hover,#8882)}button:disabled{opacity:.5;cursor:default}#save{background:var(--kindred-button);color:var(--kindred-button-fg)}header,footer{display:flex;flex-wrap:wrap;gap:12px;align-items:center;justify-content:space-between}small{color:var(--kindred-muted,currentColor)}input,textarea{color:inherit;background:transparent;border:1px solid #8885;border-radius:6px;padding:8px}[contenteditable]:focus{outline:2px solid var(--kindred-accent,#7fbdab);outline-offset:4px}#status{font-size:13px;color:var(--kindred-muted,currentColor)}</style>';
 if(kind==='document')return {kind,title:'Untitled document',language:'markdown',source:'# Untitled document\n\nStart writing here.\n',state:{kindredDocument:{version:1}}};
 if(kind==='markdown')return {kind:'document',title:'Untitled.md',language:'markdown',source:'# Untitled\n',state:{}};
 if(kind==='sheet')return {kind,title:'Untitled sheet',language:'html',state:{rows:[['Item','Owner','Status'],['First task','','To do'],['Second task','','To do']]},source:sheetSource()};
 if(kind==='slides')return {kind,title:'Untitled presentation',language:'html',state:{slides:[{title:'A clear starting point',text:'Your presentation begins here.'},{title:'What comes next',text:'Add the next idea.'}]},source:style+`<style>main{min-height:360px;display:flex;flex-direction:column;justify-content:center;padding:40px 6vw;background:linear-gradient(130deg,var(--kindred-surface,#8881),transparent);border:1px solid var(--kindred-line,#8883);border-radius:18px;margin:24px 0}h1{font-size:clamp(28px,5vw,52px)}#text{white-space:pre-wrap}</style><header><small id="count"></small><button id="add">Add slide</button></header><main><h1 id="title" contenteditable="true"></h1><p id="text" contenteditable="true"></p></main><footer><div><button id="prev">Previous</button> <button id="next">Next</button></div><span id="status"></span><button id="save">Save changes</button></footer><script>
let slides=[],index=0;kindredArtifact.ready.then(s=>{slides=s.slides||[];render();});
function render(){title.textContent=slides[index]?.title||'';text.textContent=slides[index]?.text||'';count.textContent=(index+1)+' / '+slides.length;prev.disabled=index===0;next.disabled=index===slides.length-1;}
title.oninput=()=>slides[index].title=title.textContent;text.oninput=()=>slides[index].text=text.textContent;
prev.onclick=()=>{index--;render();};next.onclick=()=>{index++;render();};add.onclick=()=>{kindredArtifact.markDirty();slides.push({title:'New slide',text:'A new idea.'});index=slides.length-1;render();};
save.onclick=async()=>{save.disabled=true;try{await kindredArtifact.save({slides});document.getElementById('status').textContent='Saved';}catch(e){document.getElementById('status').textContent=e.message;}finally{save.disabled=false;}};
<\/script>`};
 return {kind:'app',title:'Untitled app',language:'jsx',state:{count:0},source:`import React, {useEffect, useState} from 'react';
export default function App(){
 const [count,setCount]=useState(0),[ready,setReady]=useState(false),[status,setStatus]=useState('');
 useEffect(()=>{kindredArtifact.ready.then(state=>{setCount(state.count||0);setReady(true);});},[]);
 async function save(){try{await kindredArtifact.save({count});setStatus('Saved');}catch(error){setStatus(error.message);}}
 return <main style={{padding:'clamp(0px,3vw,32px)',maxWidth:680,margin:'auto'}}><style>{'button{padding:10px 16px;border:1px solid var(--kindred-line,#8886);border-radius:10px;background:transparent;color:inherit}button:not(.save):hover:enabled{background:var(--kindred-hover,#8882)}button:disabled{opacity:.5;cursor:default}button.save{background:var(--kindred-button);color:var(--kindred-button-fg)}button.save:enabled:hover{opacity:.86}h1{font-size:clamp(26px,4vw,40px);line-height:1.2;letter-spacing:-1px}small{color:var(--kindred-muted,currentColor);font-size:11px;letter-spacing:1px}'}</style><small>KINDRED APP</small><h1>A place to build something useful.</h1><p>This React app shares its saved state with you and your bots.</p><button disabled={!ready} onClick={()=>{kindredArtifact.markDirty();setCount(count+1);setStatus('Unsaved changes');}}>Count: {count}</button> <button className="save" disabled={!ready} onClick={save}>Save changes</button><p role="status">{status}</p></main>;
}`};
}

export function artifactModified(updated,now=Date.now()){
 const seconds=Math.max(0,(now-Number(updated)*1000)/1000);
 if(seconds<60)return 'Modified just now';
 if(seconds<3600)return 'Modified '+Math.floor(seconds/60)+'m ago';
 if(seconds<86400)return 'Modified '+Math.floor(seconds/3600)+'h ago';
 if(seconds<604800)return 'Modified '+Math.floor(seconds/86400)+'d ago';
 if(seconds<2419200){const weeks=Math.floor(seconds/604800);return 'Modified '+weeks+' week'+(weeks===1?'':'s')+' ago';}
 return 'Modified '+new Date(Number(updated)*1000).toLocaleDateString('en-US');
}

// One workspace library and full-size editor; chat cards remain compact.
export function artifactStudio({api,markdown,baseUrl,chats=[],initialChatId,onExit,onNavigate,authorBadge,mountNavigation}){
 const root=el('section','artifact-studio'),sidebar=el('aside','artifact-studio-library'),main=el('main','artifact-workbench'),list=el('nav','artifact-studio-library-list'),search=el('input','artifact-studio-library-search'),status=el('p','artifact-studio-library-status'),body=el('div','artifact-workbench-body'),toolbar=el('header','artifact-workbench-header');
 const macDesktop=window.__KINDRED_DESKTOP?.platform==='macos';root.classList.toggle('artifact-studio-macos',macDesktop);
 let folders=[],folderBusy=false,folderVersion=0,dragFolder=null;
 let items=[],value=null,card=null,editor=null,dirty=false,saving=false,serial=0,selected=null,disposed=false,view='preview';
 const narrowLibrary=matchMedia('(max-width:760px)');
 let pinned=false;try{pinned=!narrowLibrary.matches&&localStorage.getItem('kindred-artifact-library-pinned')==='true';}catch{}
 root.classList.toggle('sidebar-pinned',pinned);
 const libraryPin=workspaceIconButton('Pin artifact library','pinned',toggleLibraryPin);libraryPin.className='artifact-library-pin';
 const reveal=workspaceIconButton('Show and pin artifact library','pane',toggleLibraryPin);reveal.className='artifact-library-reveal';function updatePaneControl(){const narrow=narrowLibrary.matches;const open=pinned||root.classList.contains('sidebar-open');reveal.inert=pinned;reveal.setAttribute('aria-hidden',String(pinned));reveal.setAttribute('aria-label',narrow?'Show artifact library':pinned?'Unpin artifact library':'Show and pin artifact library');reveal.title=reveal.getAttribute('aria-label');reveal.setAttribute('aria-expanded',String(open));reveal.replaceChildren(workspaceIcon(pinned?'pinned':'pane'));libraryPin.setAttribute('aria-label',narrow?'Close artifact library':pinned?'Unpin artifact library':'Pin artifact library');libraryPin.title=libraryPin.getAttribute('aria-label');libraryPin.setAttribute('aria-pressed',String(pinned));libraryPin.replaceChildren(workspaceIcon(pinned?'pinned':'pane'));}updatePaneControl();
 function closeLibraryDrawer(){
  if(pinned)return;
  root.classList.remove('sidebar-open');updatePaneControl();
  if(narrowLibrary.matches&&sidebar.contains(document.activeElement))reveal.focus({preventScroll:true});
 }
 function toggleLibraryPin(){if(narrowLibrary.matches){root.classList.toggle('sidebar-open');updatePaneControl();(root.classList.contains('sidebar-open')?libraryPin:reveal).focus({preventScroll:true});return;}pinned=!pinned;root.classList.toggle('sidebar-pinned',pinned);root.classList.toggle('sidebar-open',pinned);try{localStorage.setItem('kindred-artifact-library-pinned',String(pinned));}catch{}updatePaneControl();(pinned?libraryPin:reveal).focus({preventScroll:true});}
 const libraryBackdrop=btn('',closeLibraryDrawer);libraryBackdrop.className='artifact-library-backdrop';libraryBackdrop.setAttribute('aria-label','Dismiss artifact library');
 const collapsedFolders=new Set(),expandedFolders=new Set();let pinnedItems=new Set();try{pinnedItems=new Set(JSON.parse(localStorage.getItem('kindred-pinned-artifacts')||'[]'));}catch{}
 let context=null,refreshAuthor=null,titleInput=null,titleSaved='',titleTimer=null,titleBusy=null,titleStatus=null;
 function closeContext(){context?.remove();context=null;}
 function showContext(event,item){event.preventDefault();event.stopPropagation();closeContext();context=el('div','artifact-context-menu');context.setAttribute('role','menu');
  const action=(label,fn)=>{const option=btn(label,()=>{closeContext();fn();});option.setAttribute('role','menuitem');if(label.endsWith(' library'))option.prepend(workspaceIcon(pinned?'pane':'pinned'));context.append(option);};
  if(item){action(pinnedItems.has(item.id)?'Unpin artifact':'Pin artifact',()=>{pinnedItems.has(item.id)?pinnedItems.delete(item.id):pinnedItems.add(item.id);try{localStorage.setItem('kindred-pinned-artifacts',JSON.stringify([...pinnedItems]));}catch{}paintList();});action('Rename',()=>editMetadata(item,'title'));action('Move to folder',()=>editMetadata(item,'folder'));action('Duplicate',()=>duplicateArtifact(item));action('Details',()=>showDetails(item));context.append(el('hr'));}
  action(narrowLibrary.matches?'Close library':pinned?'Unpin library':'Pin library',toggleLibraryPin);root.append(context);const box=context.getBoundingClientRect();context.style.left=Math.max(8,Math.min(event.clientX,innerWidth-box.width-8))+'px';context.style.top=Math.max(8,Math.min(event.clientY,innerHeight-box.height-8))+'px';context.querySelector('button').focus();context.onkeydown=e=>{const options=[...context.querySelectorAll('button')],index=options.indexOf(document.activeElement);if(e.key==='Escape'){closeContext();(item?list.querySelector('[data-artifact-id="'+CSS.escape(item.id)+'"]'):reveal)?.focus();}else if(['ArrowDown','ArrowUp','Home','End'].includes(e.key)){e.preventDefault();options[e.key==='Home'?0:e.key==='End'?options.length-1:(index+(e.key==='ArrowDown'?1:-1)+options.length)%options.length].focus();}};
 }
 sidebar.addEventListener('contextmenu',e=>showContext(e,null));root.addEventListener('pointerdown',e=>{if(context&&!context.contains(e.target))closeContext();});
 function modal(title){const dialog=el('dialog','artifact-metadata-dialog');dialog.append(el('h2','',title));dialog.setAttribute('aria-label',title);dialog.onclose=()=>dialog.remove();root.append(dialog);return dialog;}
 async function editMetadata(item,field){if(!await flushTitle())return;try{const latest=await api('/workspace-artifacts/'+item.id);if(disposed)return;const dialog=modal(field==='title'?'Rename artifact':'Move to folder'),input=el('input'),error=el('p','error'),footer=el('footer');input.value=latest[field]||'';input.setAttribute('aria-label',field==='title'?'Artifact title':'Folder');input.maxLength=field==='title'?200:120;
 if(field==='folder'){const choices=el('datalist');choices.id='artifact-folder-choices';for(const folder of folderNames())choices.append(new Option(folder));dialog.append(choices);input.setAttribute('list',choices.id);input.placeholder='Folder name, or leave empty for All';}
 const save=btn(field==='title'?'Rename':'Move',async()=>{save.disabled=true;try{const next=await api('/workspace-artifacts/'+item.id,'PATCH',{expected_revision:latest.revision,[field]:input.value.trim()});const index=items.findIndex(v=>v.id===item.id);if(index>=0)items[index]=next;if(value?.id===item.id){if(editor&&editor.baseline===latest.revision)editor.baseline=next.revision;card?.acceptTitleUpdate?.(next);changed(next);if(titleInput){titleInput.value=next.title;titleSaved=next.title;}}paintList();dialog.close();}catch(e){error.textContent=e.message||String(e);}finally{save.disabled=false;}});save.classList.add('primary');footer.append(btn('Cancel',()=>dialog.close()),save);dialog.append(input,error,footer);dialog.showModal();input.focus();input.select();}catch(e){report(e);}}
 function editFolder(name,remove=false){
  if(folderBusy)return;
  const dialog=modal(remove?'Remove folder':'Rename folder'),form=el('form'),input=el('input'),error=el('p','error'),footer=el('footer');
  error.setAttribute('role','alert');input.value=name;input.maxLength=120;input.required=true;input.setAttribute('aria-label','Folder name');
  const cancel=btn('Cancel',()=>dialog.close()),save=btn(remove?'Remove folder':'Rename',()=>{});save.type='submit';save.classList.add('primary');
  footer.append(cancel,save);form.append(remove?el('p','',`Remove the empty folder “${name}”?`):input,error,footer);dialog.append(form);
  form.onsubmit=async e=>{e.preventDefault();if(folderBusy)return;folderBusy=true;folderVersion++;save.disabled=true;cancel.disabled=true;input.disabled=true;
   try{const next=input.value.trim();folders=await api('/workspace-artifact-folders',remove?'DELETE':'PATCH',remove?{name}:{name,new_name:next});
    if(!remove){if(collapsedFolders.delete(name))collapsedFolders.add(next);if(expandedFolders.delete(name))expandedFolders.add(next);}
    if(!remove)items=items.map(v=>v.folder===name?{...v,folder:next}:v);if(disposed)return;paintList();dialog.close();
    // Keep unsaved content intact. A later save will detect the new metadata revision.
    [...list.querySelectorAll('.artifact-folder-heading')].find(n=>n.dataset.folder===next)?.focus();
   }catch(e){error.textContent=e.message||String(e);}finally{folderBusy=false;folderVersion++;save.disabled=false;cancel.disabled=false;input.disabled=false;}
  };
  dialog.oncancel=e=>{if(folderBusy)e.preventDefault();};dialog.showModal();if(!remove){input.focus();input.select();}
 }
 function folderActions(name,anchor){
  closeContext();context=el('div','artifact-context-menu artifact-folder-context-menu');context.setAttribute('role','menu');
  for(const [label,remove]of [['Rename folder',false],['Remove empty folder',true]]){
   const action=btn(label,()=>{closeContext();editFolder(name,remove);});action.setAttribute('role','menuitem');
   action.disabled=remove&&items.some(v=>v.folder===name);context.append(action);
  }
  root.append(context);const rect=anchor.getBoundingClientRect(),box=context.getBoundingClientRect();context.style.left=Math.max(8,Math.min(rect.left,innerWidth-box.width-8))+'px';context.style.top=Math.max(8,Math.min(rect.bottom,innerHeight-box.height-8))+'px';context.querySelector('button').focus();
  context.onkeydown=e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();closeContext();anchor.focus();}else if(['ArrowDown','ArrowUp'].includes(e.key)){e.preventDefault();const buttons=[...context.querySelectorAll('button:not(:disabled)')],index=buttons.indexOf(document.activeElement);buttons[(index+(e.key==='ArrowDown'?1:-1)+buttons.length)%buttons.length].focus();}};
 }
 async function duplicateArtifact(item){
  if(!await flushTitle()||!canLeave())return;
  try{const latest=await api('/workspace-artifacts/'+item.id),next=await api('/workspace-artifacts','POST',{chat_id:latest.chat_id,key:artifactKey(),title:latest.title.slice(0,190)+' (copy)',kind:latest.kind,folder:latest.folder||'',...(latest.language==='file'?{file_id:latest.file.id}:{language:latest.language,source:latest.source,state:latest.state})});
   if(disposed)return;items.unshift(next);paintList();await open(next.id);
  }catch(e){report(e);}
 }
 async function showDetails(item){try{const v=await api('/workspace-artifacts/'+item.id);if(disposed)return;const dialog=modal('Artifact details'),details=el('dl','artifact-details');const date=t=>t?new Date(t*1000).toLocaleString():'Not recorded';for(const [label,text]of [['Title',v.title],['Type',artifactKinds[artifactKind(v)]],['Folder',v.folder||'All'],['Author',v.creator_name||'Not recorded'],['Created',date(v.created)],['Modified',date(v.updated)],['Version',String(v.revision)],['Status',v.archived?'Offline':'Available'],['Format',v.language==='file'?artifactIdentity(v):v.language==='jsx'?'React JSX':v.language==='html'?'HTML, CSS and JavaScript':'Markdown'],['Document ID',v.id]])details.append(el('dt','',label),el('dd','',text));const author=[...details.querySelectorAll('dt')].find(n=>n.textContent==='Author')?.nextElementSibling;let authorKey=null;refreshAuthor=()=>{const badge=authorBadge?.(v,()=>{if(!canLeave())return false;dialog.close();dispose();onExit();return true;},authorKey);if(badge&&author&&badge.key!==authorKey){const focused=author.contains(document.activeElement);authorKey=badge.key;author.replaceChildren(badge.element);if(focused)badge.element.focus();}else if(!badge&&author&&authorKey!==null){authorKey=null;author.textContent=v.creator_name||'Not recorded';}};refreshAuthor();const footer=el('footer');footer.append(btn('Close',()=>dialog.close()));dialog.append(details,footer);dialog.onclose=()=>{refreshAuthor=null;dialog.remove();};dialog.showModal();}catch(e){report(e);}}
 // A stationary pointer may never enter the animating library in WebKit.
 // Also close on the next move outside its resting bounds.
 root.addEventListener('pointermove',e=>{
  if(pinned||narrowLibrary.matches||e.pointerType==='touch')return;
  if(root.classList.contains('sidebar-open')){
   if(!sidebar.contains(e.target)&&e.clientX>sidebar.offsetWidth)closeLibraryDrawer();
   return;
  }
  if(e.clientX>=18||macDesktop&&(e.clientY<57||e.clientY>=reveal.getBoundingClientRect().top-12))return;
  root.classList.add('sidebar-open');updatePaneControl();
 });
 sidebar.addEventListener('pointerleave',e=>{
  if(!narrowLibrary.matches&&e.pointerType!=='touch'&&(!e.relatedTarget||e.clientX>=18))closeLibraryDrawer();
 });
 main.addEventListener('pointerdown',e=>{if(narrowLibrary.matches&&!reveal.contains(e.target))closeLibraryDrawer();});
 root.addEventListener('keydown',e=>{if(e.key==='Escape'&&!e.defaultPrevented&&narrowLibrary.matches&&root.classList.contains('sidebar-open')){e.preventDefault();closeLibraryDrawer();reveal.focus();}});
 const resizeLibrary=()=>{pinned=false;try{pinned=!narrowLibrary.matches&&localStorage.getItem('kindred-artifact-library-pinned')==='true';}catch{}root.classList.toggle('sidebar-pinned',pinned);if(pinned)updatePaneControl();else closeLibraryDrawer();};
 narrowLibrary.addEventListener('change',resizeLibrary);


 const obscured=[];queueMicrotask(()=>{if(disposed||!root.parentElement)return;for(const sibling of root.parentElement.children){if(sibling!==root){obscured.push([sibling,sibling.inert]);sibling.inert=true;}}});
 root.setAttribute('aria-label','Kindred artifacts');search.type='search';search.placeholder='Search';search.setAttribute('aria-label','Search artifacts');
 const searchBar=el('div','artifact-library-searchbar'),onlyPins=btn('',()=>{
  onlyPins.setAttribute('aria-pressed',String(!pinsOnly()));paintList();
 });
 const pinsOnly=()=>onlyPins.getAttribute('aria-pressed')==='true';
 onlyPins.className='artifact-library-pins';onlyPins.title='Show pinned artifacts';onlyPins.setAttribute('aria-label',onlyPins.title);onlyPins.setAttribute('aria-pressed','false');
 onlyPins.append(artifactSymbol('pin'));searchBar.append(workspaceIcon('search'),search,onlyPins);
 list.setAttribute('aria-label','Artifact library');
 const leave=async()=>{if(await flushTitle()&&canLeave()){dispose();onExit();}};
 const brand=btn('kindred.',leave);brand.className='artifact-studio-library-brand';brand.setAttribute('aria-label','Kindred — back to chats');brand.title='Back to chats';
 const create=workspaceIconButton('Add artifact','plus',()=>{const showing=menu.hidden;menu.hidden=!showing;create.setAttribute('aria-expanded',String(showing));if(showing)menu.querySelector('button').focus();});create.className='artifact-add';create.setAttribute('aria-haspopup','menu');create.setAttribute('aria-expanded','false');
 const menu=el('div','artifact-add-menu');menu.hidden=true;menu.setAttribute('role','menu');const closeMenu=()=>{menu.hidden=true;create.setAttribute('aria-expanded','false');};
 for(const [kind,label]of [['document','New doc'],['markdown','New Markdown'],['sheet','New sheet'],['slides','New slides'],['app','New app']]){const option=btn('',()=>{closeMenu();newArtifact(kind);});option.setAttribute('role','menuitem');option.append(artifactSymbol(kind),el('span','',label));menu.append(option);}
 const folderOption=btn('',()=>{closeMenu();newFolder();});folderOption.setAttribute('role','menuitem');folderOption.append(artifactSymbol('folder'),el('span','','New folder'));menu.append(folderOption);
 menu.onkeydown=e=>{const options=[...menu.querySelectorAll('button')],index=options.indexOf(document.activeElement);if(e.key==='Escape'){e.preventDefault();closeMenu();create.focus();}else if(['ArrowDown','ArrowUp','Home','End'].includes(e.key)){e.preventDefault();options[e.key==='Home'?0:e.key==='End'?options.length-1:(index+(e.key==='ArrowDown'?1:-1)+options.length)%options.length].focus();}};
 root.addEventListener('pointerdown',e=>{if(!menu.contains(e.target)&&!create.contains(e.target))closeMenu();});root.addEventListener('focusin',e=>{if(!menu.contains(e.target)&&e.target!==create)closeMenu();});

 const filters=el('div','artifact-library-filters'),kindFilter=el('select'),sortOrder=el('select');kindFilter.setAttribute('aria-label','Artifact type');sortOrder.setAttribute('aria-label','Sort artifacts');
 for(const [v,label]of [['','All types'],['document','Documents'],['markdown','Markdown'],['sheet','Sheets'],['slides','Slides'],['app','Apps']])kindFilter.append(new Option(label,v));
 for(const [v,label]of [['modified','Recent first'],['name','Name A–Z'],['oldest','Oldest first']])sortOrder.append(new Option(label,v));
 try{const saved=localStorage.getItem('kindred-artifact-sort');if(['modified','name','oldest'].includes(saved))sortOrder.value=saved;}catch{}
 kindFilter.onchange=()=>paintList();sortOrder.onchange=()=>{try{localStorage.setItem('kindred-artifact-sort',sortOrder.value);}catch{}paintList();};filters.append(kindFilter,sortOrder);
 const heading=el('div','artifact-studio-library-heading');heading.append(el('h1','','Artifacts'),create,menu);const brandRow=el('div','artifact-library-brand-row');brandRow.append(brand,libraryPin);sidebar.append(brandRow,heading,searchBar,filters,list,status);main.append(toolbar,body);root.append(sidebar,main,libraryBackdrop);
 const restoreNavigation=mountNavigation?.(sidebar,leave);
 const titleText=input=>value?.language==='file'?input.value.replace(/\u00a0/g,' ').replace(/ *[\r\n\t]+ */g,' ').trim():input.value.trim();
 const titleDirty=()=>titleInput&&titleText(titleInput)!==titleSaved;
 async function saveTitle(){clearTimeout(titleTimer);if(titleBusy)return titleBusy;if(!titleDirty()||!titleInput.value.trim())return;const input=titleInput,id=value.id,title=titleText(input);titleStatus.textContent='Saving…';titleBusy=(async()=>{try{const latest=await api('/workspace-artifacts/'+id);const next=await api('/workspace-artifacts/'+id,'PATCH',{expected_revision:latest.revision,title});if(editor&&editor.baseline===latest.revision)editor.baseline=next.revision;card?.acceptTitleUpdate?.(next);changed(next);titleSaved=title;if(titleText(input)===title&&(value.language!=='file'||document.activeElement!==input))input.value=title;titleStatus.textContent='';input.removeAttribute('aria-invalid');}catch(e){titleStatus.textContent='Not saved — '+(e.message||String(e));input.setAttribute('aria-invalid','true');}finally{titleBusy=null;}})();return titleBusy;}
 async function flushTitle(){clearTimeout(titleTimer);if(titleBusy)await titleBusy;if(titleDirty())await saveTitle();return !titleDirty();}
 function canLeave(){return !titleBusy&&!titleDirty()&&!saving&&!card?.isSavingArtifact?.()&&(!(dirty||card?.hasArtifactDraft?.())||window.confirm('Discard your unsaved artifact edits?'));}
 const report=e=>{status.textContent=e.message||String(e);status.classList.add('error');let notice=main.querySelector('.artifact-workbench-error');if(!notice){notice=el('p','artifact-workbench-error');notice.setAttribute('role','alert');toolbar.after(notice);}notice.textContent=e.message||String(e);};
 function updateAges(){const label=toolbar.querySelector('.artifact-revision');if(label&&value)label.textContent=value.archived?'Offline':artifactModified(value.updated);for(const time of list.querySelectorAll('time')){const seconds=Math.max(0,(Date.now()-Number(time.dataset.updated)*1000)/1000);time.textContent=seconds<60?'now':seconds<3600?Math.floor(seconds/60)+'m':seconds<86400?Math.floor(seconds/3600)+'h':Math.floor(seconds/86400)+'d';}}
 function folderNames(){return [...new Set([...folders,...items.map(v=>v.folder).filter(Boolean)])];}
 async function newFolder(){
  const dialog=modal('New folder'),form=el('form'),input=el('input'),label=el('label','','Name'),error=el('p','error'),footer=el('footer');
  input.id='artifact-new-folder-name';input.setAttribute('aria-label','Folder name');input.maxLength=120;input.required=true;input.autocomplete='off';label.htmlFor=input.id;error.setAttribute('role','alert');
  const save=btn('Create',()=>form.requestSubmit());save.classList.add('primary');footer.append(btn('Cancel',()=>dialog.close()),save);form.append(label,input,error,footer);dialog.append(form);
  form.onsubmit=async e=>{e.preventDefault();if(folderBusy)return;folderBusy=true;folderVersion++;save.disabled=true;input.disabled=true;try{folders=await api('/workspace-artifact-folders','POST',{name:input.value.trim()});if(disposed)return;search.value='';collapsedFolders.delete(input.value.trim());paintList();dialog.close();[...list.querySelectorAll('.artifact-folder-heading')].find(n=>n.dataset.folder===input.value.trim())?.focus();}catch(e){error.textContent=e.message||String(e);}finally{folderBusy=false;folderVersion++;save.disabled=false;input.disabled=false;}};
  dialog.showModal();input.focus();
 }
 async function moveFolder(name,before){
  if(folderBusy||name===before)return;folderBusy=true;folderVersion++;
  try{folders=await api('/workspace-artifact-folders','PATCH',{name,before});if(!disposed){paintList();[...list.querySelectorAll('.artifact-folder-heading')].find(n=>n.dataset.folder===name)?.focus();}}catch(e){if(!disposed)report(e);}finally{folderBusy=false;folderVersion++;}
 }
 function clearFolderDrag(){dragFolder=null;list.querySelectorAll('.dragging,.drop-before,.drop-after').forEach(n=>n.classList.remove('dragging','drop-before','drop-after'));paintList();}
 list.addEventListener('dragover',e=>{if(dragFolder&&!e.target.closest('.artifact-folder')){e.preventDefault();e.dataTransfer.dropEffect='move';}});
 list.addEventListener('drop',e=>{if(dragFolder&&!e.target.closest('.artifact-folder')){e.preventDefault();const name=dragFolder;clearFolderDrag();void moveFolder(name,null);}});
 function paintRecent(){
  const recent=body.querySelector('.artifact-recent');
  if(!recent)return;
  const available=items.filter(item=>!item.archived);
  const ordered=available.sort((a,b)=>Number(pinnedItems.has(b.id))-Number(pinnedItems.has(a.id))||b.updated-a.updated).slice(0,5);
  recent.replaceChildren();recent.hidden=!ordered.length;
  if(!ordered.length)return;
  recent.append(el('h3','','Continue working'));
  for(const item of ordered){
   const row=btn('',()=>open(item.id)),title=el('span','',item.title),type=el('small','',libraryType(item));
   row.title=item.title+' · '+artifactModified(item.updated);row.append(artifactSymbol(artifactDisplayKind(item)),title);
   if(pinnedItems.has(item.id))row.append(artifactSymbol('pin'));
   row.append(type);recent.append(row);
  }
 }
 function paintList(){
  if(dragFolder)return;
  const focused=list.contains(document.activeElement)?document.activeElement:null;
  const focusId=focused?.closest('.artifact-library-row')?.querySelector('[data-artifact-id]')?.dataset.artifactId;
  paintRecent();list.replaceChildren();
  const query=search.value.trim().toLowerCase(),filter=kindFilter.value,filtered=!!(query||filter||pinsOnly());
  const documents=items.map(item=>value?.id===item.id&&value.revision===item.revision?value:item);
  const sorted=documents.filter(item=>{
   if(pinsOnly()&&!pinnedItems.has(item.id))return false;
   if(filter&&(filter==='markdown'?!isMarkdownArtifact(item):artifactKind(item)!==filter))return false;
   return [item.title,item.folder,artifactKinds[artifactKind(item)],libraryType(item),item.file?.name,item.file?.extension].join(' ').toLowerCase().includes(query);
  }).sort((a,b)=>(sortOrder.value==='name'?a.title.localeCompare(b.title):sortOrder.value==='oldest'?a.updated-b.updated:b.updated-a.updated)||a.id.localeCompare(b.id));
  const groups=new Map(filtered?[]:folderNames().map(f=>[f,[]]));
  for(const item of sorted){const folder=item.folder||'';if(!groups.has(folder))groups.set(folder,[]);groups.get(folder).push(item);}
  const order=[...(groups.has('')?['']:[]),...folderNames().filter(f=>groups.has(f))];
  for(const folder of order){
   const entries=groups.get(folder),section=el('section','artifact-folder'),closed=!filtered&&collapsedFolders.has(folder);
   const heading=btn('',()=>{
    if(collapsedFolders.has(folder))collapsedFolders.delete(folder);else{collapsedFolders.add(folder);expandedFolders.delete(folder);}
    paintList();[...list.querySelectorAll('.artifact-folder-heading')].find(n=>n.dataset.folder===folder)?.focus();
   });
   heading.dataset.folder=folder;heading.className='artifact-folder-heading';
   if(filtered){heading.setAttribute('aria-disabled','true');heading.onclick=null;heading.tabIndex=-1;}
   else{heading.setAttribute('aria-expanded',String(!closed));heading.append(workspaceIcon('chevron'));}
   heading.append(el('span','',folder||'Unfiled'),el('small','',String(entries.length)));section.append(heading);list.append(section);
 if(folder&&!filtered){const actions=btn('⋯',e=>{});actions.className='artifact-folder-actions';actions.setAttribute('aria-label','Folder actions for '+folder);actions.setAttribute('aria-haspopup','menu');actions.onclick=e=>{e.stopPropagation();folderActions(folder,actions);};section.append(actions);heading.addEventListener('contextmenu',e=>{e.preventDefault();e.stopPropagation();folderActions(folder,actions);});heading.draggable=true;heading.title='Drag to reorder folders';heading.setAttribute('aria-keyshortcuts','Alt+ArrowUp Alt+ArrowDown');heading.addEventListener('dragstart',e=>{if(folderBusy||query){e.preventDefault();return;}dragFolder=folder;e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',folder);section.classList.add('dragging');});heading.addEventListener('dragend',clearFolderDrag);
 const destination=e=>{const rect=heading.getBoundingClientRect();return e.clientY<rect.top+rect.height/2?folder:folderNames()[folderNames().indexOf(folder)+1]||null;};
 section.addEventListener('dragover',e=>{if(!dragFolder||dragFolder===folder)return;e.preventDefault();e.stopPropagation();e.dataTransfer.dropEffect='move';list.querySelectorAll('.drop-before,.drop-after').forEach(n=>n.classList.remove('drop-before','drop-after'));section.classList.add(destination(e)===folder?'drop-before':'drop-after');});section.addEventListener('dragleave',e=>{if(!section.contains(e.relatedTarget))section.classList.remove('drop-before','drop-after');});section.addEventListener('drop',e=>{if(!dragFolder)return;e.preventDefault();e.stopPropagation();const name=dragFolder,before=destination(e);clearFolderDrag();void moveFolder(name,before);});
 heading.addEventListener('keydown',e=>{if(!e.altKey||!['ArrowUp','ArrowDown'].includes(e.key)||query)return;e.preventDefault();const names=folderNames(),i=names.indexOf(folder);if(e.key==='ArrowUp'&&i>0)void moveFolder(folder,names[i-1]);if(e.key==='ArrowDown'&&i<names.length-1)void moveFolder(folder,names[i+2]||null);});}
 if(closed)continue;
 const shown=filtered||expandedFolders.has(folder)?entries:entries.slice(0,5);for(const item of shown){const row=btn('',e=>{if(e.ctrlKey||e.metaKey){const link=browserLink(artifactUrl(item,baseUrl));link.hidden=true;root.append(link);link.click();link.remove();}else void open(item.id);});row.className='artifact-studio-library-item';row.dataset.artifactId=item.id;row.classList.toggle('selected',item.id===selected);row.setAttribute('aria-current',item.id===selected?'page':'false');row.title=item.title+' · '+artifactIdentity(item)+(pinnedItems.has(item.id)?' · Pinned':'');row.addEventListener('contextmenu',e=>showContext(e,item));row.onkeydown=e=>{if(e.key==='ContextMenu'||(e.shiftKey&&e.key==='F10')){const box=row.getBoundingClientRect();showContext({preventDefault:()=>e.preventDefault(),stopPropagation:()=>e.stopPropagation(),clientX:box.left+20,clientY:box.bottom},item);}};const title=el('span','artifact-studio-library-title',item.title),age=el('time');age.dataset.updated=item.updated;const date=new Date(Number(item.updated)*1000);if(!isNaN(date)){age.dateTime=date.toISOString();age.title='Last edited '+date.toLocaleString();}const identity=el('small','artifact-library-identity'),copy=el('span','artifact-library-copy');
  identity.append(el('span','artifact-library-type',libraryType(item)),age);copy.append(title,identity);
  row.setAttribute('aria-label','Open '+item.title+', '+artifactIdentity(item));row.append(artifactSymbol(artifactDisplayKind(item)),copy);
  if(pinnedItems.has(item.id)){const mark=artifactSymbol('pin');mark.classList.add('artifact-item-pin');row.append(mark);}
  const wrap=el('div','artifact-library-row'),more=btn('⋯',event=>{
   const box=event.currentTarget.getBoundingClientRect();
   showContext({preventDefault:()=>event.preventDefault(),stopPropagation:()=>event.stopPropagation(),clientX:box.left,clientY:box.bottom},item);
  });
  more.className='artifact-item-actions';more.setAttribute('aria-haspopup','menu');more.setAttribute('aria-label','Actions for '+item.title);
  wrap.append(row,more);section.append(wrap);
 }
 if(!filtered&&entries.length>5&&!expandedFolders.has(folder)){const more=btn('Show '+(entries.length-5)+' more',()=>{expandedFolders.add(folder);paintList();});more.className='artifact-folder-more';section.append(more);}}
 updateAges();
 if(focusId){
  const match=list.querySelector('[data-artifact-id="'+CSS.escape(focusId)+'"]');
  (focused.classList.contains('artifact-item-actions')?match?.nextElementSibling:match)?.focus({preventScroll:true});
 }
 if(!list.childElementCount)list.append(el('p','artifact-studio-library-empty',query||filter?'No matching artifacts.':pinsOnly()?'Use the ••• menu on an artifact to pin it here.':'Your saved artifacts will appear here.'));
 }

 async function refreshList(){refreshAuthor?.();const version=folderVersion;try{const [documents,catalog]=await Promise.allSettled([api('/workspace-artifacts'),api('/workspace-artifact-folders')]);if(disposed||folderBusy||version!==folderVersion)return;if(documents.status==='rejected')throw documents.reason;const next=documents.value,names=catalog.status==='fulfilled'&&Array.isArray(catalog.value)?catalog.value:folders;if(JSON.stringify(next)!==JSON.stringify(items)||JSON.stringify(names)!==JSON.stringify(folders)){items=next;folders=names;paintList();}else updateAges();if(catalog.status==='rejected')throw catalog.reason;status.textContent='Private workspace';status.classList.remove('error');}catch(e){if(!disposed)report(e);}}

 function changed(next){if(titleInput&&!titleBusy&&!titleDirty()&&(value?.language!=='file'||document.activeElement!==titleInput)){titleInput.value=next.title;titleSaved=next.title;}value=next;const index=items.findIndex(v=>v.id===next.id);if(index>=0)items[index]=next;else items.unshift(next);paintList();const revision=toolbar.querySelector('.artifact-revision');if(revision)revision.textContent=next.archived?'Offline':artifactModified(next.updated);const identity=toolbar.querySelector('.artifact-original-identity');if(identity&&next.language==='file')identity.textContent=artifactIdentity(next)+' · Version '+next.revision;}
 // Keep the live editor mounted. Keystrokes made while a request is in flight
 // belong to the next revision, even if the first save succeeds.
 function saveButton(session,error,snapshot){
  const save=btn('Save changes',async()=>{
   if(!await flushTitle()||saving||editor!==session)return;
   const version=session.version;
   saving=true;titleInput.disabled=true;save.disabled=true;error.textContent='Saving…';
   try{
    const patch=snapshot();
    const next=await api('/workspace-artifacts/'+encodeURIComponent(value.id),'PATCH',{expected_revision:session.baseline,...patch});
    if(disposed||editor!==session)return;
    session.baseline=next.revision;changed(next);
    dirty=version!==session.version;error.textContent=dirty?'Unsaved changes':'';
   }catch(e){error.textContent='Not saved — '+(e.message||String(e));}
   finally{saving=false;if(titleInput)titleInput.disabled=!!value?.archived;save.disabled=false;}
  });
  save.classList.add('primary');return save;
 }
 function paint(){
  editor?.destroy?.();card=null;editor=null;main.querySelector('.artifact-workbench-error')?.remove();toolbar.replaceChildren(reveal);body.replaceChildren();
  if(!value){titleInput=null;titleSaved='';const empty=el('section','artifact-studio-empty');empty.append(el('h2','','Artifacts'));const options=el('div','artifact-starter-grid');for(const [kind,label]of Object.entries(artifactKinds)){const option=btn('',()=>newArtifact(kind));option.append(artifactSymbol(kind),el('span','',label));options.append(option);}empty.append(options,el('section','artifact-recent'));body.append(empty);paintRecent();return;}
  const heading=el('div','artifact-workbench-title'),titleHeading=el('h1');titleInput=el(value.language==='file'?'textarea':'input','artifact-title-input');titleInput.value=value.title;titleSaved=value.title;titleInput.setAttribute('aria-label','Document title');if(value.language==='file')titleInput.setAttribute('aria-multiline','false');titleInput.title='Click to rename';titleInput.disabled=!!value.archived;titleInput.maxLength=200;titleStatus=el('span','artifact-title-status');titleStatus.setAttribute('role','status');titleInput.oninput=()=>{clearTimeout(titleTimer);titleInput.removeAttribute('aria-invalid');titleStatus.textContent=titleInput.value.trim()?'':'Enter a title';titleTimer=setTimeout(async()=>{await saveTitle();if(titleDirty()&&titleInput.value.trim()&&!titleInput.hasAttribute('aria-invalid'))void saveTitle();},450);};titleInput.onblur=()=>{if(value.language==='file')titleInput.value=titleText(titleInput);if(!titleInput.value.trim()){titleInput.value=titleSaved;titleStatus.textContent='';}void flushTitle();};titleInput.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();titleInput.blur();}};titleHeading.append(titleInput);const metadata=el('div','artifact-title-meta');metadata.append(el('span','artifact-revision',value.archived?'Offline':artifactModified(value.updated)),titleStatus);if(value.language==='file')metadata.append(el('span','artifact-original-identity',artifactIdentity(value)+' · Version '+value.revision));heading.append(titleHeading,metadata);const actions=el('div','artifact-workbench-actions');
  const editing=view==='source',editLabel=editing?'Finish editing':visualArtifactKind(value)==='document'||isMarkdownArtifact(value)?'Edit document':visualArtifactKind(value)==='sheet'?'Edit sheet':'Edit source';const source=workspaceIconButton(editLabel,editing?'done':'edit',()=>switchView(editing?'preview':'source'));source.setAttribute('aria-pressed',String(editing));source.disabled=!!value.archived;source.hidden=value.language==='file';
  const link=browserLink(artifactUrl(value,baseUrl));const refresh=workspaceIconButton('Refresh document','refresh',()=>open(value.id,true));const download=workspaceIconButton('Download','download',()=>{
   if(!isMarkdownArtifact(value))return downloadArtifact();
   const dialog=modal('Download document'),options=el('div','artifact-download-options');
   for(const [label,format]of [['Markdown (.md)','md'],['Word document (.docx)','docx']]){
    const option=btn(label,()=>{dialog.close();void downloadArtifact(format);});
    option.prepend(artifactSymbol(format==='md'?'markdown':'document'));options.append(option);
   }
   const footer=el('footer');footer.append(btn('Cancel',()=>dialog.close()));dialog.append(options,footer);dialog.showModal();
  });if(value.language==='file'){download.setAttribute('aria-label','Download original');download.title='Download original '+value.file.name;}else download.title=isMarkdownArtifact(value)?'Download Markdown or Word document':artifactKind(value)==='document'?'Download Word document':artifactKind(value)==='sheet'?'Download Excel workbook':'Download snapshot';
  actions.append(refresh,source,download);if(window.__KINDRED_DESKTOP&&!window.__KINDRED_MOBILE&&!window.__KINDRED_MOBILE_PLATFORM)actions.append(link);const back=btn('‹',leave);back.className='artifact-viewer-back';back.setAttribute('aria-label','Back to chat');back.title='Back to chat';toolbar.append(back,heading,actions);
  if(value.archived){const offline=el('section','artifact-studio-empty');offline.append(el('h2','','This artifact is offline.'),el('p','','Your content is preserved. Reopen it to continue.'),btn('Reopen',async()=>{try{changed(await api('/workspace-artifacts/'+value.id,'PATCH',{expected_revision:value.revision,reopen:true}));paint();}catch(e){report(e);}}));body.append(offline);return;}
  if(view==='preview'){
   card=workspaceArtifactCard(value,{api,markdown,baseUrl,onChange:changed,studio:true,onOriginalUnavailable:(id,revision)=>{if(value?.id===id){download.dataset.unavailableRevision=String(revision);if(value.revision===revision){download.disabled=true;download.title='The original file is no longer available';}}}});card.classList.add('artifact-studio-preview');body.append(card);void card.openArtifact();
  }else if(visualArtifactKind(value)){
   const mount=el('div','artifact-editor-mount'),error=el('p','artifact-save-status'),footer=el('footer','artifact-editor-footer');body.append(mount,footer);
   const id=value.id,session={baseline:value.revision,version:0};editor=session;error.textContent='Opening editor…';footer.append(error);
   void createArtifactEditor(value,{onDirty:()=>{session.version++;dirty=true;error.textContent='Unsaved changes';}}).then(control=>{
    if(editor!==session||!mount.isConnected){control.destroy();return;}session.destroy=control.destroy;mount.append(control.root);error.textContent='';
    const save=saveButton(session,error,()=>control.snapshot());
    footer.append(btn('Load latest',()=>open(id,true)),save);
   }).catch(e=>{if(editor===session)error.textContent='Could not open editor: '+e.message;});
  }else{
   const form=el('div','artifact-source-editor'),sourceText=el('textarea'),stateText=el('textarea'),error=el('p','artifact-save-status'),footer=el('footer');

   const markdownSource=isMarkdownArtifact(value);
   sourceText.value=value.source;sourceText.spellcheck=false;sourceText.setAttribute('autocorrect','off');sourceText.setAttribute('autocapitalize','off');sourceText.setAttribute('writingsuggestions','false');sourceText.setAttribute('aria-label',value.language==='markdown'?'Document':'Artifact source');stateText.value=JSON.stringify(value.state,null,2);stateText.setAttribute('aria-label','Shared state JSON');
   const id=value.id,session={baseline:value.revision,version:0};editor=session;
   const crlf=markdownSource&&value.source.includes('\r\n')&&!/(^|[^\r])\n/.test(value.source);
   const save=saveButton(session,error,()=>({
    language:markdownSource?'markdown':inferArtifactLanguage(sourceText.value,value.language),
    source:crlf?sourceText.value.replace(/\n/g,'\r\n'):sourceText.value,
    state:JSON.parse(stateText.value)
   }));
   const reload=btn('Load latest',async()=>{await open(id,true);});const shared=el('details','artifact-shared-data');shared.append(el('summary','','Shared data'),stateText);footer.append(error,reload,save);if(markdownSource){
    form.classList.add('artifact-markdown-editor');
    const field=el('div','artifact-markdown-field'),numbers=el('pre','artifact-line-numbers');
    numbers.setAttribute('aria-hidden','true');sourceText.wrap='off';
    let count=0;
    const lineNumbers=()=>{
     let next=1,at=-1;
     const text=sourceText.value;
     while(next<=20000&&(at=text.indexOf('\n',at+1))!==-1)next++;
     if(next!==count){count=next;numbers.hidden=count>20000;numbers.textContent=numbers.hidden?'':Array.from({length:count},(_,i)=>i+1).join('\n');}
     numbers.scrollTop=sourceText.scrollTop;
    };
    sourceText.addEventListener('scroll',()=>{numbers.scrollTop=sourceText.scrollTop;},{passive:true});
    sourceText.addEventListener('input',lineNumbers);lineNumbers();
    field.append(numbers,sourceText);form.append(field);
   }else form.append(sourceText);
   if(!markdownSource||Object.keys(value.state||{}).length)form.append(shared);
   form.append(footer);body.append(form);
   form.addEventListener('keydown',event=>{
    if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='s'&&!event.isComposing){event.preventDefault();if(!saving&&dirty)save.click();}
   });
   for(const n of [sourceText,stateText])n.addEventListener('input',()=>{session.version++;dirty=true;error.textContent='Unsaved changes';});
  }
 }
 async function downloadArtifact(format){try{if(!await flushTitle())return;if(saving||dirty||card?.isSavingArtifact?.()||card?.hasArtifactDraft?.())throw Error('Save your changes before downloading.');const snapshot=value;let blob,filename;
  if(format==='md'&&isMarkdownArtifact(snapshot)){
   blob=new Blob([snapshot.source],{type:'text/markdown;charset=utf-8'});
   filename=snapshot.title.replace(/[\\/:*?"<>|\x00-\x1F]/g,'_').replace(/\.(md|markdown)$/i,'')+'.md';
  }else if(snapshot.language==='file'){if(!Number.isSafeInteger(snapshot.file.size)||snapshot.file.size<0)throw Error('Original file size is unavailable');blob=await api('/workspace-artifacts/'+encodeURIComponent(snapshot.id)+'/file/'+snapshot.revision,'GET',undefined,{responseType:'blob',maxBlobBytes:snapshot.file.size});filename=snapshot.file.name;}else{const exported=await api('/workspace-artifacts/'+snapshot.id+'/export');const bytes=Uint8Array.from(atob(exported.data_base64),c=>c.charCodeAt(0));blob=new Blob([bytes],{type:exported.content_type});filename=exported.filename;}const url=URL.createObjectURL(blob),a=el('a');a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}catch(e){report(e);}}
 async function switchView(next){if(next===view||(next==='source'&&value?.language==='file')||!await flushTitle()||!canLeave())return;dirty=false;view=next;paint();}
 async function open(id,force=false){if(!force&&narrowLibrary.matches)closeLibraryDrawer();if(!force&&id===selected){await switchView('preview');return view==='preview';}if(!await flushTitle()||!canLeave()){onNavigate?.(selected);return false;}const nextView=force?view:'preview';if(titleInput)titleInput.disabled=true;dirty=false;const request=++serial;selected=id;onNavigate?.(id);paintList();const refreshingCard=force&&view==='preview'&&card;const refreshButton=toolbar.querySelector('[aria-label="Refresh document"]');if(refreshingCard){main.querySelector('.artifact-workbench-error')?.remove();refreshButton.disabled=true;refreshingCard.beginRefresh();}else body.textContent='Loading…';try{const next=id?await api('/workspace-artifacts/'+encodeURIComponent(id)):null;if(disposed||request!==serial)return false;if(!refreshingCard)value=next;view=next?.language==='file'?'preview':nextView;if(refreshingCard&&!next.archived){await refreshingCard.refreshArtifact(next);if(disposed||request!==serial)return false;changed(next);const originalDownload=toolbar.querySelector('[aria-label="Download original"]');if(originalDownload){originalDownload.disabled=originalDownload.dataset.unavailableRevision===String(next.revision);originalDownload.title=originalDownload.disabled?'The original file is no longer available':'Download original '+next.file.name;}const identity=toolbar.querySelector('.artifact-original-identity');if(identity)identity.textContent=artifactIdentity(next)+' · Version '+next.revision;titleInput.disabled=false;}else{value=next;paint();paintList();}onNavigate?.(id);return true;}catch(e){if(request===serial){if(refreshingCard)refreshingCard.cancelRefresh();else body.textContent=e.message||String(e);if(titleInput)titleInput.disabled=false;report(e);}return false;}finally{if(refreshButton?.isConnected)refreshButton.disabled=false;}}
 async function newArtifact(preselected='document'){
  if(!await flushTitle()||!canLeave())return;if(dirty||card?.hasArtifactDraft?.()){dirty=false;paint();}const dialog=el('dialog','artifact-new-dialog'),heading=el('h2','','New artifact'),type=el('select'),name=el('input'),chat=el('select'),error=el('p','error'),footer=el('footer');
  for(const [kind,label]of Object.entries({...artifactKinds,markdown:'Markdown'}))type.append(new Option(label,kind));type.value=preselected;type.setAttribute('aria-label','Artifact kind');name.value=artifactTemplate(preselected).title;name.setAttribute('aria-label','Artifact title');for(const c of chats.filter(c=>!c.archived&&!c.shared&&c.members?.length))chat.append(new Option(c.name||'Conversation',c.id));if([...chat.options].some(o=>o.value===initialChatId))chat.value=initialChatId;chat.setAttribute('aria-label','Conversation');type.onchange=()=>{name.value=artifactTemplate(type.value).title;};
  const key=artifactKey();const save=btn('Create',async()=>{save.disabled=true;try{if(!chat.value)throw Error('Create a bot conversation first.');const next=await api('/workspace-artifacts','POST',{...artifactTemplate(type.value),key,title:name.value,chat_id:chat.value,...(type.value==='document'?{source:'# '+name.value+'\n\nStart writing here.\n'}:{})});items.unshift(next);dialog.close();await open(next.id);if(visualArtifactKind(next)||isMarkdownArtifact(next))await switchView('source');paintList();}catch(e){error.textContent=e.message||String(e);}finally{save.disabled=false;}});save.classList.add('primary');footer.append(btn('Cancel',()=>dialog.close()),save);dialog.append(heading,el('label','','Type'),type,el('label','','Title'),name,el('label','','Conversation'),chat,error,footer);dialog.onclose=()=>dialog.remove();root.append(dialog);dialog.showModal();name.focus();name.select();
 }
 search.oninput=()=>{paintList();list.scrollTop=0;};
 search.onkeydown=e=>{if(e.isComposing||e.keyCode===229)return;if(e.key==='ArrowDown'||e.key==='Enter'){
  const first=list.querySelector('[data-artifact-id]');if(!first)return;
  e.preventDefault();if(e.key==='Enter')first.click();else first.focus();
 }};
 const beforeUnload=e=>{if(titleDirty()||titleBusy||dirty||saving||card?.isSavingArtifact?.()||card?.hasArtifactDraft?.()){e.preventDefault();e.returnValue='';}};window.addEventListener('beforeunload',beforeUnload);
 const timer=setInterval(async()=>{if(disposed||document.hidden||saving)return;await refreshList();if(value&&!editor&&!card){try{const request=serial,next=await api('/workspace-artifacts/'+value.id);if(disposed||request!==serial||editor||saving||card)return;if(next.revision!==value.revision||next.archived!==value.archived){changed(next);await card?.syncArtifact(next);if(!card||next.archived)paint();}}catch(e){report(e);}}},5000);
 function dispose(){if(disposed)return;restoreNavigation?.();narrowLibrary.removeEventListener('change',resizeLibrary);disposed=true;editor?.destroy?.();serial++;clearTimeout(titleTimer);clearInterval(timer);window.removeEventListener('beforeunload',beforeUnload);for(const [sibling,inert]of obscured)sibling.inert=inert;root.remove();}
 paintList();void refreshList();paint();return {root,open,dispose,canLeave,prepareLeave:async()=>await flushTitle()&&canLeave(),get selected(){return selected;}};
}
