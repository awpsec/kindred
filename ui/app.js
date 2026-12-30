import {prepareActivityCarousels,syncActivityCarousels,revealActivityItem,activityArrow} from './activity-carousel.js';
import {createDocumentReview} from './document-review.js';
import {createNametagStatus} from './nametag-status.js';
import {nativeFileDelivery,responseFileBlob,fileDownload} from './file-downloads.js';
import {installComposerResizeMotion} from './composer-resize-motion.js';
import {mountSlackMonitoring,slackSetupCard} from './slack-monitoring.js';
import {mountGmailMonitoring,openGmailConnection,monitorMailbox,gmailAccountForBot,gmailAccountLabel,gmailAccessHint,hasGmailAccounts} from './gmail-monitoring.js';
import {createNavigationSearch} from './navigation-search.js';
import {createBotCenter,libraryItems} from './bot-center.js';
import {createComputerPopout} from './computer-popout.js';
import {transcriptAttachments} from './transcript-attachments.js';
import {mobileSession,mobileConversationKey,mobileRequestedChat,mobileRequestedEvent,installMobileNavigation} from './mobile.js';
import {createWebsiteLogins} from './website-login.js';
import {createServerUpdater} from './server-update.js';
import {settingsHeaderArt} from './settings-header-art.js';
import {workspaceArtifactCard,artifactStudio,artifactUpdateRow,artifactSearchItem} from './workspace-artifacts.js';
import {groupActivity,transitionGroupActivity,visibleGroupWorkers,sharedConversationWorkers} from './group-activity.js';
import { decisionReceipt, decisionText, readableDecision } from './decision-receipts.js';
import {installThemedSelects} from "./select-menu.js";
import {enhanceMarkdown,fileCard,fileStackSummary,artifactPreview,inlineShard} from "./artifacts.js";
import {openChatMedia,chatMedia,chatMediaType,resetChatMedia,collectChatMedia} from "./chat-media.js";
import {createRoutineFlights} from './routine-flight.js';
import {connectorBrand,connectorMark} from "./connector-brands.js";
import {connectorCard,connectorCardSignature} from "./connector-cards.js";
installThemedSelects();
import {createVoiceUI,readVoicePreviewStream} from "./voice.js";
import {createDictationUI} from "./dictation.js";
import {createProfileUI} from "./profiles.js";
import {createWorkspaceImportUI} from "./workspace-import.js";
import {createServerChatsUI} from "./server-chats.js";
import {createCommandsUI} from "./commands.js";
import {composerText,createComposerLists,createComposerLinks} from "./composer-text.js";
import {availableRelease, newerVersion} from "./updates.js";
import {createMarkupCache} from "./markup-cache.js";
import { RFB, marked, DOMPurify } from "./vendor.js";
import { computerClickIndicator } from "./computer-pointer.js";
import { visualPanel, compactChanges } from "./visual-panels.js";
import {
  character,
  replaceCharacter,
  followCharacterPointer,
  revealCharacter,
  icon,
  shapes,
  colors,
  defaultProfile,
  newAvatarProfile, updateCharacter, avatarAppearance, selectAppearance, palettes,
  setActivity,
  activityState,
  syncCharacter,
  idleCompanion,
  arriveCharacter,
} from "./characters.js";
document.addEventListener('pointerdown',()=>{document.documentElement.dataset.inputModality='pointer';},true);
document.addEventListener('keydown',e=>{if(['Tab','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Home','End','Enter',' '].includes(e.key))document.documentElement.dataset.inputModality='keyboard';},true);
const UI_VERSION = "0.63.0";
let voiceUI, commandsUI, dictationUI, composerLists, navigationSearch, botCenter, computerPopout;
function syncBotCenter(){botCenter?.sync();computerPopout?.sync();}
const CHAT_PAGE_SIZE=50, CHAT_WINDOW_SIZE=150, CHAT_CACHE_SIZE=6;
const chatHistory=new Map();
let quoteNavigation=0,quoteHighlight=null,quoteHighlightTimer,quoteRequest;
let chatOpening=null;
const stoppingTasks=new Set();
const $ = (id) => document.getElementById(id);
let documentReview=null;
function leaveDocumentReview(){return documentReview?.close({animate:false,restore:false})!==false;}
const state = {
  token:
    window.__KINDRED_NEW_ACCOUNT ? "" : sessionStorage.getItem("kindred-token") ||
    (!window.__KINDRED_NATIVE_SESSION_BOOTSTRAP && localStorage.getItem("kindred-token")) ||
    "",
  bots: [],
  chats: [],
  chat: null,
  replyDrafts: new Map(),
  pendingSends: new Map(),
  queueEdits: new Map(),
  draftRecipients: new Map(),
  draftModes: new Map(),
  bot: null,
  status: {},
  allRuns: [],
  approvals: [],
  userTasks: [],
  questions: [],
  routines: [],
  general: { name: "You", theme: "dark", identity: "", reduced_motion: false, approval_mode: "ask", show_activity: false },
  connections: { apps: [] },
  activities: {},
  attention: {bots:{},chats:{}},
  details: new Map(),
  openActivity: new Set(),
  view: "details",
  settings: "general",
  refreshing: false,
  chatKey: "",
  navKey: "",
  headerKey: "",
  panelKey: "",
  rfb: null,
  desktopGeneration: 0,
  desktopConnected: false,
  takingControl: false,
  newProfile: { ...defaultProfile },
};
const serverChatsUI=createServerChatsUI({api,state,node,button,field,select,modal,icon,buddy,notice,refresh:()=>refresh(true),chooseChat,chooseBot});
const workspaceUI = createWorkspaceImportUI({api,node,button,field,select,modal,notice,getBots:()=>state.bots,refresh:()=>{commandsUI?.invalidate();return refresh(true);},openBot:async id=>{const bot=state.bots.find(b=>b.id===id);if(bot){$("settings-dialog").close();await chooseBot(bot);}}});
const privateDrafts=new Map(),pendingPrivateActions=new Map();
const websiteLogins=createWebsiteLogins({state,api,node,button,iconButton,icon,modal,notice,refresh:()=>refresh(true),takeOver:t=>openHumanComputer(t,true),ownDevice:()=>$('remember-device').checked,copyText});
const websiteLoginAvailable=websiteLogins.available,openWebsiteLogin=websiteLogins.open;
const profilesUI = createProfileUI({
  getServerVersion:()=>state.status.version,
  workingBots:()=>new Set(state.allRuns.filter(r=>active(r)||delegationContext(r)?.waiting||(r.status==='queued'&&r.delegation?.resuming)).map(r=>r.bot_id)).size,
  getServerAddress:()=>state.status?.public_url||location.origin, getToken:()=>state.token, setToken:token=>{if(state.token!==token){clearPrivateEntries();resetChatMedia();voiceUI?.reset();}state.token=token;computerPopout?.sync();}, connect, nativeInvoke:(...args)=>nativeInvoke(...args), notice,
  restoreAfterSwitch:async()=>{
    if(window.__KINDRED_DESKTOP)await nativeInvoke('start_desktop',{token:state.token});
    if(!$('computer-panel').hidden)await connectDesktop();
  },
  beforeSwitch:async(previous,next)=>{
    if(state.teaching)throw new Error("Finish teaching before switching profiles.");
    if(!leaveDocumentReview()||(artifactWorkspace&&!await artifactWorkspace.prepareLeave()))throw new Error("Save or discard your artifact edits before switching profiles.");
    if(window.__KINDRED_PROFILE_HOST)await nativeInvoke('prepare_profile_switch',{});
    workspaceUI.close();
    clearPrivateEntries();
    voiceUI?.reset();
    dictationUI?.cancel();
    saveDraft();
    if(previous)sessionStorage.setItem('kindred-profile-draft-'+previous,JSON.stringify(conversationSnapshot()));
    if(window.__KINDRED_MOBILE)persistConversation();
    let saved={};try{saved=JSON.parse(sessionStorage.getItem('kindred-profile-draft-'+next)||(mobileConversationKey(next)&&localStorage.getItem(mobileConversationKey(next)))||'{}');}catch{}
    for(const [key,value] of Object.entries({drafts:saved.drafts||[],replies:saved.replies||[],files:saved.files||[],sends:saved.sends||[],queueEdits:saved.queueEdits||[],draftRecipients:saved.draftRecipients||[],draftModes:saved.draftModes||[],questionDrafts:saved.questionDrafts||[],selection:saved.selection||{}}))sessionStorage.setItem('kindred-reload-'+key,JSON.stringify(value));
    disconnectDesktop();
    if(window.__KINDRED_DESKTOP)await nativeInvoke('start_desktop',{token:''});
  }
});
function node(tag, cls = "", text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
}
function button(text, action, cls = "subtle-button", symbol) {
  const b = node("button", cls);
  b.type = "button";
  if (symbol) b.append(icon(symbol));
  if (text) b.append(node("span", "", text));
  b.onclick = () => perform(action, b);
  return b;
}
function iconButton(symbol, label, action) {
  const b = button("", action, "icon-button", symbol);
  b.title = label;
  b.setAttribute("aria-label", label);
  return b;
}
function notice(text, error = false, action = null) {
  if(profilesUI.signedOut()&&!action)action=profilesUI.signinAction();
  $("notice").classList.remove("continuation-confirmation");
  $("notice").textContent = text;
  if(action){const control=document.createElement('button');control.type='button';control.className='subtle-button notice-action';control.textContent=action.label;control.onpointerdown=event=>event.preventDefault();control.onclick=action.run;$("notice").append(' ',control);}
  $("notice").classList.toggle("error", error);
  $("notice").hidden = false;
  positionNotice();
  clearTimeout(state.noticeTimer);
  if(action?.persistent)return;
  state.noticeTimer = setTimeout(
    () => ($("notice").hidden = true),
    error ? 9000 : 4000,
  );
}
function pausedScreens() {
  const pauses=state.status.control_pauses;
  if(Array.isArray(pauses))return pauses.filter(p=>state.bots.some(b=>b.id===p.bot_id&&!profile(b).archived));
  const b=state.bots.find(b=>b.id===state.status.screen_bot_id);
  return state.status.takeover&&b?[{bot_id:b.id,name:b.name,control_id:'legacy-'+b.id,reason:'',queued:0}]:[];
}
const leftControlPanes=new Set();
function leaveControlPane(){state.controlPaneEngaged=false;for(const p of pausedScreens())if(p.bot_id===screenBotId())leftControlPanes.add(p.control_id);}
document.addEventListener('pointerdown',event=>{
  const panel=$('computer-panel');
  if(panel.hidden||event.target.closest('#control-notice'))return;
  if(panel.contains(event.target)){for(const p of pausedScreens())if(p.bot_id===screenBotId())leftControlPanes.delete(p.control_id);}
  else leaveControlPane();
  state.controlPaneEngaged=panel.contains(event.target);
  renderControlNotice();
},true);
function renderControlNotice(force=false) {
  const all=pausedScreens(),live=new Set(all.map(p=>p.control_id));
  for(const id of leftControlPanes)if(!live.has(id))leftControlPanes.delete(id);
  // The teaching bar owns this pause. A floating return-control notice would
  // cover its controls after closing a lesson dialog, and cannot return control
  // until the lesson is finished anyway. Other paused bots still need a notice.
  const box=$('control-notice'),pauses=all.filter(p=>leftControlPanes.has(p.control_id)&&p.bot_id!==state.teaching?.botId);
  const key=JSON.stringify(pauses.map(p=>[p.bot_id,p.control_id,state.allRuns.filter(r=>r.bot_id===p.bot_id&&r.status==='queued').map(r=>r.id)]));
  if(!pauses.length){box.hidden=true;state.controlNoticeKey='';state.dismissedControlNotice='';return;}
  if(force)state.dismissedControlNotice='';
  box.hidden=state.dismissedControlNotice===key||!!(state.controlPaneEngaged&&!$('computer-panel').hidden);
  if(state.controlNoticeKey===key)return;
  state.controlNoticeKey=key;
  const heading=node('div','control-notice-heading');
  heading.append(node('strong','',pauses.length===1?'A bot is waiting for control':'Bots are waiting for control'),iconButton('close','Dismiss control notice',()=>{state.dismissedControlNotice=key;box.hidden=true;}));
  box.replaceChildren(heading);
  for(const pause of pauses){
    const row=node('div','control-notice-row'),copy=node('div','control-notice-copy');
    row.dataset.controlBotId=pause.bot_id;
    const reason=pause.reason==='open_app'?'Opening an app paused this computer.':pause.reason==='teaching'?'Teaching paused this computer.':pause.reason==='manual'?'Manual control paused this computer.':'This computer is still marked as under manual control. The earlier action was not recorded.';
    copy.append(node('strong','',pause.name),node('span','control-notice-context',' is waiting for control'),node('p','',reason+' '+(pendingHumanTask(pause.bot_id)?'Its requested subtask still needs your response.':'Return control to let this bot continue.')));
    const error=node('p','control-notice-error');error.hidden=true;error.setAttribute('role','alert');
    const action=button('Return control',async()=>{try{await returnScreenControl(pause);}catch(e){error.textContent=e.message||'Could not return control. Try again.';error.hidden=false;}},'primary small-button');
    action.setAttribute('aria-label','Return control to '+pause.name);row.append(copy,action,error);box.append(row);
  }
}
async function returnScreenControl(pause) {
  if(state.teaching?.botId===pause.bot_id)throw new Error('Finish or discard the lesson before returning control.');
  const selected=pause.bot_id===screenBotId();
  state.statusEpoch=(state.statusEpoch||0)+1;
  if(selected){state.desktopControlRequested=false;disconnectDesktop();}
  // An explicit bot ID prevents chat navigation from redirecting this action.
  try {
    await api('/takeover','POST',{enabled:false,bot_id:pause.bot_id,...(Array.isArray(state.status.control_pauses)?{control_id:pause.control_id}:{})});
  } catch(error) {
    // A failed release must remain retryable. Reconcile ambiguous timeouts
    // before restoring input: the server may already have returned control.
    try { await refresh(true); } catch {}
    if(selected&&pause.bot_id===screenBotId()){
      state.desktopControlRequested=!!state.status.takeover;
      updateDesktopState();
      if(!$('computer-panel').hidden)void connectDesktop();
    }
    throw error;
  }
  state.statusEpoch++;
  if(Array.isArray(state.status.control_pauses))state.status.control_pauses=state.status.control_pauses.filter(p=>p.bot_id!==pause.bot_id);
  if(state.status.screen_bot_id===pause.bot_id)state.status.takeover=false;
  renderHeader();updateDesktopState();
  await refresh(true);
  if(selected&&!$('computer-panel').hidden&&pause.bot_id===screenBotId())await connectDesktop();
}
async function perform(action, control) {
  if (control?.dataset.pending === 'true') return;
  if (control) {control.disabled = true;control.dataset.pending='true';control.setAttribute('aria-busy','true');control.classList.add('is-busy');}
  try {
    return await action();
  } catch (e) {
    if(e==='pagehide'||e==='foreground-refresh')return;
    if(e?.controlFeedbackShown)return;
    notice(e.message || "Something went wrong.", true);
  } finally {
    if (control) {control.disabled = false;delete control.dataset.pending;control.removeAttribute("aria-busy");control.classList.remove("is-busy");}
  }
}
const pendingApiRequests=new Map();
let pageSuspended=false,pageHidden=false,navigationGeneration=0,navigationRecovery=null;
async function api(path, method = "GET", body, options = {}) {
  if(profilesUI.signedOut()){const error=new Error("Your session has ended.");error.status=401;throw error;}
  const requestToken=state.token,bot_id=screenBotId();
  if(pageSuspended&&navigationRecovery&&!pageHidden){
    const recovery=navigationRecovery,recovered=await recovery.promise;
    if(!recovered||recovery.generation!==navigationGeneration){if(method==='GET')throw 'pagehide';const error=new Error('The page left before this change was sent. Try again.');error.notSent=true;error.uncertain=false;throw error;}
  }
  if(pageSuspended){if(method==='GET')throw 'pagehide';const error=new Error('This page is leaving. The change was not sent. Try again after returning.');error.notSent=true;error.uncertain=false;throw error;}
  if(state.token!==requestToken){if(method==='GET')throw 'pagehide';const error=new Error('The workspace changed before this request was sent. Try again in the current workspace.');error.notSent=true;error.uncertain=false;throw error;}
  path=path.replace(/^\/chats\/(server-[^/?]+)/,'/server-chats/$1');
  if (method === "GET" && ["/status", "/computer"].includes(path))
    path += "?bot_id=" + encodeURIComponent(bot_id);
  if (
    method === "POST" &&
    ["/computer", "/takeover", "/computer/session"].includes(path)
  )
    body = { ...body, bot_id: body?.bot_id ?? bot_id };
  const timeout=new AbortController();
  pendingApiRequests.set(timeout,method);
  const startingComputer=method==="POST"&&(path==="/codex/login"||/^\/provider-cli\/[^/]+\/login$/.test(path));
  const abort=()=>timeout.abort(options.signal.reason);
  if(options.signal?.aborted)abort();else options.signal?.addEventListener('abort',abort,{once:true});
  const timer=setTimeout(()=>timeout.abort(),options.timeoutMs??(startingComputer?2400000:60000));
  try {
  // Reads already started by startup.js; a stalled one falls back to the network.
  if(method!=='GET'&&path!=='/settings/timezone/initialize')window.__KINDRED_PREFETCH?.clear();
  const early=method==='GET'&&!options.responseType&&!timeout.signal.aborted?window.__KINDRED_PREFETCH?.take(path,requestToken):null;
  const res = (early&&await Promise.race([early,new Promise(resolve=>setTimeout(resolve,8000,null))])) || await fetch("/api" + path, {
    signal:timeout.signal,
    redirect:options.redirect,
    method,
    headers: {
      Authorization: "Bearer " + requestToken,
      "Content-Type": "application/json",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if(res.status===401)await profilesUI.checkSession(requestToken);
  if(options.responseType==='voice-stream'&&res.ok){await readVoicePreviewStream(res,options.onEvent,()=>state.token===requestToken&&!timeout.signal.aborted);return;}
  if(options.responseType==='blob'&&res.ok){if(state.token!==requestToken)throw new Error('Workspace changed');const blob=await res.blob();if(state.token!==requestToken)throw new Error('Workspace changed');if(blob.size>(options.maxBlobBytes??8*1024*1024))throw new Error('Preview exceeds the supported size');return blob;}
  let data;
  try {
    data = await res.json();
  } catch {
    throw new Error("The server did not return a valid response.");
  }
  if (!res.ok) {const error=new Error(res.status===401&&profilesUI.signedOut()?"Your session has ended.":data.error || `Request failed (${res.status})`);error.status=res.status;error.screenState=data.screen_state;throw error;}
  if(options.signal?.aborted)throw options.signal.reason;
  return data;
  } catch(e) {
    if(options.signal?.reason==='foreground-refresh')throw 'foreground-refresh';
    if(timeout.signal.reason==='pagehide'){if(method==='GET')throw 'pagehide';const error=new Error('The page closed before the server confirmed the change. Check whether it completed before trying again.');error.uncertain=true;throw error;}
    if(timeout.signal.aborted && timeout.signal.reason!=='pagehide')throw new Error(method==='GET'?'The server took too long to respond. Try again.':'The response timed out. Check whether the change completed before retrying.');
    throw e;
  } finally {clearTimeout(timer);options.signal?.removeEventListener('abort',abort);pendingApiRequests.delete(timeout);}
}
const active = (r) =>
  ["running", "awaiting_user", "awaiting_approval", "cancelling"].includes(r.status);
const clock = (t) =>
  new Date(t * 1000).toLocaleTimeString([], {timeZone:botTimezone(),
    hour: "numeric",
    minute: "2-digit",
  });
// Sidebar and preview stamps: today's time, then Yesterday, weekday, date.
const listTime = (t) => {
  const zone=botTimezone(),day=d=>d.toLocaleDateString('en-CA',{timeZone:zone}),then=new Date(t*1000),now=new Date();
  const days=Math.round((Date.parse(day(now))-Date.parse(day(then)))/86400000);
  if(days<=0)return clock(t);
  if(days===1)return 'Yesterday';
  if(days<7)return then.toLocaleDateString([],{timeZone:zone,weekday:'short'});
  return then.toLocaleDateString([],{timeZone:zone,month:'short',day:'numeric',...(day(then).slice(0,4)!==day(now).slice(0,4)?{year:'numeric'}:{})});
};
// Relative times save the trailing space for an unread dot. Keep the full
// local time accessible, and update visible labels without rebuilding rows.
function updateChatTime(stamp,now){
  const seconds=now-Number(stamp.dataset.chatTime);
  const text=seconds<60?'Now':seconds<3600?Math.floor(seconds/60)+'m':seconds<86400?Math.floor(seconds/3600)+'h':listTime(Number(stamp.dataset.chatTime));
  if(stamp.textContent!==text)stamp.textContent=text;
}
function chatTime(created){
  const stamp=node('time','bot-time');
  if(!Number.isFinite(created)||!Number.isFinite(new Date(created*1000).getTime()))return stamp;
  stamp.dataset.chatTime=String(created);
  stamp.dateTime=new Date(created*1000).toISOString();
  stamp.title=new Date(created*1000).toLocaleString([],{timeZone:botTimezone()});
  updateChatTime(stamp,Date.now()/1000);
  return stamp;
}
const providerName = (b) =>
  (state.providerAccounts || []).find(p=>p.id===b?.provider)?.name || ({codex:"Codex",openrouter:"OpenRouter","claude-code":"Claude Code","kimi-code":"Kimi Code"}[b?.provider]) || "Custom provider";
// Historical configuration changes are ordinary chat events, not a toast or a card.
function modelChangeNotice(message) {
  const row=node('div','model-change-notice'),copy=node('span','model-change-copy');row.append(copy);row.dataset.message=String(message.seq);
  row.title='Saved model setting · '+new Date(message.created*1000).toLocaleString();
  const change=message.model_change;
  if(!change?.from||!change?.to){copy.textContent=message.text;return row;}
  const modelPart=value=>{
    const part=node('span','model-change-model'),raw=String(value.model||''),provider=String(value.provider||'');
    const known=state.providerAccounts?.find(p=>p.id===provider)?.models?.find(m=>m.model===raw);
    let label=known?.display_name||known?.displayName||raw||'Default model';
    if(!known){
      const named=raw.match(/^(?:openai\/)?gpt-([\d.]+)-(luna|sol|astra)$/i);
      const claude=raw.match(/^(?:anthropic\/)?claude-(opus|sonnet|haiku)-(\d+)-(\d+)(.*)$/i);
      if(named)label=named[2][0].toUpperCase()+named[2].slice(1)+' '+named[1];
      else if(claude)label=claude[1][0].toUpperCase()+claude[1].slice(1)+' '+claude[2]+'.'+claude[3]+claude[4];
      else if(/^(opus|sonnet|haiku)$/.test(raw))label=raw[0].toUpperCase()+raw.slice(1);
      else if(/^(?:openai\/)?gpt-/i.test(raw))label=raw.replace(/^openai\//,'').replace(/^gpt-/i,'GPT-');
    }
    part.append(node('span','',label));part.title=(raw||'Default model')+' · '+providerName({provider});
    const brand=/^(?:anthropic\/)?claude-|^(opus|sonnet|haiku)$/.test(raw)?'claude-code':/^(?:openai\/)?gpt-|^o[134](?:-|$)/.test(raw)?'codex':provider;
    const mark=node('span','model-change-mark');mark.setAttribute('aria-hidden','true');
    if(brand==='codex')for(const color of ['white','black']){const img=node('img','openai-logo openai-'+color);img.src='/openai-'+color+'.svg';img.alt='';mark.append(img);}
    else if(['claude-code','openrouter','kimi-code'].includes(brand)){const symbol=node('span','provider-symbol');symbol.dataset.provider=brand;mark.append(symbol);}
    else mark.append(icon('network',12));
    part.append(mark);return part;
  };
  copy.append(document.createTextNode('Model changed from '),modelPart(change.from),document.createTextNode(' to '),modelPart(change.to));
  return row;
}
function profile(b) {
  return { ...defaultProfile, ...b?.profile };
}
function portrait(b) { return {...profile(b),name:b?.name||"",bot_id:b?.id||""}; }
function plain(text = "") {
  return text
    .replace(/[`*_#]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}
function quietCompletionMarker(text = '') {
  if(typeof text!=='string')return false;
  text = text.trim();
  if(text.length>256)return false;
  return /^(?:<((?:mcp__kindred__)?finish_quietly)>\s*(?:\{\})?\s*<\/\1>|<(?:mcp__kindred__)?finish_quietly\s?\/>)$/.test(text);
}
function hiddenCompletionMessage(message) {
  return message && message.sender!=='user' && ['assistant','result'].includes(message.kind)
    && !message.status_notice && !message.attachments?.length && !message.deliverables?.length
    && quietCompletionMarker(message.text);
}
// The server publishes monitor alerts and requests as chat messages. Keep the
// runs available to approval and computer controls without echoing their work.
function isMonitorRun(run) {
  return run?.monitor_origin==='slack' || run?.monitor_origin==='mail';
}
function backgroundMonitor(run) {
  return isMonitorRun(run) && !['awaiting_user','awaiting_approval'].includes(run.status);
}
function visibleRunPreview(run) {
  return run && (!isMonitorRun(run) || run.error) && (run.status!=='completed' || run.error || (run.output?.trim() && !quietCompletionMarker(run.output)));
}
// Measure the uncut text, so wrapping, font changes and rich text count toward
// the visible length. Only the viewport clips; controls remain outside it.
const longMessageObservers = new Map();
function foldLongMessage(bubble, key, entry) {
  const viewport=node('div','message-text-viewport'), text=node('div','message-text-content');
  text.append(...bubble.childNodes);viewport.append(text);bubble.append(viewport);
  entry.expandedMessages ||= new Set();
  const toggle=button('Show more',()=>{
    if(entry.expandedMessages.has(key))entry.expandedMessages.delete(key);else entry.expandedMessages.add(key);
    update();
  },'message-expand');
  toggle.hidden=true;bubble.append(toggle);
  function update(){
    if(!text.isConnected)return;
    const line=parseFloat(getComputedStyle(text).lineHeight)||23.25;
    const long=text.getBoundingClientRect().height>30*line+1;
    const expanded=entry.expandedMessages.has(key);
    viewport.style.maxHeight=long&&!expanded?`${15.5*line}px`:'';
    viewport.classList.toggle('is-truncated',long&&!expanded);
    toggle.hidden=!long;toggle.textContent=expanded?'Show less':'Show more';
    toggle.setAttribute('aria-expanded',String(expanded));
    // Clipped links must not remain invisible keyboard stops.
    for(const link of text.querySelectorAll('a,button,input')){
      if(long&&!expanded){if(!link.hasAttribute('data-fold-tabindex'))link.dataset.foldTabindex=link.getAttribute('tabindex')??'';link.tabIndex=-1;}
      else if(link.hasAttribute('data-fold-tabindex')){const value=link.dataset.foldTabindex;if(value)link.setAttribute('tabindex',value);else link.removeAttribute('tabindex');delete link.dataset.foldTabindex;}
    }
  }
  viewport._updateLongMessage=update;
  viewport._observeLongMessage=()=>{let queued=false;const observer=new ResizeObserver(()=>{if(queued)return;queued=true;requestAnimationFrame(()=>{queued=false;update();});});observer.observe(text);longMessageObservers.set(viewport,observer);update();};
}
function observeLongMessages(target){
  for(const [element,observer] of longMessageObservers)if(!element.isConnected){observer.disconnect();longMessageObservers.delete(element);}
  for(const viewport of target.querySelectorAll('.message-text-viewport'))if(!longMessageObservers.has(viewport))viewport._observeLongMessage?.();
}
const markdownMarkup=createMarkupCache((text,preserveBreaks)=>DOMPurify.sanitize(marked.parse(text || "",{breaks:preserveBreaks}), {
    ALLOWED_TAGS: [
      "p",
      "br",
      "strong",
      "em",
      "del",
      "ul",
      "ol",
      "li",
      "h1",
      "h2",
      "h3",
      "h4",
      "blockquote",
      "pre",
      "code",
      "a",
      "table",
      "thead",
      "tbody",
      "tr",
      "th",
      "td",
      "hr",
      "input",
    ],
    ALLOWED_ATTR: ["href", "title", "class", "type", "checked", "disabled", "start", "align"],
  }));
let markdownCacheToken;
function markdown(text, mentions=false, preserveBreaks=false) {
  const n = node("div", "message-bubble");
  if(markdownCacheToken!==state.token){markdownMarkup.clear();markdownCacheToken=state.token;}
  n.innerHTML = markdownMarkup.render(text||"",preserveBreaks);
  for (const link of n.querySelectorAll("a")) {
    try {
      const u = new URL(link.getAttribute("href"), location.href);
      if (!["https:", "http:"].includes(u.protocol) || !/^https?:\/\//i.test(link.getAttribute('href')||'')) {
        link.removeAttribute("href");
        continue;
      }
      link.target = "_blank";
      link.rel = "noopener noreferrer";
    } catch {
      link.removeAttribute("href");
    }
  }
  for(const el of n.querySelectorAll('[class]')){if(el.tagName==='CODE'){el.className=(el.className.match(/(?:^|\s)(language-[\w-]+)/)||[])[1]||'';}else el.removeAttribute('class');}
  // Outside markers must fit inside the folded message viewport at every font size.
  for(const list of n.querySelectorAll('ol')){
    const start=Number(list.getAttribute('start')||1),last=start+list.querySelectorAll(':scope > li').length-1;
    list.style.setProperty('--list-marker-digits',Math.max(String(start).length,String(last).length));
  }
  enhanceMarkdown(n,{sourceText:text||''});
  if(mentions){const walker=document.createTreeWalker(n,NodeFilter.SHOW_TEXT),texts=[];let text;while(text=walker.nextNode())if(!text.parentElement.closest('pre,code,a,button,.artifact-preview'))texts.push(text);for(const text of texts){const replacement=renderMentions(text.textContent,true);if(replacement.querySelector('[data-mention]'))text.replaceWith(...replacement.childNodes);}}
  return n;
}
function field(label, value = "", kind = "input", attrs = {}) {
  const l = node("label", "", label),
    input = node(kind);
  Object.assign(input, attrs);
  if (kind === "select") input.setAttribute("aria-label", label);
  input.value = value;
  l.append(input);
  return { label: l, input };
}
function select(options, value) {
  const s = node("select");
  for (const [v, t] of options) {
    const o = node("option", "", t);
    o.value = v;
    s.append(o);
  }
  s.value = value;
  return s;
}
function section(title) {
  const n = node("section", "settings-section");
  n.append(node("h3", "", title));
  return n;
}
function actionMessage(text, actions, tone = 'muted') {
  const root=node('div','action-message'),row=node('div','row-actions');
  row.append(...actions);root.append(node('p',tone,text),row);
  return root;
}
function switchField(label, value) {
  const l = node("label", "switch-row"),
    input = node("input");
  input.type = "checkbox";
  input.checked = value;
  input.setAttribute("role", "switch");
  l.append(node("span", "", label), input);
  return { label: l, input };
}
function deviceTimezone(){return Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC';}
function botTimezone(){return state.general.timezone||deviceTimezone();}
function localDateInput(date,zone=botTimezone()){
  const parts=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(date).map(p=>[p.type,p.value]));
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}
// One settings pattern everywhere: small caption (with optional actions), then a card.
function settingsGroup(title,actions=[]){const root=node('section','settings-section organized-settings settings-group'),head=node('div','settings-group-head'),body=node('div','settings-pane settings-group-body');head.append(node('h3','',title));if(actions.length){const group=node('div','settings-group-actions');group.append(...actions);head.append(group);}root.append(head,body);return {root,body};}
function settingsPane(title){const root=section(title),body=node('div','settings-pane');root.classList.add('organized-settings');root.append(body);return {root,body};}
function settingRow(title,control,detail=''){
  const row=node('div','setting-row'),copy=node('div','setting-copy');copy.append(node('span','setting-label',title));if(detail)copy.append(node('p','muted small',detail));
  if(!control.getAttribute('aria-label'))control.setAttribute('aria-label',title);row.append(copy,control);return row;
}
function settingSwitch(label,value){const valueField=switchField(label,value);valueField.label.classList.add('setting-row');return valueField;}
const accentColors=[['bot','Bot based','#7646c8'],['monochrome','Monochrome','#777777'],['blue','Blue','#176bd1'],['green','Green','#16764b'],['orange','Orange','#a94d0c'],['purple','Purple','#7646c8'],['pink','Pink','#b33475']];
// One still portrait per conversation. Rendering a live avatar in every
// byline would register an animation and visibility observer for each turn.
let chatPortraitKey;
function syncChatPortrait(){
  const bot=(!state.chat||state.chat.id.startsWith('dm-'))&&state.bot;
  const key=bot&&JSON.stringify([bot.id,bot.name,bot.profile,document.documentElement.dataset.theme]);
  if(key===chatPortraitKey)return;
  chatPortraitKey=key;
  const style=$('content').style;
  style.removeProperty('--chat-portrait');
  style.removeProperty('--chat-portrait-size');
  if(!bot)return;
  const face=character({...portrait(bot),animated:false},32);
  const svg=face.querySelector('svg');
  if(svg){
    const image=encodeURIComponent(new XMLSerializer().serializeToString(svg));
    style.setProperty('--chat-portrait','url("data:image/svg+xml,'+image+'")');
    style.setProperty('--chat-portrait-size',face.querySelector('.avatar-canvas')?.style.width||'100%');
  }
  face._artwork?.destroy();
}
// Completed jobs and earlier group messages must not subscribe to later turns.
function stillMessageAvatar(bot){
  const avatar=character({...portrait(bot),animated:false},32);
  delete avatar.dataset.botId;
  return avatar;
}
function chatByline(name,actions,self){
  const line=node('div','chat-byline');
  const face=self?node('span','user-avatar',personInitials(name)):node('span','chat-portrait');
  face.setAttribute('aria-hidden','true');
  line.append(face,node('strong','',name));
  const timestamp=actions.querySelector('time');
  if(timestamp){const time=timestamp.cloneNode(true);time.className='muted';line.append(time);}
  return line;
}
function applyChatAccent(){
  const root=document.documentElement,choice=accentColors.some(([id])=>id===state.general.accent_color)?state.general.accent_color:'bot';
  // Shared rooms have no single speaker identity. Keep their chrome neutral.
  const bot=state.chat&&(state.chat.shared||!state.chat.id.startsWith('dm-'))?null:state.bot;
  let color=bot&&portrait(bot).color;
  const resolved=choice==='bot'?(color&&/^#[0-9a-f]{6}$/i.test(color)?'bot':'monochrome'):choice;
  if(root.dataset.accent!==resolved)root.dataset.accent=resolved;
  if(resolved==='bot'){
    // Keep the bot's hue but always use white text, so sent messages read the
    // same in every chat. Darken only as far as WCAG AA (4.5:1) needs.
    const rgb=color.slice(1).match(/../g).map(v=>parseInt(v,16));
    const lum=values=>values.map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;}).reduce((n,v,i)=>n+v*[.2126,.7152,.0722][i],0);
    let shade=rgb;for(let amount=0;amount<=1&&1.05/(lum(shade)+.05)<4.5;amount+=.02)shade=rgb.map(v=>Math.round(v*(1-amount)));
    const ink='#ffffff';color='#'+shade.map(v=>v.toString(16).padStart(2,'0')).join('');
    if(root.style.getPropertyValue('--bot-accent')!==color)root.style.setProperty('--bot-accent',color);
    if(root.style.getPropertyValue('--bot-accent-ink')!==ink)root.style.setProperty('--bot-accent-ink',ink);
  }else for(const property of ['--bot-accent','--bot-accent-ink'])if(root.style.getPropertyValue(property))root.style.removeProperty(property);
}
// A hosted artifact can be open in its own tab. Send only an invalidation,
// then read that tab's own account preference, even on a multi-profile host.
let appearanceChanges=null,appearanceRequest=0;
try{appearanceChanges=new BroadcastChannel('kindred-appearance');}catch{}
appearanceChanges?.addEventListener('message',async()=>{
  const current=state.general,token=state.token,request=++appearanceRequest;
  if(!current||!token||$('settings-dialog').open)return;
  try{
    const {theme}=await api('/settings');
    if(request!==appearanceRequest||token!==state.token||current!==state.general||$('settings-dialog').open||!['dark','light','system'].includes(theme))return;
    state.general={...current,theme};applyTheme();
  }catch{/* Keep the last known appearance while offline. */}
});
function applyTheme(){
  const theme = state.general.theme;
  document.documentElement.dataset.theme =
    theme === "system"
      ? matchMedia("(prefers-color-scheme:dark)").matches
        ? "dark"
        : "light"
      : theme;
  syncChatPortrait();
}
function applyGeneral() {
  applyChatAccent();
  applyTheme();
  document.documentElement.dataset.motion = state.general.reduced_motion
    ? "off"
    : "on";
  $("identity-name").textContent = state.general.name;
  $("identity-name").title = state.general.name;
  $("identity-button").title = "Account options";
  $("user-avatar").textContent = personInitials(state.general.name);
}
function personInitials(name='You') {
  const words=name.trim().split(/\s+/).filter(Boolean);
  return (words.length===1&&/^[A-Z]{2,3}$/.test(words[0])?words[0].slice(0,2):words.slice(0,2).map(w=>w[0]).join('')).toUpperCase()||'Y';
}
async function connect() {
  await api("/status");
  state.status={};state.controlNoticeKey='';state.dismissedControlNotice='';$('control-notice').hidden=true;
  sessionStorage.setItem("kindred-token", state.token);
  if ($("remember-device").checked && !window.__KINDRED_PROFILE_HOST && !window.__KINDRED_MOBILE)
    localStorage.setItem("kindred-token", state.token);
  else localStorage.removeItem("kindred-token");
  [state.general, state.connections] = await Promise.all([
    api("/settings"),
    api("/connections"),
  ]);
  if(!state.general.timezone||state.general.timezone_mode==='auto'){
    try{state.general=await api('/settings/timezone/initialize','POST',{timezone:deviceTimezone()});}catch{/* An older server keeps its existing settings until updated. */}
  }
  applyGeneral();
  void dictationUI?.init();
  void voiceUI?.init();
  $("connect").hidden = true;
  $("app").hidden = false;
  await refresh(true);
  await profilesUI.connected();
  mobileSession(state.token);
  void openMobileNotification();
  // macOS can end a background page's process; the desktop then reloads it and
  // a notification click sent meanwhile never reached this page. Open it now,
  // after the restored conversation, so the click wins. Older clients lack this.
  recoverNotificationOpen();
  if(window.__KINDRED_DESKTOP)await nativeInvoke("start_desktop",{token:state.token});
  else void pollBrowserNotifications();
}
async function chooseBot(b) {
  if(voiceUI&&!voiceUI.canNavigate(`dm-${b.id}`))return;
  if(state.teaching && b.id!==state.teaching.botId){notice("Finish teaching before switching bots.");return;}
  if(!state.chat && state.bot?.id===b.id){captureUnreadBoundary(`dm-${b.id}`);$('app').classList.remove('sidebar-open');await renderChat(true,'cached');return;}
  if(currentConversationId()!==`dm-${b.id}`&&!leaveDocumentReview())return;
  cancelQuotedNavigation();
  dictationUI?.cancel();
  $('details-content').querySelector('.artifact-library')?.remove();
  rememberChatPosition();
  captureUnreadBoundary(b.id ? `dm-${b.id}` : '');
  if(state.desktopNavigationHidden){leaveControlPane();disconnectDesktop();}
  state.screenBotId = b.id;
  if (!$("computer-panel").hidden) {
    disconnectDesktop();
    setTimeout(() => perform(connectDesktop), 0);
  }
  saveDraft();
  state.bot = b;
  state.chat = null;
  restoreDraft();
  // A reload (for example after macOS ends a background page) returns here,
  // not to the conversation where a message was last sent.
  persistConversation();
  state.chatKey = "";
  state.headerKey = "";
  state.panelKey = "";
  state.view = "details";
  $("app").classList.remove("sidebar-open");
  renderSidebar();
  renderHeader();
  await showCachedConversation();
  await refresh(true);
}
// Live update connection state (see connectLive).
let liveAbort=null,liveToken='',liveConnected=false,liveTimer=0,liveLast=-Infinity;
async function refresh(force = false) {
  if (!state.token) return;
  if(liveToken!==state.token)void connectLive();
  if (state.refreshing) {
    if (force) state.pendingRefresh = true;
    return;
  }
  // A notification can retire a suspended read and wait for its history lock
  // to clear. Ordinary background refreshes still coalesce without waiting.
  let settled;
  state.refreshing = new Promise(resolve=>{settled=resolve;});
  const controller=new AbortController(),signal=controller.signal,token=state.token;state.refreshController=controller;
  let renderingId=null;
  const routineRead=routineFlights.beginRead();
  const statusEpoch=state.statusEpoch||0,botEpoch=state.botWriteEpoch||0;
  try {
    const [fetchedBots, status, runs, approvals, routines, activities, privateChats, userTasks, attention, serverChats, questions] =
      await Promise.all([
        api("/bots", "GET", undefined, {signal}),
        api("/status", "GET", undefined, {signal}),
        api("/runs", "GET", undefined, {signal}),
        api("/approvals", "GET", undefined, {signal}),
        api("/routines", "GET", undefined, {signal}),
        api("/activity", "GET", undefined, {signal}),
        api("/chats", "GET", undefined, {signal}),
        api("/user-tasks", "GET", undefined, {signal}),
        api("/attention", "GET", undefined, {signal}),
        serverChatsUI.list({signal}),
        api("/questions", "GET", undefined, {signal}).catch(error=>{if(error.status===404)return [];throw error;}),
      ]);
    if(signal.aborted||token!==state.token)return;
    const chats=[...privateChats,...serverChats];
    for(const chat of serverChats){attention.chats??={};attention.chats[chat.id]={unread:chat.unread,cursor:chat.cursor,read_cursor:chat.unread?chat.read_cursor:chat.cursor,latest_message_seq:chat.cursor};}
    const bots=botEpoch===(state.botWriteEpoch||0)?fetchedBots:state.bots;
    if (state.botsLoaded) for (const b of bots)
      if (!state.bots.some(old=>old.id===b.id) && !profile(b).archived && !botArrivals.has(b.id)) botArrivals.set(b.id,Date.now());
    state.botsLoaded=true;
    void warmUsageCache();
    state.bots = bots;
    state.chats = chats;
    if (state.chat)
      state.chat =
        chats.find((c) => c.id === state.chat.id && !c.archived) || null;
    if (statusEpoch===(state.statusEpoch||0) && (!status.screen_bot_id || status.screen_bot_id === screenBotId()))
      state.status = status;
    else {
      // These capabilities are independent of the selected screen.
      state.status.login_vault=status.login_vault===true;
      state.status.login_check=status.login_check===true;
    }
    state.allRuns = runs;
    for(const id of stoppingTasks){const run=runs.find(r=>r.id===id);if(!run||(!active(run)&&run.status!=='queued'))stoppingTasks.delete(id);}
    state.approvals = approvals;
    state.userTasks = userTasks;
    websiteLogins.reconcile(userTasks);
    state.questions = questions;
    state.routines = routines;
    routineFlights.observe(routines,routineRead);
    state.activities = activities;
    state.activityReadAt = Date.now();
    activityResumeUntil=0;
    acceptAttention(attention);
    if (!state.restoredReload) {
      state.restoredReload = true;
      try {
        const updateKey=await restartDraftKey();
        state.reloadResumeKey=updateKey.replace('kindred-update-resume-','kindred-tab-resume-');
        state.mobileDraftKey=mobileConversationKey();
        const stored=localStorage.getItem(updateKey)||(!sessionStorage.getItem('kindred-reload-selection')&&(sessionStorage.getItem(state.reloadResumeKey)||(mobileConversationKey()&&localStorage.getItem(mobileConversationKey()))));
        if(stored){const resume=JSON.parse(stored);for(const key of ["drafts","replies","files","sends","queueEdits","draftRecipients","draftModes","questionDrafts","selection"])sessionStorage.setItem("kindred-reload-"+key,JSON.stringify(resume[key]||(key==="selection"?{}:[])));localStorage.removeItem(updateKey);}
        questionComposerModes.clear();questionDrafts.clear();
        for(const [id,text] of JSON.parse(sessionStorage.getItem('kindred-reload-questionDrafts')||'[]'))if(typeof id==='string'&&typeof text==='string')questionDrafts.set(id,text);
        state.drafts = new Map(
          JSON.parse(sessionStorage.getItem("kindred-reload-drafts") || "[]"),
        );
        const pick = JSON.parse(
          sessionStorage.getItem("kindred-reload-selection") || "{}",
        );
        state.bot = bots.find((b) => b.id === pick.bot) || state.bot;
        state.chat = chats.find((c) => c.id === pick.chat) || state.chat;
        state.replyDrafts=new Map(JSON.parse(sessionStorage.getItem("kindred-reload-replies")||"[]"));
        state.pendingSends=new Map(JSON.parse(sessionStorage.getItem("kindred-reload-sends")||"[]"));
        state.queueEdits=new Map(JSON.parse(sessionStorage.getItem("kindred-reload-queueEdits")||"[]"));
        state.draftModes=new Map(JSON.parse(sessionStorage.getItem("kindred-reload-draftModes")||"[]"));
        state.draftRecipients=new Map(JSON.parse(sessionStorage.getItem("kindred-reload-draftRecipients")||"[]"));
        resetPendingFilesAccount();
        for(const [id,files] of JSON.parse(sessionStorage.getItem("kindred-reload-files")||"[]"))pendingFiles.set(id,files.filter(f=>f.id&&!f.loading&&!f.error));
        restoreDraft();
      } catch {
        /* An invalid local draft cannot block connection. */
      }
      sessionStorage.removeItem("kindred-reload-replies");
      sessionStorage.removeItem("kindred-reload-drafts");
      sessionStorage.removeItem("kindred-reload-selection");
      sessionStorage.removeItem("kindred-reload-sends");
      sessionStorage.removeItem("kindred-reload-files");
      sessionStorage.removeItem("kindred-reload-queueEdits");
      sessionStorage.removeItem("kindred-reload-draftModes");sessionStorage.removeItem("kindred-reload-draftRecipients");sessionStorage.removeItem("kindred-reload-questionDrafts");
    }
    state.bot =
      bots.find((b) => b.id === state.bot?.id && !profile(b).archived) ||
      bots.find((b) => b.id===primaryBotId()) ||
      bots.find((b) => !profile(b).archived) ||
      null;
    if (
      state.screenBotId &&
      (!bots.some((b) => b.id === state.screenBotId && !profile(b).archived) ||
        (!$('computer-panel').hidden && !chatScreenBots().some(b=>b.id===state.screenBotId)))
    ) {
      state.screenBotId = chatScreenBots()[0]?.id || "";
      if (!$("computer-panel").hidden)
        setTimeout(() => perform(connectDesktop), 0);
    }
    renderSidebar();
    renderHeader();
    syncArtifactRoute();
    renderingId=currentConversationId();await renderChat(force,'sync',signal);
    if (!$("details-panel").hidden && state.view === "details") renderDetails();
    updateDesktopState();
    if(!$("computer-panel").hidden){renderScreenPicker();renderComputerRoutines();}
    updateReactions();
    scheduleReadReceipt();
  } catch(error) {
    if(signal.aborted||error==='foreground-refresh'||error==='pagehide')return;
    failConversationOpening(renderingId||currentConversationId(),error);
    throw error;
  } finally {
    if(state.refreshController===controller)state.refreshController=null;
    state.refreshing = false;
    settled();
    if (state.pendingRefresh) {
      state.pendingRefresh = false;
      await refresh(true);
    }
  }
}
const avatarCache = new Map(),
  botArrivals = new Map();
function delegationContext(run) {
  if(!run?.delegation||!['queued','running','awaiting_user','awaiting_approval','completed'].includes(run.status))return null;
  if(run.status==='completed'&&!run.delegation.waiting_on_bot_ids?.length)return null;
  const requesterBot=state.bots.find(b=>b.id===run.delegation.requester_bot_id);
  const target=state.chats.find(c=>c.id===run.delegation.source_chat_id&&!c.archived&&!c.bot_only)||state.chats.find(c=>c.id==='dm-'+requesterBot?.id&&!c.archived&&!c.bot_only);
  const requester=target&&requesterBot,waiting=run.status==='completed';
  let caption=requester?(run.status==='queued'&&!run.delegation.resuming?'Queued for ':'Working for ')+requester.name:(run.status==='queued'&&!run.delegation.resuming?'Queued for another bot':'Working on a task for another bot');
  const children=waiting?(run.delegation.waiting_on_bot_ids||[]):[];
  if(children.length){const names=children.map(id=>state.bots.find(b=>b.id===id)?.name||'another bot');caption+=' · waiting on '+(names.length>2?names.length+' bots':names.join(' and '));}
  return {run,target:requester?target:null,name:requester?.name||'',waiting,caption};
}
function helperWork(botId){return state.allRuns.filter(r=>r.bot_id===botId&&delegationContext(r)).sort((a,b)=>(a.status==='queued')-(b.status==='queued')||a.created-b.created).map(delegationContext)[0];}
function visibleActivityRun(run) {
  if(backgroundMonitor(run))return false;
  return !!delegationContext(run) || !run.chat_id || run.chat_id.startsWith('dm-') || visibleGroupWorkers([run]).length>0;
}
// A tool loop reports a new step every second or so: a command starts, its
// result arrives, then the model is called again. Showing every hop makes the
// status text and avatar flicker. A new step appears once it has lasted
// STEP_SETTLE_MS, or once the step on screen has had STEP_HOLD_MS. Waiting
// states, failures to connect and new runs still appear at once.
const steadyActivities=new Map(),STEP_SETTLE_MS=1500,STEP_HOLD_MS=6000;
function liveActivity(id) {
  const raw=state.activities[id];
  const flowing=raw?.status==='running'&&!raw.awaiting&&raw.local?.phase!=='awaiting_approval'&&raw.provider_retry?.phase!=='retrying'&&!raw.offline&&!raw.reconnecting;
  if(!flowing){steadyActivities.delete(id);return raw;}
  const now=Date.now(),step=JSON.stringify([raw.shape,raw.label,raw.model_progress_state]);
  let held=steadyActivities.get(id);
  if(!held||held.runId!==raw.run_id){
    steadyActivities.set(id,{runId:raw.run_id,step,since:now,latest:step,latestSince:now,shown:raw});
    return raw;
  }
  if(held.latest!==step){held.latest=step;held.latestSince=now;}
  if(held.step!==step&&(now-held.latestSince>=STEP_SETTLE_MS||now-held.since>=STEP_HOLD_MS)){held.step=step;held.since=now;}
  if(held.step===step){held.shown=raw;return raw;}
  const {shape,label,model_progress_state}=held.shown;
  return {...raw,shape,label,model_progress_state};
}
function botActivity(id) {
  const activity=liveActivity(id);
  const run=state.allRuns.find(r=>r.id===activity?.run_id)||state.allRuns.find(r=>r.bot_id===id&&active(r));
  if(backgroundMonitor(run))return;
  return run&&!visibleActivityRun(run)?{...activity,status:'idle',shape:'idle',label:''}:activity;
}
function reaction(id) {
  return activityState(
    {...botActivity(id),stale:!!(state.activityReadAt&&Date.now()-state.activityReadAt>15000)},
    Date.now() / 1000,
    Math.max(state.attention.bots[id]?.last_active_at||0,(botArrivals.get(id)||0)/1000),
  );
}
function buddy(b, size, busy = false, key = "") {
  const signature = JSON.stringify(portrait(b));
  let avatar = key ? avatarCache.get(key) : null;
  if (!avatar || avatar.dataset.profile !== signature) {
    const previous=avatar;
    avatar = previous?updateCharacter(previous,portrait(b),size):character(portrait(b), size, busy);
    avatar.dataset.profile = signature;
    if (b) avatar.dataset.botId = b.id;
    if (b) setActivity(avatar, reaction(b.id).action, { ...reaction(b.id),immediate: true,startedAt:(state.activities[b.id]?.run_created_at??state.activities[b.id]?.started_at)*1000 });
    if (b && botArrivals.has(b.id) && Date.now()-botArrivals.get(b.id)<1150) arriveCharacter(avatar,botArrivals.get(b.id));
    else if (avatar.dataset.tribute && previous && previous.dataset.tribute!==avatar.dataset.tribute) revealCharacter(avatar);
    else if (key.startsWith("work-") && !avatar.dataset.tribute) arriveCharacter(avatar);
    if (key) avatarCache.set(key, avatar);
  }
  if(b && /^(nav|pin|header)-/.test(key)) {
    avatar.classList.add('has-presence');
    avatar.classList.toggle('is-online',reaction(b.id).online);
    avatar.title=reaction(b.id).online?'Recently active':'Resting';
  }
  return avatar;
}
// Sidebar and header stacks pass a cache prefix so routine rebuilds keep each
// avatar's live pose instead of restarting it.
function participantStack(chat,variant='row',cache='') {
  if(chat.shared){const stack=node('span','participant-stack participant-stack-'+variant),members=chat.participants||[];stack.dataset.slots=String(Math.min(members.length,3));stack.setAttribute('aria-label',members.map(m=>m.name).join(', '));for(const m of members.slice(0,3))stack.append(serverChatsUI.avatar(m,variant==='tile'?30:22));if(members.length>3)stack.append(node('span','participant-more','+'+(members.length-3)));return stack;}
  const stack=node('span','participant-stack participant-stack-'+variant);
  const members=chat.members.map(id=>state.bots.find(b=>b.id===id)).filter(Boolean),limit=2;
  stack.dataset.slots=String((chat.bot_only?0:1)+Math.min(members.length,limit)+(members.length>limit?1:0));
  stack.setAttribute('aria-label',[...(chat.bot_only?[]:[state.general.name||'You']),...members.map(b=>b.name)].join(', '));
  if(!chat.bot_only){const user=node('span','participant-user',personInitials(state.general.name));user.title=state.general.name||'You';stack.append(user);}
  for(const bot of members.slice(0,limit)){
    const avatar=buddy(bot,variant==='tile'?30:variant==='header'?20:22,false,cache&&`${cache}-${chat.id}-${bot.id}`);avatar.classList.add('participant-bot');stack.append(avatar);
  }
  if(members.length>limit){const count=node('span','participant-more','+'+(members.length-limit));count.title=members.slice(limit).map(b=>b.name).join(', ');stack.append(count);}
  return stack;
}
function senderName(bot,avatar) {
  const name=node('strong','message-sender-name',bot.name),color=avatar.style.getPropertyValue('--bot-fill');
  if(!/^#[a-f\d]{6}$/i.test(color)||avatar.classList.contains('adaptive-white'))return name;
  const rgb=[1,3,5].map(i=>parseInt(color.slice(i,i+2),16)),luminance=values=>values.map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;}).reduce((n,v,i)=>n+v*[.2126,.7152,.0722][i],0);
  for(const theme of ['dark','light']){
    let result=rgb;
    for(let amount=0;amount<=1;amount+=.025){result=rgb.map(v=>Math.round(v+((theme==='dark'?255:0)-v)*amount));const lum=luminance(result),contrast=theme==='dark'?(lum+.05)/.05:1.05/(lum+.05);if(contrast>=4.5)break;}
    name.style.setProperty('--sender-'+theme,`rgb(${result.join(',')})`);
  }
  return name;
}
// The live face stays mounted. Coalesce brief provider phases so the caption and wave settle together.
function settleWorkPresentation(label,caption,phase,immediate=false) {
  const signature=JSON.stringify([caption,phase]);
  const apply=()=>{
    clearTimeout(label._workTimer);label._workTimer=null;label._workPending=null;
    label._workSignature=signature;
    let text=label.querySelector('.work-caption');
    if(!text){text=node('span','work-caption');label.replaceChildren(text);}
    if(text.textContent!==caption){
      label._workTextMotion?.finish();text.textContent=caption;
      if(label.isConnected&&!chatMotionReduced())label._workTextMotion=trackMotion(text.animate([{opacity:.55},{opacity:1}],{duration:140,easing:'ease-out'}),140,()=>{label._workTextMotion=null;});
    }
    text.title=caption;
    const line=label.closest('[data-work-line]');
    if(line){line.dataset.phase=phase;line.setAttribute('aria-label',caption||'Working');}
  };
  if(signature===label._workSignature){clearTimeout(label._workTimer);label._workTimer=null;label._workPending=null;return;}
  if(!label.isConnected||!label._workSignature||immediate){apply();return;}
  if(label._workPending===signature)return;
  clearTimeout(label._workTimer);label._workPending=signature;
  label._workTimer=setTimeout(()=>{if(label.isConnected)apply();else {label._workTimer=null;label._workPending=null;}},220);
}
function workPulse(){
  const dots=node('span','work-phase-dots');
  dots.setAttribute('aria-hidden','true');
  for(let i=0;i<3;i++)dots.append(node('i'));
  return dots;
}
function workLine(bot, run, {secondary = false} = {}) {
  const line = node('div', secondary ? 'work-line collaboration-wait-row' : 'work-line in-chat-work');
  line.tabIndex=0;line.dataset.workLine=run.id;
  const label=node('span','work-label');
  label.dataset.activityLabel=run.bot_id;label.dataset.workRun=run.id;
  if(secondary)line.append(buddy(bot,24,false),label);
  else {
    // Keep one live face mounted as a turn changes phase or layout.
    const slot=node('span','work-visual'),copy=node('span','work-copy'),status=node('span','work-status');
    slot.setAttribute('aria-hidden','true');slot.append(buddy(bot,32,true));
    status.append(workPulse(),label);
    copy.append(node('strong','work-name',bot.name),status);
    line.append(slot,copy);
  }
  line.append(taskStopButton(bot,run));updateWorkLabel(label);applySteerPause(line);
  return line;
}
// When a steered message reaches a running task, its working bubbles stop for
// a beat and start again, like someone pausing mid-reply to read a new text.
const steerPauses=new Map(),STEER_PAUSE_MS=950;
function applySteerPause(line) {
  const id=line.dataset.workLine,at=steerPauses.get(id);if(!at)return;
  const age=Date.now()-at;if(age>=STEER_PAUSE_MS){steerPauses.delete(id);return;}
  if(line._steerAt===at||chatMotionReduced())return;line._steerAt=at;line.dataset.steerPause='';
  const frames=[{opacity:1,transform:'scale(1)'},{opacity:0,transform:'scale(.55)',offset:.22},{opacity:0,transform:'scale(.55)',offset:.58},{opacity:1,transform:'scale(1.08)',offset:.82},{opacity:1,transform:'scale(1)'}];
  for(const target of [line.querySelector('.work-visual'),line.querySelector('.work-status')||line.querySelector('.work-label')])target?.animate(frames,{duration:STEER_PAUSE_MS,delay:-age,easing:'ease-in-out'});
  setTimeout(()=>delete line.dataset.steerPause,STEER_PAUSE_MS-age);
}
function taskStopButton(bot,run,symbol='close') {
  const stopping=run.status==='cancelling'||stoppingTasks.has(run.id);
  const stop=button('',async()=>{
    if(stoppingTasks.has(run.id)||run.status==='cancelling')return;
    stoppingTasks.add(run.id);stop.disabled=true;
    try{await api('/runs/'+run.id+'/cancel','POST',{});}
    catch(error){stoppingTasks.delete(run.id);stop.disabled=false;throw error;}
    stop.classList.add('is-stopping');stop.setAttribute('aria-label','Stopping task for '+bot.name);stop.title='Stopping…';
    notice('Stop requested. Waiting for the task and its in-flight command to finish stopping.');
    try{await refresh(true);}
    catch(error){notice('Stop requested, but task status could not refresh. '+error.message,true);}
  },'icon-button work-stop',symbol);
  stop.disabled=stopping;stop.dataset.run=run.id;
  const stopClick=stop.onclick;
  stop.onclick=async()=>{await stopClick();stop.disabled=stoppingTasks.has(run.id)||run.status==='cancelling';};
  stop.classList.toggle('is-stopping',stopping);stop.title=stopping?'Stopping…':'Stop this task';stop.setAttribute('aria-label',(stopping?'Stopping task for ':'Stop task for ')+bot.name);
  return stop;
}
function elapsedTime(seconds) {
  const n=Math.max(0,Math.floor(seconds));
  return n<60?`${n}s`:n<3600?`${Math.floor(n/60)}m${String(n%60).padStart(2,'0')}s`:`${Math.floor(n/3600)}h${String(Math.floor(n%3600/60)).padStart(2,'0')}m`;
}
function queuedWork(botId,chatId) {
  const runs=state.allRuns.filter(r=>r.bot_id===botId);
  const queued=runs.filter(r=>r.status==='queued').sort((a,b)=>a.created-b.created);
  const pause=pausedScreens().find(p=>p.bot_id===botId);
  // Dispatch is bot-wide; filter by conversation only after identifying the starting run.
  const helping=helperWork(botId),starting=!pause&&!runs.some(active)&&!helping?.waiting&&!helping?.run.delegation.resuming?queued[0]:null;
  return {pause,starting,waiting:queued.filter(r=>r.id!==starting?.id&&(!chatId||r.chat_id===chatId)).length};
}
const WORKING_STATUS='Working',THINKING_STATUS='Thinking it through';
function updateWorkLabel(label) {
  const a=liveActivity(label.dataset.activityLabel)||{},r=reaction(label.dataset.activityLabel);
  const age=state.activityReadAt?(Date.now()-state.activityReadAt)/1000:0,stale=age>15;
  const now=a.server_time?(a.server_time+(stale?0:age)):Date.now()/1000;
  const current=a.run_id===label.dataset.workRun || !a.run_id;
  const run=state.allRuns.find(r=>r.id===label.dataset.workRun)||state.details.get(label.dataset.workRun)?.run;
  const pending=run?.status==='queued'&&!(current&&a.status==='running');
  const queue=queuedWork(label.dataset.activityLabel);
  const starting=pending&&queue.starting?.id===run.id;
  // The first scheduler hop is part of sending, not a queue behind other work.
  label.hidden=!!(starting&&!run?.delegation&&!stale&&now-run.created<10);
  const retry=current&&run?.status==='running'&&a.provider_retry?.phase==='retrying'&&a.provider_retry.scope!=='routine'?a.provider_retry:null;
  label.classList.toggle('provider-retrying',!!retry&&!stale);
  if(retry&&!stale){
    clearTimeout(label._workTimer);label._workSignature=null;label._workPending=null;
    if(label.closest('[data-work-line]'))label.closest('[data-work-line]').dataset.phase='avatar';
    label.hidden=false;label.classList.remove('working-glimmer');
    if(label.dataset.providerRetry===String(retry.attempt))return;
    label.dataset.providerRetry=String(retry.attempt);
    const dots=node('span','provider-retry-dots');dots.setAttribute('aria-hidden','true');for(let i=0;i<3;i++)dots.append(node('span','','.'));
    label.replaceChildren(node('span','',`Connection issue - retrying (${retry.attempt}/5)`),dots);continueLoops(label);
    label.title='Retrying the same provider. Completed work is preserved.';return;
  }
  delete label.dataset.providerRetry;
  const delegation=delegationContext(run),helping=helperWork(label.dataset.activityLabel);
  let caption=pending?(queue.pause?'Waiting for control':starting?'Waiting to start':helping?.name?'Waiting for '+(state.bots.find(b=>b.id===run.bot_id)?.name||'this bot')+' to finish work for '+helping.name:'Waiting for the current task'):current?r.label:'Waiting for the current task';
  // The running turn can arrive a poll before its activity. Avoid showing
  // the idle avatar's fallback caption on an active reply.
  if(current&&run?.status==='running'&&!a.label)caption=a.shape==='think'?THINKING_STATUS:WORKING_STATUS;
  if(run?.status==='awaiting_user'&&pendingHumanTask(run.bot_id)&&!pending)caption='Needs you';
  if(delegation)caption=delegation.caption+(!delegation.waiting&&!run.delegation.resuming&&caption&&!['Working','Idle','Resting'].includes(caption)?' · '+caption:'');
  const lost=activityConnectionLost();
  const thinking=current&&run?.status==='running'&&a.status==='running'&&a.shape==='think'&&a.model_progress_state!=='writing'&&!a.awaiting&&!stale&&!lost&&!a.offline&&!a.reconnecting&&!delegation;
  const urgent=lost||stale||pending||run?.status!=='running'||!!a.awaiting||r.action==='waiting'||r.action==='worry';
  // Writing is provisional until a reply arrives. Do not surface a
  // speculative “Typing…” label between tool calls and the actual answer.
  const writing=current&&run?.status==='running'&&a.shape==='think'&&a.model_progress_state==='writing'&&!urgent;
  if(writing)caption=label.querySelector('.work-caption')?.textContent||THINKING_STATUS;
  if(run?.status==='completed'&&run.output?.trim())caption=label.querySelector('.work-caption')?.textContent||'Preparing a response';
  settleWorkPresentation(label,lost?'Connection lost · last known: '+(caption||'Waiting to start'):caption,writing?(label.closest('[data-work-line]')?.dataset.phase||'dots'):thinking?'dots':'avatar',urgent);
  let timer=label.querySelector('.work-timer');
  if(!timer){timer=node('time','work-timer');timer.title='Elapsed time in this step';label.append(timer);}
  timer.textContent=elapsedTime(now-(current?(a.started_at||now):now));
  label.classList.toggle('working-glimmer',!stale&&a.status==='running'&&r.action!=='waiting'&&r.action!=='worry');
  continueLoops(label);
  label.title=activityConnectionLost()?'The server has not confirmed new activity. The timer is paused at the last received status.':a.run_created_at?'Task elapsed: '+elapsedTime(now-a.run_created_at):'';
}
function clientFocused(){return document.hasFocus()||(window.__KINDRED_MOBILE_PLATFORM==='ios'&&window.__KINDRED_NATIVE_COMPOSER_FOCUSED===true);}
// A tap on native iOS glass leaves the web view unfocused while the app is in
// front, so motion there follows visibility alone. Read receipts still use clientFocused.
function motionFocused(){return clientFocused()||window.__KINDRED_MOBILE_PLATFORM==='ios';}
const chatMotionReduced=()=>document.hidden||!motionFocused()||document.documentElement.dataset.motion==='off'||matchMedia('(prefers-reduced-motion: reduce)').matches;
const REPLY_ARRIVAL_MS=240, PROGRESS_ARRIVAL_MS=220;
function prepareChatPresentation(entry,runs,messages,mode) {
  entry.replyArrivals??=new Map();entry.progressArrivals??=new Map();
  const sameView=state.renderedChatId===entry.id,now=Date.now();
  const animate=sameView && !entry.hasAfter && chatScroll.follow && !chatMotionReduced();
  const candidates=runs.filter(r=>r.chat_id===entry.id && !isMonitorRun(r) && (active(r)||r.status==='queued'));
  const workerBots=new Set();
  const workers=candidates.sort((a,b)=>Number(active(b))-Number(active(a))||a.created-b.created).filter(r=>{if(workerBots.has(r.bot_id))return false;workerBots.add(r.bot_id);return true;});
  for(const [id,prior] of entry.workingRuns||[]) {
    const current=runs.find(r=>r.id===id && r.chat_id===entry.id);
    if(current?.status!=='completed'||isMonitorRun(current))continue;
    // Question handoffs and quiet completions deliberately have no final reply.
    // Do not retain their worker while waiting for a message that will never exist.
    const events=state.details.get(id)?.events||[];
    const silent=!current.error && (!current.output?.trim() || quietCompletionMarker(current.output) || events.some(e=>e.kind==='question_wait' || (e.kind==='tool_result' && e.body?.tool==='finish_quietly' && e.body?.failed===false)));
    if(silent){avatarCache.delete('work-'+id);continue;}
    // The run feed and message page are fetched separately. Keep a written
    // result's presence until that reply has actually reached visible history.
    const delivered=messages.some(m=>m.run_id===id && (m.kind==='result'||(current.output&&m.text===current.output)));
    if(!delivered){if(!workers.some(r=>r.bot_id===prior.bot_id))workers.push(prior);continue;}
    // Arrival replaces activity in the same render. The reply's short rise
    // supplies the handoff; no disappearing avatar covers the answer or leaves
    // a second empty row behind it.
  }
  entry.workingRuns=new Map(workers.map(r=>[r.id,r]));
  // A user message newly delivered into a running task is a steer pickup.
  const pickups=new Set();for(const m of messages)if(m.sender==='user')for(const d of m.delivery||[])if(d.into_run_id)pickups.add(m.seq+':'+d.into_run_id);
  if(entry.steerPickups&&sameView)for(const key of pickups)if(!entry.steerPickups.has(key)){const run=key.slice(key.indexOf(':')+1);if(workers.some(r=>r.id===run&&active(r))){steerPauses.set(run,now);requestAnimationFrame(()=>{for(const line of document.querySelectorAll('[data-work-line]'))applySteerPause(line);});}}
  entry.steerPickups=pickups;
  if(animate && mode==='sync' && entry.renderedIds)for(const m of messages){
    if(entry.renderedIds.has(m.seq)||m.created<entry.latestRenderedTime)continue;
    if(ordinaryMessageArrival(m))entry.replyArrivals.set(m.seq,now);
    else if(!entry.historyChanged&&m.kind==='assistant'&&isProgressMember(m)&&!m.approval&&!m.question)entry.progressArrivals.set(m.seq,now);
  }
  for(const [seq,at] of entry.progressArrivals)if(now-at>=PROGRESS_ARRIVAL_MS||!animate||mode!=='sync'||entry.historyChanged)entry.progressArrivals.delete(seq);
  for(const [seq,at] of entry.replyArrivals)if(now-at>=REPLY_ARRIVAL_MS || !animate)entry.replyArrivals.delete(seq);
  entry.renderedIds=new Set(messages.map(m=>m.seq));entry.latestRenderedTime=Math.max(0,...messages.map(m=>m.created));
  return workers;
}
// Only ordinary conversation bubbles enter. Long-job progress, reviews and
// cards retain their own presentation and never replay as a new chat message.
function ordinaryMessageArrival(message) {
  return ['message','assistant','result'].includes(message.kind)
    && message.sender!=='system' && !isProgressMember(message)
    && !message.approval && !message.question && !message.status_notice;
}
// An arrival plays once, from its first painted frame. Render work between
// receipt and paint (notably the iOS bridge) would otherwise consume most of
// a short entrance before it is ever seen; long-stale arrivals stay still.
const ARRIVAL_LATE_MS=900;
function revealReply(group,at) {
  if(at==null || chatMotionReduced())return;
  const row=group.querySelector(':scope > .message-row'),elapsed=0;
  if(!row||Date.now()-at>=ARRIVAL_LATE_MS||group._replyArrival)return;
  group.classList.add('reply-arriving');
  // Move only the painted row. Scroll anchors measure the group's client rect;
  // moving that wrapper makes a mid-arrival reading gesture save the temporary
  // offset, then scroll the entire transcript as the entrance settles.
  const effect=row.animate([{transform:'translateY(12px)'},{transform:'translateY(0)'}],{duration:REPLY_ARRIVAL_MS,easing:'cubic-bezier(.23,1,.32,1)',fill:'both',id:'reply-arrival'});
  effect.currentTime=elapsed;
  group._replyArrival=trackMotion(effect,REPLY_ARRIVAL_MS-elapsed,()=>{group._replyArrival=null;group.classList.remove('reply-arriving');});
}
// Animate the painted row, not its measured transcript wrapper. Reading
// anchors and layout height therefore stay fixed throughout the entrance.
function revealProgressNote(group,at){
  if(at==null||chatMotionReduced()||group.hidden||group.hasAttribute('data-task-commentary'))return;
  const row=group.querySelector(':scope > .message-row'),elapsed=0;
  if(!row||Date.now()-at>=ARRIVAL_LATE_MS||group._progressArrival)return;
  const effect=row.animate([{opacity:.45,transform:'translateY(8px)'},{opacity:1,transform:'translateY(0)'}],{duration:PROGRESS_ARRIVAL_MS,easing:'cubic-bezier(.23,1,.32,1)',fill:'both',id:'progress-note-arrival'});
  effect.currentTime=elapsed;
  group._progressArrival=trackMotion(effect,PROGRESS_ARRIVAL_MS-elapsed,()=>{group._progressArrival=null;});
}
let lastSidebarMinute=0;
function updateReactions() {
  const minute=Math.floor(Date.now()/60000);
  if(lastSidebarMinute!==minute){
    lastSidebarMinute=minute;
    for(const stamp of document.querySelectorAll('#bots .bot-time[data-chat-time]'))updateChatTime(stamp,Date.now()/1000);
  }
  updateHeadingStatus();
  for(const preview of document.querySelectorAll("[data-sidebar-activity],[data-sidebar-chat]"))updateSidebarActivity(preview);
  for (const avatar of document.querySelectorAll(".character[data-bot-id]")) {
    const r = reaction(avatar.dataset.botId);
    if(avatar.classList.contains('has-presence')){avatar.classList.toggle('is-online',r.online);avatar.title=r.online?'Recently active':'Resting';}
    const stale=state.activityReadAt&&Date.now()-state.activityReadAt>15000;
    if(avatar.closest('.archive-burial')||avatar.dataset.avatarPreview==='true')continue;
    setActivity(avatar, r.action,{...r,startedAt:(state.activities[avatar.dataset.botId]?.run_created_at??state.activities[avatar.dataset.botId]?.started_at)*1000});
    syncCharacter(avatar);
  }
  for(const label of document.querySelectorAll('[data-task-status-run]'))updateTaskStatus(label);
  for(const timer of document.querySelectorAll('[data-group-started]'))timer.textContent=elapsedTime(Math.max(0,Date.now()/1000-Number(timer.dataset.groupStarted)));
  for (const label of document.querySelectorAll("[data-activity-label]")) {
    if(label.dataset.workRun){updateWorkLabel(label);continue;}
    const r = reaction(label.dataset.activityLabel);
    label.textContent =
      r.action === "idle" && label.dataset.idlePreview
        ? label.dataset.idlePreview
        : (label.dataset.activityPrefix || "") + r.label;
  }
  for (const [key, avatar] of avatarCache) {
    if (
      !avatar.isConnected &&
      (key.startsWith("work-") || key.startsWith("helper-")) &&
      !state.allRuns.some(
        (r) => [`work-${r.id}`, `helper-${r.id}`].includes(key) && (active(r) || r.status === "queued"),
      )
    )
      avatarCache.delete(key);
  }
}
let pinPreview, pinPreviewTimer;
function hidePinPreview() {
  clearTimeout(pinPreviewTimer);
  pinPreview?.remove();
  pinPreview = null;
}
function attachPinPreview(tile, name, latest, fallback) {
  // iOS supplies a long-press menu. A synthetic mouseenter before the tap
  // would otherwise place the tooltip over the row being activated.
  if(window.__KINDRED_MOBILE_PLATFORM==='ios'||!matchMedia('(hover:hover) and (pointer:fine)').matches)return;
  const show = () => {
    if(pinDrag)return;
    hidePinPreview();
    const preview = node("div", "pin-preview");
    preview.id = "pin-preview";
    preview.setAttribute("role", "tooltip");
    const head = node("div", "pin-preview-heading");
    head.append(node("strong", "", name));
    if (latest?.created) head.append(node("span", "muted", listTime(latest.created)));
    const sender = latest?.sender === "user" ? "You" : state.bots.find(b => b.id === latest?.sender)?.name;
    preview.append(head, node("p", "", (sender ? sender + ": " : "") + plain(latest?.text || fallback || "Say hello.")));
    document.body.append(preview);
    const bounds = tile.getBoundingClientRect(), width = preview.offsetWidth;
    preview.style.left = Math.max(8, Math.min(innerWidth - width - 8, bounds.right + 8)) + "px";
    preview.style.top = Math.max(8, Math.min(innerHeight - preview.offsetHeight - 8, bounds.top)) + "px";
    preview.onmouseenter = () => clearTimeout(pinPreviewTimer);
    preview.onmouseleave = () => { pinPreviewTimer = setTimeout(hidePinPreview, 100); };
    pinPreview = preview;
  };
  tile.onmouseenter = show;
  tile.onfocus = show;
  tile.onmouseleave = () => { pinPreviewTimer = setTimeout(hidePinPreview, 100); };
  tile.onblur = hidePinPreview;
  tile.addEventListener("click", hidePinPreview);
}
document.addEventListener("keydown", e => { if (e.key === "Escape") hidePinPreview(); });
window.addEventListener("resize", hidePinPreview);
let pinDrag=null;
const pinnedOrderKey='kindred-pinned-conversation-order';
function pinnedOrder(){try{const saved=JSON.parse(localStorage.getItem(pinnedOrderKey)||'[]');return Array.isArray(saved)?saved.filter(k=>typeof k==='string'):[];}catch{return [];}}
function sortPinnedEntries(){
  const area=$('pinned-bots'),order=pinnedOrder(),rank=k=>{const i=order.indexOf(k);return i<0?Infinity:i;};
  [...area.children].sort((a,b)=>rank(a.dataset.pinKey)-rank(b.dataset.pinKey)).forEach(n=>area.append(n));
}
function clearPinDrag(){pinDrag=null;document.querySelectorAll('.pin-dragging,.pin-drop-before,.pin-drop-after').forEach(n=>n.classList.remove('pin-dragging','pin-drop-before','pin-drop-after'));}
function reorderPin(source,target,after){
  const existing=pinnedOrder(),keys=[...new Set([...existing,...[...$('pinned-bots').children].map(n=>n.dataset.pinKey)])];
  const order=keys.filter(k=>k!==source),index=order.indexOf(target);if(index<0)return;
  order.splice(index+(after?1:0),0,source);
  try{localStorage.setItem(pinnedOrderKey,JSON.stringify(order));}catch{notice('Could not save pinned order.',true);return;}
  const places=sidebarPlaces();sortPinnedEntries();glideSidebar(places);
}
function enablePinReordering(wrap,control,key){
  wrap.dataset.pinKey=key;let suppressClick=false;
  control.addEventListener('click',e=>{if(suppressClick){e.preventDefault();e.stopImmediatePropagation();}},true);
  control.addEventListener('pointerdown',e=>{
    if(e.pointerType==='touch'||e.button!==0||wrap.parentElement!==$('pinned-bots'))return;
    const x=e.clientX,y=e.clientY;let moved=false,target=null,after=false;
    pinDrag=key;control.setPointerCapture(e.pointerId);
    const move=event=>{
      if(event.pointerId!==e.pointerId)return;
      if(!moved&&Math.hypot(event.clientX-x,event.clientY-y)<6)return;
      moved=true;suppressClick=true;hidePinPreview();wrap.classList.add('pin-dragging');
      document.querySelectorAll('.pin-drop-before,.pin-drop-after').forEach(n=>n.classList.remove('pin-drop-before','pin-drop-after'));
      target=document.elementFromPoint(event.clientX,event.clientY)?.closest('.pinned-entry');
      if(target===wrap||target?.parentElement!==$('pinned-bots')){target=null;return;}
      const box=target.getBoundingClientRect();after=event.clientY>box.top+box.height/2;
      target.classList.add(after?'pin-drop-after':'pin-drop-before');
    };
    const finish=event=>{
      if(event.pointerId!==undefined&&event.pointerId!==e.pointerId)return;
      if(event.type==='keydown'&&event.key!=='Escape')return;
      if(event.type==='pointerup'&&moved&&target)reorderPin(key,target.dataset.pinKey,after);
      clearPinDrag();control.removeEventListener('pointermove',move);control.removeEventListener('pointerup',finish);control.removeEventListener('pointercancel',finish);control.removeEventListener('lostpointercapture',finish);document.removeEventListener('keydown',finish);
      if(control.hasPointerCapture(e.pointerId))control.releasePointerCapture(e.pointerId);
      setTimeout(()=>{suppressClick=false;state.navKey='';renderSidebar();},0);
    };
    control.addEventListener('pointermove',move);control.addEventListener('pointerup',finish);control.addEventListener('pointercancel',finish);control.addEventListener('lostpointercapture',finish);document.addEventListener('keydown',finish);
  });
}
function sidebarEntry(control, item, kind, pinned) {
  const wrap = node("div", pinned ? "pinned-entry" : "nav-entry");
  const preview=control.querySelector('.bot-preview');
  if(preview){
    preview.id='sidebar-preview-'+kind+'-'+encodeURIComponent(item.id);
    control.setAttribute('aria-describedby',preview.id);
  }
  const showMenu = kind === 'bots' ? showBotMenu : showChatMenu;
  const more = iconButton('more', `Actions for ${item.name}`, () => {
    const bounds = more.getBoundingClientRect();
    showMenu(item, more, bounds.right, bounds.bottom + 6);
  });
  more.classList.add('nav-more');
  for (const target of [control, more]) {
    target.dataset.sidebarId = item.id;
    target.dataset.sidebarKind = kind;
    target.setAttribute('aria-haspopup', 'menu');
  }
  wrap.addEventListener('contextmenu', e => {
    e.preventDefault(); e.stopPropagation();
    showMenu(item, control, e.clientX, e.clientY);
  });
  wrap.addEventListener('keydown', e => {
    if (e.key !== 'ContextMenu' && !(e.shiftKey && e.key === 'F10')) return;
    e.preventDefault(); e.stopPropagation();
    const trigger = e.target === more ? more : control, bounds = trigger.getBoundingClientRect();
    showMenu(item, trigger, bounds.left + 8, bounds.bottom);
  });
  const toggle = iconButton("pin", `${pinned ? "Unpin" : "Pin"} ${item.name}`, async () => {
    await api(`/${kind}/${item.id}/pin`, "PUT", {pinned: !pinned});
    hidePinPreview();
    state.navKey = "";
    await refresh(true);
  });
  toggle.classList.add("nav-pin");
  toggle.setAttribute("aria-pressed", String(pinned));
  wrap.append(control, toggle, more);
  if(pinned)enablePinReordering(wrap,control,kind+':'+item.id);
  return wrap;
}
// The chat list deliberately omits connector receipts. Use the pending
// approvals feed for unopened chats, and the active page for newer outcomes.
function pendingEmail(chatId){
  const page=chatId===currentConversationId()?chatHistory.get(chatId):null;
  const messages=page&&!page.hasAfter?page.messages:[];
  const pending=card=>card?.email_send&&card.status==='pending';
  if(messages.some(m=>pending(m.connector_artifact)))return true;
  return state.approvals.some(a=>{
    const card=a.connector_artifact;
    if((a.status||'pending')!=='pending'||!pending(card))return false;
    if((card.chat_id||requestRun(a)?.chat_id)!==chatId)return false;
    return !messages.some(m=>m.connector_artifact?.id===card.id&&m.connector_artifact.revision>=card.revision);
  });
}
function botProgress(id,chatId){
  const runs=state.allRuns.filter(r=>r.bot_id===id&&(!chatId||!r.chat_id||r.chat_id===chatId)&&visibleActivityRun(r)),run=runs.find(r=>r.status==='running')||runs.find(active)||runs.find(r=>delegationContext(r)?.waiting)||runs.find(r=>r.status==='queued');
  const activity=botActivity(id)||{},stale=state.activityReadAt&&Date.now()-state.activityReadAt>15000;
  const labels={queued:'queued',awaiting_user:pendingHumanTask(id)?'Needs you':'waiting for you',awaiting_approval:'awaiting approval',cancelling:'stopping'};
  const steps={investigate:'searching',search:'searching',read:'reading',terminal:'running a command',hammer:'building',saw:'building',drill:'building',write:'writing'};
  const delegation=delegationContext(run),current=!!run&&activity.run_id===run.id;
  const phase=current?(activity.status==='awaiting_approval'||activity.local?.phase==='awaiting_approval'||activity.awaiting==='approval'?'awaiting approval':activity.status==='awaiting_user'||activity.awaiting==='user'?'waiting for you':activity.provider_retry?.phase==='retrying'&&activity.provider_retry.scope!=='routine'?'reconnecting':activity.shape==='think'?(activity.model_progress_state==='writing'?'replying':'thinking'):steps[activity.shape]):null;
  const label=run?(activityConnectionLost()?'Connection lost · last known: '+(delegation?.caption||phase||'working'):labels[run.status]&&!(run.status==='queued'&&run.delegation?.resuming)?(labels[run.status]+(delegation?' · '+delegation.caption:'')):delegation?.caption||phase||'working'):(activity.commands?(activityConnectionLost()?'reconnecting':`${activity.commands} command${activity.commands===1?'':'s'} running`):'');
  // Dots indicate fresh reasoning, not every kind of unfinished work. A
  // waiting approval, helper handoff, tool call or stale snapshot stays still.
  const thinking=!!(run?.status==='running'&&activity.run_id===run.id&&activity.shape==='think'&&!['awaiting_approval','awaiting_user'].includes(activity.status)&&activity.model_progress_state!=='writing'&&!stale&&!activityConnectionLost()&&!activity.offline&&!activity.reconnecting&&!activity.awaiting&&activity.local?.phase!=='awaiting_approval'&&activity.provider_retry?.phase!=='retrying'&&!delegation);
  const offline=stale||activityConnectionLost()||activity.offline||activity.reconnecting;
  const needsYou=!!run&&!offline&&(run.status==='awaiting_user'||phase==='waiting for you');
  const review=needsYou||!!run&&!offline&&(run.status==='awaiting_approval'||phase==='awaiting approval');
  const live=!offline&&!review&&run?.status==='running'&&!delegation?.waiting&&phase!=='reconnecting';
  // The header and sidebar summarize ordinary work. Keep step descriptions
  // in the transcript, and preserve handoffs and last-known connection details.
  return {label:live&&!delegation?WORKING_STATUS:label,run,thinking,needsYou,tone:review?'review':live?'working':'idle',
    started:live&&current?(activity.run_created_at||activity.started_at):null};
}
function updateHeadingStatus(){
  const status=$('heading-status'),id=currentConversationId(),dm=id==='dm-'+state.bot?.id&&!!state.bot;
  let label='',tone='idle';
  if(pendingEmail(id)){
    label='Needs review';tone='review';
  }else if(dm){
    const progress=botProgress(state.bot.id,id);
    tone=progress.tone;
    if(tone==='working'){
      const minutes=progress.started?Math.floor((Date.now()/1000-progress.started)/60):0;
      label=WORKING_STATUS+(minutes>0?' · '+minutes+' min':'');
    }else if(tone==='review')label=progress.needsYou?'Needs you':'Needs review';
    else if(progress.run)label=progress.label[0].toUpperCase()+progress.label.slice(1);
  }else if(state.chat){
    const count=(state.chat.shared?state.chat.participants:state.chat.members)?.length;
    if(count)label=count+(count===1?' member':' members');
  }
  if(status.textContent===label&&status.dataset.tone===tone)return;
  status.dataset.tone=tone;status.hidden=!label;status.textContent=label;
  if(tone==='working')status.prepend(node('span','everyday-wave'));
}
function updateSidebarActivity(preview){
  const id=preview.dataset.sidebarActivity,chatId=preview.dataset.sidebarChat;
  const progress=id?botProgress(id):null;
  const draft=pendingEmail(chatId||'dm-'+id);
  const label=draft?'Review email draft':progress?.label;
  const tone=draft?'review':progress?.tone||'idle',thinking=!draft&&progress?.thinking;
  const key=JSON.stringify([label||preview.dataset.idlePreview,!!label,thinking,tone]);
  if(preview.dataset.activityText===key)return;
  preview.dataset.activityText=key;preview.dataset.tone=tone;
  preview.classList.toggle('is-working',!!label);preview.classList.toggle('needs-you',tone==='review');
  if(!label){preview.textContent=preview.dataset.idlePreview;return;}
  const text=node('span','sidebar-activity-label',label);
  if(thinking){
    const dots=node('span','sidebar-activity-dots is-moving');dots.setAttribute('aria-hidden','true');
    for(let i=0;i<3;i++)dots.append(node('span','','.'));
    preview.replaceChildren(dots,text);
  }else if(tone==='working')preview.replaceChildren(node('span','everyday-wave'),text);
  else preview.replaceChildren(text);
  continueLoops(preview);
}
const archivingBots=new Set();
// The sidebar is rebuilt as a whole. Keep keyboard focus on the equivalent
// control, and let rows that changed place glide there instead of jumping.
let sidebarQuery='';
const sidebarEntries=()=>[...document.querySelectorAll('#pinned-bots .pinned-entry,#bots .nav-entry')];
function sidebarKey(entry){const control=entry.querySelector(':scope>[data-sidebar-id]');return control?control.dataset.sidebarKind+':'+control.dataset.sidebarId:'';}
function sidebarPlaces(){return new Map(sidebarEntries().map(entry=>[sidebarKey(entry),entry.getBoundingClientRect()]));}
function sidebarFocus(){
  // Older webviews without :focus-visible restore any sidebar focus.
  const focused=document.activeElement,visible=()=>{try{return focused.matches(':focus-visible');}catch{return true;}};
  if(!focused?.closest||!visible())return null;
  const entry=focused.closest('#pinned-bots .pinned-entry,#bots .nav-entry');
  if(entry)return {key:sidebarKey(entry),index:[...entry.children].indexOf(focused)};
  return focused.matches('#bots .bot-chat-section>summary')?{section:true}:null;
}
function restoreSidebarFocus(focus){
  if(!focus||(document.activeElement&&document.activeElement!==document.body))return;
  const target=focus.section?$('bots').querySelector('.bot-chat-section>summary'):sidebarEntries().find(entry=>sidebarKey(entry)===focus.key)?.children[focus.index];
  target?.focus({preventScroll:true});
}
function glideSidebar(places){
  if(!places.size||!motionAllowed())return;
  for(const entry of sidebarEntries()){
    const to=entry.getBoundingClientRect(),from=places.get(sidebarKey(entry));
    if(!to.height||to.bottom<0||to.top>innerHeight||to.right<0||to.left>innerWidth)continue;
    let frames=[{opacity:0},{opacity:1}];
    if(from?.height){
      const dx=from.left-to.left,dy=from.top-to.top;
      if(Math.abs(dx)<1&&Math.abs(dy)<1)continue;
      // A long move (a chat rising to the top) settles in place rather than
      // sweeping across every row between.
      frames=Math.abs(dy)>to.height*2.5||Math.abs(dx)>to.width?[{opacity:0,transform:`translateY(${Math.sign(dy)*6}px)`},{opacity:1,transform:'none'}]:[{transform:`translate(${dx}px,${dy}px)`},{transform:'none'}];
    }
    trackMotion(entry.animate(frames,{duration:240,easing:'cubic-bezier(.2,.8,.2,1)'}),240);
  }
}
function primaryBotId(){
  const id=Object.hasOwn(state.status,'primary_bot_id')?state.status.primary_bot_id:state.general.primary_bot_id;
  return state.bots.some(b=>b.id===id&&!profile(b).archived)?id:null;
}
function primaryBotControl(bot){
  const primary=switchField('Use as primary bot',primaryBotId()===bot.id);
  primary.input.disabled=!!profile(bot).archived;
  primary.input.onchange=async()=>{
    const selected=primary.input.checked;primary.input.disabled=true;
    try{
      const value=await api('/primary-bot','PUT',{bot_id:selected?bot.id:null});
      state.statusEpoch=(state.statusEpoch||0)+1;state.status.primary_bot_id=value.bot_id;state.general.primary_bot_id=value.bot_id;
      state.navKey='';state.headerKey='';renderSidebar();renderHeader();
    }catch(error){primary.input.checked=primaryBotId()===bot.id;notice(error.message,true);}
    finally{primary.input.disabled=!!profile(bot).archived;}
  };
  return primary;
}
function primaryBotBadge(className='primary-bot-badge',decorative=false){
  const badge=node('span',className);badge.title='Primary bot';
  if(decorative)badge.setAttribute('aria-hidden','true');else{badge.setAttribute('aria-label','Primary bot');badge.setAttribute('role','img');}
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');
  const path=document.createElementNS(svg.namespaceURI,'path');path.setAttribute('d','m12 3.5 2.6 5.3 5.9.8-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.3-4.1 5.9-.8Z');path.setAttribute('fill','currentColor');path.setAttribute('stroke','currentColor');path.setAttribute('stroke-width','2');path.setAttribute('stroke-linejoin','round');svg.append(path);badge.append(svg);return badge;
}
function renderSidebar() {
  syncNotchActivity();
  if(archivingBots.size||pinDrag)return;
  const key = JSON.stringify([
    state.bots,
    state.general.name,state.general.separate_bot_chats,state.general.timezone,primaryBotId(),
    state.approvals.map(a=>[a.id,a.status,a.connector_artifact?.status]),
    Object.entries(state.attention.mutes||{}).map(([key,until])=>[key,until===-1||until>Date.now()/1000]),
    state.chats,
    Object.entries(state.attention.chats).map(([id,value])=>[id,value.unread]),
    state.chat?.id,
    state.allRuns.map((r) => [r.id, r.status, r.output.slice(-400),r.error,r.activity_started,r.delegation]),
    state.bot?.id,
    $("search").value,
  ]);
  if (key === state.navKey) return;
  state.navKey = key;
  hidePinPreview();
  const q = $("search").value.toLowerCase().trim(),
    visible = state.bots
      .filter((b) => !profile(b).archived)
      .filter(
        (b) =>
          !q ||
          [
            b.name,
            profile(b).label,
            profile(b).description,
            ...state.allRuns
              .filter((r) => r.bot_id === b.id && !isMonitorRun(r))
              .map((r) => r.prompt + " " + r.output),
          ]
            .join(" ")
            .toLowerCase()
            .includes(q),
      );
  const recents=[];
  const coordinationOpen=$("bots").querySelector(".bot-chat-section")?.open??false;
  const places=q===sidebarQuery?sidebarPlaces():new Map(),focus=sidebarFocus();
  const list=$("bots"),pins=$("pinned-bots"),scroll=q===sidebarQuery?list.scrollTop:0;
  sidebarQuery=q;
  pins.replaceChildren();list.replaceChildren(pins);
  const coordination=node("details","bot-chat-section"),coordinationBody=node("div","bot-chat-list");
  const summary=node("summary");summary.append(icon('bot',16),node("span","","Bot conversations"));
  coordination.open=coordinationOpen;coordination.append(summary,coordinationBody);
  function placeRow(row,item,kind,pinned,lastMessage,latest,preview){
    const entry=sidebarEntry(row,item,kind,pinned);
    if(row.classList.contains('active'))row.setAttribute('aria-current','page');
    if(pinned){
      row.classList.add('pinned-bot');
      attachPinPreview(row,item.name,lastMessage,preview);
      pins.append(entry);
    }else recents.push({entry,when:lastMessage?.created||latest?.created||0});
  }
  for (const b of visible) {
    const latest = state.allRuns.find((r) => r.chat_id === `dm-${b.id}` && visibleRunPreview(r)),
      busy = state.allRuns.some((r) => r.bot_id === b.id && active(r) && visibleActivityRun(r));
    const savedMessage = state.chats.find(c => c.id === `dm-${b.id}`)?.last_message;
    const lastMessage = hiddenCompletionMessage(savedMessage)?null:savedMessage;
    const preview = plain((lastMessage?.kind==='connection_card'?connectorBrand(lastMessage.text).name+' · Connection':lastMessage?.text) || latest?.error || latest?.output || latest?.prompt || profile(b).description) || "Say hello.";
    const row = button(
      "",
      () => chooseBot(b),
      "bot-link" + (!state.chat && b.id === state.bot?.id ? " active" : ""),
    );
    row.setAttribute("aria-label", b.name);
    row.append(buddy(b, 44, busy, `nav-${b.id}`));
    const info = node("div", "bot-info"),
      title = node("div", "bot-title-row");
    title.append(node("strong", "", b.name));
    if (lastMessage?.created||latest?.created) title.append(chatTime(lastMessage?.created||latest.created));
    const previewLine=node('div','bot-preview');previewLine.dataset.sidebarActivity=b.id;previewLine.dataset.idlePreview=preview;
    updateSidebarActivity(previewLine);info.append(title,previewLine);
    row.append(info);
    addUnreadDot(row,`dm-${b.id}`,b);
    placeRow(row,b,'bots',!!profile(b).pinned,lastMessage,latest,preview);
  }
  for (const c of state.chats.filter(
    (c) =>
      !c.archived &&
      !c.id.startsWith("dm-") &&
      (!q || c.name.toLowerCase().includes(q) || channelTitle(c).toLowerCase().includes(q)),
  )) {
    const row = button(
      "",
      () => chooseChat(c),
      "bot-link" + (state.chat?.id === c.id ? " active" : ""),
    );
    row.setAttribute("aria-label", channelTitle(c));
    const avatars = participantStack(c,'row','stack-row');
    const info = node("div", "bot-info");
    const latest = state.allRuns.find(r=>r.chat_id===c.id&&visibleRunPreview(r));
    const lastMessage=hiddenCompletionMessage(c.last_message)?null:c.last_message;
    const preview = plain((lastMessage?.kind==='connection_card'?connectorBrand(lastMessage.text).name+' · Connection':lastMessage?.text) || latest?.error || latest?.output || latest?.prompt) || (c.shared?c.participants.map(p=>p.name):c.members.map(id => state.bots.find(b => b.id === id)?.name || "Bot")).join(", ");
    const title=node('div','bot-title-row');
    title.append(node('strong','',channelTitle(c)));
    if(lastMessage?.created||latest?.created)title.append(chatTime(lastMessage?.created||latest.created));
    const previewLine=node('div','bot-preview');previewLine.dataset.sidebarChat=c.id;previewLine.dataset.idlePreview=preview;
    updateSidebarActivity(previewLine);info.append(title,previewLine);
    row.append(avatars, info);
    addUnreadDot(row,c.id);
    if(c.bot_only&&state.general.separate_bot_chats!==false){const entry=sidebarEntry(row,c,"chats",!!c.pinned);entry.className="nav-entry";coordinationBody.append(entry);continue;}
    placeRow(row,c,'chats',!!c.pinned,lastMessage,latest,preview);
  }
  sortPinnedEntries();
  pins.hidden=!pins.childElementCount;
  if(!pins.hidden){
    const heading=node('h2','pinned-heading','Pinned');
    heading.prepend(icon('pin',15));pins.before(heading);
  }
  if(recents.length){
    recents.sort((a,b)=>b.when-a.when);
    list.append(...recents.map(r=>r.entry));
  }
  if(coordinationBody.childElementCount){
    if(q)coordination.open=true;
    const count=coordinationBody.childElementCount;summary.append(node('span','bot-chat-count',String(Math.min(99,count))));summary.dataset.railLabel='Bot conversations · '+count;
    list.append(coordination);
    // An expanded team list joins normal flow. Keep the summary and first
    // conversation together when opening it below a long list of recent chats.
    let wasOpen=coordination.open;
    coordination.addEventListener('toggle',()=>{
      if(coordination.open&&!wasOpen&&coordination.isConnected){
        const bottom=coordinationBody.firstElementChild.getBoundingClientRect().bottom;
        list.scrollTop+=Math.max(0,bottom-list.getBoundingClientRect().bottom);
      }
      wasOpen=coordination.open;
    });
  }
  list.scrollTop=scroll;
  if (!recents.length&&pins.hidden&&!coordinationBody.childElementCount)
    $("bots").append(
      node(
        "p",
        "muted small",
        q ? "No matching conversations." : "Start a chat or create a bot with +.",
      ),
    );
  for(const [key,avatar] of avatarCache)if(/^stack-(row|tile)-/.test(key)&&!avatar.isConnected)avatarCache.delete(key);
  for(const entry of document.querySelectorAll(".sidebar .bot-link,.sidebar .pinned-bot"))followCharacterPointer(entry,()=>entry.querySelector(".character"));
  navigationSearch?.refresh();
  restoreSidebarFocus(focus);glideSidebar(places);continueLoops($("bots"));
}
let nametagStatus;
function renderNametagStatus(){
  nametagStatus??=createNametagStatus({heading:$('bot-details'),onStop:work=>perform(async()=>{
    const results=await Promise.allSettled(work.runIds.map(id=>api('/runs/'+id+'/cancel','POST',{})));
    await refresh(true);
    const failure=results.find(result=>result.status==='rejected');
    if(failure)notice(failure.reason?.message||String(failure.reason));
  })});
  const chat=state.chat,id=currentConversationId(),entry=chatHistory.get(id),bot=state.bot;
  let work=null;
  if(bot&&!chat?.shared&&id==='dm-'+bot.id){
    const waits=(entry?.pendingWaits||[]).filter(w=>w.requester_bot_id===bot.id&&state.bots.some(b=>b.id===w.bot_id));
    if(waits.length)work={label:'Waiting on '+[...new Set(waits.map(w=>state.bots.find(b=>b.id===w.bot_id).name))].join(', '),runIds:[...new Set(waits.map(w=>w.parent_run_id))]};
    else {
      // Incoming work belongs in the helper's nametag too, including work in
      // this DM and waits received before the delegated run details arrive.
      const helper=helperWork(bot.id);
      if(helper)work={label:helper.caption,runIds:[helper.run.id],stopping:stoppingTasks.has(helper.run.id)};
      else {
        const incoming=(entry?.pendingWaits||[]).filter(w=>w.bot_id===bot.id&&w.requester_bot_id!==bot.id);
        if(incoming.length){
          const names=[...new Set(incoming.map(w=>state.bots.find(b=>b.id===w.requester_bot_id)?.name||'A teammate'))];
          work={label:names.join(', ')+(names.length===1?' is':' are')+' waiting on you',runIds:[...new Set(incoming.map(w=>w.parent_run_id))]};
        }
      }
    }
  }
  updateHeadingStatus();
  nametagStatus.update(work,id);
}
function renderHeader() {
  applyChatAccent();
  syncChatPortrait();
  syncSearchReturn();
  documentReview?.sync();
  syncBotCenter();
  renderPendingFiles();
  const b = state.chat?.shared?null:state.bot,
    busy = state.allRuns.some((r) => r.bot_id === b?.id && active(r) && !backgroundMonitor(r));
  const group=state.chat&&!state.chat.id.startsWith('dm-');
  $('bot-details').closest('.conversation').classList.toggle('group-conversation',!!group);
  $('bot-details').disabled=!(b||group);
  const key = JSON.stringify([b, busy, state.chat,channelTitle(state.chat),state.general.name,primaryBotId(),state.bots.map(b=>[b.id,b.name,b.profile])]);
  if (key !== state.headerKey) {
    state.headerKey = key;
    $("heading").textContent = channelTitle(state.chat) || b?.name || "Kindred";
    // The star sits beside the title, never inside it, so truncating a long name can't hide it.
    $("heading").parentElement.querySelector(':scope>.primary-bot-badge')?.remove();
    if(!group&&b?.id===primaryBotId())$("heading").after(primaryBotBadge());
    $("header-avatar").replaceChildren(
      group?participantStack(state.chat,'header','stack-header'):buddy(b, 34, busy, `header-${b?.id || "empty"}`),
    );
    $("prompt").placeholder = b ? "Message " + b.name : "Message";
  }
  renderNametagStatus();
  let chatActions=$('chat-actions');
  if(!chatActions){chatActions=iconButton('more','Chat actions',()=>{const bounds=chatActions.getBoundingClientRect();if(state.chat&&!state.chat.id.startsWith('dm-'))showChatMenu(state.chat,chatActions,bounds.right-200,bounds.bottom+6);else if(state.bot)showBotMenu(state.bot,chatActions,bounds.right-200,bounds.bottom+6);});chatActions.id='chat-actions';chatActions.setAttribute('aria-haspopup','menu');$('show-computer').before(chatActions);}
  chatActions.hidden=!(group||b);
  chatActions.title=group?'Chat actions':'Bot actions';
  chatActions.setAttribute('aria-label',chatActions.title);

  $("composer-area").hidden = !b&&!state.chat;
  if($('queued-messages').dataset.chat!==composerChatId())renderQueuedMessages(composerChatId(),[]);
  syncSendAction();
  const tray=$("request-tray");if(tray&&tray.dataset.chat!==(state.chat?.id||(b?`dm-${b.id}`:''))){tray.hidden=true;delete tray.dataset.signature;}
  $("show-computer").hidden=!!state.chat?.shared&&!chatScreenBots().length;
  $("composer-actions").hidden=false;
  const pause = pausedScreens().find(p=>p.bot_id===b?.id);
  // Busy messages use ordinary Send. Keep manual control distinct: returning
  // control is still required before the bot can safely continue its computer.
  $('queue-status').hidden = !pause;
  $('queue-status').dataset.controlBotId = pause?.bot_id || '';
  $('queue-status').replaceChildren();
  if(pause)$('queue-status').append(node('span','','Computer paused for manual control'),button('Return control',()=>returnScreenControl(pause),'subtle-button small-button'));
  $('queue-status').title = pause ? 'Return control to let this bot continue. Dismissing the notice does not resume work.' : '';
  renderControlNotice();
  if (state.chat) {
    $("prompt").setAttribute("data-placeholder", "Message " + state.chat.name);
  } else
    $("prompt").setAttribute(
      "data-placeholder",
      b ? "Message " + b.name : "Message",
    );
  renderReplyDraft();
  const hint=$("composer-hint"),providerKey=b?JSON.stringify([b.id,providerName(b),...modelSelection(b)]):'';
  if(hint.dataset.providerKey!==providerKey){
    hint.dataset.providerKey=providerKey;hint.replaceChildren();
    if(b){
      const provider=button('',()=>openComposerModelPicker(provider),'composer-provider');
      provider.setAttribute('aria-haspopup','dialog');provider.setAttribute('aria-expanded','false');
      composerBotLabel(provider,b);
      hint.append(provider);
    }
  }
  // Delivery and manual-control status already have dedicated controls above the composer.
  $("composer-caption").textContent = "";
  renderVersions();
  renderUpdateNotice();
}
function installedClientVersion(){return typeof window.__KINDRED_DESKTOP_VERSION==='string'?window.__KINDRED_DESKTOP_VERSION:null;}
function renderVersions(){
  const client=installedClientVersion(),desktop=!!window.__KINDRED_DESKTOP,ios=window.__KINDRED_IOS_APP_VERSION;
  const installed=client||(typeof ios==='string'?ios.match(/^iOS (\d+\.\d+\.\d+)/)?.[1]:null);
  $('version').textContent=(desktop?'Client ':'Browser UI ')+(desktop?(client||'Unknown'):UI_VERSION);
  $('server-version').textContent='Server '+(state.status.version||'Connecting…');
  for(const n of document.querySelectorAll('[data-client-version]'))n.textContent=desktop?(client||'Unknown'):(ios||UI_VERSION);
  for(const n of document.querySelectorAll('[data-server-version]'))n.textContent=state.status.version||'Connecting…';
  for(const n of document.querySelectorAll('[data-client-update-status]')){
    n.textContent=state.updateRelease?'Desktop app '+state.updateRelease.version+' is available.':desktop&&client&&newerVersion(state.status.version,client)?'The connected server is newer than this desktop app. Check for an app update.':'';
  }
  for(const n of document.querySelectorAll('[data-installation-status]')){
    n.textContent=installed&&newerVersion(installed,state.status.version)?'This server is older than your app. Update this connected server in Server admin → Updates; updating another server does not update this workspace.':installed&&newerVersion(state.status.version,installed)?'This device uses an older app than the connected server. Update this device separately.':'';
    n.hidden=!n.textContent;
  }
  for(const n of document.querySelectorAll('[data-client-update-action]')){n.hidden=!state.updateRelease;n.textContent=canInstallClientUpdate()?'Update desktop app':'Download app update';}
}
function canInstallClientUpdate(){return !!window.__KINDRED_NATIVE_UPDATER || (!!window.__KINDRED_SERVER_UPDATER&&state.updateRelease?.transport==='server');}
function openClientDownload(){
  const release=state.updateRelease,version=release?.version;
  if(['linux','macos'].includes(window.__KINDRED_DESKTOP?.platform)&&!release?.downloadPath)return toast('Check this server for a signed client update first.');
  const url=release?.downloadPath?new URL(release.downloadPath,location.origin).href:version&&/^\d+\.\d+\.\d+$/.test(version)?'https://github.com/awpsec/kindred/releases/tag/v'+version:'https://github.com/awpsec/kindred/releases/latest';
  if(window.__KINDRED_EXTERNAL_LINKS)return nativeInvoke('open_external_url',{url});
  window.open(url,'_blank','noopener,noreferrer');
}
const browserUpdater=createServerUpdater({token:()=>state.token,currentVersion:()=>state.status.version,uiVersion:UI_VERSION,newerVersion,
  beforeReload:()=>{for(const [key,value] of Object.entries(conversationSnapshot()))sessionStorage.setItem('kindred-reload-'+key,JSON.stringify(value));},changed:()=>renderUpdateNotice()});
async function clientUpdateAction(){if(canInstallClientUpdate())return updateKindred();return openClientDownload();}
function renderUpdateNotice() {
  renderVersions();
  const desktop=!!window.__KINDRED_DESKTOP,newerUI=!desktop&&newerVersion(state.status.version,UI_VERSION);
  const visible=desktop?!!state.updateRelease:(newerUI||browserUpdater.available());
  let update=$('client-update');
  if(!visible){update?.parentElement.remove();return;}
  if(!update){
    const slot=node('span','update-slot');
    update=button('Update',async()=>{
      if(desktop)return clientUpdateAction();
      return browserUpdater.open();
    },'client-update','download');
    update.id='client-update';slot.append(update);$('identity-row').append(slot);
  }
  const manual=desktop&&!canInstallClientUpdate();
  const label=manual?'Download update':'Update';
  if(update.dataset.label!==label){update.dataset.label=label;update.replaceChildren(icon('download'),node('span','',label));}
  update.setAttribute('aria-label',desktop?(manual?'Download Kindred client update':'Update Kindred client'):'Update Kindred server');
  update.title=desktop?'Client '+state.updateRelease.version+' is available'+(canInstallClientUpdate()?'':' · Download and install once to enable in-app updates'):'Check for Kindred updates';
}
async function checkUpdates(force=false) {
  if(!window.__KINDRED_DESKTOP)return browserUpdater.check(force);
  if(!window.__KINDRED_DESKTOP||!installedClientVersion()||state.checkingUpdate||(!force&&Date.now()-(state.lastUpdateCheck||0)<60000))return;
  state.checkingUpdate=true;state.lastUpdateCheck=Date.now();
  try{state.updateRelease=await availableRelease(installedClientVersion(),window.__KINDRED_DESKTOP.platform);renderUpdateNotice();}
  finally{state.checkingUpdate=false;}
}
setInterval(()=>{if(!document.hidden)void checkUpdates();},60000);
window.addEventListener("focus",()=>void checkUpdates());
document.addEventListener("visibilitychange",()=>{if(!document.hidden)void checkUpdates();});
void checkUpdates(true);
window.addEventListener('kindred-server-update',()=>browserUpdater.open());

async function renderChat(force, mode='sync', signal) {
  const currentChat =
    state.chat || state.chats.find((c) => c.id === `dm-${state.bot?.id}`);
  if (currentChat) return renderSharedChat(currentChat, force, mode, signal);
  clearConversationOpening();
  const bot = state.bot,
    area = $("content");
  if (!bot) {
    if (state.chatKey === "empty") return;
    state.chatKey = "empty";
    const empty = node("div", "empty");
    empty.append(
      character({ shape: "pebble" }, 100),
      node("h1", "", "Meet your next little helper."),
      node("p", "", "Give your bot a name and something to look after."),
      button("Create a bot", newBot, "primary"),
    );
    area.replaceChildren(empty);
    return;
  }
  const runs = state.allRuns.filter((r) => r.bot_id === bot.id && (!backgroundMonitor(r) || r.error));
  await Promise.all(
    runs
      .filter(
        (r) =>
          active(r) ||
          !state.details.has(r.id) ||
          state.details.get(r.id).run.status !== r.status,
      )
      .map(async (r) => state.details.set(r.id, await api("/runs/" + r.id,"GET",undefined,{signal}))),
  );
  if (state.bot?.id !== bot.id) return;
  const key = JSON.stringify([
    bot.id,
    runs,
    state.approvals,
    state.userTasks,
    runs.map((r) => [state.details.get(r.id)?.events,state.details.get(r.id)?.attachments]),
  ]);
  if (!force && key === state.chatKey) return;
  state.chatKey = key;
  beginChatRender('bot-'+bot.id);
  releaseScreenshotUrls();
  area.replaceChildren();
  if (!runs.length) {
    const empty = node("div", "empty");
    empty.append(
      character(portrait(bot), 105),
      node("h1", "", `Hey, I'm ${bot.name}.`),
      node(
        "p",
        "",
        profile(bot).description || "What can I take off your plate?",
      ),
    );
    const suggestions = node("div", "suggestions");
    for (const [label, prompt] of [
      [
        "Get to know me",
        "Let’s get to know each other. Ask me what would be useful to remember about how I work.",
      ],
      [
        "Look at my computer",
        "Take a look at the bot computer and tell me what you can see.",
      ],
      [
        "Start a routine",
        "Help me set up a useful routine. Ask what I want to repeat and how often.",
      ],
    ])
      suggestions.append(
        button(label, () => {
          $("prompt").value = prompt;
          $("prompt").focus();
        }),
      );
    empty.append(suggestions);
    area.append(empty);
    endChatRender();
    return;
  }
  for (const run of [...runs].reverse()) {
    const group = node("article", "message-group");
    group.dataset.run = run.id;
    if(isMonitorRun(run)){
      // Legacy fallback with no DM page. A monitor prompt contains event data.
      const cards=taskCards(run);
      if(cards.children.length)group.append(cards);
      if(run.error)group.append(node("div","run-error",run.error));
      if(group.children.length)area.append(group);
      continue;
    }
    group.append(
      node(
        "div",
        "message-date",
        new Date(run.created * 1000).toLocaleString([], {timeZone:botTimezone(),
          weekday: "short",
          hour: "numeric",
          minute: "2-digit",
        }),
      ),
    );
    const user = node("div", "message-row user");
    user.append(node("div", "message-bubble plain-message", run.prompt));
    group.append(user);
    const detail = state.details.get(run.id),
      events = detail?.events || [];
    const messages = events.filter((e) => e.kind === "assistant");
    if (!messages.length && run.output)
      messages.push({ body: { text: run.output }, created: run.created });
    for (const message of messages) {
      if(message.body.status_notice==='provider_error'){group.append(chatStatusNotice('Provider error',message.body.text));continue;}
      const row = node("div", "message-row assistant");
      row.append(markdown(message.body.text));
      group.append(row);
      const foot = node("div", "message-foot");
      foot.append(
        node("span", "", clock(message.created)),
        iconButton("copy", "Copy message", async () => {
          await navigator.clipboard.writeText(message.body.text);
          notice("Copied.");
        }),
      );
      group.append(foot);
    }
    if(['failed','cancelled','interrupted'].includes(run.status)){group.append(chatStatusNotice(run.status==='cancelled'?'Task stopped':run.status==='interrupted'?'Task interrupted':'Task failed',run.error||''),continueTaskButton(run));}
    renderAttachments(group, detail?.attachments || []);
    const tools = events.filter((e) => e.kind !== "assistant");
    if (state.general.show_activity === true && tools.length) {
      const activity = node("details", "activity");
      activity.open = state.openActivity.has(run.id);
      activity.append(
        node(
          "summary",
          "",
          `${events.filter((e) => e.kind === "tool_requested").length} actions · ${run.status.replaceAll("_", " ")}`,
        ),
      );
      const body = node("div", "activity-body");
      for (const event of tools) {
        const row = node("div", "activity-event");
        row.append(
          node(
            "strong",
            "",
            event.kind === "tool_requested"
              ? connectorActivityLabel(event.body) || event.body.tool || "Action"
              : event.kind.replaceAll("_", " "),
          ),
          node(
            "pre",
            "",
            event.body.args
              ? JSON.stringify(event.body.args, null, 2)
              : event.body.text || JSON.stringify(event.body, null, 2),
          ),
        );
        body.append(row);
      }
      activity.append(body);
      activity.ontoggle = () =>
        activity.open
          ? state.openActivity.add(run.id)
          : state.openActivity.delete(run.id);
      group.append(activity);
    }
    group.append(taskCards(run));
    if (active(run)) {
      group.append(workLine(bot, run));
    }
    if (run.error) group.append(node("div", "run-error", run.error));
    area.append(group);
  }
  endChatRender();
}
function openDetails(view = "details") {
  if (!state.bot || !leaveDocumentReview()) return;
  state.view = view;
  showPane($("details-panel"));
  if(state.rfb&&state.desktopConnected){state.desktopNavigationHidden=true;state.desktopNavigationBot=screenBotId();state.desktopNavigationExpanded=false;}else disconnectDesktop();
  hidePane($("computer-panel"));
  state.panelKey = "";
  view === "settings" ? renderBotSettings() : renderDetails();
  syncBotCenter();
}
function renderDetails() {
  const b = state.bot;
  if (!b) return;
  const routines = state.routines.filter((r) => r.bot_id === b.id),
    key = JSON.stringify([b, routines]);
  if (key === state.panelKey) return;
  state.panelKey = key;
  $("details-title").textContent = "Details";
  $("details-back").hidden = true;
  $("bot-settings").hidden = false;
  const root = $("details-content");
  followCharacterPointer($('details-panel'),()=>$('details-panel').querySelector('.bot-center-avatar .avatar-customize .character')||root.querySelector('.avatar-customize .character'));
  const preferences=root.querySelector('.bot-center-preferences')||node('details','bot-center-preferences');
  if(!preferences.firstChild)preferences.append(node('summary','','Edit bot details'));
  const previousForm=root.querySelector('.bot-identity-form');
  const form=previousForm?.dataset.botId===b.id?previousForm:botIdentityForm(b);
  form.updateIdentity(b);
  const previousRoutines = root.querySelector('.bot-detail-routines');
  const focusedChoice = root.contains(document.activeElement) ? document.activeElement : null;
  root.replaceChildren();
  preferences.replaceChildren(preferences.firstElementChild,form);
  root.append(preferences);
  focusedChoice?.focus({preventScroll:true});
  root.append(
    button(
      "Connections",
      () => openSettings("connections", {botId:b.id}),
      "detail-link",
      "link",
    ),
    button("Skills", () => openSettings("skills"), "detail-link", "book"),
    button("Artifacts", () => openArtifacts(), "detail-link", "folder"),
  );
  const routineSection=previousRoutines?.dataset.botId===b.id?previousRoutines:node('section','bot-detail-routines');
  routineSection.dataset.botId=b.id;root.append(routineSection);
  renderBotDetailRoutines(routineSection,routines,focusedChoice);
  if(focusedChoice&&routineSection.contains(focusedChoice))focusedChoice.focus({preventScroll:true});
}
const pendingDetailRoutines=new Set(),routineActionErrors=new Map();
function renderBotDetailRoutines(root,routines,focused){
  const key=JSON.stringify(routines);if(root.dataset.key===key)return;root.dataset.key=key;
  const old=new Map([...root.querySelectorAll('[data-routine-id]')].map(row=>[row.dataset.routineId,row])),restore=routineFocus(root);
  const heading=root.querySelector('h3')||node('h3','','Routines');heading.id='bot-detail-routines-title';root.setAttribute('aria-labelledby',heading.id);
  const list=root.querySelector('ul')||node('ul','bot-detail-routine-list');
  const toolbar=root.querySelector('.section-toolbar')||node('div','section-toolbar');
  if(!toolbar.children.length)toolbar.append(heading,iconButton('plus','Create routine',()=>editRoutine()));
  root.replaceChildren(toolbar,list);
  const keep=new Set();
  for(const value of routines){
    let row=old.get(value.id);
    if(!row)row=scheduledRoutineCard(value,false,'li');
    row.updateRoutine(value);keep.add(row);if(list.children[[...keep].length-1]!==row)list.insertBefore(row,list.children[[...keep].length-1]||null);
  }
  for(const row of [...list.children])if(!keep.has(row))row.remove();
  if(!routines.length)root.append(node('p','muted small','No routines yet.'));
  restore();if(focused?.isConnected)focused.focus({preventScroll:true});
}

function confirmRoutineDeletion(r){
  // Browser confirmation panels are not available in every embedded webview.
  // Keep this in the app's modal layer so it also works above Settings on iOS.
  return new Promise(resolve=>{
    const d=modal('Delete routine?','text-dialog routine-delete-dialog');
    const description=node('p','','Delete “'+r.name+'”? Future checks will stop. Chat and task history will remain.');
    const actions=node('div','dialog-actions'),cancel=button('Cancel',()=>d.close('cancel'),'subtle-button');
    actions.append(cancel,button('Delete routine',()=>d.close('delete'),'danger-button'));
    d.append(description,actions);
    d.addEventListener('close',()=>resolve(d.returnValue==='delete'),{once:true});
    cancel.focus();
  });
}
async function changeDetailRoutine(r,action){
  if(routinePending(r))return;
  if(action==='toggle'&&!r.enabled&&r.run_at&&r.run_at<=Date.now()/1000){editRoutine(r);return;}
  const account=state.token;
  const setPending=pending=>{
    if(state.token!==account)return;
    for(const row of document.querySelectorAll('.bot-detail-routine'))if(row.dataset.routineId===r.id){
      row.setAttribute('aria-busy',String(pending));for(const control of row.querySelectorAll('button'))control.disabled=pending;
    }
  };
  const pendingKey=routineIdentity(r);routineActionErrors.delete(pendingKey);pendingDetailRoutines.add(pendingKey);setPending(true);
  for(const row of document.querySelectorAll('[data-routine-id]'))row.updateFlight?.();
  try{
    if(action==='delete'&&!await confirmRoutineDeletion(r))return;
    // Native account switching can occur while this asynchronous dialog is open.
    if(state.token!==account)return;
    if(r.trigger==='activity'){
      if(action==='delete'){
        if(r.enabled)await api('/inbox-monitors/'+r.id+'/pause','POST',{});
        if(state.token!==account)return;
        try{await api('/inbox-monitors/'+r.id,'DELETE');}
        catch(error){if(state.token===account)await refresh(true).catch(()=>{});throw error;}
      }
      else if(r.enabled)await api('/inbox-monitors/'+r.id+'/pause','POST',{});
      else await api('/inbox-monitors','POST',inboxWatchInput(r.monitor,{enabled:true}));
    }else await api('/routines/'+r.id,action==='delete'?'DELETE':'PATCH',action==='delete'?undefined:{enabled:!r.enabled});
    if(state.token!==account)return;
    await refresh(true);
  }catch(error){routineActionErrors.set(pendingKey,error.message||'Could not change this routine. Try again.');throw error;}finally{pendingDetailRoutines.delete(pendingKey);setPending(false);for(const row of document.querySelectorAll('[data-routine-id]'))row.updateFlight?.();}
  if(state.token!==account)return;
  renderComputerRoutines();if(state.settings==='routines'&&$('settings-dialog').open)await settingsRoutines();
}
function botIdentityForm(bot){
  const form=node('form','bot-identity-form');form.dataset.botId=bot.id;
  const name=field('Name',bot.name,'input',{required:true,maxLength:80}),
    label=field('Label (optional)',profile(bot).label,'input',{maxLength:80}),
    description=field('Description',profile(bot).description,'textarea',{rows:4,maxLength:2000}),
    notifications=switchField('Notifications',profile(bot).notifications!==false),progress=botProgressControl(bot);
  const primary=primaryBotControl(bot);
  form.append(name.label,label.label,description.label,primary.label,notifications.label,progress.label);
  notifications.input.addEventListener('change',()=>{if(notifications.input.checked)void enableNotifications();});
  const saver=livePreferences(form,()=>({name:name.input.value,label:label.input.value,description:description.input.value,notifications:notifications.input.checked,progress_updates:progress.input.value}),value=>queueAvatarWrite(bot.id,async()=>{
    state.botWriteEpoch=(state.botWriteEpoch||0)+1;
    try{
      const saved=await api('/bots/'+bot.id+'/identity','PUT',value);
      state.bots=state.bots.map(b=>b.id===bot.id?saved:b);if(state.bot?.id===bot.id)state.bot=saved;
      return saved;
    }
    finally{state.botWriteEpoch=(state.botWriteEpoch||0)+1;}
  }),value=>{
    state.bots=state.bots.map(b=>b.id===bot.id?value:b);
    if(state.bot?.id===bot.id)state.bot=value;
    const dm=state.chats.find(c=>c.id==='dm-'+bot.id);if(dm)dm.name=value.name;
    state.navKey='';state.headerKey='';renderSidebar();renderHeader();
    state.panelKey="";if(state.view==="details")renderDetails();
  });
  form.updateIdentity=value=>{
    if(saver.dirty || form.contains(document.activeElement))return;
    primary.input.checked=primaryBotId()===bot.id;
    name.input.value=value.name;label.input.value=profile(value).label||'';description.input.value=profile(value).description||'';notifications.input.checked=profile(value).notifications!==false;progress.input.value=profile(value).progress_updates||'inherit';
  };
  return form;
}
function preparePreview(img) {
  const fallback=node("span","preview-fallback");fallback.append(icon("computer",24),node("span","","Loading preview…"));img.after(fallback);
  img.style.opacity="0";
  img.onload=()=>{img.style.opacity="1";fallback.hidden=true;};
  img.onerror=()=>previewUnavailable(img);
}
function computerPower(){return state.computerPower?.token===state.token?state.computerPower:null;}
function computerIsOff(){return ['shut off','stopped','not started'].includes(computerPower()?.power);}
function renderComputerPower(){
 const value=computerPower(),label=$('computer-power-status');
 if(label)label.textContent=!value?'Checking computer power…':computerIsOff()?'Computer is off. Choose Start computer to turn it on.':value.power==='paused'?'Computer is paused. Resume it from the server before reconnecting.':value.power==='running'?(value.ready?'Computer is running.':'Computer is running. Waiting for the guest connection…'):'Computer power state is unavailable. Check the server connection.';
 for(const control of document.querySelectorAll('[data-computer-action]')){
  const busy=control.parentElement.dataset.busy==='true',action=control.dataset.computerAction;
  control.disabled=busy||(action==='start'&&['running','paused'].includes(value?.power))||(['shutdown','reboot'].includes(action)&&computerIsOff());
 }
 renderComputerMaintenance();
}
function previewUnavailable(img) {
  img.style.opacity="0";
  const fallback=img.parentElement?.querySelector(".preview-fallback");
  if(fallback){fallback.hidden=false;fallback.lastElementChild.textContent=computerIsOff()?'Computer is off · Choose Start computer':computerPower()?.power==='running'?'Computer is on · Screen starting or unavailable · Open computer':'Preview unavailable · Open computer to check its status';}
}
async function refreshPreview() {
  const images = [
    ...document.querySelectorAll("[data-computer-preview]"),
  ].filter((img) => img.offsetParent !== null);
  if (!images.length) return;
  if(computerIsOff()){for(const img of images)previewUnavailable(img);return;}
  if(state.previewBusy){state.previewPending=true;return;}
  state.previewBusy = true;
  try {
    const groups=new Map();
    for(const img of images){const id=img.dataset.computerPreview||screenBotId();if(!groups.has(id))groups.set(id,[]);groups.get(id).push(img);}
    await Promise.all([...groups].map(async([id,targets])=>{
      const current=img=>img.isConnected&&(img.dataset.computerPreview||screenBotId())===id;
      try{const phase=await readScreenPhase(id);if(phase&&phase!=='ready'){for(const img of targets)if(current(img)){previewUnavailable(img);const fallback=img.parentElement?.querySelector('.preview-fallback');if(fallback)fallback.lastElementChild.textContent=(screenPhaseLabels[phase]||'Screen unavailable')+(phase==='asleep'?' · Open computer to wake it':'');}return;}const result=await api('/computer?bot_id='+encodeURIComponent(id));for(const img of targets)if(current(img))img.src=result.image;}
      catch{for(const img of targets)if(current(img))previewUnavailable(img);}
    }));
  } finally {
    state.previewBusy = false;
    if(state.previewPending){state.previewPending=false;void refreshPreview();}
  }
}
// One pending editor per bot: reopening must not create a competing autosave
// pipeline from stale server data while an enable/disable request is in flight.
const botSettingsDrafts = new Map();
function renderBotSettings() {
  syncBotCenter();
  const b = state.bot;
  if (!b) return;
  $("details-title").textContent = "Bot settings";
  $("details-back").hidden = false;
  $("bot-settings").hidden = true;
  const root = $("details-content");
  for (const [id, entry] of botSettingsDrafts) {
    if (!entry.saver.dirty || entry.token !== state.token) botSettingsDrafts.delete(id);
  }
  const pending = botSettingsDrafts.get(b.id);
  if (pending) {
    pending.initiative.refreshTimezone();
    root.replaceChildren(...pending.nodes);
    return;
  }
  root.replaceChildren();
  const editorToken = state.token;
  const draft = structuredClone(b),
    avatar = button(
      "",
      () =>
        pickAvatar({...draft.profile,name:name.input.value}, (p) => {
          const {name:_,...appearance}=p;draft.profile = appearance;
          replaceCharacter(avatar,{...p,name:name.input.value},90);
          saver.schedule();
        }),
      "avatar-edit",
    );
  avatar.setAttribute('aria-label','Edit appearance');
  avatar.append(character(portrait(draft), 90));
  const form = node("form", "bot-edit-form bot-settings-group-form");
  const sections = [], summaries = new Map();
  const openSection = (section, event) => {
    for (const other of sections) if (other !== section) other.open = false;
    section.open = true;
    const body = section.querySelector('.bot-setting-body');
    if (body && event?.detail && motionAllowed()) {
      body.getAnimations().forEach(animation => animation.cancel());
      body.animate([{opacity:0,transform:'translateY(-3px)'},{opacity:1,transform:'translateY(0)'}],{duration:160,easing:'cubic-bezier(.2,.8,.2,1)'});
    }
  };
  const registerSection = section => {
    sections.push(section);
    section.querySelector('summary').addEventListener('click', event => {
      if (event.target.closest('button')) return;
      event.preventDefault();
      if (section.open) section.open = false; else openSection(section, event);
    });
    section.addEventListener('toggle', () => {if (section.open) for (const other of sections) if (other !== section) other.open = false;});
  };
  const group = (key, title, controls) => {
    const section=node('details','bot-setting-group'), heading=node('summary','bot-setting-heading'), copy=node('span','bot-setting-copy'), summary=node('span','bot-setting-summary'), body=node('div','bot-setting-body');
    section.dataset.botSettingsGroup=key;
    copy.append(node('span','bot-setting-title',title),summary);heading.append(copy,icon('chevron',16));body.append(...controls);section.append(heading,body);
    summaries.set(key,summary);registerSection(section);return section;
  };
  form.addEventListener('invalid', event => {const section=event.target.closest('.bot-setting-group');if(section)openSection(section);},true);
  const name = field("Name", b.name, "input", {
      required: true,
      maxLength: 80,
    }),
    label = field("Role", profile(b).label, "input", { maxLength: 80 }),
    description = field("Description", profile(b).description, "textarea", {
      rows: 3,
      maxLength: 2000,
    }),
    models = modelControls(b.provider, b.model, b.reasoning_effort || "",false,b.profile?.provider_account_id);
  name.label.classList.add("bot-name-field");
  label.label.classList.add("bot-role-field");
  const provider = select(
      providerOptions(b.provider),
      b.provider,
    ),
    pl = node("label", "", "AI provider");
  pl.append(provider);
  provider.setAttribute('aria-label','AI provider');
  const displayProvider=botProviderPicker(provider,b.profile?.provider_account_id);
  void loadProviderAccounts().then(()=>{if(!provider.isConnected)return;const chosen=provider.value;const updated=select(providerOptions(chosen),chosen);provider.replaceChildren(...Array.from(updated.options));provider.value=chosen;displayProvider();updateSummaries();}).catch(()=>{});
  name.input.addEventListener("input",()=>replaceCharacter(avatar,{...draft.profile,name:name.input.value},90));
  const connectors=botConnectorPreferences(draft);
  provider.onchange = () => {displayProvider();models.changeProvider(provider.value,provider.dataset.accountId);connectors.setProvider(provider.value,false);};
  const automatic = approvalSelect(b.approval_mode || "inherit", true),
    primary = primaryBotControl(b),
    pinned = switchField("Pin in sidebar", profile(b).pinned),
    notifications = switchField("Notifications", profile(b).notifications !== false),
    progress = botProgressControl(b);
  const local = botLocalAccess(b), initiative = botInitiativeControl(b);
  notifications.input.addEventListener("change", () => {if(notifications.input.checked) void enableNotifications();});
  form.append(
    group('identity','Identity',[avatar,name.label,label.label,description.label,primary.label,pinned.label]),
    group('model','Model',[pl,models.root]),
    group('behavior','Behavior',[
      notifications.label,progress.label,
      button("Instructions", () => editBotText(b.id, "instructions"), "bot-text-button", "chevron"),
      button("Memory", () => editBotText(b.id, "memory"), "bot-text-button", "chevron"),
      initiative.root,
    ]),
    group('access','Access & approvals',[
      automatic.label,local.root,
      button("Workspace origin", () => workspaceUI.origin(b), "bot-text-button", "chevron"),
    ]),
  );
  const selectedText = input => input.selectedOptions?.[0]?.textContent || input.value;
  const updateSummaries = () => {
    summaries.get('identity').textContent = [name.input.value.trim() || 'Name required',label.input.value.trim()].filter(Boolean).join(' · ');
    summaries.get('model').textContent = [pl.querySelector('.provider-picker-trigger span')?.textContent || selectedText(provider),selectedText(models.model),selectedText(models.effort)].filter(Boolean).join(' · ');
    summaries.get('behavior').textContent = [selectedText(progress.input),notifications.input.checked?'Notifications on':'Notifications off',initiative.input.checked?'Initiative on':''].filter(Boolean).join(' · ');
    summaries.get('access').textContent = [local.input.checked?'Local desktop enabled':'Bot computer',selectedText(automatic.input)].join(' · ');
  };
  form.addEventListener('input',updateSummaries);form.addEventListener('change',updateSummaries);
  // Catalogues populate asynchronously without emitting an input/change event.
  new MutationObserver(updateSummaries).observe(models.root,{childList:true,subtree:true});
  new MutationObserver(updateSummaries).observe(provider,{childList:true});
  updateSummaries();
  connectors.classList.add('bot-setting-group','bot-settings-connections');
  connectors.dataset.botSettingsGroup='connections';
  const connectorHeading=connectors.querySelector('summary'), connectorTitle=connectorHeading.querySelector('h3');
  connectorHeading.classList.add('bot-setting-heading');
  const connectorCopy=node('span','bot-setting-copy');connectorTitle.textContent='Connections';connectorTitle.classList.add('bot-setting-title');
  connectorCopy.append(connectorTitle,node('span','bot-setting-summary','Access and preferred source'));connectorHeading.prepend(connectorCopy);connectorHeading.append(icon('chevron',16));
  connectors.querySelector('summary+div').classList.add('bot-setting-body');registerSection(connectors);
  const saver = livePreferences(form, () => ({
    ...draft, name: name.input.value, provider: provider.value,
    model: models.model.value, reasoning_effort: models.effort.value,
    preserve_text: true,
    auto_approve: false, approval_mode: automatic.input.value,
    profile: {...profile(draft), provider_account_id:provider.dataset.accountId || '', label: label.input.value, description: description.input.value,
      initiative: initiative.input.checked, initiative_instructions: initiative.instructions(profile(draft).initiative_instructions||''),
      progress_updates:progress.input.value, pinned: pinned.input.checked, notifications: notifications.input.checked, animated: true, local_access: local.input.checked, local_device_id: local.device.value},
  }), value => {
    if (state.token !== editorToken) throw new Error('Workspace changed. Reopen this bot’s settings to make changes.');
    return api("/bots/" + b.id, "PUT", value);
  }, value => {
    if (state.token !== editorToken) return;
    Object.assign(draft, value);connectors.setProvider(value.provider,true);updateSummaries();
    state.bots = state.bots.map(bot => bot.id === b.id ? value : bot);
    if (state.bot?.id === b.id) state.bot = value;
    state.navKey = ""; state.headerKey = ""; renderSidebar(); renderHeader();
  });
  root.append(
    form,
    connectors,
    button("Archive bot", () => archiveBot(b.id), "danger-text"),
  );
  botSettingsDrafts.set(b.id, {saver, initiative, token: editorToken, nodes: [...root.childNodes]});
}
function botInitiativeControl(bot) {
  const root=node('section','bot-initiative-settings'),toggle=switchField('Take initiative',profile(bot).initiative===true);
  const help=node('p','muted small','Research, prepare drafts, and bring you updates.');
  help.id='bot-initiative-help';toggle.input.setAttribute('aria-describedby',help.id);
  const details=node('div'),guidance=field('What should this bot keep an eye on?',profile(bot).initiative_instructions||'','textarea',{rows:3,maxLength:2000,placeholder:'For example, follow up on project plans and delivery updates. Bring useful results to our DM.'});
  const budget=node('p','muted small');
  const refreshTimezone=()=>{const zone=String(state.general.timezone||'').trim();budget.textContent='Up to 2 background checks a day, up to 15 minutes each. '+(zone?'Checks run between 08:00 and 20:00 ('+zone+'), using your Settings timezone.':'Set your timezone in Settings → General before background checks can start. Checks run between 08:00 and 20:00 in that timezone.');};
  refreshTimezone();
  budget.id='bot-initiative-budget';toggle.input.setAttribute('aria-describedby',help.id+' '+budget.id);
  const validate=()=>guidance.input.setCustomValidity(toggle.input.checked&&new TextEncoder().encode(guidance.input.value).length>2000?'Shorten this guidance to 2,000 bytes or less.':'');
  const paint=()=>{details.hidden=!toggle.input.checked;guidance.input.disabled=!toggle.input.checked;validate();};
  toggle.input.addEventListener('change',paint);guidance.input.addEventListener('input',validate);paint();
  details.append(guidance.label,budget);root.append(toggle.label,help,details);
  // Disabling must work even when an unsaved guidance edit exceeds the byte limit.
  const instructions=saved=>!toggle.input.checked&&new TextEncoder().encode(guidance.input.value).length>2000?saved:guidance.input.value;
  return {root,input:toggle.input,instructions,refreshTimezone};
}
async function editBotText(id, key) {
  const latest = (await api('/bots')).find(b => b.id === id);
  if (!latest) throw new Error('This bot is no longer available.');
  if (key === 'memory') return editMemory(id, latest);
  const title = 'Instructions';
  const d = modal(title, 'bot-text-dialog');
  const form = node('form'), editor = field(title, latest[key], 'textarea', {rows:20});
  const count = node('span', 'muted small'), error = node('p', 'run-error');
  const save = node('button', 'primary', 'Save');save.type = 'submit';
  const actions = node('div', 'bot-text-actions');
  actions.append(count, button('Cancel', () => d.close(), 'outline-button'), save);
  const limit = 32000;
  const validate = () => {const bytes = new TextEncoder().encode(editor.input.value).length;count.textContent=bytes.toLocaleString()+' / '+limit.toLocaleString()+' bytes';editor.input.setCustomValidity(bytes>limit?'Shorten this text to '+limit.toLocaleString()+' bytes.':'');};
  editor.input.addEventListener('input', validate);validate();
  form.append(editor.label);
  form.append(error,actions);d.append(form);
  form.onsubmit = e => {e.preventDefault();void perform(async()=>{
    error.textContent='';
    try {
      const updated = await api('/bots/'+id+'/text','PUT',{field:key,value:editor.input.value,expected:latest[key]});
      state.bots=state.bots.map(b=>b.id===id?updated:b);if(state.bot?.id===id)state.bot=updated;
      d.close();
    } catch(e) {error.textContent=e.message;}
  },save);};
  editor.input.focus({preventScroll:true});
}
// Memory is one log of short notes (OptMem). The owner can add, search,
// delete individual notes, or clear everything.
function editMemory(id, latest) {
  const d = modal('Memory', 'bot-text-dialog');
  d.append(node('p','muted small','Everything this bot remembers, as short notes. It sees recent notes in full and older ones summarized, within a fixed 16k-token budget, and can search every note word for word.'));
  const form = node('form','memory-add'), error = node('p','run-error');
  const editor = field('Add to memory', '', 'textarea', {rows:3});
  editor.input.placeholder = 'One fact per line';
  const save = node('button','primary','Add');save.type='submit';
  const count = node('span','muted small');
  const validate = () => {const bytes=new TextEncoder().encode(editor.input.value).length;count.textContent=bytes?bytes.toLocaleString()+' / 64,000 bytes':'';editor.input.setCustomValidity(bytes>64000?'Shorten this text to 64,000 bytes.':'');save.disabled=!editor.input.value.trim();};
  editor.input.addEventListener('input', validate);validate();
  const actions = node('div','bot-text-actions');
  const archive = memoryArchive(id);
  const clear = button('Clear all memory', async()=>{
    if(!confirm('Clear everything this bot remembers? This cannot be undone.'))return;
    error.textContent='';
    try {await api('/bots/'+id+'/text','PUT',{field:'memory',value:'',expected:latest.memory});latest.memory='';await archive.reload();}
    catch(e){error.textContent=e.message;}
  },'outline-button danger');
  actions.append(clear, count, button('Done', () => d.close(), 'outline-button'), save);
  form.append(editor.label, error, actions);
  form.onsubmit = e => {e.preventDefault();if(!editor.input.value.trim())return;void perform(async()=>{
    error.textContent='';
    try {
      const updated = await api('/bots/'+id+'/text','PUT',{field:'memory',value:editor.input.value,expected:latest.memory});
      latest.memory=updated.memory||'';state.bots=state.bots.map(b=>b.id===id?updated:b);if(state.bot?.id===id)state.bot=updated;
      editor.input.value='';validate();await archive.reload();
    } catch(e) {error.textContent=e.message;}
  },save);};
  d.append(form, archive);
  editor.input.focus({preventScroll:true});
}
function memoryArchive(id) {
  const root=node('section','memory-archive'),head=node('div','memory-archive-head'),title=node('h3','','Notes');
  const count=node('span','muted small'),search=node('input'),list=node('div','memory-archive-list'),more=button('Show more',()=>load(true),'outline-button');
  search.type='search';search.placeholder='Search memory';search.setAttribute('aria-label','Search memory');
  head.append(title,count);root.append(head,search,list,more);
  let offset=0,timer=0,serial=0;
  const load=async(append=false)=>{
    const mine=++serial,q=search.value.trim();
    const page=await api('/bots/'+id+'/memory-archive?q='+encodeURIComponent(q)+'&offset='+(append?offset:0));
    if(mine!==serial)return;
    if(!append)list.replaceChildren();
    count.textContent=page.total===1?'1 note':page.total.toLocaleString()+' notes';
    for(const item of page.items){
      const row=node('article','memory-archive-item'),meta=node('div','memory-archive-meta'),text=node('p','',item.text);
      meta.append(node('span','muted small',listTime(item.created)),iconButton('trash','Delete from memory',async()=>{
        if(!confirm('Delete this from memory? The bot will no longer remember it.'))return;
        await api('/bots/'+id+'/memory-archive/'+item.id,'DELETE');await load();
      }));
      row.append(meta,text);list.append(row);
    }
    if(!append&&!page.items.length)list.append(node('p','muted small',q?'Nothing in memory matches.':'Nothing remembered yet.'));
    offset=page.next_offset??0;more.hidden=page.next_offset==null;
  };
  search.addEventListener('input',()=>{clearTimeout(timer);timer=setTimeout(()=>void load().catch(()=>{}),200);});
  more.hidden=true;void load().catch(e=>list.replaceChildren(node('p','run-error',e.message)));
  root.reload=()=>load().catch(e=>list.replaceChildren(node('p','run-error',e.message)));
  return root;
}
function pickAvatar(value, save) {
  state.avatarDraft = { ...defaultProfile, ...value };
  state.avatarBodySelected=false;
  state.avatarSave = save;
  renderAvatar();
  $("avatar-dialog").showModal();
}
function renderAvatar() {
  const p = state.avatarDraft;
  const preview=replaceCharacter($("avatar-preview"),p,104);preview.dataset.avatarPreview='true';setActivity(preview,'idle');
  followCharacterPointer($("avatar-dialog"),()=>$("avatar-preview").querySelector('.character'));
  $("shape-options").replaceChildren();
  for (const shape of shapes) {
    const b = button(
      "",
      () => {
        state.avatarBodySelected=true;
        state.avatarDraft = selectAppearance(state.avatarDraft,{body:shape});
        state.avatarSave({...state.avatarDraft});
        renderAvatar();
      },
      "shape-option" + (avatarAppearance(p).body === shape ? " selected" : ""),
    );
    b.title = shape;
    b.setAttribute("aria-label", shape);
    b.append(character({...selectAppearance(p,{body:shape}),name:"",animated:false},48));
    $("shape-options").append(b);
  }
  let custom=$('avatar-custom-color');
  if(!custom){const label=node('label','avatar-custom-color','Custom color');custom=document.createElement('input');custom.type='color';custom.id='avatar-custom-color';label.append(custom);$('color-options').after(label);}
  custom.parentElement.classList.toggle('selected',avatarAppearance(p).palette===null);
  custom.parentElement.title=avatarAppearance(p).palette===null?'Custom (selected)':'Custom color';
  custom.value=p.color;custom.oninput=()=>{state.avatarDraft=selectAppearance(state.avatarDraft,{palette:null,custom_color:custom.value});state.avatarSave({...state.avatarDraft});renderAvatar();};
  $("color-options").replaceChildren();
  for (const [name, color] of colors) {
    const b = button(
      "",
      () => {
        state.avatarDraft = selectAppearance(state.avatarDraft,{palette:palettes.find(p=>p.label===name).id,custom_color:null});
        state.avatarSave({...state.avatarDraft});
        renderAvatar();
      },
      "color-option" + (avatarAppearance(p).palette === palettes.find(p=>p.label===name).id ? " selected" : ""),
    );
    b.style.backgroundColor = color;
    b.title = name;
    b.setAttribute("aria-label", name);
    $("color-options").append(b);
  }


}
async function newBot(proposal = null) {
  try { await loadProviderAccounts(); } catch { notice("Provider list unavailable; showing saved choices."); }
  $("bot-form").elements.provider.replaceChildren(...providerOptions(state.general.default_provider).map(([id,name])=>new Option(name,id)));
  state.botProposal = proposal;
  const draft = proposal?.bot;
  state.newProfile = draft?{...defaultProfile,...draft.profile}:newAvatarProfile();
  state.newAvatarExplicit=!!draft;
  $("bot-form").reset();
  const fields = $("bot-form").elements;
  fields.name.value = draft?.name || '';
  fields.label.value = draft?.profile.label || '';
  fields.description.value = draft?.profile.description || '';
  fields.instructions.value = draft?.instructions || 'Be a thoughtful, practical personal assistant. Use the shared computer when useful. Ask before taking consequential actions.';
  fields.provider.value = draft?.provider || state.general.default_provider || 'codex';
  $("bot-dialog").classList.toggle('is-teammate-draft',!!proposal);
  $("bot-dialog-title").textContent = proposal ? 'Teammate draft' : 'New bot';
  $("new-avatar-button").replaceChildren(character({...state.newProfile,name:fields.name.value},90));
  $("bot-dialog").showModal();
  fields.provider.parentElement.querySelector('.bot-provider-picker')?.remove();
  botProviderPicker(fields.provider,draft?.profile?.provider_account_id);
  const models = modelControls(fields.provider.value, draft?.model || "", draft?.reasoning_effort || "",false,fields.provider.dataset.accountId);
  $("new-model-controls").replaceChildren(models.root);
  $("bot-form").elements.provider.onchange = (e) =>
    models.changeProvider(e.target.value,e.target.dataset.accountId);
}
const modelCache = new Map(), modelNames = new Map();
// The name a person sees for a catalogue entry, as the model picker lists it.
function modelDisplayName(m) {
  return (m.selectionKind==='fixed'&&m.advanced?m.versionLabel:'')||m.displayName||m.model;
}
// Names shown on composer labels survive reloads, so a catalogue (which can
// start a provider session) is fetched only for a model not labelled before.
const shownModelNames=(()=>{
  try{const saved=JSON.parse(localStorage.getItem('kindred-model-names')||'{}');
    return new Map(Object.entries(saved).filter(([,v])=>typeof v==='string'));}catch{return new Map();}
})();
function rememberModelName(key,name){
  if(shownModelNames.get(key)===name)return;
  shownModelNames.delete(key);shownModelNames.set(key,name);
  while(shownModelNames.size>40)shownModelNames.delete(shownModelNames.keys().next().value);
  try{localStorage.setItem('kindred-model-names',JSON.stringify(Object.fromEntries(shownModelNames)));}catch{}
}
// Label the composer with the catalogue's display name, not the raw model id.
function composerBotLabel(trigger,bot) {
  const [provider,account,model,effort]=modelSelection(bot);
  const key=accountCacheKey(provider,account)+'\n'+model;
  const known=model&&(modelNames.get(key)||shownModelNames.get(key));
  composerModelLabel(trigger,provider,model,effort,known);
  if(known)rememberModelName(key,known);
  if(!model||known)return;
  loadModels(provider,false,account).then(()=>{
    const name=modelNames.get(key);
    if(!name)return;
    rememberModelName(key,name);
    // An open picker owns the label; it restores this one when it closes.
    if(trigger.isConnected&&trigger.getAttribute('aria-expanded')!=='true')
      composerModelLabel(trigger,provider,model,effort,name);
  }).catch(()=>{});
}
function accountCacheKey(provider, id) { return id ? provider+'#'+id : provider; }
function accountApi(provider,action,id='',payload={}) {
  if(provider==='codex')return api('/codex/'+action+(id?'?account_id='+encodeURIComponent(id):''),'POST',payload);
  return api('/provider-cli/'+provider+'/'+action,'POST',id?{...payload,account_id:id}:payload);
}
async function loadModels(provider, refresh = false, accountId='') {
  const key=accountCacheKey(provider,accountId);
  if (!refresh && modelCache.has(key)) return modelCache.get(key);
  const request = (['codex','claude-code','kimi-code'].includes(provider) ? accountApi(provider,'models',accountId) : api(
    provider === "openrouter" ? "/openrouter/models" : ["opencode","opencode-go"].includes(provider) ? "/opencode/"+provider+"/models" : "/providers/"+provider+"/models",
    provider.startsWith('custom-')&&refresh ? "POST" : "GET",
    provider.startsWith('custom-')&&refresh ? {} : undefined,
  ))
    .then((result) => {
      if(result.catalog?.error)notice(result.catalog.error+(result.data?.length?' Using the saved catalogue.':''),true);
      for(const m of result.data||[])modelNames.set(key+'\n'+m.model,modelDisplayName(m));
      return result.data || [];
    })
    .catch((e) => {
      modelCache.delete(key);
      throw e;
    });
  modelCache.set(key, request);
  return request;
}
function modelControls(initialProvider, initialModel, initialEffort, configuringDefault=false, accountId='', includeVersions=false) {
  const root = node("div", "model-controls"),
    model = select([], ""),
    effort = select([], "");
  model.name = "model";
  model.dataset.searchable = "true";
  effort.name = "reasoning_effort";
  model.setAttribute("aria-label", "Model");
  effort.setAttribute("aria-label", "Thinking level");
  const modelLabel = node("label", "", "Model"),
    effortLabel = node("label", "", "Thinking level"),
    help = node("p", "muted small");
  modelLabel.append(model);
  effortLabel.append(effort);
  const refresh = button(
    "Refresh models",
    () => populate(true),
    "subtle-button small-button",
    "refresh",
  );
  const versions = switchField("Show model versions", includeVersions);
  versions.label.classList.add('model-version-toggle');versions.label.hidden = true;
  root.append(modelLabel, versions.label, effortLabel, help, refresh);
  let provider = initialProvider,
    wantedModel = initialModel,
    wantedEffort = initialEffort,
    catalog = [],
    generation = 0, loaded = false;
  const drafts = new Map();
  function thoughts(value = "") {
    const selected =
      catalog.find((m) => m.model === (model.value || (!configuringDefault && state.general.model_defaults?.[provider]?.model))) ||
      (model.value === "" ? catalog.find((m) => m.isDefault) : null);
    const options =
      Array.isArray(selected?.supportedReasoningEfforts)
        ? (selected?.supportedReasoningEfforts || []).map((e) => [
            e.reasoningEffort,
            e.description,
          ])
        : selected?.reasoning
          ? [
              ["low", "Lighter reasoning"],
              ["medium", "Balanced reasoning"],
              ["high", "Deeper reasoning"],
            ]
          : [];
    const names = effortLabels;
    effort.replaceChildren();
    effort.append(
      new Option(
        !configuringDefault && !model.value && state.general.model_defaults?.[provider]?.reasoning_effort
          ? `General default (${names[state.general.model_defaults[provider].reasoning_effort] || state.general.model_defaults[provider].reasoning_effort})`
          : selected?.defaultReasoningEffort
          ? `Model default (${names[selected.defaultReasoningEffort] || selected.defaultReasoningEffort})`
          : "Model default",
        "",
      ),
    );
    for (const [id, description] of options) {
      const o = new Option(names[id] || id, id);
      o.title = description;
      effort.append(o);
    }
    if (value && !options.some(([id]) => id === value)) {
      const missing = new Option(
        `${names[value] || value} (unavailable)`,
        value,
      );
      missing.disabled = true;
      effort.append(missing);
      effort.setCustomValidity(
        "Choose a thinking level supported by this model.",
      );
    } else effort.setCustomValidity("");
    effort.value = value;
    effort.disabled = !selected && !value;
    const creditNotice = /\brequires usage credits\b/i.test(selected?.description||'') ? 'Requires usage credits' : '';
    help.textContent = model.validity.customError ? 'Saved model is unavailable. Choose another model.' : creditNotice;
    help.hidden = !help.textContent;
  }
  async function populate(force = false) {
    const ticket = ++generation;
    loaded = false;
    model.replaceChildren(
      new Option(wantedModel || "Loading models…", wantedModel),
    );
    model.disabled = true;
    // Keep saved values intact while fetching, including when offline.
    effort.replaceChildren(
      new Option(wantedEffort || "Model default", wantedEffort),
    );
    effort.disabled = false;
    help.textContent = '';help.hidden = true;
    try {
      const data = await loadModels(provider, force,accountId);
      if (ticket !== generation) return;
      catalog = data.filter((m) => !m.hidden);
      model.replaceChildren();
      const savedDefault=!configuringDefault&&state.general.model_defaults?.[provider]?.model;
      model.required = provider !== 'codex' && !savedDefault;
      if(savedDefault){
        const selected=catalog.find(m=>m.model===savedDefault);
        model.append(new Option('Default · '+(selected?.displayName||savedDefault),''));
      } else if (provider === "codex") {
        const d = catalog.find((m) => m.isDefault);
        model.append(
          new Option(
            d ? `Provider default · ${d.displayName}` : "Provider default",
            "",
          ),
        );
      } else {
        model.append(new Option("Choose a model", ""));
        model.required = true;
      }
      versions.label.hidden = provider !== 'claude-code' || !catalog.some(m=>m.advanced);
      for (const m of catalog) {
        if(m.advanced && !versions.input.checked && m.model!==wantedModel)continue;
        model.append(new Option(m.selectionKind==='fixed' && (m.advanced||versions.input.checked) ? m.versionLabel || m.model : m.displayName || m.model, m.model));
      }
      if (wantedModel && !catalog.some((m) => m.model === wantedModel)) {
        const missing = new Option(`${wantedModel} (unavailable)`, wantedModel);
        missing.disabled = true;
        model.append(missing);
        model.setCustomValidity("Choose a model from the current catalog.");
      } else model.setCustomValidity("");
      model.value = wantedModel;
      model.disabled = false;
      thoughts(wantedEffort);
      loaded = true;
    } catch (e) {
      if (ticket !== generation) return;
      model.disabled = false;
      // Never leave a finished, failed load reading "Loading models…".
      if (!wantedModel)
        model.replaceChildren(
          new Option(provider === "codex" ? "Provider default" : "Models unavailable", ""),
        );
      help.textContent =
        e.message +
        (wantedModel ? " Your saved selection is unchanged." : "") +
        " Refresh models to try again.";
      help.hidden = false;
      // A saved configuration may still be edited offline; new configurations need a catalog.
      model.setCustomValidity(
        initialModel || (initialProvider === provider && provider === "codex")
          ? ""
          : "Load the model catalog first.",
      );
    }
  }
  versions.input.addEventListener('change',e=>{e.stopPropagation();void populate();});
  model.onchange = () => {
    model.setCustomValidity("");
    wantedModel = model.value;
    wantedEffort = "";
    thoughts();
  };
  effort.onchange = () => {
    effort.setCustomValidity("");
    wantedEffort = effort.value;
  };
  function changeProvider(next,nextId='') {
    drafts.set(accountCacheKey(provider,accountId), [model.value, effort.value]);
    accountId=nextId;
    provider = next;
    [wantedModel, wantedEffort] = drafts.get(accountCacheKey(next,accountId)) || ["", ""];
    model.required = provider !== "codex";
    return populate();
  }
  const ready=populate();
  return { root, model, effort, changeProvider, versions, help, populate, ready, loaded:()=>loaded, catalogue:()=>catalog };
}

const effortLabels={none:'None',minimal:'Minimal',low:'Low',medium:'Medium',high:'High',xhigh:'Extra high',max:'Maximum',ultra:'Ultra'};
function composerModelLabel(trigger,provider,model,effort,display,account){
  const name=providerName({provider});
  let label=display||model||name;
  if(!display){
    label=label.replace(/^gpt-/i,'GPT-').replace(/^(?:claude-)?(opus|sonnet|haiku|fable)(?:-(\d+)(?:-(\d+))?)?(?=-|$|\[)/i,
      (_,family,major,minor)=>family[0].toUpperCase()+family.slice(1)+(major?' '+major:'')+(minor?'.'+minor:''));
    label=label.replace(/\[1m\]$/i,' (1M)');
  }
  const text=node('span','provider-name',label);
  if(effort)text.append(node('span','provider-effort',' · '+(effortLabels[effort]||effort)));
  trigger.dataset.provider=provider;
  trigger.title=['Model settings',name,account,label===name?'':label,effortLabels[effort]||effort].filter(Boolean).join(' · ');
  trigger.setAttribute('aria-label',trigger.title);
  trigger.replaceChildren(composerProviderMark(provider),text,icon('chevronDown',13));
}
function composerProviderMark(id,railName) {
  const mark=node('span','provider-mark');
  mark.setAttribute('aria-hidden','true');
  if(id==='codex'){
    for(const color of ['white','black']){
      const img=node('img','openai-logo openai-'+color);
      img.src='/openai-'+color+'.svg';img.alt='';mark.append(img);
    }
  }else if(['claude-code','openrouter','kimi-code'].includes(id)){
    const symbol=node('span','provider-symbol');symbol.dataset.provider=id;mark.append(symbol);
  }else if(railName){
    // Distinguish unbranded providers even when the narrow rail hides names.
    mark.classList.add('model-picker-initials');
    mark.textContent=/\s/.test(railName)?personInitials(railName):Array.from(railName).slice(0,2).join('').toUpperCase();
  }else mark.append(icon('network',18));
  return mark;
}

function modelSelection(bot) {
  return [bot.provider,bot.profile?.provider_account_id||'',bot.model||'',bot.reasoning_effort||''];
}

// Let each connection appear as soon as its own status is verified.
async function connectedModelAccounts(update) {
  const providers=await loadProviderAccounts();
  const slots=providers.flatMap(p=>(p.accounts?.length?p.accounts:[{id:''}]).map(a=>({p,a})));
  let pending=slots.length,incomplete=false;
  if(!pending)update({accounts:[],pending,incomplete});
  await Promise.all(slots.map(async slot=>{
    const {p,a}=slot;
    try{
      const status=p.kind==='subscription'?await subscriptionStatus({...p},false,a.id):p;
      slot.connected=status.connected;
    }catch{incomplete=true;}
    pending--;
    update({accounts:slots.filter(s=>s.connected),pending,incomplete});
  }));
}

// Bot preferences use a full PUT. Read the latest preferences inside the same
// write queue as identity edits and refuse to replace a newer model selection.
function saveComposerModel(bot,token,original,[provider,account,model,reasoning_effort]) {
  return queueAvatarWrite(bot.id,async()=>{
    const guard=()=>{
      if(state.token!==token||state.bot?.id!==bot.id)throw new Error('Conversation changed. Reopen the model menu.');
      const editor=botSettingsDrafts.get(bot.id);
      if(editor?.token===token&&editor.saver.dirty)throw new Error('Finish saving bot settings first.');
    };
    guard();
    const latest=(await api('/bots')).find(item=>item.id===bot.id);
    guard();
    if(!latest||latest.profile?.archived||JSON.stringify(modelSelection(latest))!==original)
      throw new Error('Bot settings changed elsewhere. Reopen the model menu.');
    state.botWriteEpoch=(state.botWriteEpoch||0)+1;
    try{
      const saved=await api('/bots/'+bot.id,'PUT',{...latest,provider,model,reasoning_effort,
        profile:{...latest.profile,provider_account_id:account},preserve_text:true});
      if(state.token!==token)return;
      state.bots=state.bots.map(b=>b.id===bot.id?saved:b);
      if(state.bot?.id===bot.id){
        state.bot=saved;
        state.headerKey='';state.navKey='';state.panelKey='';
        renderSidebar();renderHeader();
        if(state.view==='settings')renderBotSettings();
      }
    }finally{state.botWriteEpoch++;}
  });
}

function openComposerModelPicker(trigger) {
  const bot=state.bot,token=state.token;
  if(!bot||!trigger.isConnected||document.querySelector('dialog[open]'))return;
  const original=JSON.stringify(modelSelection(bot));
  const [initialProvider,initialAccount]=modelSelection(bot);
  // provider/account is the slot being browsed; pick is the slot whose model
  // is chosen. Browsing never changes the choice: only a model click does.
  let provider=initialProvider,account=initialAccount,saving=false;
  const pick={provider,account};
  let connected={accounts:[],pending:true},shown=[];
  const drafts=new Map(),chosenAccounts=new Map([[provider,account]]);
  const dialog=node('dialog','composer-model-picker'),body=node('div','model-picker-body');
  dialog.setAttribute('aria-label','Model settings for '+bot.name);
  // A native tap must not summon the software keyboard until Search is tapped.
  body.tabIndex=-1;body.autofocus=true;
  const columns=node('div','model-picker-columns'),footer=node('div','model-picker-footer');
  const error=node('div','model-picker-error');
  error.setAttribute('role','alert');
  const group=(kind,label)=>{
    const list=node('div','model-picker-'+kind);
    list.setAttribute('role','group');list.setAttribute('aria-label',label);
    return list;
  };
  const action=(label,fn,kind)=>{
    const el=node('button','model-picker-'+kind,label||undefined);
    el.type='button';el.onclick=fn;return el;
  };
  function column(kind,label,title){
    const section=node('div','model-picker-column'),list=group(kind,label);
    list.classList.add('model-picker-list');
    section.append(title, list);columns.append(section);return list;
  }
  const providerList=column('providers','Connected providers',node('div','model-picker-heading','Provider'));
  const searchBox=node('div','model-picker-heading model-picker-searchbox');
  const search=node('input','model-picker-search'),slash=node('kbd','','/');
  search.placeholder='Search models…';search.autocomplete='off';search.spellcheck=false;
  search.setAttribute('aria-label','Search models across connected providers');
  search.setAttribute('aria-keyshortcuts','/');
  const clear=action('',clearSearch,'clear');
  clear.setAttribute('aria-label','Clear search');clear.append(icon('close',16));
  searchBox.append(icon('search',17),search,clear,slash);
  searchBox.onclick=e=>{if(!clear.contains(e.target))search.focus();};
  const models=column('options','Models',searchBox);
  const levels=column('levels','Reasoning effort',node('div','model-picker-heading','Reasoning'));
  const accounts=group('accounts','Connected accounts');
  const cancel=action('Cancel',()=>dialog.close(),'cancel'),done=action('Done',finish,'done');
  footer.append(accounts,cancel,done);
  body.append(columns,error,footer);dialog.append(body);
  const current=()=>drafts.get(accountCacheKey(provider,account));
  const picked=()=>drafts.get(accountCacheKey(pick.provider,pick.account));
  const term=()=>search.value.trim().toLowerCase();
  const selected=list=>list.querySelector('[aria-pressed=true]');
  const active=()=>dialog.open&&state.token===token;
  const isCurrent=slot=>slot.p.id===provider&&slot.a.id===account;
  const slotFor=id=>connected.accounts.find(s=>s.p.id===id&&s.a.id===chosenAccounts.get(id))
    ||connected.accounts.find(s=>s.p.id===id);
  const providers=()=>[...new Set(connected.accounts.map(s=>s.p.id))];
  const choice=(title,pressed,fn)=>{
    const row=action('',fn,'choice');
    row.title=title;row.setAttribute('aria-label',title);row.setAttribute('aria-pressed',String(pressed));
    return row;
  };
  function reveal(item,focus=false){
    if(!item)return;
    if(focus)item.focus({preventScroll:true});
    const list=item.parentElement,box=list.getBoundingClientRect(),r=item.getBoundingClientRect();
    if(r.bottom>box.bottom)list.scrollTop+=r.bottom-box.bottom+5;
    else if(r.top<box.top)list.scrollTop-=box.top-r.top+5;
    if(r.right>box.right)list.scrollLeft+=r.right-box.right;
    else if(r.left<box.left)list.scrollLeft-=box.left-r.left;
  }

  // Each verified account owns a draft. Search lazily requests the last
  // selected account per provider, so it never mixes accounts or saves a choice.
  function catalogue(slot,force=false){
    const {p,a}=slot,key=accountCacheKey(p.id,a.id);
    let draft=drafts.get(key);
    if(draft&&!force)return draft;
    if(!draft){
      const initial=p.id===initialProvider&&a.id===initialAccount;
      const controls=modelControls(p.id,initial?bot.model||'':'',initial?bot.reasoning_effort||'':'',false,a.id,true);
      draft={slot,controls,expanded:false};drafts.set(key,draft);
    }
    draft.loading=true;
    const {controls}=draft;
    (force?controls.populate(true):controls.ready).then(()=>{
      draft.metadata=new Map(controls.catalogue().map(m=>[m.model,m]));
      draft.loading=false;
      if(active()&&!saving&&(draft===current()||draft===picked()||term()))paint();
    });
    return draft;
  }
  function activate(slot){
    provider=slot.p.id;account=slot.a.id;
    chosenAccounts.set(provider,account);
    search.value='';models.scrollTop=0;error.textContent='';
    catalogue(slot);
  }
  function drawProviders(){
    providerList.replaceChildren();
    const ids=providers();
    for(const id of ids){
      const slot=slotFor(id);
      const row=choice(slot.p.name,isCurrent(slot),e=>{
        activate(slot);paint();
        if(!e.detail)reveal(selected(providerList),true);
      });
      row.dataset.provider=id;
      if(id===pick.provider)row.dataset.current='true';
      row.append(composerProviderMark(id,slot.p.name),node('span','model-picker-name',slot.p.name));
      providerList.append(row);
    }
    if(!ids.length)providerList.append(node('span','model-picker-placeholder',connected.pending?'…':'—'));
  }
  function drawAccounts(){
    accounts.replaceChildren();
    const slots=connected.accounts.filter(s=>s.p.id===provider);
    if(!slots.length)return;
    const label=node('span','model-picker-account-label');
    label.append(icon('user',15),'Account');accounts.append(label);
    if(slots.length===1&&isCurrent(slots[0])){
      const name=slots[0].a.nickname|| (slots[0].p.kind==='api'?'API key':'Default');
      const identity=node('span','model-picker-name',name);identity.title=name;
      accounts.append(identity);return;
    }
    const segment=node('div','model-picker-segment');
    for(const slot of slots){
      const name=slot.a.nickname||'Default';
      const row=choice(name,isCurrent(slot),e=>{
        activate(slot);paint();reveal(selected(accounts),!e.detail);
      });
      row.dataset.account=slot.a.id;
      row.append(node('span','model-picker-name',name));segment.append(row);
    }
    accounts.append(segment);reveal(selected(accounts));
  }
  function choose(index,keyboard){
    const entry=shown[index];if(!entry)return;
    const {draft,value}=entry,{model}=draft.controls;
    pick.provider=draft.slot.p.id;pick.account=draft.slot.a.id;
    activate(draft.slot);
    if(model.value!==value){model.value=value;model.onchange();}
    if(draft.metadata.get(value)?.advanced)draft.expanded=true;
    paint();
    if(keyboard)reveal(selected(models),true);
  }
  function drawModels(){
    const query=term(),draft=current(),chosen=picked(),top=models.scrollTop;
    clear.hidden=!search.value;slash.hidden=!clear.hidden;
    const normalize=s=>s.toLowerCase().replace(/[\s._/\-]+/g,'');
    const words=query.split(/\s+/).map(normalize);
    const sources=query?providers().sort((a,b)=>Number(b===provider)-Number(a===provider)).map(id=>catalogue(slotFor(id)))
      :draft?[draft]:[];
    const rows=document.createDocumentFragment();
    shown=[];
    for(const source of sources){
      if(source.loading||!source.controls.loaded())continue;
      const {model}=source.controls,{p}=source.slot;
      for(const option of model.options){
        const {value}=option,info=source.metadata.get(value);
        if(option.disabled||(!value&&model.required))continue;
        const pressed=source===chosen&&value===model.value;
        if(!query&&info?.advanced&&!source.expanded&&!pressed)continue;
        const label=option.text;
        if(query){
          const match=normalize([p.name,label,value,info?.displayName].join(' '));
          if(!words.every(word=>match.includes(word)))continue;
        }
        const n=shown.push({draft:source,value})-1;
        const row=choice(label+' via '+p.name,pressed,e=>choose(n,!e.detail));
        row.dataset.model=value;row.dataset.provider=p.id;
        if(query)row.append(composerProviderMark(p.id,p.name));
        const text=node('span','model-picker-text');
        const [name,...details]=label.split(' · ');
        text.append(node('span','model-picker-name',name));
        if(query)details.unshift(p.name);
        if(details.length)text.append(node('small','model-picker-name',details.join(' · ')));
        row.append(text);
        if(pressed)row.append(icon('check',16));
        if(n<9){
          const hint=node('kbd','',(queueOnMac?'⌘':'Ctrl ')+(n+1));hint.setAttribute('aria-hidden','true');
          row.append(hint);
        }
        rows.append(row);
      }
    }
    const pending=sources.some(d=>d.loading)||(!shown.length&&connected.pending);
    if(!shown.length){
      const failed=!draft?.loading&&draft&&!draft.controls.loaded();
      const message=pending?'Loading models…':query?'No matching models':failed?draft.controls.help.textContent
        :!draft?(connected.accounts.length?'Choose a connected provider.':connected.incomplete?'Couldn’t verify connections.':'Connect a provider in Settings.')
        :'No models available.';
      const empty=node('div','model-picker-placeholder',message);
      if(query)empty.append(action('Clear search',clearSearch,'retry'));
      rows.append(empty);
    }
    if(!query&&draft&&!draft.loading&&!draft.controls.versions.label.hidden){
      const toggle=action('',e=>{
        draft.expanded=!draft.expanded;
        drawModels();
        const next=models.querySelector('.model-picker-versions');
        if(draft.expanded||!e.detail)reveal(next,!e.detail);else reveal(selected(models));
      },'choice model-picker-versions');
      toggle.setAttribute('aria-expanded',String(draft.expanded));
      toggle.append(icon('chevronDown',15),draft.expanded?'Hide pinned versions':'Show pinned versions');
      rows.append(toggle);
    }
    if(!query&&draft&&!draft.loading){
      const refresh=action('',()=>{error.textContent='';catalogue(draft.slot,true);paint();},'choice model-picker-refresh');
      refresh.append(icon('refresh',15),'Refresh models');rows.append(refresh);
    }
    models.replaceChildren(rows);models.scrollTop=top;
  }
  function drawLevels(){
    levels.replaceChildren();
    const draft=current();
    if(draft?.loading)return;
    if(draft!==picked()){levels.append(node('span','model-picker-placeholder','Choose a model'));return;}
    const {effort,model}=draft?.controls||{};
    if(!draft?.controls.loaded()||model.validity.customError||(model.required&&!model.value)){
      levels.append(node('span','model-picker-placeholder','Choose a model'));return;
    }
    const options=[...effort.options].filter(o=>!o.disabled);
    if(options.length===1){
      const fixed=node('div','model-picker-placeholder');
      fixed.append(icon('lock',20),node('strong','','Model default'),'This model handles reasoning automatically.');
      levels.append(fixed);return;
    }
    const count=options.length-1;
    options.forEach(({value,text,title},i)=>{
      const pressed=value===effort.value;
      const row=choice(text,pressed,e=>{
        effort.value=value;effort.onchange();error.textContent='';
        drawLevels();preview();reveal(selected(levels),!e.detail);
      });
      row.dataset.level=value;
      if(title)row.title=title;
      const bars=node('span','model-picker-bars');bars.setAttribute('aria-hidden','true');
      if(!i)bars.append(icon('refresh',14));
      else for(let n=0;n<count;n++){
        const bar=node('i',n<i?'filled':'');
        bar.style.height=Math.round(4+10*n/Math.max(1,count-1))+'px';
        bars.append(bar);
      }
      const name=text.replace(/ \(.+\)$/,'');
      row.append(bars,node('span','model-picker-name',i?name:'Default'));
      if(pressed)row.append(icon('check',16));
      else if(!i&&name!==text)row.append(node('small','',text.slice(name.length+2,-1)));
      levels.append(row);
    });
  }
  const shownName=model=>model.value&&modelNames.get(accountCacheKey(pick.provider,pick.account)+'\n'+model.value)||model.selectedOptions[0]?.text;
  function preview(){
    const draft=picked();
    if(!draft||draft.loading||!draft.controls.loaded())return;
    const {model,effort,help}=draft.controls;
    if(!help.hidden&&!error.textContent)error.textContent=help.textContent;
    if(!model.validity.valid||!effort.validity.valid)return;
    composerModelLabel(trigger,pick.provider,model.value,effort.value,shownName(model),draft.slot.a.nickname);
  }
  function paint(){
    // An unrelated provider can finish connecting mid-navigation.
    const focused=document.activeElement,group=focused?.closest('.model-picker-list,.model-picker-segment');
    const key=group&&focused.getAttribute('aria-label');
    drawProviders();drawAccounts();drawModels();drawLevels();preview();
    if(!term())reveal(selected(models));
    reveal(selected(levels));
    if(key){
      const list=group.isConnected?group:accounts;
      reveal([...list.querySelectorAll('button')].find(row=>row.getAttribute('aria-label')===key),true);
    }
  }
  function clearSearch(){
    search.value='';drawModels();reveal(selected(models));search.focus();
  }
  search.oninput=()=>{models.scrollTop=0;drawModels();};

  async function finish(){
    if(saving)return;
    const draft=picked();
    if(!draft){dialog.close();return;}
    const {model,effort}=draft.controls;
    const next=[pick.provider,pick.account,model.value,effort.value];
    if(JSON.stringify(next)===original){dialog.close();return;}
    if(draft.loading||!draft.controls.loaded()||!model.validity.valid||!effort.validity.valid){
      error.textContent=draft.loading?'Wait for models to load.':'Choose an available model and effort, or cancel.';
      return;
    }
    saving=true;body.inert=true;dialog.setAttribute('aria-busy','true');
    error.textContent='Saving…';
    try{
      await saveComposerModel(bot,token,original,next);
      const saved=$('composer-hint').querySelector('.composer-provider');
      if(active()&&state.bot?.id===bot.id&&saved)
        composerModelLabel(saved,pick.provider,model.value,effort.value,shownName(model),draft.slot.a.nickname);
      dialog.close();
    }catch(e){
      if(active())paint();
      error.textContent=e.message||'Couldn’t save that model. Try again.';
    }
    finally{saving=false;body.inert=false;dialog.removeAttribute('aria-busy');}
  }
  dialog.onkeydown=e=>{
    if(e.isComposing||saving)return;
    if(e.key==='Escape'){e.preventDefault();dialog.close();return;}
    if((e.metaKey||e.ctrlKey)&&!e.altKey&&!e.shiftKey&&/^[1-9]$/.test(e.key)){
      e.preventDefault();choose(Number(e.key)-1,true);return;
    }
    if(e.key==='/'&&e.target!==search&&!e.metaKey&&!e.ctrlKey){e.preventDefault();search.focus();return;}
    if(e.target===search){
      if(e.key==='Enter'){e.preventDefault();choose(0,true);}
      if(e.key==='ArrowDown'){e.preventDefault();reveal(models.querySelector('button'),true);}
      return;
    }
    if(!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key))return;
    const lists=[providerList,models,levels],index=lists.findIndex(list=>list.contains(e.target));
    if(index<0)return;
    e.preventDefault();
    if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
      const to=lists[index+(e.key==='ArrowRight'?1:-1)];
      if(to)reveal(selected(to)||to.querySelector('button'),true);
    }else{
      const rows=[...lists[index].querySelectorAll('button')],n=rows.indexOf(e.target);
      reveal(rows[(n+(e.key==='ArrowDown'?1:-1)+rows.length)%rows.length],true);
    }
  };
  dialog.oncancel=e=>{if(saving)e.preventDefault();};
  let outside=false;
  dialog.onpointerdown=e=>{outside=e.target===dialog;};
  dialog.onclick=e=>{
    if(e.target!==dialog)return;
    // The generic backdrop handler would dismiss before a save can fail.
    e.stopPropagation();
    if(outside)void finish();
  };

  function position(){
    if(!dialog.open)return;
    const view=window.visualViewport,layout=window.__KINDRED_IOS_LAYOUT||{};
    const left=(view?.offsetLeft||0)+(layout.leftInset||0)+12,top=(view?.offsetTop||0)+(layout.topInset||0)+12;
    const width=Math.max(0,(view?.width||innerWidth)-(layout.leftInset||0)-(layout.rightInset||0)-24);
    const height=Math.max(0,(view?.height||innerHeight)-(layout.topInset||0)-(layout.bottomInset||0)-24);
    const compact=width<650||layout.isDuo||matchMedia('(pointer:coarse)').matches;
    dialog.dataset.layout=width<526?'folded':compact?'compact':'desktop';
    dialog.style.maxHeight=height+'px';dialog.style.maxWidth=width+'px';
    const box=$('composer').getBoundingClientRect();
    const x=Math.min(left+width-dialog.offsetWidth,box.left+(box.width-dialog.offsetWidth)/2);
    const y=Math.min(top+height-dialog.offsetHeight,box.top-dialog.offsetHeight-10);
    dialog.style.left=Math.max(left,x)+'px';
    dialog.style.top=Math.max(top,y)+'px';
  }
  const observer=new ResizeObserver(position);
  dialog.onclose=()=>{
    observer.disconnect();window.visualViewport?.removeEventListener('resize',position);
    window.visualViewport?.removeEventListener('scroll',position);
    trigger.setAttribute('aria-expanded','false');
    if(trigger.isConnected)composerBotLabel(trigger,state.bot?.id===bot.id?state.bot:bot);
    dialog.remove();
  };
  document.body.append(dialog);dialog.showModal();trigger.setAttribute('aria-expanded','true');
  observer.observe(document.documentElement);observer.observe($('composer'));
  window.visualViewport?.addEventListener('resize',position);
  window.visualViewport?.addEventListener('scroll',position);
  position();paint();
  const update=next=>{
    if(!active())return;
    connected=next;
    if(saving)return;
    const slot=connected.accounts.find(isCurrent);
    if(slot&&!current())catalogue(slot);
    paint();
  };
  connectedModelAccounts(update).catch(()=>update({accounts:[],incomplete:true}));
}

function editRoutine(r) {
  if(r?.trigger==='activity')return openActivityRoutine(r);
  if (!state.bots.some(b=>!profile(b).archived)) return notice('Add an active bot first.');
  const opener=document.activeElement;
  $('routine-dialog').addEventListener('close',()=>{if(opener?.isConnected)opener.focus({preventScroll:true});else {const heading=$('details-content')?.querySelector('h3')||$('settings-content')?.querySelector('h3');if(heading){heading.tabIndex=-1;heading.focus({preventScroll:true});}}},{once:true});
  state.editRoutine = r || null;
  state.editRoutineBotId = r?.bot_id || screenBotId() || state.bots.find(b=>!profile(b).archived)?.id;
  const f = $("routine-form");
  f.reset();
  const assigned=f.elements.bot_id;assigned.replaceChildren();
  for(const b of state.bots.filter(b=>!profile(b).archived||b.id===state.editRoutineBotId)){const option=node('option','',b.name);option.value=b.id;assigned.append(option);}
  assigned.value=state.editRoutineBotId;assigned.disabled=!!r?.id;
  f.elements.schedule_mode.querySelector('[value="activity"]').disabled=!!r?.id;
  f.elements.timezone.value=r?.schedule?.timezone || botTimezone();
  const daily=r?.schedule?.days?.length===7&&r.schedule.start===r.schedule.end;
  const windowed=!!r?.schedule&&r.schedule.start!==r.schedule.end;
  const windowOption=f.elements.schedule_mode.querySelector('[value=window]');windowOption.hidden=!windowed;windowOption.disabled=!windowed;
  f.elements.schedule_mode.value=r?.run_at?'once':r?.schedule?(windowed?'window':daily?'daily':'weekly'):r?'interval':'daily';
  f.elements.daily_time.value=daily?r.schedule.start:'08:00';
  const onceDate=new Date((r?.run_at||Math.ceil(Date.now()/1000)+3600)*1000);
  const onceLocal=localDateInput(onceDate,f.elements.timezone.value);
  f.elements.run_date.value=onceLocal.slice(0,10);f.elements.once_time.value=onceLocal.slice(11,16);
  renderRoutineCalendar(f.elements.run_date.value);
  if(!$('routine-timezones').children.length){for(const zone of (Intl.supportedValuesOf?.('timeZone')||['UTC','America/New_York'])){const option=node('option');option.value=zone;$('routine-timezones').append(option);}}
  if(r?.schedule){const s=r.schedule;f.elements.start.value=s.start;f.elements.end.value=s.end;f.elements.every_minutes.value=s.every_minutes;for(const day of f.querySelectorAll('[name=weekday]'))day.checked=s.days.includes(Number(day.value));}
  updateRoutineScheduleFields();
  $("routine-dialog-title").textContent = r?.id ? "Edit routine" : "New routine";
  if (r) {
    f.elements.name.value = r.name;
    f.elements.prompt.value = r.prompt;
    f.elements.interval.value = r.interval_seconds / 60;
    f.elements.enabled.checked = r.enabled;
  }
  $("routine-dialog").showModal();
}
function renderRoutineCalendar(selected,month=selected.slice(0,7)){
  const host=$('routine-calendar'),f=$('routine-form').elements;
  const [year,m]=month.split('-').map(Number),date=new Date(Date.UTC(year,m-1,1));
  host.replaceChildren();
  const header=node('div','routine-calendar-heading');
  const move=delta=>{const next=new Date(Date.UTC(year,m-1+delta,1));renderRoutineCalendar(f.run_date.value,next.toISOString().slice(0,7));host.querySelector(delta<0?'[aria-label="Previous month"]':'[aria-label="Next month"]')?.focus();};
  const prev=button('‹',()=>move(-1),'icon-button'),next=button('›',()=>move(1),'icon-button');
  prev.setAttribute('aria-label','Previous month');next.setAttribute('aria-label','Next month');
  const heading=node('strong','',date.toLocaleDateString(undefined,{month:'long',year:'numeric',timeZone:'UTC'}));heading.setAttribute('aria-live','polite');
  header.append(prev,heading,next);host.append(header);
  const grid=node('div','routine-calendar-grid');
  for(const day of ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'])grid.append(node('span','muted',day));
  for(let i=0;i<(date.getUTCDay()+6)%7;i++)grid.append(node('span'));
  const count=new Date(Date.UTC(year,m,0)).getUTCDate();
  for(let day=1;day<=count;day++){
    const value=month+'-'+String(day).padStart(2,'0');
    const cell=button(String(day),()=>{f.run_date.value=value;renderRoutineCalendar(value);host.querySelector('[aria-pressed="true"]')?.focus();},'routine-calendar-day');
    cell.setAttribute('aria-label',new Date(value+'T12:00:00Z').toLocaleDateString(undefined,{year:'numeric',month:'long',day:'numeric',timeZone:'UTC'}));
    cell.setAttribute('aria-pressed',String(value===selected));grid.append(cell);
  }
  host.append(grid);
}
function updateRoutineScheduleFields(){
  const mode=$('routine-form').elements.schedule_mode.value;
  for(const key of ['interval','daily','weekly','once']){const fields=$('routine-'+key+'-fields'),active=mode===key||(key==='weekly'&&mode==='window');fields.hidden=!active;fields.disabled=!active;}
  const windowFields=$('routine-window-fields');windowFields.hidden=mode!=='window';windowFields.disabled=mode!=='window';
}
$('routine-schedule-mode').onchange=async()=>{
  if($('routine-schedule-mode').value!=='activity')return updateRoutineScheduleFields();
  const f=$('routine-form').elements;
  try{
    await openActivityRoutine(null,{bot_id:f.bot_id.value,name:f.name.value||'Monitor Gmail inbox',instructions:f.prompt.value});
    $('routine-dialog').close();
  }catch(e){notice(e.message);f.schedule_mode.value='interval';updateRoutineScheduleFields();}
};
async function openActivityRoutine(r,draft={}){
  const [data,connections]=await Promise.all([api('/inbox-monitors'),api('/composio')]);
  if(r)return editInboxMonitor(r.monitor||null,data,connections,draft);
  chooseInboxRoutine(data,connections,draft);
}
function routineScheduleLabel(r){
  if(r.trigger==='activity')return 'Constant';
  if(r.run_at)return 'Once · '+new Date(r.run_at*1000).toLocaleString(undefined,{timeZone:botTimezone(),timeZoneName:'short'});
  if(!r.schedule){const seconds=r.interval_seconds,[count,unit]=seconds%86400===0?[seconds/86400,'day']:seconds%3600===0?[seconds/3600,'hour']:[seconds/60,'minute'];return count===1?'Every '+unit:'Every '+count+' '+unit+'s';}
  const s=r.schedule,days=s.days.length===7?'Daily':JSON.stringify([...s.days].sort())==='[1,2,3,4,5]'?'Weekdays':s.days.map(d=>['','Mon','Tue','Wed','Thu','Fri','Sat','Sun'][d]).join(', ');
  if(s.start===s.end){const [h,m]=s.start.split(':').map(Number);return `${days==='Daily'?'Every day':days} at ${h%12||12}:${String(m).padStart(2,'0')} ${h<12?'AM':'PM'} · ${s.timezone}`;}
  const repeat=s.every_minutes===60?'Hourly':'Every '+s.every_minutes+' minutes';
  return `${days} · ${repeat} · ${s.start}–${s.end} · ${s.timezone}`;
}
function settingsWait(promise, message, milliseconds=5000){
  let timer;return Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error(message)),milliseconds);})]).finally(()=>clearTimeout(timer));
}
let closePermissionPage=null,settingsRevision=0,settingsRequest=null,settingsMotion=null,connectionView={};
function openSlackMonitoring(botId='') { return openSettings('connections',{botId,showSlack:true}); }
// Opens General settings at one section, expanded, for the composer's dimmed set-up buttons.
async function openSettingsSection(selector){
  await openSettings('general');
  const section=document.querySelector('#settings-dialog '+selector);if(!section)return;
  const details=section.matches('details')?section:section.querySelector('details');if(details)details.open=true;
  section.scrollIntoView({block:'start',behavior:motionAllowed()?'smooth':'instant'});
}
async function openSettings(page = "general", options={}) {
  if((page==='routines'||page==='monitors')&&state.settings==='routines'&&$('settings-dialog').open)return settingsRoutines();
  settingsMotion?.cancel();settingsMotion=null;
  const revision=++settingsRevision;settingsRequest?.abort('settings-navigation');settingsRequest=new AbortController();
  if(closePermissionPage){const close=closePermissionPage;closePermissionPage=null;void settingsWait(close(),'The device permissions view is taking too long to close.').catch(e=>notice(e.message,true));}
  if(page==='monitors')page='routines';
  const hasRoutes=window.__KINDRED_CONNECTION_ROUTES===true&&!!state.token;
  if(page==='network'&&!hasRoutes)page='general';
  if(page==='connections')connectionView=options;
  state.settings = page;
  // Keep navigation nodes alive: rebuilding them drops keyboard focus on every tab.
  if (!$('settings-nav').children.length) for (const [id, label, symbol] of [
    ["general", "General", "user"],
    ["connections", "Connections", "link"],
    ["routines", "Routines", "clock"],
    ["skills", "Skills", "book"],
    ["archived", "Archived", "archive"],
    ...(hasRoutes?[["network", "Network", "network"]]:[]),
    ["computer", "Computer", "computer"],
    ["bot-computer", "Bot Computer", "bot"],
  ]) {
    const tab=button(label,()=>openSettings(id),'settings-tab',symbol);
    // Navigation remains available while its destination loads; disabling a
    // focused button drops keyboard focus in Chromium and some native webviews.
    tab.onclick=()=>perform(()=>openSettings(id));
    tab.dataset.settingsPage=id;$('settings-nav').append(tab);
  }
  for (const tab of $('settings-nav').children) {
    const selected=tab.dataset.settingsPage===page;
    tab.classList.toggle('active',selected);
    if(selected)tab.setAttribute('aria-current','page');else tab.removeAttribute('aria-current');
  }
  $("settings-title").textContent = page==='bot-computer'?'Bot Computer':page[0].toUpperCase() + page.slice(1);
  const loading=node('p','muted','Loading…');loading.setAttribute('role','status');
  $("settings-content").replaceChildren(loading);
  $("settings-content").scrollTop=0;
  const activeTab=$('settings-nav').querySelector('[aria-current="page"]');
  if (!$('settings-dialog').open) {
    $('settings-dialog').showModal();
    // WebKit can restore focus to a previous form control and scroll the new
    // page halfway down. Give a fresh visit a stable navigation target instead.
    activeTab?.focus({preventScroll:true});
  }
  // Keep the selected page visible when the sidebar becomes a scrolling strip
  // or a text size change moves it beyond the edge of the window.
  if(activeTab){
    const revealTab=new ResizeObserver(()=>activeTab.scrollIntoView({block:'nearest',inline:'nearest'}));
    revealTab.observe($('settings-dialog').querySelector('.settings-nav'));
    revealTab.observe(activeTab);
    settingsRequest.signal.addEventListener('abort',()=>revealTab.disconnect(),{once:true});
  }
  let revealed=false;
  const reveal=()=>{
    if(revealed||settingsRevision!==revision||!$('settings-dialog').open||loading.isConnected)return;
    revealed=true;
    // Reset against the real content height, not just the short loading message.
    $('settings-content').scrollTop=0;
    if(motionAllowed())settingsMotion=trackMotion($('settings-content').animate([{opacity:0,transform:'translateY(4px)'},{opacity:1,transform:'none'}],{duration:170,easing:'cubic-bezier(.2,.8,.2,1)'}),170);
  };
  const ready={
    general: settingsGeneral,
    connections: settingsConnections,
    routines: settingsRoutines,
    skills: settingsSkills,
    archived: settingsArchived,
    network: settingsNetwork,
    computer: settingsComputer,
    "bot-computer": settingsBotComputer,
  }[page](revision);
  // General renders cached controls immediately, then refreshes in the background.
  // Never fade those controls a second time when that request eventually completes.
  reveal();
  await ready.then(reveal).catch(e=>{
    if(settingsRevision===revision&&state.settings===page)$('settings-content').replaceChildren(node('p','run-error',e.message),button('Try again',()=>openSettings(page),'outline-button','refresh'));
  });
}
async function settingsNetwork(revision) {
  const {signal}=settingsRequest,token=state.token;
  const current=()=>!signal.aborted&&settingsRevision===revision&&token===state.token&&$('settings-dialog').open;
  const refresh=iconButton('refresh','Refresh routes',()=>read(true));
  const group=settingsGroup('Server routes',[refresh]);
  group.root.classList.add('connection-routes');
  const origin=node('strong','route-origin',location.origin);
  const list=node('ul','route-list'),note=node('p','settings-group-note muted','Checking routes…');
  note.setAttribute('role','status');
  list.setAttribute('aria-label','Routes to this server');
  group.body.append(origin,list);
  const mac=window.__KINDRED_DESKTOP?.platform==='macos';
  const directions='In System Settings → Privacy & Security → Local Network, turn on Kindred. If it’s missing, click + and choose Kindred from Applications.';
  const fallback='Couldn’t open System Settings. '+directions;
  let returning=false,openFailed=false;
  const privacy=button('Open Privacy & Security',async()=>{
    if(!current()||privacy.hidden)return;
    returning=true;
    try{await settingsWait(nativeInvoke('open_local_network_settings'),'Settings did not open.');}
    catch{
      returning=false;
      if(!current()||privacy.hidden)return;
      openFailed=true;
      privacy.hidden=true;
      note.textContent=fallback;
    }
  },'outline-button route-settings','external');
  privacy.hidden=true;
  group.root.append(note,privacy);
  $('settings-content').replaceChildren(group.root);

  const kinds={lan:['network','LAN'],tailscale:['lock','Tailscale'],hostname:['link','Server name']};
  const states={active:'In use',ready:'Ready',unreachable:'Unreachable',checking:'Checking',unverified:'Unverified'};
  // Native probes only report a category. Unknown or older results stay generic.
  const failures=new Map([
    ['localNetworkDenied',mac?'Local Network off':'Access denied'],['accessDenied','Access denied'],
    ['noRoute','No route'],['refused','Connection refused'],['timeout','Timed out'],
    ['tls','HTTPS failed'],['http','Health check failed'],['identity','Unverified server'],
    ['connection','Connection failed'],
  ]);
  const hints={
    pending:'Looking for private routes…',
    current:'Kindred prefers LAN when available and switches routes automatically.',
    cached:'Showing saved routes while Kindred checks for updates.',
    empty:'This server hasn’t shared any private routes.',
    unavailable:'Route information is unavailable. Try refreshing.',
    restart:'Restart Kindred to start using these private routes.',
  };
  function render({origin:server,discovery,routes}){
    if(origin.textContent!==server)origin.textContent=server;
    // Keep selectable addresses and live labels stable across latency updates.
    routes.forEach(({kind,address,state,latencyMs,failure},index)=>{
      const [symbol,label]=kinds[kind];
      let row=list.children[index];
      if(row?.dataset.kind!==kind||row.querySelector('code').textContent!==address){
        const next=node('li','route-row'),copy=node('div','route-copy'),status=node('div','route-status');
        next.dataset.kind=kind;
        copy.append(node('span','',label),node('code','',address));
        status.append(node('span','route-state'),node('span','route-latency'));
        next.append(icon(symbol),copy,status);
        if(row)row.replaceWith(next);else list.append(next);
        row=next;
      }
      if(row.dataset.state!==state)row.dataset.state=state;
      const status=row.querySelector('.route-state');
      const message=state==='unreachable'?failures.get(failure)||states.unreachable:states[state];
      if(status.textContent!==message)status.textContent=message;
      const time=row.querySelector('.route-latency'),text=Number.isFinite(latencyMs)?latencyMs+' ms':'';
      if(time.textContent!==text)time.textContent=text;
    });
    while(list.children.length>routes.length)list.lastElementChild.remove();
    let hint=hints[discovery]||hints.unavailable;
    const local=routes.filter(r=>r.kind==='lan');
    const failed=routes.filter(r=>r.state==='unreachable');
    const denied=mac&&failed.some(r=>r.kind==='lan'&&r.failure==='localNetworkDenied');
    if(!denied)openFailed=false;
    privacy.hidden=!denied||openFailed;
    if(denied){
      hint=openFailed?fallback:directions;
    }else if(failed.some(r=>r.failure==='identity')){
      hint='Kindred couldn’t verify the server’s identity and won’t use that route.';
    }else if(failed.some(r=>r.failure==='tls')){
      hint='Kindred couldn’t verify the HTTPS connection. Check the server name and certificate.';
    }else if(local.length&&local.every(r=>r.state==='unreachable')){
      if(mac&&local.every(r=>!r.failure||r.failure==='accessDenied'||r.failure==='noRoute')){
        hint+=' On the same network as the server? '+directions;
      }else if(local.some(r=>r.failure==='accessDenied')){
        hint='Check whether your network settings or firewall allow Kindred to reach the server.';
      }else if(local.some(r=>r.failure==='refused'||r.failure==='http')){
        hint='Check that the server accepts LAN connections on the listed port. Kindred will keep trying.';
      }else{
        hint='Check that this device can reach the server on the same LAN. Kindred will keep trying.';
      }
    }
    if(note.textContent!==hint)note.textContent=hint;
  }

  let timer,sequence=0;
  async function read(refresh=false){
    clearTimeout(timer);
    if(!current()||document.hidden)return;
    const request=++sequence;
    let snapshot;
    try{snapshot=await settingsWait(nativeInvoke('connection_routes',{refresh:refresh||request===1}),'Route check timed out.',12000);}
    catch{snapshot={origin:location.origin,discovery:'unavailable',routes:[]};}
    if(!current()||request!==sequence)return;
    render(snapshot);
    timer=setTimeout(read,3000);
  }
  const update=()=>void read();
  window.addEventListener('kindred-route-changed',update,{signal});
  window.addEventListener('kindred-routes-updated',update,{signal});
  // A single trip to System Settings can fire all three return signals.
  const resume=()=>{
    if(!returning||!current()||document.hidden)return;
    returning=false;
    void read(true);
  };
  window.addEventListener('focus',resume,{signal});
  window.addEventListener('kindred-desktop-resume',resume,{signal});
  document.addEventListener('visibilitychange',()=>returning?resume():update(),{signal});
  signal.addEventListener('abort',()=>clearTimeout(timer),{once:true});
  await read();
}
async function settingsArchived(revision=settingsRevision) {
  const [bots,chats]=await Promise.all([api('/bots'),api('/chats')]);
  if(revision!==settingsRevision||state.settings!=='archived')return;
  const root=$('settings-content');root.replaceChildren();
  const archived=bots.filter(b=>profile(b).archived);
  const botGroup=settingsGroup('Bots'),chatGroup=settingsGroup('Chats');
  root.append(botGroup.root,chatGroup.root);
  if(!archived.length)botGroup.body.append(node('p','settings-empty muted small','No archived bots.'));
  for(const bot of archived){
    const row=node('div','archived-bot-row'),copy=node('div','archived-bot-copy'),actions=node('div','archived-bot-actions');
    copy.append(node('strong','',bot.name),node('span','muted small',profile(bot).label||'Archived bot'));
    actions.append(button('Restore',async()=>{
      const fresh=(await api('/bots')).find(b=>b.id===bot.id);if(!fresh)throw new Error('This bot no longer exists.');
      await api('/bots/'+bot.id,'PUT',{...fresh,preserve_text:true,profile:{...profile(fresh),archived:false}});
      await refresh(true);await settingsArchived(revision);notice(bot.name+' restored.');
    },'archive-restore','restore'),iconButton('trash','Delete permanently',()=>confirmDeleteArchivedBot(bot)));
    actions.lastElementChild.classList.add('archive-delete');
    row.append(buddy(bot,32),copy,actions);botGroup.body.append(row);
  }
  const archivedChats=[...chats,...state.chats.filter(c=>c.shared)].filter(c=>c.archived&&!c.id.startsWith('dm-'));
  if(!archivedChats.length)chatGroup.body.append(node('p','settings-empty muted small','No archived chats.'));
  for(const chat of archivedChats){const row=node('div','archived-bot-row');row.append(node('strong','archived-bot-copy',chat.name),button('Restore',async()=>{const fresh=chat.shared?chat:(await api('/chats/'+chat.id+'?limit=1')).chat;await api('/chats/'+chat.id,'PUT',chat.shared?{archived:false}:{...fresh,archived:false});await refresh(true);await settingsArchived(revision);},'archive-restore','restore'));chatGroup.body.append(row);}
}
function confirmDeleteArchivedBot(bot){
  const d=modal('Permanently delete '+bot.name+'?','text-dialog'),form=node('form'),name=field('Type '+bot.name+' to confirm','','input',{autocomplete:'off'}),error=node('p','run-error');
  form.append(node('p','','This permanently removes this bot, its private chat, instructions, memory, routines, and stored task files. It cannot be restored.'),node('p','muted small','Shared messages, account connections, usage history and files on computers remain.'),name.label,error);
  const remove=node('button','danger-button','Delete permanently');remove.type='submit';remove.disabled=true;name.input.oninput=()=>{remove.disabled=name.input.value!==bot.name;};
  const actions=node('div','archived-bot-actions');actions.append(button('Cancel',()=>d.close(),'subtle-button'),remove);form.append(actions);d.append(form);
  form.onsubmit=async e=>{e.preventDefault();if(name.input.value!==bot.name||remove.disabled)return;remove.disabled=true;name.input.disabled=true;try{await api('/bots/'+bot.id,'DELETE',{confirmed:true,name:name.input.value});d.close();await refresh(true);await settingsArchived();notice(bot.name+' permanently deleted.');}catch(e){error.textContent=e.message;name.input.disabled=false;remove.disabled=name.input.value!==bot.name;}};
}
const approvalHelp = "Ask for approval: confirm computer actions. Approve for me: routine VM work proceeds; external changes ask. Full access: actions proceed without prompts. Connection access limits still apply. Bots classify computer actions; choose Ask for approval to review each one.";
function approvalSelect(value, inherit = false) {
  const input = select([...(inherit ? [["inherit", "Use global default"]] : []),
    ["ask", "Ask for approval"], ["auto", "Approve for me"], ["full", "Full access"]], value);
  const label = node("label", "", inherit ? "Approval policy" : "Default approval policy");
  input.setAttribute("aria-label", inherit ? "Approval policy" : "Default approval policy");
  label.append(input); return {label, input};
}
function livePreferences(form, read, write, accepted) {
  const status = node("div", "preference-status");status.hidden=true;
  status.setAttribute("role", "status");
  const retry = button("Retry save", () => flush(), "subtle-button"); retry.hidden = true;
  form.append(status, retry);
  let timer, statusTimer, revision = 0, saved = 0, running = false;
  async function flush() {
    clearTimeout(timer);
    if (running || revision === saved) return;
    clearTimeout(statusTimer);status.hidden=false;
    if (form.querySelector(".model-controls select[name=model]:disabled")) { status.textContent = "Waiting for models…"; timer = setTimeout(flush, 150); return; }
    if (!form.checkValidity()) { status.textContent = "Complete the highlighted fields to save."; return; }
    running = true; const ticket = revision, value = read();
    status.textContent = "Saving…"; status.classList.remove("error"); retry.hidden = true;
    try {
      const result = await write(value); saved = ticket;
      if (revision === ticket) { accepted(result); status.textContent = "Saved";statusTimer=setTimeout(()=>{if(revision===saved&&!running)status.hidden=true;},1500); }
    } catch (e) {
      status.textContent = "Not saved · " + e.message; status.classList.add("error"); retry.hidden = false;
    } finally {
      running = false;
      if (revision > ticket) void flush();
    }
  }
  function schedule(delay = 0) { revision++; clearTimeout(timer); timer = setTimeout(flush, delay); }
  form.addEventListener("input", e => { if (!e.target.closest("[data-device-preference]") && e.target.matches("input, textarea")) schedule(350); });
  form.addEventListener("change", e => { if (!e.target.closest("[data-device-preference]") && e.target.matches("input, textarea, select")) schedule(); });
  form.onsubmit = e => { e.preventDefault(); schedule(); };
  return {schedule,get dirty(){return running||revision!==saved;}};
}

function botLocalAccess(bot) {
  const root=node('section','local-access-settings'),toggle=switchField('Local access',profile(bot).local_access===true),device=select([[profile(bot).local_device_id||'',profile(bot).local_device_id==='*'?'All paired desktops':profile(bot).local_device_id?'Saved desktop':'Choose a desktop']],profile(bot).local_device_id||'');
  const label=node('label','','Local desktop');device.setAttribute('aria-label','Local desktop');label.append(device);
  const help=node('p','muted small local-access-help');help.setAttribute('aria-live','polite');root.append(toggle.label,label,help);
  let desktops=[],loaded=false;
  const describe=()=>{
    toggle.input.disabled=!device.value;
    const steps=[],all=device.value==='*',selected=desktops.find(d=>d.id===device.value);
    if(toggle.input.checked&&state.general.local_access!==true)steps.push('Local access is off in Settings > Computer.');
    if(selected&&!selected.online)steps.push(`${selected.name} is offline.`);
    if(toggle.input.checked&&selected?.mode==='off')steps.push('Desktop permissions are off.');
    if(loaded&&device.value&&!all&&!selected)steps.push('Saved desktop unavailable.');
    help.textContent=steps.join(' ');help.hidden=!help.textContent;
  };
  device.onchange=()=>{if(!device.value)toggle.input.checked=false;describe();};toggle.input.addEventListener('change',describe);describe();
  api('/local/devices').then(data=>{if(!root.isConnected)return;desktops=data.devices||[];loaded=true;const selected=device.value;device.replaceChildren();for(const [id,name] of [['','Choose a desktop'],['*','All paired desktops'],...desktops.map(d=>[d.id,d.name+(d.online?'':' · offline')+(d.mode==='off'?' · access off':'')])]){const option=node('option','',name);option.value=id;device.append(option);}if(selected&&!Array.from(device.options).some(o=>o.value===selected)){const option=node('option','','Saved desktop · unavailable');option.value=selected;device.append(option);}device.value=selected;describe();}).catch(e=>{help.textContent=e.message;help.hidden=false;});
  return {root,input:toggle.input,device};
}
async function defaultModelSettings(root,current) {
  const pane=settingsPane('Default model');root.append(pane.root);
  try {
    await loadProviderAccounts();if(!current())return;
    const form=node('form','default-model-form'),provider=select(providerOptions(state.general.default_provider),state.general.default_provider||'codex');
    provider.setAttribute('aria-label','Default provider');
    const holder=node('div');let controls;
    const populate=()=>{const saved=state.general.model_defaults?.[provider.value]||{};controls=modelControls(provider.value,saved.model||'',saved.reasoning_effort||'',true);holder.replaceChildren(controls.root);};
    populate();provider.onchange=populate;
    const save=node('button','outline-button','Save default'),status=node('p','muted small');save.type='submit';status.setAttribute('role','status');
    form.append(settingRow('Provider',provider),holder,save,status);form.addEventListener('change',()=>{status.textContent='';});pane.body.append(form);
    form.onsubmit=async e=>{e.preventDefault();if(controls.model.disabled){status.textContent='Wait for the model list to load.';return;}if(!form.reportValidity())return;save.disabled=true;
      const selectedProvider=provider.value,selectedModel=controls.model.value,selectedEffort=controls.effort.value;
      try{const saved=await api('/settings','PUT',{...state.general,default_provider:selectedProvider,model_defaults:{...state.general.model_defaults,[selectedProvider]:{model:selectedModel,reasoning_effort:selectedEffort}}});if(saved.default_provider!==selectedProvider||saved.model_defaults?.[selectedProvider]?.model!==selectedModel||saved.model_defaults?.[selectedProvider]?.reasoning_effort!==selectedEffort)throw new Error('This server did not save the model default. Update the Kindred server and try again.');state.general=saved;status.textContent='Default saved. Applies to the next task for bots using Default.';}
      catch(error){status.textContent=error.message||String(error);}finally{save.disabled=false;}
    };
  }catch(error){if(current())pane.body.append(node('p','muted small',error.message||String(error)));}
}
const progressModes=[['calm','Calm','Mostly quiet, with occasional updates during longer tasks.'],['balanced','Balanced','Useful updates at meaningful milestones.'],['frequent','Frequent','More frequent updates, without narrating every step.'],['summaries','Summaries','Keep interim updates in Activity; show progress headers only for longer jobs.']];
function progressChoices(value='summaries'){
  const root=node('fieldset','progress-choices'),legend=node('legend','','Progress updates'),tiles=node('div','progress-choice-tiles'),description=node('p','progress-choice-description');
  description.id='progress-choice-description';description.setAttribute('aria-live','polite');
  const inputs=[];
  for(const [index,[key,label]] of progressModes.entries()){
    const tile=node('label','progress-choice'),input=node('input');input.type='radio';input.name='progress_updates';input.value=key;input.checked=key===value;input.setAttribute('aria-label',label);input.setAttribute('aria-describedby',description.id);inputs.push(input);
    const preview=node('span','progress-choice-preview');preview.setAttribute('aria-hidden','true');preview.append(node('i','progress-sketch-user'));
    const thread=node('span','progress-sketch-thread');
    for(let i=0;i<[1,2,4,2][index];i++){const bubble=node('i','progress-sketch-bubble'+(key==='calm'?' progress-sketch-summary':''));bubble.append(node('i'));if(key==='calm')bubble.append(node('i'));thread.append(bubble);}preview.append(thread);
    const working=node('i','progress-sketch-working');working.append(node('i','progress-sketch-bot'),node('i','progress-sketch-strokes'));preview.append(working);
    const title=node('span','progress-choice-title',key==='summaries'?'Summaries':label);
    tile.append(input,title,preview);tiles.append(tile);
  }
  const update=()=>{description.textContent=progressModes.find(([key])=>inputs.some(i=>i.checked&&i.value===key))?.[2]||progressModes[3][2];};
  root.addEventListener('change',update);root.append(legend,tiles,description);update();
  return {root,inputs,value:()=>inputs.find(i=>i.checked)?.value||'summaries',set:v=>{inputs.forEach(i=>i.checked=i.value===(v||'summaries'));update();}};
}
function botProgressControl(bot){
  const label=node('label','','Progress updates'),input=select([['inherit','Account default ('+(progressModes.find(([key])=>key===state.general.progress_updates)?.[1]||'Summaries')+')'],...progressModes.map(([key,name])=>[key,name])],profile(bot).progress_updates||'inherit');
  input.setAttribute('aria-label','Progress updates');label.append(input);return {label,input};
}
function themePreviews(theme){
  const grid=node('div','theme-previews');
  grid.setAttribute('role','group');grid.setAttribute('aria-label','Theme previews');
  for(const [value,label] of [['light','Light'],['dark','Dark'],['system','Auto']]){
    const tile=node('button','theme-preview',label),image=node('span','theme-thumbnail');
    tile.type='button';tile.value=value;
    if(value==='system')tile.title='Follow System';
    image.setAttribute('aria-hidden','true');image.append(icon('check',14));tile.prepend(image);
    tile.onclick=()=>{
      if(theme.disabled||theme.value===value)return;
      // Keep the native appearance bridge and account autosave on the same change path.
      theme.value=value;theme.dispatchEvent(new Event('change',{bubbles:true}));
    };
    grid.append(tile);
  }
  const sync=()=>{for(const tile of grid.children)tile.setAttribute('aria-pressed',String(tile.value===theme.value));};
  sync();theme.addEventListener('change',sync);
  return {grid,sync};
}
function chatLayoutChoices(messageStyle,messageStyleRow){
  const root=node('fieldset','chat-layout-picker'),tiles=node('div','chat-layout-options');
  root.dataset.devicePreference='true';
  root.append(node('legend','','Chat layout'),tiles);
  for(const [value,label,symbol,description] of [
    ['dock','Dock','chat','Your messages in bubbles, with compact artifact previews and stacked cards.'],
    ['reader','Reader','book','Left-aligned text, larger replies, wide artifact previews and inline activity.'],
    ['thread','Thread','list','Names, times, replies and activity grouped along a timeline.']
  ]){
    const tile=node('label','chat-layout-option'),input=node('input');
    input.type='radio';input.name='chat-layout';input.value=value;
    input.setAttribute('aria-description',description);
    input.onchange=()=>{if(input.checked)window.KindredChatLayout.set(value);};
    tile.append(input,icon(symbol,17),node('span','',label));tiles.append(tile);
  }
  const sync=()=>{
    const layout=window.KindredChatLayout.get();
    for(const radio of root.querySelectorAll('input'))radio.checked=radio.value===layout;
    messageStyleRow.hidden=layout!=='dock';
    messageStyle.value=window.KindredBotMessageStyle.get();
  };
  sync();
  window.addEventListener('kindred-message-style-change',sync,{signal:settingsRequest.signal});
  return root;
}
function appearancePreview(){
  // Use a familiar face and sample copy. Never pull private messages into Settings.
  const bot=state.bot||state.bots.find(b=>!profile(b).archived);
  const sample=node('div','appearance-preview'),row=node('div','appearance-identity');
  sample.setAttribute('role','group');sample.setAttribute('aria-label','Sample conversation');
  const owner=node('div','appearance-owner');
  owner.append(icon('user',20),node('b','','You'),node('span','appearance-time','9:36 AM'));
  row.append(character({...portrait(bot),animated:false},29),node('strong','',bot?.name||'Kindred'),node('span','appearance-time','9:37 AM'));
  const wave=node('span','everyday-wave'),status=node('span','appearance-status','Updating the client report');
  wave.setAttribute('aria-hidden','true');status.prepend(wave);
  const report=node('div','appearance-report'),cover=node('span','chat-artifact-cover'),title=node('span','','Weekly client report');
  cover.setAttribute('aria-hidden','true');report.append(cover,title,icon('arrow',16));
  const answer=node('div','appearance-answer');
  answer.append(node('p','appearance-reply','Your feedback is due Thursday.'),report,status);
  sample.append(owner,node('p','appearance-sent','When is feedback due?'),row,answer);
  return sample;
}
async function settingsGeneral(revision) {
  if(state.settings!=='general'||!$('settings-dialog').open)return;
  revision??=++settingsRevision;
  const root=$('settings-content');root.replaceChildren();
  const current=()=>settingsRevision===revision&&state.settings==='general'&&$('settings-dialog').open;
  const loading=node('div','settings-refresh-state');loading.setAttribute('role','status');
  const message=node('p','muted small','Refreshing account settings…');loading.append(message);root.append(loading);
  const fresh=api('/settings','GET',undefined,{timeoutMs:8000,signal:settingsRequest?.signal});
  // Observe failure immediately while the rest of the page is constructed.
  const response=fresh.then(value=>({value}),error=>({error}));
  const form=node('form','general-settings-form');
  const identity=settingsPane('Account'),name=field('Name',state.general.name,'input',{required:true,maxLength:80});
  const account=node('div','settings-account');account.append(node('span','user-avatar',personInitials(state.general.name)),name.label);identity.body.append(account);
  const about=node('details','settings-about'),prefs=field('What should your bots know about you?',state.general.identity,'textarea',{rows:3,maxLength:16000,placeholder:'How you work, what you care about, how you like replies…'});about.append(node('summary','','About you'),prefs.label);identity.body.append(about);
  if(profilesUI.enabled())identity.body.append(settingRow('Mobile app',button('Connect mobile app',()=>profilesUI.connectMobile(),'outline-button')));
  const theme=select([['system','Follow System'],['dark','Dark'],['light','Light']],state.general.theme||'system');
  const appearance=settingsGroup('Appearance',[settingRow('Theme',theme)]),previews=themePreviews(theme);
  appearance.root.classList.add('appearance-settings');
  const motion=settingSwitch('Reduce motion',state.general.reduced_motion),activity=settingSwitch('Show activity in chats',state.general.show_activity===true);
  const separateBots=settingSwitch('Separate bot conversations',state.general.separate_bot_chats!==false);
  const accent=select(accentColors.map(([id,label])=>[id,label]),state.general.accent_color||'bot');
  accent.setAttribute('aria-label','Accent color');
  for(const option of accent.options)option.dataset.swatch=accentColors.find(([id])=>id===option.value)[2];
  const accentSwatch=node('span','accent-swatch');accentSwatch.setAttribute('aria-hidden','true');
  const accentControl=node('span','accent-control');accentControl.append(accentSwatch,accent);
  const paintAccent=()=>accentSwatch.style.backgroundColor=accent.value==='bot'?'var(--user-bubble)':accent.selectedOptions[0]?.dataset.swatch||'#777777';paintAccent();accent.addEventListener('change',paintAccent);
  appearance.body.append(previews.grid,node('h4','','Display'),settingRow('Accent color',accentControl));
  const messageStyle=select([['bubbles','Chat bubbles'],['prose','Open text']],window.KindredBotMessageStyle.get());
  messageStyle.setAttribute('aria-label','Bot messages');messageStyle.onchange=()=>window.KindredBotMessageStyle.set(messageStyle.value);
  const messageStyleRow=settingRow('Bot messages',messageStyle);messageStyleRow.dataset.devicePreference='true';
  const interfaceFont=window.KindredInterfaceFont;
  if(interfaceFont&&!interfaceFont.systemManaged){
    const font=select([['geist','Geist'],['inter','Inter'],['dm-sans','DM Sans'],['manrope','Manrope']],interfaceFont.get());
    font.setAttribute('aria-label','Interface font');font.onchange=()=>interfaceFont.set(font.value);
    const fontRow=settingRow('Interface font',font);fontRow.dataset.devicePreference='true';appearance.body.append(fontRow);
  }

  const conversations=settingsPane('Conversations');
  conversations.body.append(activity.label,separateBots.label);
  const textSize=window.KindredReadingSize.systemManaged
    ? node('p','muted','Text size follows your iPhone setting (Settings › Display & Brightness › Text Size).')
    : select([['100','100%'],['115','115%'],['125','125%'],['150','150%']],String(window.KindredReadingSize.get()));
  if(!window.KindredReadingSize.systemManaged){textSize.setAttribute('aria-label','Text size');textSize.onchange=()=>window.KindredReadingSize.set(textSize.value);}
  const textRow=settingRow('Text size',textSize);textRow.classList.toggle('system-text-size',window.KindredReadingSize.systemManaged);textRow.dataset.devicePreference='true';
  appearance.body.append(textRow,motion.label,chatLayoutChoices(messageStyle,messageStyleRow),appearancePreview(),messageStyleRow);
  const versions=settingsPane('Versions');versions.root.dataset.devicePreference='true';
  const clientVersion=node('span'),serverVersion=node('span'),updateStatus=node('p','muted small'),installationStatus=node('p','muted small');
  installationStatus.dataset.installationStatus='';installationStatus.setAttribute('role','status');
  clientVersion.dataset.clientVersion='';serverVersion.dataset.serverVersion='';updateStatus.dataset.clientUpdateStatus='';
  const updateActions=node('div','version-actions');
  if(window.__KINDRED_DESKTOP){
    updateActions.append(button('Check for updates',async()=>{await checkUpdates(true);updateStatus.textContent=state.updateRelease?'Desktop app '+state.updateRelease.version+' is available.':'No newer desktop app update is available.';},'outline-button','refresh'));
    const updateAction=button('Update desktop app',()=>clientUpdateAction(),'outline-button','download');updateAction.dataset.clientUpdateAction='';updateActions.append(updateAction);
  }
  if(!window.__KINDRED_DESKTOP)updateActions.append(button('Check for updates',()=>browserUpdater.open(),'outline-button','refresh'));
  versions.body.append(settingRow(window.__KINDRED_DESKTOP?'Desktop app on this device':window.__KINDRED_IOS_APP_VERSION?'iOS app on this device':'Browser interface',clientVersion),settingRow('Connected server',serverVersion,location.host),installationStatus,updateStatus,updateActions);
  if(window.__KINDRED_DESKTOP&&!window.__KINDRED_NATIVE_UPDATER&&!window.__KINDRED_SERVER_UPDATER)versions.body.append(node('p','muted small','This installed client predates in-app updates. Download the client from this server and install it once to enable future in-place updates.'));
  const system=settingsPane('System');system.root.dataset.devicePreference='true';
  if(window.__KINDRED_DESKTOP?.platform==='linux'&&window.__KINDRED_LINUX_UPDATER){
    const install=button('Install downloaded AppImage…',()=>nativeInvoke('open_linux_update',{}),'outline-button','download');install.setAttribute('aria-label','Install downloaded AppImage…');
    system.body.append(settingRow('Desktop app updates',install,'Installs an app update on this device. Your local server keeps running.'));
  }
  if(window.__KINDRED_DESKTOP)system.body.append(desktopNotificationControl());
  if(window.__KINDRED_PROFILE_HOST){
    const startup=settingSwitch('Open Kindred at sign-in',false);startup.input.disabled=true;
    system.body.append(startup.label);
    const deviceStatus=node('div','settings-device-status');system.body.append(deviceStatus);
    const loadDevice=async()=>{deviceStatus.replaceChildren();try{
      const value=await settingsWait(nativeInvoke('profile_home_state',{}),'Device settings did not respond. You can retry them here.');if(!current()||!form.isConnected)return;startup.input.checked=value.launch_on_startup===true;startup.input.disabled=false;
      if(window.__KINDRED_DESKTOP?.platform==='windows'&&window.__KINDRED_SYSTEM_SETTINGS&&value.hardware_acceleration_supported){
        const accel=settingSwitch('Use hardware acceleration',value.hardware_acceleration!==false),hint=node('p','muted small settings-device-status');
        hint.textContent=value.hardware_acceleration!==value.hardware_acceleration_active?'Restart Kindred to apply hardware acceleration.':'';hint.hidden=!hint.textContent;
        system.body.insertBefore(accel.label,startup.label);system.body.append(hint);
        accel.input.onchange=async()=>{const enabled=accel.input.checked;accel.input.disabled=true;try{const saved=await nativeInvoke('set_hardware_acceleration',{enabled});hint.textContent=saved.restart_required?'Restart Kindred to apply hardware acceleration.':'';hint.hidden=!hint.textContent;}catch(e){accel.input.checked=!enabled;notice(e.message||String(e),true);}finally{accel.input.disabled=false;}};
      }
    }catch(e){if(current())deviceStatus.replaceChildren(node('p','muted small',e.message||String(e)),button('Retry device settings',loadDevice,'subtle-button'));}};
    void loadDevice();
    startup.input.onchange=async()=>{const enabled=startup.input.checked;startup.input.disabled=true;try{await nativeInvoke('set_launch_on_startup',{enabled});}catch(e){startup.input.checked=!enabled;notice(e.message||String(e),true);}finally{startup.input.disabled=false;}};
  }
  const bots=settingsPane('Bot'),zoneOptions=[['auto','Auto-detect ('+deviceTimezone()+')'],...([...new Set(['UTC',state.general.timezone,...(Intl.supportedValuesOf?.('timeZone')||[])])].filter(Boolean)).map(z=>[z,z])];
  const timezone=select(zoneOptions,state.general.timezone_mode==='fixed'?state.general.timezone:'auto');
  bots.body.append(settingRow('Timezone',timezone));
  const progress=progressChoices(state.general.progress_updates||'summaries');bots.body.append(progress.root);
  const approval=approvalSelect(state.general.approval_mode||'ask'),notifications=select([['all','All'],['input_needed','Input needed'],['none','None']],state.general.notifications||'all');
  bots.body.append(settingRow('Default approval policy',approval.input),settingRow('Notifications',notifications));
  const help=node('details','settings-about');help.append(node('summary','','About approval policies'),node('p','muted small',approvalHelp));bots.body.append(help);
  notifications.onchange=()=>{if(notifications.value!=='none')void enableNotifications();};
  const dictation=dictationUI.settingsSection();dictation.dataset.devicePreference='true';
  const speechPane=dictation.querySelector('.settings-pane');speechPane.insertBefore(dictationUI.microphoneControl(),speechPane.querySelector('.dictation-model-row'));
  system.root.hidden=!system.body.children.length;
  form.append(appearance.root,conversations.root,identity.root,dictation,voiceUI.settingsSection(),system.root,bots.root,versions.root);
  const serverControls=[...progress.inputs,name.input,prefs.input,theme,...previews.grid.children,accent,motion.input,activity.input,separateBots.input,timezone,approval.input,notifications];
  serverControls.forEach(control=>control.disabled=true);
  root.append(form);renderVersions();
  for(const input of [theme,accent,motion.input])input.addEventListener('change',()=>{state.general={...state.general,theme:theme.value,accent_color:accent.value,reduced_motion:motion.input.checked};applyGeneral();});
  const loaded=await response;if(!current()||!form.isConnected)return;
  if(loaded.error){
    message.textContent='Account settings could not refresh. '+loaded.error.message;
    loading.append(button('Retry settings',()=>openSettings('general'),'outline-button','refresh'));
  }else{
    state.general=loaded.value;account.querySelector('.user-avatar').textContent=personInitials(state.general.name);
    name.input.value=state.general.name||'';prefs.input.value=state.general.identity||'';theme.value=state.general.theme||'system';accent.value=state.general.accent_color||'bot';
    previews.sync();paintAccent();applyGeneral();
    motion.input.checked=state.general.reduced_motion===true;activity.input.checked=state.general.show_activity===true;separateBots.input.checked=state.general.separate_bot_chats!==false;
    const selected=state.general.timezone_mode==='fixed'?state.general.timezone:'auto';
    if(selected&&!Array.from(timezone.options).some(o=>o.value===selected))timezone.add(new Option(selected,selected));
    timezone.value=selected;progress.set(state.general.progress_updates||'summaries');approval.input.value=state.general.approval_mode||'ask';notifications.value=state.general.notifications||'all';
    serverControls.forEach(control=>control.disabled=false);loading.remove();
    void defaultModelSettings(root,current);
  let savedTheme=theme.value;
  livePreferences(form,()=>({name:name.input.value,identity:prefs.input.value,theme:theme.value,accent_color:accent.value,reduced_motion:motion.input.checked,approval_mode:approval.input.value,notifications:notifications.value,show_activity:activity.input.checked,separate_bot_chats:separateBots.input.checked,timezone:timezone.value==='auto'?deviceTimezone():timezone.value,timezone_mode:timezone.value==='auto'?'auto':'fixed',progress_updates:progress.value()}),value=>api('/settings','PUT',value),value=>{const zoneChanged=state.general.timezone!==value.timezone;state.general=value;applyGeneral();if(savedTheme!==value.theme){savedTheme=value.theme;appearanceChanges?.postMessage('changed');}renderSidebar();void renderChat(true,'cached');if(zoneChanged)void refresh().then(()=>renderComputerRoutines()).catch(e=>notice(e.message,true));});
  }
  const accountActions=node('div','settings-account-actions');root.append(accountActions);
  accountActions.append(button('Manage archived bots and chats',()=>openSettings('archived'),'outline-button'));
  accountActions.append(
    button(
      "Disconnect this app",
      async () => {
        await profilesUI.disconnect();
        disconnectDesktop();
        sessionStorage.removeItem("kindred-token");
        localStorage.removeItem("kindred-token");
        clearPrivateEntries();state.token = "";
        mobileSession("");
        commandsUI?.reset();
        browserNotificationCursor=null;
        screenshotCache.clear();releaseScreenshotUrls();resetChatMedia();
        if(window.__KINDRED_DESKTOP)await nativeInvoke("start_desktop",{token:""});
        location.reload();
      },
      "danger-text",
    ),
  );
}
const builtinProviders = [
  {id:'codex',name:'Codex',kind:'subscription'}, {id:'claude-code',name:'Claude Code',kind:'subscription'},
  {id:'kimi-code',name:'Kimi Code',kind:'subscription'}, {id:'openrouter',name:'OpenRouter',kind:'api'},
];
const accountStatuses=new Map(),usageSnapshots=new Map(),customCataloguesWarmed=new Set();
async function warmCustomCatalogue(provider){
  if(!provider.id.startsWith('custom-')||!provider.connected||customCataloguesWarmed.has(provider.id))return;
  customCataloguesWarmed.add(provider.id);
  try{const data=await api('/providers/'+provider.id+'/models','POST',{startup:true}),current=state.providerAccounts?.find(p=>p.id===provider.id);
    if(!current||data.revision!==current.revision)return;
    current.models=data.models||[];current.catalog=data.catalog||{};modelCache.delete(provider.id);
    for(const row of document.querySelectorAll('.provider-catalog'))if(row.dataset.providerId===provider.id)row.dispatchEvent(new CustomEvent('catalogupdated',{detail:data}));
  }catch{/* Startup discovery errors remain available on the provider card. */}
}
let providerCatalogPending=null,usageWarmPending=null,usageWarmedAt=0;
function providerCatalogChanged() {$('identity-menu')?.dispatchEvent(new Event('providersupdated'));}
async function loadProviderAccounts(force=false) {
  if(providerCatalogPending){if(!force)return providerCatalogPending;await providerCatalogPending.catch(()=>{});}
  providerCatalogPending=(async()=>{
    const data=await api('/providers');
    for(const p of data.providers)if(p.id.startsWith('custom-')&&JSON.stringify(state.providerAccounts?.find(old=>old.id===p.id)?.models)!==JSON.stringify(p.models))modelCache.delete(p.id);
    state.providerAccounts=data.providers.map(p=>({...p,...(p.kind==='subscription'?{connected:accountStatuses.get(p.id)?.data?.connected}:{} )}));
    for(const provider of state.providerAccounts)void warmCustomCatalogue(provider);
    providerCatalogChanged();return state.providerAccounts;
  })();
  try{return await providerCatalogPending;}finally{providerCatalogPending=null;}
}
async function warmUsageCache(force=false) {
  if(!state.token||usageWarmPending||(!force&&Date.now()-usageWarmedAt<60000))return;
  usageWarmedAt=Date.now();
  usageWarmPending=(async()=>{
    const providers=await loadProviderAccounts();
    await Promise.allSettled(providers.map(async p=>{
      if(p.kind==='subscription'){
        const status=await subscriptionStatus(p);
        if(status?.connected||p.accounts?.length>1)
          await Promise.allSettled((p.accounts?.length?p.accounts:[{id:''}]).map(a=>readPlanLimits(p,a.id,PLAN_LIMITS_WARM_MS)));
      }else if(p.connected||p.has_usage){
        await recordedProviderUsage(p);
        if(p.id==='opencode-go'&&p.connected)await readPlanLimits(p,'',PLAN_LIMITS_WARM_MS);
      }
    }));
  })();
  try{await usageWarmPending;}catch{/* Keep the last known accounts while offline. */}finally{usageWarmPending=null;}
}
async function recordedProviderUsage(provider,force=false) {
  const cached=usageSnapshots.get(provider.id)||{};
  if(cached.pending)return cached.pending;
  if(!force&&cached.data&&Date.now()-cached.updated<60000)return cached.data;
  usageSnapshots.set(provider.id,cached);
  cached.pending=api('/providers/'+provider.id+'/usage').then(data=>{
    cached.data=data;cached.updated=Date.now();cached.error=null;return data;
  }).catch(e=>{cached.error=e.message;throw e;}).finally(()=>{cached.pending=null;});
  return cached.pending;
}
setInterval(()=>{if(!document.hidden)void warmUsageCache();},60000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)void warmUsageCache();});
// Keep the native form value for provider validation and existing preference saves.
// The account ID is independent of the editable label shown to the person.
function botProviderPicker(select, initialAccount = '') {
  select.dataset.accountId = initialAccount;
  const holder = node('span','bot-provider-picker');
  const trigger = node('button','provider-picker-trigger');
  trigger.type = 'button';
  trigger.setAttribute('aria-label','Choose provider and account');
  trigger.setAttribute('aria-expanded','false');
  const menu = node('div','provider-picker-menu');
  menu.popover = 'auto';
  const choices = node('div','provider-picker-list'), accounts = node('div','provider-picker-list');
  menu.append(choices,accounts);
  holder.append(trigger,menu);
  select.after(holder);
  select.hidden = true;
  let browsing = '';
  const providers = () => state.providerAccounts || builtinProviders;
  function display() {
    const enabled = providers().some(p=>p.accounts?.length) || !!select.dataset.accountId;
    holder.hidden = !enabled;select.hidden = enabled;
    const p = providers().find(p=>p.id===select.value);
    const account = p?.accounts?.find(a=>a.id===select.dataset.accountId);
    const name = account?.nickname || (select.dataset.accountId ? 'Saved account' : '');
    trigger.replaceChildren(node('span','',[p?.name || select.value,name].filter(Boolean).join(' · ')),icon('chevron',13));
  }
  function choose(provider,id) {
    select.value = provider;
    select.dataset.accountId = id;
    display();
    menu.hidePopover();
    trigger.focus({preventScroll:true});
    select.dispatchEvent(new Event('change',{bubbles:true}));
  }
  function browse(provider,enter=false) {
    browsing = provider.id;
    accounts.replaceChildren();
    const rows = provider.accounts || [];
    accounts.hidden = !rows.length;
    menu.classList.toggle('with-accounts',!!rows.length);
    for(const item of choices.children)item.classList.toggle('current',item.dataset.provider===browsing);
    if(!rows.length)return;
    const back = button('Providers',()=>{menu.classList.remove('drilled');choices.querySelector('.current')?.focus();},'provider-picker-back');
    accounts.append(back);
    for(const a of rows) {
      const row=button(a.nickname,()=>choose(provider.id,a.id),'provider-picker-choice');
      row.setAttribute('aria-pressed',String(provider.id===select.value && a.id===select.dataset.accountId));
      accounts.append(row);
    }
    if(enter){menu.classList.add('drilled');accounts.querySelector('.provider-picker-choice')?.focus({preventScroll:true});}
  }
  function open() {
    choices.replaceChildren();menu.classList.remove('drilled');
    for(const p of providers()) {
      const row=button(p.name,()=>p.accounts?.length?browse(p,true):choose(p.id,''),'provider-picker-choice');
      row.dataset.provider=p.id;
      if(p.accounts?.length)row.append(icon('chevron',12));
      row.onpointerenter=e=>{if(e.pointerType==='mouse' && browsing!==p.id)browse(p);};
      row.onfocus=()=>{if(browsing!==p.id)browse(p);};
      choices.append(row);
    }
    browse(providers().find(p=>p.id===select.value)||providers()[0]);
    menu.showPopover();
    const r=trigger.getBoundingClientRect(),w=menu.offsetWidth,h=menu.offsetHeight;
    menu.style.left=Math.max(8,Math.min(r.left,innerWidth-w-8))+'px';
    menu.style.top=Math.max(8,r.bottom+h+12<=innerHeight?r.bottom+4:r.top-h-4)+'px';
    trigger.setAttribute('aria-expanded','true');
  }
  trigger.onclick=()=>menu.matches(':popover-open')?menu.hidePopover():open();
  menu.addEventListener('toggle',()=>trigger.setAttribute('aria-expanded',String(menu.matches(':popover-open'))));
  menu.onkeydown=e=>{
    const rows=[...e.target.parentElement.querySelectorAll('button')].filter(b=>b.offsetWidth);
    const index=rows.indexOf(e.target);
    if(['ArrowDown','ArrowUp'].includes(e.key)&&index>=0){e.preventDefault();rows[(index+(e.key==='ArrowDown'?1:-1)+rows.length)%rows.length].focus();}
    if(e.key==='ArrowRight'&&e.target.dataset.provider){e.preventDefault();e.target.click();}
    if(e.key==='ArrowLeft'&&accounts.contains(e.target)){e.preventDefault();menu.classList.remove('drilled');choices.querySelector('.current')?.focus();}
  };
  trigger.onkeydown=e=>{if(e.key==='ArrowDown'){e.preventDefault();if(!menu.matches(':popover-open'))open();choices.querySelector('.current')?.focus();}};
  display();
  return display;
}

function providerOptions(current) {const options=(state.providerAccounts || builtinProviders).map(p=>[p.id,p.name]);if(current&&!options.some(([id])=>id===current))options.push([current,current]);return options;}
function accountCard(provider) {
  const card=node('details','ai-account'), summary=node('summary','ai-account-summary'), check=node('span','account-check'),
    label=node('strong','',provider.name), compact=node('span','account-state'), body=node('div','ai-account-body');
  summary.append(check,label,compact,icon('chevron',14));card.append(summary,body);
  function status(connected,text) {
    card.classList.toggle('disconnected',!connected);check.textContent=connected?'✓':'○';
    compact.textContent=text || (connected?'Connected':'Not connected');
    summary.setAttribute('aria-label',provider.name+' · '+compact.textContent);
  }
  status(provider.connected===true, provider.connected ? (provider.kind==='api'?(provider.no_auth?'Configured':'Key saved'):'Connected') : 'Not connected');
  return {card,body,status};
}
async function subscriptionStatus(provider,force=false,id='') {
  const key=accountCacheKey(provider.id,id);
  const cached=accountStatuses.get(key)||{};
  if(cached.pending){if(!force)return cached.pending;await cached.pending.catch(()=>{});}
  if(!force&&cached.data&&Date.now()-cached.updated<60000)return cached.data;
  accountStatuses.set(key,cached);
  cached.pending=(async()=>{
    let data;
    if(provider.id==='codex') {
      const result=await accountApi(provider.id,'account',id);
      data={...result,connected:result.account?.type==='chatgpt',message:result.account?.email || result.message};
    }else data=await accountApi(provider.id,'account',id);
    cached.data=data;cached.updated=Date.now();
    provider.connected=data.connected;
    const current=state.providerAccounts?.find(p=>p.id===provider.id);if(current&&!id)current.connected=data.connected;
    providerCatalogChanged();return data;
  })();
  try{return await cached.pending;}finally{cached.pending=null;}
}
async function claudeBrowserSignIn(row,message,check,id='',reconnect=false) {
  const popup=authPopup();let attempt='',opened='',stopped=false,timer=null,phase='starting',revision=0;
  row.body.querySelector('.claude-login')?.remove();
  const root=node('div','claude-login'),help=node('p','muted small',reconnect?'Reconnect Claude in your browser. Your bots, settings and history stay as they are.':'Authorize Claude in your browser. Bots assigned to this account use this sign-in.');
  const link=node('a','outline-button oauth-link','Open Claude sign-in');link.target='_blank';link.rel='noopener noreferrer';link.hidden=true;
  const form=node('form','claude-login-code'),code=field('Claude authorization code','','input',{type:'password',autocomplete:'off',spellcheck:'false',placeholder:'Paste the code Claude shows after sign-in'});
  const hint=node('p','muted small','If Claude shows a code after you authorize, paste it here to finish. If it completes automatically, no code is needed.');form.hidden=true;
  const submit=node('button','primary','Finish sign-in');submit.type='submit';
  form.onsubmit=async event=>{event.preventDefault();if(submit.disabled)return;
    let value=code.input.value.trim();code.input.value='';
    if(!value)return;
    submit.disabled=true;revision++;
    try{await paint(await accountApi('claude-code','login-complete',id,{attempt,code:value}));}
    catch(e){message.textContent=e.message+' Check connection before submitting another code.';}
    finally{value='';submit.disabled=phase!=='waiting';}
  };
  form.append(code.label,hint,submit);
  const cancel=button('Cancel sign-in',async()=>{revision++;await paint(await accountApi('claude-code','login-cancel',id,{attempt}));closePendingPopup();});cancel.hidden=true;
  root.append(help,link,form,cancel);row.body.append(root);
  message.textContent=reconnect?'Preparing to reconnect Claude…':'Preparing Claude sign-in. First computer setup can take several minutes…';
  // Once handed to Claude, the browser owns this window. Closing a disowned
  // cross-origin popup is rejected by WebKit and some enterprise browser policies.
  function closePendingPopup(){if(!opened)popup?.close();}
  function stop(){stopped=true;clearTimeout(timer);code.input.value='';link.hidden=true;form.hidden=true;cancel.hidden=true;}
  async function paint(result){
    if(!root.isConnected){stop();return;}
    phase=result.state;
    attempt=result.attempt||attempt;message.textContent=result.message||'Waiting for Claude sign-in…';
    if(result.state==='connected'&&result.connected===true){stop();closePendingPopup();root.remove();await check(true);return;}
    if(['failed','expired','cancelled','idle'].includes(result.state)||!result.state){stop();closePendingPopup();root.remove();return;}
    if(result.state==='waiting'&&result.url){
      const url=new URL(result.url),params=url.searchParams;
      const official=(url.hostname==='claude.com'&&url.pathname==='/cai/oauth/authorize')||(url.hostname==='claude.ai'&&url.pathname==='/oauth/authorize');
      const compact=url.hostname==='claude.ai'&&url.pathname==='/oauth/authorize'&&/^\?z-[A-Za-z0-9_-]{43}$/.test(url.search);
      const oauth=params.get('response_type')==='code'&&['client_id','state','code_challenge'].every(k=>params.get(k));
      if(url.protocol!=='https:'||url.username||url.password||url.port||url.hash||!official||!(compact||oauth))throw new Error('Claude returned an unexpected sign-in address.');
      link.href=url.href;link.hidden=false;form.hidden=false;
      if(opened!==url.href){opened=url.href;if(popup&&!popup.closed)popup.location.replace(url.href);else if(window.__KINDRED_DESKTOP_VERSION)openSignInBrowser(url.href).catch(()=>{help.textContent='Your browser did not open. Choose Open Claude sign-in to continue.';});}
    }
    submit.disabled=result.state!=='waiting';cancel.hidden=!attempt;
  }
  async function poll(){
    if(stopped||!root.isConnected){stop();return;}
    try{const started=revision,result=await accountApi('claude-code','login-status',id,{});if(started===revision)await paint(result);}
    catch(e){stop();message.textContent=e.message+' Choose Sign in to resume.';return;}
    if(!stopped)timer=setTimeout(poll,1500);
  }
  try{
    await paint(await accountApi('claude-code','login',id,{}));
    if(!stopped)timer=setTimeout(poll,1500);
  }catch(e){stop();closePendingPopup();message.textContent=e.message;throw e;}
}
// The plan comes from the selected provider account. Recorded Kindred tokens
// are only a subset of that activity and never determine a remaining balance.
function subscriptionWindows(provider,data) {
  const windows=[];
  function add(label,used,limit,reset,hint,group=''){
    const valid=Number.isFinite(used)&&used>=0&&Number.isFinite(limit)&&limit>0;
    const seconds=Number.isFinite(reset)&&reset>=0&&reset<1e11?reset:null;
    const expired=seconds!==null&&seconds*1000<=Date.now();
    const left=valid&&!expired?Math.max(0,100-used/limit*100):null;
    windows.push({label,group,left,reset:expired?null:seconds,hint:expired?'':hint});
  }
  if(provider==='codex'){
    const limits=data.limits;
    const buckets=Object.entries(limits?.rateLimitsByLimitId||{}).filter(([,bucket])=>bucket);
    if(!buckets.length&&limits?.rateLimits)buckets.push([limits.rateLimits.limitId||'codex',limits.rateLimits]);
    for(const [key,bucket] of buckets){
      const group=buckets.length>1||key!=='codex'?bucket.limitName||(key==='codex'?'Codex':key):'';
      const rows=[bucket.primary,bucket.secondary].filter(Boolean);
      for(const w of rows){
        const mins=w.windowDurationMins;
        const label=mins===10080?'Weekly':!Number.isFinite(mins)||mins<=0?'Usage window':
          mins%60?mins+' minutes':mins===60?'1 hour':mins/60+' hours';
        add(label,w.usedPercent,100,w.resetsAt,'',group);
      }
    }
  }else if(Array.isArray(data.windows)){
    for(const w of data.windows){
      if(!w)continue;
      add(w.label||'Usage window',w.used,w.limit,w.resets_at,w.reset_hint);
    }
  }
  return windows;
}
function usageWindow(w,compact){
  const row=node('div',compact?'subscription-window':'usage-window');
  const left=w.left;
  let value='Not reported';
  if(left!==null){
    // Only an exhausted window should read 0%, and only an unused one 100%.
    const rounded=Math.round(+left.toFixed(8));
    const percent=left>0&&rounded===0?'<1%':left<100&&rounded===100?'>99%':rounded+'%';
    value=percent+(compact?' left':' remaining');
  }
  row.append(node('span','window-label',w.label),node('strong','window-value',value));
  if(left!==null&&left<=15)row.classList.add(left===0?'exhausted':'low');
  if(left!==null){
    const meter=node('div','usage-meter'),fill=node('i');
    meter.setAttribute('role','meter');meter.setAttribute('aria-label',[w.group,w.label,'remaining'].filter(Boolean).join(' · '));
    meter.setAttribute('aria-valuemin','0');meter.setAttribute('aria-valuemax','100');
    meter.setAttribute('aria-valuenow',String(+left.toFixed(4)));meter.setAttribute('aria-valuetext',value);
    fill.style.width=left+'%';meter.append(fill);row.append(meter);
  }
  const reset=w.reset?'Resets '+new Date(w.reset*1000).toLocaleString(undefined,{
    timeZone:botTimezone(),month:'short',day:'numeric',hour:'numeric',minute:'2-digit'
  }):w.hint;
  if(reset)row.append(node(compact?'small':'p','muted small window-reset',reset));
  return row;
}
function renderPlanMeters(root,provider,data,compact,now=0){
  root.replaceChildren();
  const tier=root.parentElement.querySelector('.subscription-tier');
  if(tier)tier.textContent='';
  if(data.connected===false||(provider.id==='codex'&&data.account?.type!=='chatgpt')){
    const unavailable=data.preparing||data.setup==='failed'||(provider.id==='codex'&&!('account' in data));
    root.append(node('p','muted small',unavailable?'Limits unavailable':'No subscription connected'));
    return [];
  }
  if(provider.id==='codex'){
    const plan=data.account.planType||data.limits?.rateLimitsByLimitId?.codex?.planType||data.limits?.rateLimits?.planType;
    const title=plan?'ChatGPT '+plan.replaceAll('_',' ').replace(/\b\w/g,c=>c.toUpperCase()):'ChatGPT subscription';
    if(tier)tier.textContent=plan?title:'';
    else root.append(node('strong',compact?'usage-section-title':'usage-plan',title));
  }
  const windows=subscriptionWindows(provider.id,data).map(w=>now&&w.reset&&w.reset<now&&w.left!==null?{...w,left:100,reset:null}:w);
  if(data.usage_cached)root.append(node('p','muted small','Showing saved limits. Live limits are unavailable.'));
  let group;
  for(const w of windows){
    if(w.group&&group!==w.group)root.append(node('strong','usage-section-title',w.group));
    group=w.group;
    root.append(usageWindow(w,compact));
  }
  if(!windows.length)root.append(node('p','muted small',compact?'Limits unavailable':data.usage_url?
    'Account limits are available on the provider’s website.':data.usage_message||'Account limits are not reported.'));
  if(!compact&&data.usage_url){
    const link=node('a','usage-provider-link',provider.id==='claude-code'?'View Claude usage':'View '+provider.name+' usage');
    link.href=data.usage_url;link.target='_blank';link.rel='noopener noreferrer';link.append(icon('link',14));root.append(link);
  }
  return windows;
}
// Revalidate a visible panel at reset or after one minute. A closed panel
// stops polling and checks freshness when it is opened again.
// Plan limits keep their last reading, here and across launches, so a meter
// appears at once and updates in place. Reading live limits can start a
// provider session, so the background read is rare and requests in flight are shared.
const PLAN_LIMITS_KEY='kindred-plan-limits',PLAN_LIMITS_WARM_MS=600000;
const planLimits=(()=>{
  try{return new Map(Object.entries(JSON.parse(localStorage.getItem(PLAN_LIMITS_KEY)||'{}')).filter(([,v])=>v?.data&&v.updated>0).map(([k,v])=>[k,{data:v.data,updated:v.updated}]));}
  catch{return new Map();}
})();
function savePlanLimits(){
  const saved={};
  for(const [key,{data,updated}] of planLimits)if(data)saved[key]={updated,data:data.account?{...data,account:{type:data.account.type,planType:data.account.planType}}:data};
  try{localStorage.setItem(PLAN_LIMITS_KEY,JSON.stringify(saved));}catch{}
}
function readPlanLimits(provider,id='',maxAge=0){
  const key=accountCacheKey(provider.id,id),entry=planLimits.get(key)||{};
  planLimits.set(key,entry);
  if(entry.pending)return entry.pending;
  if(entry.data&&Date.now()-entry.updated<maxAge)return Promise.resolve(entry.data);
  entry.pending=(provider.id==='opencode-go'?api('/opencode/opencode-go/usage'):accountApi(provider.id,'usage',id))
    .then(data=>{entry.data=data;entry.updated=Date.now();savePlanLimits();return data;})
    .finally(()=>{entry.pending=null;});
  return entry.pending;
}
function planMeters(root,provider,id='',compact=true){
  root.classList.add('plan-limits');
  if(compact)root.classList.add('subscription-meters');
  let revision=0,due=0,timer,shown=null;
  const paint=(data,saved)=>{
    shown=data;
    // A window that reset since the saved reading has refilled.
    const windows=renderPlanMeters(root,provider,data,compact,saved?Date.now()/1000:0);
    return Math.min(...windows.filter(w=>w.reset).map(w=>w.reset*1000));
  };
  async function refresh(force=false){
    if(!force&&Date.now()<due)return;
    clearTimeout(timer);
    const mine=++revision;
    due=Infinity;
    const saved=planLimits.get(accountCacheKey(provider.id,id));
    if(saved?.data&&saved.data!==shown)paint(saved.data,true);
    else if(!shown)root.textContent='Loading limits…';
    try{
      // Opening a meter always asks for a live reading; one already on its way is shared.
      const data=await readPlanLimits(provider,id);
      if(mine!==revision||!root.isConnected)return;
      const expires=data===shown?Math.min(...subscriptionWindows(provider.id,data).filter(w=>w.reset).map(w=>w.reset*1000)):paint(data,false);
      // A provider can report a reset that has already passed; don't spin on it.
      due=Math.max(Date.now()+2000,Math.min(Date.now()+60000,expires));
    }catch{
      if(mine!==revision||!root.isConnected)return;
      if(shown){
        if(!root.querySelector('.plan-limits-stale'))root.append(node('p','muted small plan-limits-stale','Limits unavailable · showing the last reading'));
      }else{
        const tier=root.parentElement.querySelector('.subscription-tier');
        if(tier)tier.textContent='';
        root.textContent=compact?'Limits unavailable':'Account limits are temporarily unavailable.';
      }
      due=Date.now()+15000;
    }
    timer=setTimeout(()=>{if(!document.hidden&&root.getClientRects().length)void refresh();},Math.max(0,due-Date.now()));
  }
  root.addEventListener('checklimits',()=>void refresh());
  return refresh;
}
function checkPlanMeters(container){
  for(const panel of container.querySelectorAll('.plan-limits'))if(panel.getClientRects().length)panel.dispatchEvent(new Event('checklimits'));
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden)checkPlanMeters(document);});
function subscriptionAccounts(row,provider) {
  const list=node('div','subscription-accounts'), editor=node('div','subscription-add-editor');
  const add=button('Add account',()=>edit(editor),'subtle-button','plus');
  row.body.append(list,add,editor);
  const refreshers=[];
  const count=()=>{
    const n=provider.accounts.length;
    const statuses=provider.accounts.map(a=>accountStatuses.get(accountCacheKey(provider.id,a.id))?.data);
    const connected=statuses.some(data=>data?.connected),expired=statuses.some(data=>data&&!data.connected&&data.expired===true);
    row.status(connected,expired&&!connected?'Reconnect needed':n+' '+(n===1?'account':'accounts'));
  };
  function edit(target,account,accepted) {
    if(target.childElementCount){target.replaceChildren();return;}
    const input=field('Nickname',account?.nickname || '','input',{maxLength:48,required:true,placeholder:'Work'}), form=node('form','subscription-editor');
    const submit=node('button','outline-button',account?'Save':'Add account');submit.type='submit';
    const status=node('span','muted small');status.setAttribute('role','status');
    form.append(input.label,submit,button('Cancel',()=>target.replaceChildren()),status);
    form.onsubmit=async e=>{
      e.preventDefault();if(submit.disabled)return;submit.disabled=true;
      try {
        const body={nickname:input.input.value.trim()};
        if(account)body.id=account.id;
        const saved=await api('/providers/'+provider.id+'/accounts','POST',body);
        if(account){account.nickname=saved.nickname;accepted();}
        else {provider.accounts.push(saved);const item=appendAccount(saved);item.open=true;count();}
        target.replaceChildren();
      }catch(error){status.textContent=error.message;}finally{submit.disabled=false;}
    };
    target.append(form);input.input.focus();
  }
  function appendAccount(account) {
    const card=node('details','subscription-account'),summary=node('summary','subscription-summary');
    const name=node('strong','',account.nickname),body=node('div','subscription-body');
    const meters=node('div','subscription-meters','Loading limits…');
    const heading=node('span','subscription-heading');
    heading.append(name,node('span','subscription-tier'),icon('chevron',14));
    summary.append(heading,meters);card.append(summary,body);list.append(card);
    const rename=node('div','subscription-rename');
    const quota=planMeters(meters,provider,account.id);
    const renameButton=iconButton('edit','Rename '+account.nickname,()=>edit(rename,account,()=>{
      name.textContent=account.nickname;
      renameButton.title='Rename '+account.nickname;renameButton.setAttribute('aria-label',renameButton.title);
    }));
    const check=subscriptionControls({card,body,status:count},{...provider},account,quota);
    const actions=body.querySelector('.row-actions');actions.append(renameButton);actions.after(rename);
    if(provider.id==='claude-code'){
      const link=node('a','usage-provider-link','View Claude usage');link.href='https://claude.ai/settings/usage';link.target='_blank';link.rel='noopener noreferrer';actions.append(link);
    }
    card.addEventListener('toggle',()=>{if(card.open){void check(false);void quota();}});
    refreshers.push(quota);
    if(row.card.open)void quota();
    return card;
  }
  provider.accounts.forEach(appendAccount);count();
  row.card.addEventListener('toggle',()=>{if(row.card.open)refreshers.forEach(refresh=>void refresh());});
}

function subscriptionControls(row,provider,account,refreshUsage) {
  const id=account?.id || '';
  const message=node('p','muted small subscription-status'), actions=node('div','row-actions subscription-actions');
  message.setAttribute('role','status');row.body.append(message,actions);
  let revision=0,signingIn=false,expired=false;
  const check=async(force=true)=>{
    if(signingIn)return;
    const started=++revision;
    if(force && refreshUsage)void refreshUsage(true);
    try{
      const data=await subscriptionStatus(provider,force,id);
      if(!row.card.isConnected||started!==revision)return;
      // An expired sign-in is still this account: it needs a reconnect, not a new setup.
      expired=!data.connected&&data.expired===true;
      row.status(data.connected,data.preparing?'Setting up':data.setup==='failed'?'Setup failed':expired?'Reconnect needed':undefined);
      signIn.querySelector('span').textContent=expired?'Reconnect':'Sign in';signIn.classList.toggle('outline-button',expired);
      // Sign out stays available for any saved sign-in, even one that is not
      // usable (expired, another account type), so it can be cleared and redone.
      signIn.hidden=!!data.connected;signOut.hidden=!data.connected&&!data.account&&!data.email&&!expired;
      if(data.connected)row.body.querySelector('.login-info')?.remove();
      // Keep setup failures and provider diagnostics. The sign-in button already explains the idle state.
      const detail=data.message || '';
      const ordinaryClaudeStatus=data.connected && provider.id==='claude-code' && detail.startsWith('Claude sign-in is saved for this profile.');
      const boilerplate=/^sign in (?:with Claude in your browser|to your ChatGPT subscription|to Kimi Code|to connect)\b/i.test(detail);
      message.textContent=data.email || (boilerplate||ordinaryClaudeStatus?'':detail);
      modelCache.delete(accountCacheKey(provider.id,id));
    }catch(e){
      if(!row.card.isConnected||started!==revision)return;
      row.status(false,'Unavailable');message.textContent=e.message;
      // The status is unknown: offer both ways out.
      signIn.hidden=false;signOut.hidden=false;
    }
  };
  const signIn=button('Sign in',async()=>{
    revision++;signingIn=true;
    for(const control of actions.children)control.disabled=true;
    row.body.querySelectorAll('.login-info').forEach(info=>info.remove());
    try{
    if(provider.id==='claude-code')return await claudeBrowserSignIn(row,message,async force=>{signingIn=false;return check(force);},id,expired);
    message.textContent='Starting your computer. First setup can take several minutes…';
    if(provider.id==='codex') {
      const result=await accountApi(provider.id,'login',id),info=node('div','login-info');message.textContent='Complete the official sign-in, then check connection.';
      const codeRow=node('div','login-code-row'),codeLabel=node('p','','Enter this code: ');
      codeLabel.append(node('code','',result.userCode));
      const copy=button('Copy code',async()=>{await copyText(result.userCode);notice('Activation code copied.');},'outline-button','copy');
      copy.setAttribute('aria-label','Copy activation code');codeRow.append(codeLabel,copy);info.append(codeRow);
      const link=node('a','','Open OpenAI sign-in');
      link.href=result.verificationUrl;link.target='_blank';link.rel='noopener';info.append(link,node('p','muted small','After signing in, choose Check connection.'));row.body.append(info);
    } else {
      const result=await api('/provider-cli/'+provider.id+'/login','POST',{bot_id:screenBotId()});
      message.textContent=result.message;notice('Sign-in opened on the bot computer.');
      row.body.append(button('Open bot computer',async()=>{ $('settings-dialog').close(); await openComputer(); }));
    }
    }catch(e){message.textContent=e.message;throw e;}
    finally{signingIn=false;for(const control of actions.children)control.disabled=false;}
  });
  const signOut=button('Sign out',async()=>{
    if(!confirm('Sign out of '+(account?.nickname || provider.name)+'?'))return;
    revision++;
    try{await accountApi(provider.id,'logout',id);}
    catch(e){message.textContent=e.message||'Sign-out failed.';throw e;}
    accountStatuses.delete(accountCacheKey(provider.id,id));planLimits.delete(accountCacheKey(provider.id,id));savePlanLimits();
    await check();
  });
  signOut.hidden=true;actions.append(signIn,button('Check connection',check),signOut);
  if(['claude-code','codex'].includes(provider.id)) {
    const codex=provider.id==='codex',source=codex?'Codex':'Claude';
    const inherited=node('details','account-connectors'),summary=node('summary','',source+' account connectors');
    const panel=node('div','provider-catalog'),status=node('p','muted small'),items=node('div','catalog-model-list');
    status.setAttribute('role','status');
    const refreshConnectors=async()=>{
      refresh.disabled=true;status.hidden=false;status.classList.remove('run-error');status.textContent='Checking '+source+' account connectors…';items.replaceChildren();
      try {
        const result=await accountApi(provider.id,'connectors',id);
        if(!inherited.isConnected)return;
        const rows=(codex?result.connections:result.data)||[];
        status.hidden=rows.length>0&&!result.warning;status.textContent=rows.length?(codex?'':'Available through this workspace’s '+source+' sign-in. Kindred-connected apps remain available to all providers.'):'No connectors were returned by this '+source+' account. Connect an app in '+source+', then refresh.';
        if(result.warning){status.textContent=connectorRefreshMessage(result.warning,source);status.classList.add('run-error');}
        for(const connection of rows){
          const item=node('div','connector-setting-row account-connector-row'),info=node('div');
          const name=connection.display_name||connection.name||'';
          const heading=connectorHeading(name,'','',connection.app_id);
          const logo=heading.querySelector('.connector-logo');
          if(!logo.dataset.brand)logo.replaceChildren(icon(/^calendar$/i.test(name)?'calendar':'link',16));
          info.append(heading);
          if(connection.status!=='connected'){
            info.append(node('p','muted small',connection.status==='needs-auth'?'Reconnect in '+source:'Unavailable'));
            if(connection.availability_message)info.append(node('p','muted small',connection.availability_message));
          }
          item.append(info);items.append(item);
        }
      }catch(e){if(inherited.isConnected){status.textContent=connectorRefreshMessage(e,source);status.classList.add('run-error');}}
      finally{refresh.disabled=false;}
    };
    const refresh=button('Refresh '+source+' connectors',refreshConnectors);
    panel.append(status,items,refresh);
    if(!codex){const manage=node('a','usage-provider-link','Manage in Claude');manage.href='https://claude.ai/customize/connectors';manage.target='_blank';manage.rel='noopener noreferrer';panel.append(manage);}
    inherited.append(summary,panel);
    inherited.addEventListener('toggle',function firstOpen(){
      if(!inherited.open)return;
      inherited.removeEventListener('toggle',firstOpen);void refreshConnectors();
    });
    row.body.append(inherited);

  }
  if(!account)void check(false);
  return check;
}
async function settingsConnections(revision) {
  if(state.settings!=='connections'||!$('settings-dialog').open)return;
  revision??=++settingsRevision;
  const root=$('settings-content'),apps=section('Apps'),ai=section('AI accounts');root.replaceChildren(apps,ai);
  if(websiteLoginAvailable())apps.append(websiteLogins.settingsRow());
  settingsSlackConnection(apps,connectionView);
  settingsGmailConnection(apps,connectionView);
  let connections,providers;
  try{[connections,providers]=await Promise.all([api('/connections'),loadProviderAccounts(true)]);}
  catch(error){if(settingsRevision===revision&&ai.isConnected)ai.append(node('p','run-error',error.message),button('Try again',()=>settingsConnections(),'subtle-button'));return;}
  if(settingsRevision!==revision||state.settings!=='connections'||!$('settings-dialog').open)return;
  state.connections=connections;
  const decisions=await decisionsConnection();
  if(settingsRevision!==revision||state.settings!=='connections'||!$('settings-dialog').open)return;
  const openCodePlans=providers.filter(provider=>['opencode','opencode-go'].includes(provider.id));
  for(const provider of providers) {
    if(openCodePlans.includes(provider)){
      if(provider===openCodePlans[0])openCodeAccount(ai,openCodePlans);
      continue;
    }
    const row=accountCard(provider);row.card.dataset.provider=provider.id;ai.append(row.card);
    if(provider.kind==='subscription') {
      if(provider.accounts?.length)subscriptionAccounts(row,provider);
      else {
        const meters=node('div');row.body.append(meters);
        const quota=planMeters(meters,provider);
        row.card.addEventListener('toggle',()=>{if(row.card.open)void quota();});
        subscriptionControls(row,provider,null,quota);
      }
      if(provider.id==='codex')ai.append(decisions);
    } else if(provider.id==='openrouter') {
      row.body.append(node('p','muted small','API key stored on your Kindred server. Requests require zero data retention support.'));
      const key=field('API key','','input',{type:'password',autocomplete:'off',placeholder:'sk-or-…'});
      row.body.append(key.label,button('Save key',async()=>{await api('/connections/openrouter','POST',{key:key.input.value});key.input.value='';await settingsConnections();}));
      if(provider.connected)row.body.append(button('Disconnect',async()=>{await api('/connections/openrouter','POST',{key:''});await settingsConnections();}));
    } else customProviderEditor(row.body,provider);
  }
  if(!decisions.parentNode)ai.append(decisions);
  const add=accountCard({name:'Add custom provider',connected:false});add.status(false,'OpenAI-compatible API');
  customProviderEditor(add.body);ai.append(add.card);
  try{await settingsComposio(root,()=>settingsRevision===revision&&state.settings==='connections'&&$('settings-dialog').open);}
  catch(error){if(settingsRevision===revision&&root.isConnected)root.append(node('p','run-error small','Other app connections could not be loaded. '+error.message));}
}
function openCodeAccount(root,plans) {
  const row=accountCard({name:'OpenCode',kind:'api'});root.append(row.card);
  const plan=select(plans.map(provider=>[provider.id,provider.id==='opencode-go'?'Go · Subscription':'Zen · Pay as you go']),plans.find(provider=>provider.connected)?.id||plans[0].id);
  plan.setAttribute('aria-label','OpenCode plan');
  const label=node('label','','Plan');label.append(plan);
  const details=node('div');row.body.append(label,details);
  row.card.addEventListener('toggle',()=>{if(row.card.open)checkPlanMeters(details);});
  function render() {
    const provider=plans.find(provider=>provider.id===plan.value),go=provider.id==='opencode-go';
    const connected=plans.filter(provider=>provider.connected);
    row.status(connected.length>0,connected.length?connected.map(provider=>provider.id==='opencode-go'?'Go':'Zen').join(' + ')+' · Key saved':'API key');
    details.replaceChildren(node('p','muted small',go?'Use your Go subscription allowance.':'Usage is billed from your Zen balance.'));
    if(go&&provider.connected){
      const meters=node('div');details.append(meters);
      const quota=planMeters(meters,provider);
      if(row.card.open)void quota();
    }
    const link=node('a','subtle-button','Get API key');link.href='https://opencode.ai/auth';link.target='_blank';link.rel='noopener noreferrer';
    const key=field('API key','','input',{type:'password',autocomplete:'off',placeholder:provider.connected?'Saved · paste a replacement key':'Paste your OpenCode API key'});
    const feedback=node('p','muted small');feedback.setAttribute('role','status');
    const save=button('Save key',async()=>{
      if(!key.input.value.trim()){feedback.textContent='Paste your OpenCode API key first.';return;}
      await update(key.input.value.trim());notice('OpenCode '+(go?'Go':'Zen')+' key saved.');
    },'outline-button');
    async function update(value) {
      await api('/opencode/'+provider.id+'/key','POST',{key:value});
      key.input.value='';provider.connected=!!value;modelCache.delete(provider.id);
      render();await loadProviderAccounts(true);
    }
    const models=button('Check available models',async()=>{
      models.disabled=true;feedback.textContent='Loading supported models…';
      try{const values=await loadModels(provider.id,true);feedback.textContent=values.length+' supported models available. Your key and plan are checked when a task runs.';}catch(e){feedback.textContent=e.message;}finally{models.disabled=false;}
    },'subtle-button','refresh');
    const actions=node('div','row-actions');actions.append(save,models);
    if(provider.connected)actions.append(button('Disconnect',()=>update(''),'subtle-button'));
    details.append(link,key.label,actions,feedback);
  }
  plan.addEventListener('change',render);render();
}
function connectorRefreshMessage(error,source) {
  // Older backends can forward a provider's full HTML error page. Keep the
  // recovery message bounded and never put those scripts/tokens in the UI.
  const message=String(error?.message||error||'Connector refresh failed.'),lower=message.toLowerCase();
  if(/_cf_chl|challenge-platform/.test(lower))return source+' connector refresh was blocked by '+(source==='Codex'?'an OpenAI':'a provider')+' browser security check'+(/403\s+forbidden|status\s+403/.test(lower)?' (HTTP 403)':'')+'. Try refreshing later; signing in again may not resolve this.';
  if(/<!doctype\s+html|<html\b|<body\b|<script\b|<style\b/.test(lower))return source+' returned an error page'+(/403\s+forbidden|status\s+403/.test(lower)?' (HTTP 403)':'')+'. Connector access could not be verified. Try refreshing later.';
  const text=message.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g,'').replace(/\s+/g,' ').trim();
  return text.length>480?text.slice(0,479)+'…':text;
}
function customProviderEditor(root,provider=null) {
  root.classList.add('custom-provider-editor');
  const name=field('Name',provider?.name||'','input',{maxLength:80}),url=field('Base URL',provider?.base_url||'','input',{placeholder:'https://your-provider.example/v1'}),
    key=field('API key','','input',{type:'password',autocomplete:'off',placeholder:provider?.connected?'Saved · leave blank to keep':'Provider API key'});
  const noAuth=switchField('No API key required',provider?.no_auth===true);key.input.disabled=noAuth.input.checked;noAuth.input.onchange=()=>{key.input.disabled=noAuth.input.checked;};
  root.append(name.label,url.label,noAuth.label,key.label,node('p','muted small','Models come from this provider’s /models catalogue. Use an OpenAI-compatible base URL, such as https://api.example.com/v1 or http://localhost:1234/v1. Local addresses refer to the Kindred server. Changing the base URL clears its saved key.'));
  root.append(button('Save provider',async()=>{
    const data={id:provider?.id||'',name:name.input.value.trim(),base_url:url.input.value.trim(),no_auth:noAuth.input.checked};
    const body={provider:data};if(key.input.value || !provider)body.key=key.input.value;
    const saved=await api('/providers','POST',body);key.input.value='';modelCache.delete(saved.id);await settingsConnections();notice('Provider saved. Its models load automatically.');
  },'outline-button'));
  if(provider){
    const catalog=node('div','provider-catalog'),status=node('p','muted small'),error=node('p','catalog-error small'),list=node('details','catalog-models'),summary=node('summary'),items=node('div','catalog-model-list');
    status.setAttribute('role','status');list.append(summary,items);catalog.append(status,error,list);root.append(catalog);
    function paint(){
      const models=provider.models||[],info=provider.catalog||{};
      summary.textContent=models.length+' model'+(models.length===1?'':'s')+' available';list.hidden=!models.length;items.replaceChildren();
      for(const model of models){const row=node('div','catalog-model');row.append(node('span','',model.display_name||model.model));if(model.display_name&&model.display_name!==model.model)row.append(node('span','muted small',model.model));items.append(row);}
      status.textContent=provider.catalog_refreshing?'Refreshing models…':info.updated_at?'Updated '+new Date(info.updated_at*1000).toLocaleString(undefined,{timeZone:botTimezone()}):models.length?'Saved catalogue · refreshes when the server starts.':provider.connected?'Models will load automatically.':'Add an API key or choose No API key required to load models.';
      error.textContent=info.error?(models.length?'Using the saved catalogue. ':'')+info.error:'';error.hidden=!info.error;
    }
    async function update(force=false){
      if(force&&(url.input.value.trim()!==provider.base_url||noAuth.input.checked!==provider.no_auth||key.input.value)){notice('Save provider changes before refreshing models.',true);return;}
      provider.catalog_refreshing=true;paint();
      try{const result=await api('/providers/'+provider.id+'/models',force?'POST':'GET',force?{}:undefined);if(!root.isConnected)return;
        provider.models=result.models||result.data?.map(m=>({model:m.model,display_name:m.displayName}))||[];provider.catalog=result.catalog||{};modelCache.delete(provider.id);
        const current=state.providerAccounts?.find(p=>p.id===provider.id);if(current){current.models=provider.models;current.catalog=provider.catalog;}
      }catch(e){provider.catalog={...provider.catalog,error:e.message};}finally{provider.catalog_refreshing=false;if(root.isConnected)paint();}
    }
    catalog.dataset.providerId=provider.id;
    catalog.addEventListener('catalogupdated',e=>{provider.models=e.detail.models||[];provider.catalog=e.detail.catalog||{};provider.catalog_refreshing=false;paint();});
    catalog.append(button('Refresh models',()=>update(true),'subtle-button','refresh'));paint();
    if(provider.connected&&(provider.catalog_refreshing||!(provider.models?.length)&&!provider.catalog?.checked_at))void update();
    root.append(button('Remove provider',async()=>{
      if(!confirm('Remove “'+provider.name+'”? Bots using it will need another provider. Chat and usage history will remain.'))return;
      await api('/providers/'+encodeURIComponent(provider.id),'DELETE');modelCache.delete(provider.id);
      await settingsConnections();notice('Provider removed.');
    },'subtle-button danger-text','trash'));
    if(provider.connected&&!provider.no_auth)root.append(button('Disconnect',async()=>{const {id,name,base_url,no_auth}=provider;await api('/providers','POST',{provider:{id,name,base_url,no_auth},key:''});await settingsConnections();}));
  }
}
// One field with its own inline action, submitted with Enter. No standalone "Save key" button.
function keyEntry({label,placeholder='',action='Connect',onSubmit}){
  const form=node('form','key-entry'),input=node('input'),submit=node('button','key-entry-submit',action),feedback=node('p','inline-feedback small');
  input.type='password';input.autocomplete='off';input.placeholder=placeholder;input.setAttribute('aria-label',label);
  submit.type='submit';submit.disabled=true;feedback.setAttribute('role','status');
  input.oninput=()=>{submit.disabled=!input.value.trim();feedback.textContent='';feedback.classList.remove('error');};
  form.onsubmit=async e=>{e.preventDefault();const value=input.value.trim();if(!value)return;submit.disabled=true;input.disabled=true;feedback.textContent='Checking…';
    try{await onSubmit(value);input.value='';feedback.textContent='';}catch(error){feedback.textContent=error.message;feedback.classList.add('error');}finally{input.disabled=false;submit.disabled=!input.value.trim();}};
  form.append(input,submit);const root=node('div','key-entry-field');root.append(form,feedback);return {root,input,feedback};
}
async function settingsComposio(root,isCurrent=()=>root.isConnected) {
  const data = await api("/composio");
  if (!root.isConnected||!isCurrent()) return;
  // Composio is plumbing for app connections: one quiet row, details on demand.
  const row=accountCard({name:'Composio',connected:data.configured}),group=row.body;
  row.card.classList.add('composio-account');row.status(data.configured,data.configured?'Connected':'Not set up');
  const about=node('p','muted small','Connects Gmail, Calendar and other apps through your Composio project. ');
  const link=node('a','detail-link',data.configured?'Open dashboard':'Get a project key');link.href='https://dashboard.composio.dev/';link.target='_blank';link.rel='noopener noreferrer';about.append(link);
  const entry=keyEntry({label:'Composio project API key',placeholder:data.configured?'Paste a replacement key':'Paste your project key',action:data.configured?'Replace':'Connect',onSubmit:async key=>{
    await api("/composio/key","POST",{key});connectionsChanged();notice("Composio project connected.");}});
  group.append(about,entry.root);
  if (data.configured) group.append(button("Remove key", async () => {
    if(!confirm('Remove the Composio key? App connections that use it will stop working until you add a key again.'))return;
    await api("/composio/key", "POST", { key: "" });
    connectionsChanged();
  },"subtle-button danger-text composio-key-remove"));
  for (const app of data.apps) {
    const accounts=appAccounts(app),row=node('details','composio-service'),summary=node('summary','composio-service-summary');
    const connected=accounts.filter(a=>a.status==='ACTIVE').length;
    summary.append(connectorLogo(connectorBrand(app.id,'',app.name)),node('strong','composio-service-name',app.name),node('span','muted small composio-account-count',`${connected} connected account${connected===1?'':'s'}`),icon('chevron',14));
    const body=node('div','composio-service-accounts');
    const paint=()=>{
      body.replaceChildren();
      for(const account of accounts){
        const entry=button('',()=>openAppDetails(app),'composio-account-line');
        entry.append(node('span','',account.name||'default'),node('span','muted small',account.status==='ACTIVE'?'Connected':account.status==='INITIATED'?'Needs sign-in':'Reconnect needed'));
        if(account.email)entry.append(node('span','muted small composio-account-email','('+account.email+')'));
        entry.setAttribute('aria-label','Manage '+(account.name||'default')+' '+app.name+' account');body.append(entry);
      }
    };
    paint();row.append(summary,body);group.append(row);
    let checked=false;
    row.addEventListener('toggle',async()=>{
      if(!row.open||checked)return;checked=true;
      if(app.id==='gmail')for(const account of accounts.filter(a=>a.status==='ACTIVE'&&!a.email)){
        try{const result=await api('/composio/gmail/test','POST',{account_id:account.id});if(result.email){account.email=result.email;paint();}}catch{/* Account management remains available if profile lookup fails. */}
      }
    });
  }
  (root.querySelector('.settings-section')||root).append(row.card);
}
async function checkAccount(element) {
  const data = await api("/codex/account", "POST", {});
  element.textContent =
    data.account?.type === "chatgpt"
      ? `Connected${data.account.email ? " · " + data.account.email : ""}${data.account.planType ? " · " + data.account.planType : ""}`
      : "Not signed in with an Codex (Subscription).";
}
let monitorRefreshTimer;
function settingsGmailConnection(root,{botId='',showGmail=false}={}) {
  const row=accountCard({name:'Gmail'}),token=state.token;row.card.classList.add('gmail-account');row.card.open=showGmail;
  row.card.querySelector('.account-check').replaceWith(connectorLogo(connectorBrand('Gmail')));root.append(row.card);
  const bots=state.bots.filter(b=>!profile(b).archived),filter=select([['','All bots'],...bots.map(b=>[b.id,b.name])],botId),label=node('label','','Show monitors for');
  if(botId&&!filter.value)filter.append(new Option('Unavailable bot',botId,true,true));
  filter.setAttribute('aria-label','Show Gmail monitors for');label.append(filter);row.body.append(label);
  let revision=0,timer;
  const current=()=>state.token===token&&row.card.isConnected&&state.settings==='connections'&&$('settings-dialog').open;
  const codexSlots=scope=>new Set(state.bots.filter(b=>b.provider==='codex'&&!b.profile?.archived&&!b.profile?.deleted&&(!scope||b.id===scope)).map(b=>b.profile?.provider_account_id||''));
  async function refreshCodex(scope){
    if(!current()||filter.value!==scope)return;
    // Multiple bots can share one sign-in, including the default (empty) slot.
    const results=await Promise.allSettled(Array.from(codexSlots(scope),slot=>accountApi('codex','connectors',slot)));
    if(!current()||filter.value!==scope)return;
    await refresh();
    if(!current()||filter.value!==scope)return;
    const errors=results.flatMap(result=>{
      if(result.status==='rejected')return [connectorRefreshMessage(result.reason,'Codex')];
      // A stopped or preparing computer returns its setup state with HTTP 200.
      const response=result.value;
      if(response?.connected===false||!Array.isArray(response?.connections))return [connectorRefreshMessage(response?.message||response?.warning,'Codex')];
      return response.warning?[connectorRefreshMessage(response.warning,'Codex')]:[];
    });
    if(errors.length)notice([...new Set(errors)].join(' '),true);
    else notice('Codex accounts refreshed.');
  }
  const refresh=async()=>{
    clearTimeout(timer);
    const ticket=++revision,scope=filter.value;
    if(!current())return;
    await mountGmailMonitoring(row.body,{api,node,button,field,modal,state,routineAssignee,botId:scope,
      refreshCodex:codexSlots(scope).size?()=>refreshCodex(scope):null,
      isCurrent:()=>current()&&filter.value===scope,isLatest:()=>current()&&revision===ticket,onChanged:refresh,
      onStatus:(data,visible)=>{
        const accounts=visible.filter(a=>a.status==='connected').length;
        const monitors=data.items.filter(w=>!scope||w.bot_id===scope).length;
        row.status(accounts>0,`${accounts} account${accounts===1?'':'s'} · ${monitors} monitor${monitors===1?'':'s'}`);
      },editMonitor:(w,data,draft={})=>editInboxMonitor(w,data,{},draft,refresh)});
    if(current()&&revision===ticket&&row.card.open)timer=setTimeout(refresh,15000);
  };
  filter.onchange=()=>void refresh();row.card.addEventListener('toggle',()=>{clearTimeout(timer);if(row.card.open)void refresh();});settingsRequest?.signal.addEventListener('abort',()=>clearTimeout(timer),{once:true});void refresh();
}
function settingsSlackConnection(root,{botId='',showSlack=false}={}) {
  const token=state.token,row=accountCard({name:'Slack'}),bots=state.bots.filter(b=>!profile(b).archived);
  row.card.classList.add('slack-account');row.card.open=showSlack;
  row.card.querySelector('.account-check').replaceWith(connectorLogo(connectorBrand('Slack')));
  row.status(false,'Checking…');root.append(row.card);
  let selected=bots.some(b=>b.id===botId)?botId:'',generation=0,inFlight=0,lastRefresh=0,timer;
  const toolbar=node('div','slack-monitor-filter'),label=node('label','','Show monitors for');
  const filter=select([['','All bots'],...bots.map(b=>[b.id,b.name])],selected);filter.setAttribute('aria-label','Show monitors for');
  label.append(filter);toolbar.append(label);row.body.append(toolbar);
  const current=()=>state.token===token&&state.settings==='connections'&&$('settings-dialog').open&&row.card.isConnected;
  const refresh=async()=>{
    clearTimeout(timer);if(!current())return;
    const ticket=++generation,scope=selected,restore=routineFocus(row.body),previous=row.body.querySelector('.slack-monitoring');
    inFlight++;
    try{await mountSlackMonitoring(row.body,{api,node,button,field,modal,state,routineAssignee,botId:scope,embedded:true,previous,
      isCurrent:()=>current()&&selected===scope,isLatest:()=>current()&&ticket===generation,onChanged:refresh,
      onStatus:data=>{
        const accounts=data.connections.filter(a=>a.status!=='disconnected').length,watches=data.items.filter(w=>!scope||w.bot_id===scope).length;
        row.status(accounts>0,accounts?`${accounts} account${accounts===1?'':'s'} · ${watches} monitor${watches===1?'':'s'}`:'Not connected');
      },onUnavailable:()=>row.status(false,'Unavailable')});}finally{inFlight--;}
    if(!current()||ticket!==generation)return;
    lastRefresh=Date.now();restore();if(row.card.open)timer=setTimeout(refresh,15000);
  };
  filter.onchange=()=>{selected=filter.value;void refresh();};
  row.card.addEventListener('toggle',()=>{
    clearTimeout(timer);
    if(!row.card.open||inFlight)return;
    // Opening the disclosure retains the initial result and its Retry button.
    if(Date.now()-lastRefresh>15000)void refresh();else timer=setTimeout(refresh,15000);
  });
  settingsRequest?.signal.addEventListener('abort',()=>clearTimeout(timer),{once:true});
  void refresh();
}
async function settingsRoutines(revision) {
  if(state.settings!=='routines'||!$('settings-dialog').open)return;
  revision??=++settingsRevision;
  clearTimeout(monitorRefreshTimer);
  const account=state.token,routineRead=routineFlights.beginRead();let data,connections,routines;
  try{[data,connections,routines]=await Promise.all([api('/inbox-monitors'),api('/composio'),api('/routines')]);}
  catch(error){if(settingsRevision!==revision||state.token!==account||state.settings!=='routines'||!$('settings-dialog').open)return;const root=$('settings-content');let feedback=root.querySelector('.routine-refresh-error');if(!feedback){feedback=node('div','routine-refresh-error run-error');feedback.append(node('span','','Could not refresh routines. Previous results are still shown. '),button('Retry',()=>settingsRoutines(),'subtle-button'));root.prepend(feedback);}monitorRefreshTimer=setTimeout(()=>void settingsRoutines(),15000);return;}
  if(state.token!==account||settingsRevision!==revision||state.settings!=='routines'||!$('settings-dialog').open)return;
  routineFlights.observe(routines,routineRead);
  const root=$('settings-content'),restore=routineFocus(root),slack=root.querySelector('.slack-monitoring'),rows=new Map([...root.querySelectorAll('.routine-card[data-routine-id]')].map(row=>[row.dataset.routineId,row])),expanded=new Set([...root.querySelectorAll('.monitor-row[open]')].map(row=>row.dataset.monitorId)),monitors=new Map([...root.querySelectorAll('.monitor-row')].map(row=>[row.dataset.monitorId,row]));root.replaceChildren();
  const scheduledGroup=settingsGroup('Scheduled',[iconButton('plus','Add routine',()=>editRoutine())]),monitorGroup=settingsGroup('Monitors',[iconButton('plus','Add monitor',()=>chooseMonitorSource(data,connections))]);
  root.append(scheduledGroup.root,monitorGroup.root);
  const accounts=data.connections??(connections.apps||[]).filter(a=>a.id==='gmail').flatMap(a=>a.accounts||[]);
  const scheduled=routines.filter(r=>r.trigger!=='activity');
  for(const r of scheduled)scheduledGroup.body.append(retainRoutineCard(rows,r,true));
  if(!scheduled.length)scheduledGroup.body.append(node('p','settings-empty muted small','No scheduled routines.'));
  const gmail=node('p','monitor-empty-line');gmail.append(node('strong','','Gmail'),node('span','',data.items.length?'Inbox monitoring':'No active monitors'));monitorGroup.body.append(gmail);
  const labels={starting:'Starting',fast:'Gmail check every 15 seconds · no AI until mail arrives',push:'Gmail push · backup checks every 5 minutes',waiting_for_push:'Waiting for push · 15-second checks active',error:'Needs attention',paused:'Paused'};
  for(const watch of data.items){
    const previous=monitors.get(watch.id),snapshot=JSON.stringify([watch,state.bots.find(b=>b.id===watch.bot_id),accounts,state.general.notifications,Math.floor(Date.now()/60000)]);
    if(previous?.dataset.snapshot===snapshot){monitorGroup.body.append(previous);continue;}
    const row=node('details','monitor-row');row.dataset.snapshot=snapshot;row.open=expanded.has(watch.id);row.classList.toggle('is-disabled',!watch.enabled);row.dataset.monitorId=watch.id;
    const heading=node('summary','monitor-heading'),body=node('div','monitor-body');
    const bot=state.bots.find(b=>b.id===watch.bot_id),account=accounts.find(a=>a.id===watch.account_id);
    const overdue=watch.enabled&&watch.checked_at&&Date.now()/1000>watch.next_check+60;
    const mailbox=watch.mailbox||account?.email||account?.name||'Gmail';
    const inbox=monitorMailbox(node,mailbox);
    heading.append(routineAssignee(watch.bot_id),inbox,node('span','monitor-status'+(watch.error||watch.status==='error'||overdue?' run-error':''),!watch.enabled?'Paused':watch.error||watch.status==='error'||overdue?'Needs attention':watch.status==='starting'?'Starting':'Monitoring'));row.append(heading,body);
    body.append(node('p','muted small'+(watch.status==='error'||overdue?' run-error':''),overdue?'Check overdue':labels[watch.status]||watch.status));
    const time=value=>value?new Date(value*1000).toLocaleString(undefined,{timeZone:botTimezone()}):'Not yet';
    body.append(node('p','muted small','Last successful check: '+time(watch.checked_at)+(watch.mode==='push'?' · Last push: '+time(watch.push_at):'')));
    if(watch.pending_messages)body.append(node('p','small',watch.pending_messages+' new '+(watch.pending_messages===1?'message is':'messages are')+' waiting for '+(bot?.name||'the bot')+'.'));
    if(watch.error)body.append(node('p','run-error',watch.error));
    if(bot?.profile?.notifications===false||['none','input_needed'].includes(state.general.notifications))body.append(node('p','run-error','Inbox result notifications are muted by your global or bot settings. The bot can still post its findings in chat.'));
    if(watch.mode==='push'&&watch.callback_url){
      const setup=node('details','monitor-push-details');setup.open=!!previous?.querySelector('.monitor-push-details')?.open;setup.append(node('summary','','Google Cloud delivery setup'));
      setup.append(node('p','muted small','Use this push endpoint in your Pub/Sub subscription. Enable authentication with the configured service account and set the audience to this exact URL.'));
      const url=field('Push endpoint',watch.callback_url,'input',{readOnly:true});url.input.onclick=()=>url.input.select();setup.append(url.label,button('Copy endpoint',async()=>{await navigator.clipboard.writeText(watch.callback_url);notice('Push endpoint copied.');},'outline-button','copy'));
      const help=node('a','detail-link','Gmail push setup guide');help.href='https://developers.google.com/workspace/gmail/api/guides/push';help.target='_blank';help.rel='noopener noreferrer';setup.append(help);body.append(setup);
    }
    const actions=node('div','monitor-actions');actions.append(button('Edit',()=>editInboxMonitor(watch,data,connections),'outline-button','edit'));
    if(watch.enabled){
      actions.append(button('Check now',async()=>{await api('/inbox-monitors/'+watch.id+'/check','POST',{});await settingsRoutines();},'outline-button','refresh'),button('Pause',async()=>{await api('/inbox-monitors/'+watch.id+'/pause','POST',{});await settingsRoutines();},'outline-button','pause'));
    }else actions.append(button('Resume',async()=>{await api('/inbox-monitors','POST',inboxWatchInput(watch,{enabled:true}));await settingsRoutines();},'outline-button','play'),button('Remove',()=>changeDetailRoutine({id:watch.id,bot_id:watch.bot_id,name:watch.name,enabled:watch.enabled,trigger:'activity',monitor:watch},'delete'),'outline-button','trash'));
    body.append(actions);monitorGroup.body.append(row);
  }
  void mountSlackMonitoring(monitorGroup.body,{api,node,button,field,modal,state,routineAssignee,previous:slack,addFromHeader:true,onChanged:()=>settingsRoutines()});
  restore();
  monitorRefreshTimer=setTimeout(()=>{if(state.settings==='routines'&&$('settings-dialog').open)settingsRoutines().catch(()=>{});},15000);
}
// One entry point for every monitor: pick the service first, then its own options.
function chooseMonitorSource(data,connections){
  const d=modal('New monitor','monitor-source-dialog'),list=node('div','monitor-source-list');
  const choice=(name,detail,brand,action)=>{const b=button('',()=>{d.close();return action();},'monitor-source-choice');const copy=node('span','monitor-source-copy');copy.append(node('strong','',name),node('span','muted small',detail));b.append(connectorLogo(connectorBrand(brand)),copy,icon('chevron',14));return b;};
  list.append(
    choice('Gmail','New email wakes the bot you choose.','Gmail',()=>hasGmailAccounts(data)?editInboxMonitor(null,data,connections):openGmailConnection({node,button,field,modal,api,publicUrl:data.public_url,onConnected:async()=>{const next=await api('/inbox-monitors');if(next.connections?.some(a=>a.status==='connected'))editInboxMonitor(null,next,connections);await settingsRoutines();}})),
    choice('Slack','Messages, mentions or channels wake the bot you choose.','Slack',()=>{const slack=$('settings-content')?.querySelector('.slack-monitoring');if(slack?.startMonitor)return slack.startMonitor();notice('Slack monitoring is still loading. Try again in a moment.',true);}));
  d.append(list);list.querySelector('button')?.focus();
}
function inboxWatchInput(w,overrides={}){
  const value={};for(const k of ['id','bot_id','account_id','name','instructions','mode','topic','service_account','public_url','enabled'])if(w[k]!==undefined)value[k]=w[k];return {...value,...overrides};
}
function chooseInboxRoutine(data,connections,draft={}){return editInboxMonitor(null,data,connections,draft);}
function editProviderInbox(data,draft={}){
  const sources=data.provider_sources||[];if(!sources.length)return;
  const d=modal('Scheduled inbox reviews','inbox-monitor-dialog'),form=node('form','inbox-monitor-form');
  const connection=select(sources.map((s,i)=>[String(i),s.bot_name+' · '+s.name]),'0');connection.setAttribute('aria-label','Inbox bot and connection');
  const assigned=node('label','','Bot and connection');assigned.append(connection);
  const timing=select([['300','Every 5 minutes'],['900','Every 15 minutes'],['3600','Every hour'],['custom','Custom interval']],'900');timing.setAttribute('aria-label','Review frequency');
  const schedule=node('label','','Review frequency');schedule.append(timing);
  const custom=field('Minutes between reviews','15','input',{type:'number',min:1,max:525600,step:1});custom.label.hidden=true;custom.input.disabled=true;timing.onchange=()=>{custom.label.hidden=timing.value!=='custom';custom.input.disabled=timing.value!=='custom';};
  const instructions=field('When should the bot alert you?','Alert me about messages needing my response, deadlines or important changes. Stay quiet about routine mail and anything already reported. Do not send replies or change messages.','textarea',{required:true,rows:5,maxLength:16000});
  const help=node('p','muted small','Uses the selected bot’s connected inbox. Each scheduled check uses that bot’s AI provider, including an unchanged inbox. The first review starts with mail received after setup. Existing permission prompts still apply.');
  const error=node('p','run-error');error.setAttribute('role','alert');error.hidden=true;const save=node('button','primary','Create inbox routine');save.type='submit';
  form.append(assigned,schedule,custom.label,instructions.label,help,error,save);d.append(form);
  form.onsubmit=async event=>{event.preventDefault();if(!form.reportValidity())return;save.disabled=true;error.hidden=true;const source=sources[Number(connection.value)];
    try{await api('/provider-inbox-routines','POST',{bot_id:source.bot_id,account_key:source.account_key,connector_key:source.connector_key,name:draft.name||'Review inbox',prompt:instructions.input.value,interval_seconds:timing.value==='custom'?Number(custom.input.value)*60:Number(timing.value)});d.close();notice('Scheduled inbox reviews configured. The first check has not run yet.');try{await refresh();if(state.settings==='routines'&&$('settings-dialog').open)await settingsRoutines();}catch(e){notice('Inbox routine saved. The view could not refresh: '+e.message,true);}}
    catch(e){error.textContent=e.message;error.hidden=false;}finally{save.disabled=false;}
  };
}
function editInboxMonitor(w,data,connections,draft={},onSaved=()=>{}){
  const d=modal(w?'Edit Gmail monitor':'New Gmail monitor','inbox-monitor-dialog slack-monitor-dialog'),form=node('form','inbox-monitor-form slack-monitor-form');
  const accounts=data.connections?data.connections.filter(a=>a.status==='connected'):(connections.apps||[]).filter(a=>a.id==='gmail').flatMap(a=>a.accounts||[]).filter(a=>a.status==='ACTIVE');
  const bots=state.bots.filter(b=>!profile(b).archived);
  const name=field('Monitor name',w?.name||draft.name||'Monitor Gmail inbox','input',{required:true,maxLength:320});
  const initialBot=w?w.bot_id:draft.bot_id||state.bot?.id||(bots.length===1?bots[0].id:'');
  const assigned=node('label','','Assigned bot'),bot=select(bots.map(b=>[b.id,b.name]),initialBot);
  if(!bot.value)bot.prepend(new Option(w?'Unavailable bot':bots.length?'Choose a bot':'No available bots','',true,true));
  bot.required=true;bot.disabled=!!w||!bots.length;bot.setAttribute('aria-label','Assigned bot');assigned.append(bot);
  const source=node('label','','Gmail account'),account=node('select');account.required=true;account.setAttribute('aria-label','Gmail account');source.append(account);
  const instructions=field('When should the bot alert you?',w?.instructions||draft.instructions||'Read new inbox messages. Alert me promptly about messages requiring my response, deadlines, or important changes. Include who it is from, what matters, and a direct link. Stay quiet about routine mail and information already reported. Do not send replies or change messages.','textarea',{required:true,maxLength:16000,rows:5});
  const frequency=node('p','routine-frequency','Frequency: Constant · Monitor activity');
  const help=node('p','muted small','The bot only runs when new mail arrives.');
  const error=node('p','run-error');error.setAttribute('role','alert');error.hidden=true;
  const save=node('button','primary',w?'Save monitor':'Create monitor');save.type='submit';
  const access=node('div','monitor-connect'),fields=node('div','slack-monitor-fields');fields.append(name.label,assigned,source,access,frequency,instructions.label,help,error);form.append(fields,save);d.append(form);
  let saving=false;
  function updateSave(){save.disabled=saving||!bot.value||!account.value;}
  function updateAccounts(initial=false){
    const choices=bot.value?accounts.filter(a=>gmailAccountForBot(a,bot.value)&&(!w||a.id===w.account_id)):[];
    // A bot change may remove the selected mailbox. Never substitute another one.
    const previous=w?w.account_id:account.value;
    const selected=initial&&!w&&accounts.length===1?choices[0]:choices.find(a=>a.id===previous);
    account.replaceChildren(...choices.map(a=>new Option(gmailAccountLabel(a),a.id)));
    if(selected)account.value=selected.id;
    else{
      const prompt=w?w.mailbox||'Unavailable Gmail account':!bot.value?'Choose a bot first':choices.length?'Choose a Gmail account':'No available Gmail accounts';
      const placeholder=new Option(prompt,'',true,true);placeholder.disabled=true;account.prepend(placeholder);
    }
    account.disabled=!!w||!choices.length;
    access.replaceChildren();
    if(!bot.value)access.append(node('p','muted small',w?'The assigned bot is unavailable.':bots.length?'Choose a bot to see available Gmail accounts.':'Create a bot before setting up monitoring.'));
    else if(w&&!selected)access.append(node('p','muted small','This bot can no longer access the saved mailbox. Restore its connection and read permissions to edit this monitor.'));
    else if(!w){
      if((data.connections||[]).some(a=>a.source==='codex'&&!choices.includes(a)))access.append(node('p','muted small',gmailAccessHint));
      if(!choices.length)access.append(button('Manage Gmail connections',()=>{d.close();openSettings('connections',{showGmail:true,botId:bot.value});},'outline-button','link'));
    }
    access.hidden=!access.childElementCount;
    updateSave();
  }
  bot.onchange=()=>updateAccounts();account.onchange=updateSave;updateAccounts(true);
  form.onsubmit=async e=>{e.preventDefault();if(save.disabled||!form.reportValidity())return;saving=true;updateSave();error.hidden=true;
    // Keep the delivery configuration and paused state of an existing monitor.
    const input=inboxWatchInput(w??{id:'',mode:'fast',topic:'',service_account:'',public_url:'',enabled:true},
      {bot_id:bot.value,account_id:account.value,name:name.input.value,instructions:instructions.input.value});
    try{const saved=await api('/inbox-monitors','POST',input);d.close();await onSaved();await refresh(true);if(state.settings==='routines'&&$('settings-dialog').open)await settingsRoutines();if(saved.status==='error')notice('Routine saved, but needs attention. Check its status.');else notice(w?.enabled===false?'Monitor updated and remains paused.':'Gmail monitor started.');}
    catch(e){error.textContent=e.message;error.hidden=false;}finally{saving=false;updateSave();}
  };
}

async function settingsSkills(revision) {
  if(state.settings!=='skills'||!$('settings-dialog').open)return;
  revision??=++settingsRevision;
  const [skills, commands] = await Promise.all([api("/skills"), api("/commands")]);
  if(settingsRevision!==revision||state.settings!=='skills'||!$('settings-dialog').open)return;
  const root = $("settings-content");
  root.replaceChildren();
  const search = node("input", "command-library-search");
  search.type="search";search.placeholder="Search skills and commands";search.setAttribute("aria-label",search.placeholder);
  root.append(search);
  const yours=settingsGroup("Your skills",[button("Add skill", () => editSkill(), "subtle-button", "plus"),button("Import workflows", () => importSkills(), "subtle-button", "folder")]);
  const list = yours.body;list.classList.add("skills-list");
  root.append(yours.root);
  yours.root.append(node("p", "settings-group-note muted small", "Reusable workflows for your bots. Type / in a chat, or ask your bot with /new-skill to create one."));
  if (!skills.length)
    list.append(
      node(
        "p",
        "empty-list",
        "No skills yet. Add a workflow your bots can reuse.",
      ),
    );
  for (const skill of skills) {
    const row = node("div", "skill-row"),
      open = button("", () => editSkill(skill), "skill-open");
    const copy = node("div");
    copy.append(
      node("strong", "", skill.name),
      node("p", "muted small", skill.description || skill.body.replace(/\s+/g, " ").slice(0, 120)),
    );
    const command=commands.find(c=>c.skill_name===skill.name);
    if(command)copy.append(node("code","command-usage",command.usage));
    if(skill.import)copy.append(node("span","command-source","Workspace import · "+skill.import.files+" files"));
    row.dataset.search=[skill.name,skill.description,skill.command,skill.body].join(' ').toLowerCase();
    open.append(icon("book"), copy);
    row.append(open);
    row.append(iconButton("edit", "Edit " + skill.name, () => editSkill(skill)));
    row.append(
      iconButton("trash", "Delete " + skill.name, async () => {
        if (!confirm("Delete skill “" + skill.name + "”?")) return;
        await api("/skills/" + encodeURIComponent(skill.name), "DELETE");
        commandsUI?.invalidate();
        await settingsSkills();
      }),
    );
    list.append(row);
  }
  const builtIn=settingsGroup("Built-in and connected commands"),defaults=builtIn.body;defaults.classList.add("skills-list","command-defaults");
  builtIn.root.append(node("p","settings-group-note muted small","Gmail and Calendar commands appear when an account is connected. Sending and scheduling are available for accounts that allow actions with approval."));
  root.append(builtIn.root);
  for(const command of commands.filter(c=>!c.skill_name)){
    const row=node("div","skill-row"),copy=node("div","command-library-copy");
    row.dataset.search=[command.name,command.description,command.source].join(' ').toLowerCase();
    copy.append(node("code","command-usage",command.usage),node("p","muted small",command.description));
    row.append(copy);
    if(command.source==='built-in'){
      const mark=node("img","command-kindred-mark");
      mark.src="./favicon.svg";mark.alt="Built-in Kindred command";mark.title="Built-in Kindred command";
      row.append(mark);
    }else row.append(node("span","command-source",command.source));
    defaults.append(row);
  }
  const importWorkspace=button('Import workspace',()=>workspaceUI.start(),'outline-button','book');importWorkspace.setAttribute('aria-label','Import workspace');
  const workspaces=settingsGroup('Workspaces'),workspace=settingRow('Import a workspace',importWorkspace,'Create a bot from a workspace’s instructions, memories and workflows.');workspace.classList.add('workspace-import-entry');workspaces.body.append(workspace);root.append(workspaces.root);
  const noMatch=node("p","empty-list","No matching skills or commands.");noMatch.hidden=true;search.after(noMatch);
  search.oninput=()=>{let visible=0;for(const row of root.querySelectorAll('[data-search]')){row.hidden=!row.dataset.search.includes(search.value.trim().toLowerCase());if(!row.hidden)visible++;}noMatch.hidden=visible>0;};
}
function importSkills() {
  const d=modal('Import commands and skills','skill-import-dialog'),root=node('div','skill-import-content');
  root.append(node('p','muted','Bring in commands and prompt templates (.md) or skill folders (SKILL.md with supporting files) from Claude Code, Codex, Pi or a portable workspace. Imported copies are shared by every bot in this profile.'));
  const pickers=node('div','skill-import-pickers'),folder=node('input'),files=node('input');
  folder.type='file';folder.webkitdirectory=true;folder.multiple=true;folder.hidden=true;
  files.type='file';files.accept='.md';files.multiple=true;files.hidden=true;
  pickers.append(button('Choose workspace or skills folder',()=>folder.click(),'outline-button','folder'),button('Choose command files',()=>files.click(),'outline-button','file'),folder,files);
  root.append(pickers,node('p','muted small','Choose a workspace, .claude, .codex, .agents or .pi folder, or one complete skill folder. Commands and prompts are imported alongside skills. To adapt AGENTS.md / CLAUDE.md into a bot, use Import workspace in Skills. If the picker omits hidden folders, select the context folder directly. Any bot with local access can discover workflows and pull updates from their saved source.'));
  const status=node('p','muted small'),list=node('div','skill-import-list'),actions=node('div','dialog-actions');
  const apply=button('Import selected',()=>{},'primary');apply.disabled=true;
  actions.append(button('Close',()=>d.close(),'outline-button'),apply);root.append(status,list,actions);d.append(root);
  let reviews=[],generation=0,busy=false;
  const encode=async f=>{const bytes=new Uint8Array(await f.arrayBuffer());let binary='';for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(binary);};
  function refresh(){apply.disabled=busy||!reviews.some(r=>r.check.checked&&!r.done);}
  async function choose(selected,folders){
    const current=++generation;reviews=[];list.replaceChildren();apply.disabled=true;busy=true;status.textContent='Finding workflows…';
    try {
      const all=[...selected].map(file=>({file,path:(file.webkitRelativePath||file.name).replaceAll('\\','/')}));
      if(all.length>5000)throw Error('Choose a smaller folder (up to 5,000 files).');
      const portable=p=>!p.split('/').some(part=>part.startsWith('.')&&!['.claude','.codex','.agents','.pi'].includes(part)||['node_modules','__pycache__','target','venv'].includes(part));
      const loose=new Set();for(const f of all){if(portable(f.path)&&/(^|\/)\.pi\/(?:agent\/)?skills\/[^/]+\.md$/.test(f.path)&&f.file.size<=48000&&/^---\r?\n[\s\S]*?^description:[ \t]*\S[\s\S]*?^---/m.test(await f.file.text()))loose.add(f.path);}
      const entries=all.filter(f=>portable(f.path)&&(f.path.endsWith('/SKILL.md')||f.path==='SKILL.md'||loose.has(f.path)||f.path.endsWith('.md')&&(!folders||/(^|\/)(commands|prompts)\//.test(f.path))));
      if(!entries.length)throw Error('No command files or SKILL.md entries found in that folder.');
      if(entries.length>256)throw Error('Choose up to 256 workflows at once.');
      for(const entry of entries){
        if(current!==generation)return;
        const skill=entry.path.split('/').at(-1)==='SKILL.md',prefix=entry.path.includes('/')?entry.path.slice(0,entry.path.lastIndexOf('/')+1):'';
        const members=skill&&folders?all.filter(f=>f.path.startsWith(prefix)&&portable(f.path)):[entry];
        const name=skill?prefix.split('/').filter(Boolean).at(-1)||'imported-skill':entry.file.name.slice(0,-3);
        const packageValue={entry:entry.path.slice(prefix.length),name,source:entry.path,files:{}};
        const card=node('section','skill-import-card');list.append(card);
        try {
          if(members.length>128||members.reduce((sum,f)=>sum+f.file.size,0)>8*1024*1024||members.some(f=>f.file.size>2*1024*1024))throw Error('Package is too large: use up to 128 files, 2 MiB per file, 8 MiB total.');
          for(const f of members)packageValue.files[f.path.slice(prefix.length)]=await encode(f.file);
          const preview=await api('/skills/import','POST',{action:'preview',package:packageValue});
          if(current!==generation)return;
          const label=node('label','skill-import-select'),check=node('input');check.type='checkbox';check.checked=!preview.existing&&!preview.command_conflict;check.setAttribute('aria-label','Select '+preview.name);label.append(check,node('strong','',preview.name));
          const nameField=field('Skill name',preview.name,'input',{maxLength:100}),command=field('Slash command',preview.command,'input',{maxLength:48});
          const meta=node('p','muted small',`${preview.files.length} files · ${Math.round(preview.import.bytes/1024)} KB · ${preview.import.source}`);
          card.append(label,meta,nameField.label,command.label);
          if(preview.import.argument_hint)card.append(node('p','muted small','Arguments: '+preview.import.argument_hint));
          const warnings=[...(preview.import.warnings||[])];
          if(skill&&!folders)warnings.push('Only SKILL.md was selected. Choose its folder to include supporting files.');
          if(preview.import.disable_model_invocation)warnings.push('Runs only when you invoke its slash command.');
          if(preview.import.user_invocable===false)warnings.push('Available to bots; hidden from the slash-command menu by its source settings.');
          if(preview.command_conflict)warnings.push('Command already used by '+preview.command_conflict+'. Choose another command name.');
          for(const text of warnings)card.append(node('p','skill-import-warning',text));
          let replace=null;
          if(preview.existing){
            if(preview.existing_hash){const l=node('label','skill-import-select');replace=node('input');replace.type='checkbox';l.append(replace,node('span','','Replace the current imported version with this reviewed copy'));card.append(l);}
            else card.append(node('p','skill-import-warning','An existing skill has this name. Rename this import to keep both.'));
          }
          const details=node('details'),summary=node('summary','','Review instructions and files'),body=node('pre','skill-import-body',preview.body),filenames=node('pre','skill-import-files',preview.files.join('\n'));details.append(summary,body,filenames);card.append(details);
          const outcome=node('p','muted small');card.append(outcome);
          const review={package:packageValue,preview,check,name:nameField.input,command:command.input,replace,outcome,done:false};reviews.push(review);check.onchange=refresh;
        }catch(e){card.append(node('strong','',entry.path),node('p','skill-import-warning',e.message));}
      }
      status.textContent=reviews.length+' workflows ready to review. Importing saves their files and instructions; it does not run them.';
    }catch(e){status.textContent=e.message;}finally{if(current===generation){busy=false;refresh();}}
  }
  folder.onchange=()=>void choose(folder.files,true);files.onchange=()=>void choose(files.files,false);
  apply.onclick=async()=>{
    if(busy)return;busy=true;refresh();let imported=0;
    try {
      for(const r of reviews.filter(r=>r.check.checked&&!r.done)){
        r.outcome.textContent='Importing…';
        try {
          const result=await api('/skills/import','POST',{action:'import',package:r.package,expected_hash:r.preview.import.hash,name:r.name.value,command:r.command.value,...(r.replace?.checked?{replace_hash:r.preview.existing_hash}:{})});
          r.done=true;r.check.disabled=true;r.name.disabled=true;r.command.disabled=true;r.outcome.textContent=result.status==='unchanged'?'Already imported; no changes.':'Imported · /'+result.command;imported++;
        }catch(e){r.outcome.textContent=e.message;}
      }
      if(imported){commandsUI?.invalidate();if(state.settings==='skills')await settingsSkills();}
      status.textContent=imported+' selected workflows imported or already current. They are available to bots in this workspace.';
    }finally{busy=false;refresh();}
  };
}

function editSkill(skill = null) {
  const d = modal(skill ? "Edit skill" : "Add skill", "skill-dialog"),
    form = node("form");
  const name = field("Name", skill?.name || "", "input", {
      required: true,
      maxLength: 100,
      placeholder: "weekly-review",
      readOnly: !!skill,
    }),
    command = field("Slash command", skill?.command || "", "input", {maxLength:49,placeholder:"weekly-review"}),
    description = field("Description", skill?.description || "", "input", {maxLength:600,placeholder:"What this workflow does"}),
    parameters = field("Parameters", (skill?.parameters||[]).map(p=>(p.required?'':'[')+p.name+(p.rest?'...':'')+(p.required?'':']')).join(' '), "input", {placeholder:"domain userlist [notes...]"}),
    body = field("Instructions", skill?.body || "", "textarea", {
      required: true,
      rows: 12,
      maxLength: 48000,
      placeholder: "Describe when to use this skill and the steps to follow…",
    });
  if(skill?.import){const imported=node("details","skill-import-details");imported.append(node("summary","","Imported files and compatibility"),node("p","muted small",skill.import.source),node("pre","skill-import-files",(skill.import.file_names||[]).join("\n")));for(const warning of skill.import.warnings||[])imported.append(node("p","skill-import-warning",warning));form.append(imported);}
  const originalParameters=parameters.input.value;
  const argumentIndex=skill?.import?select([['1','$1 is the first input (legacy commands, Codex, Pi)'],['0','$0 is the first input (current Claude skills)']],String(skill.import.argument_index??0)):null;
  if(argumentIndex){const row=node('label');argumentIndex.setAttribute('aria-label','Positional arguments');row.append(node('span','','Positional arguments'),argumentIndex);form.append(row,node('p','muted small','$ARGUMENTS contains all input as typed. $ARGUMENTS[0] always means the first input. Quoted values stay together.'));}
  const counter=node('p','muted small skill-size');
  function validateSkill(){const size=new TextEncoder().encode(body.input.value).length;counter.textContent=size.toLocaleString()+' / 48,000 bytes';body.input.setCustomValidity(size>48000?'Shorten these instructions to 48,000 bytes or less.':'');}
  body.input.addEventListener('input',validateSkill);validateSkill();
  const actions = node("div", "row-actions"),
    save = node("button", "primary", skill ? "Save changes" : "Create skill");
  actions.append(
    save,
    button("Cancel", () => d.close()),
  );
  form.append(name.label,command.label,node("p","muted small",skill?"Leave blank to keep this as a skill without a slash command.":"Leave blank to generate a command name from the skill name."),description.label,parameters.label,node("p","muted small","Separate names with spaces. Use [name] for optional input and name... for the rest of the message (last parameter only). Refer to inputs in your instructions as {{domain}} or {{userlist}}. Quote values containing spaces when running the command."),body.label, counter, actions);
  d.append(form);
  form.onsubmit = (e) => {
    e.preventDefault();
    perform(async () => {
      await api("/skills", "POST", {
        name: name.input.value.trim(),
        body: body.input.value,
        ...(skill||command.input.value.trim()?{command:command.input.value.trim()}:{}),
        description:description.input.value.trim(),
        ...(argumentIndex&&Number(argumentIndex.value)!==skill.import.argument_index?{argument_index:Number(argumentIndex.value)}:{}),
        ...(skill?.import&&parameters.input.value===originalParameters?{}:{parameters:parameters.input.value.trim().split(/\s+/).filter(Boolean).map(value=>{
          const match=value.match(/^(\[)?([a-z][a-z0-9_-]*)(\.\.\.)?(\])?$/);
          if(!match||!!match[1]!==!!match[4])throw Error('Use parameter names such as domain, [notes], or message…');
          const old=skill?.parameters?.find(p=>p.name===match[2]);
          return {name:match[2],description:old?.description||'',required:!match[1],rest:!!match[3]};
        })}),
      });
      commandsUI?.invalidate();
      d.close();
      await settingsSkills();
      notice("Skill saved.");
    }, save);
  };
  (skill ? body.input : name.input).focus();
}
async function settingsDesktopPermissions(){
  // WebKitGTK packs additional native webviews into the window's box, shrinking
  // the main app. Use its own trusted window on Linux instead of a child view.
  if(window.__KINDRED_DESKTOP?.platform==='linux'){await nativeInvoke('open_local_access',{theme:document.documentElement.dataset.theme||'dark'});return;}
  const content=$('settings-content'),title=$('settings-title');
  content.replaceChildren();content.classList.add('embedded-permissions-content');content.scrollTop=0;
  const back=button('',()=>openSettings('computer'),'icon-button settings-back','back');back.setAttribute('aria-label','Back to Computer');
  title.replaceChildren(back,document.createTextNode('Desktop permissions'));
  const placeholder=node('div','embedded-permissions-placeholder');content.append(placeholder);
  settingsMotion?.cancel();settingsMotion=null;
  // A native child view uses these bounds; keep its anchor stationary during entry.
  if(motionAllowed())settingsMotion=trackMotion(content.animate([{opacity:0},{opacity:1}],{duration:180,easing:'cubic-bezier(.2,.8,.2,1)'}),180);
  const bounds=()=>{const r=content.getBoundingClientRect(),scale=window.devicePixelRatio||1;return {x:r.x*scale,y:r.y*scale,width:r.width*scale,height:(r.height-12)*scale};};
  let closed=false,opening=true,frame=0;
  const resize=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(()=>{if(!closed&&!opening)void nativeInvoke('position_local_access',{bounds:bounds()}).catch(e=>notice(String(e),true));});};
  const observer=new ResizeObserver(resize);observer.observe(content);window.addEventListener('resize',resize);
  const cleanup=async()=>{if(closed)return;closed=true;cancelAnimationFrame(frame);observer.disconnect();window.removeEventListener('resize',resize);content.classList.remove('embedded-permissions-content');$('settings-dialog').removeEventListener('close',cleanup);await nativeInvoke('position_local_access',{bounds:null}).catch(()=>{});};
  closePermissionPage=cleanup;$('settings-dialog').addEventListener('close',cleanup);
  try{await nativeInvoke('open_local_access',{theme:document.documentElement.dataset.theme||'dark',bounds:bounds()});opening=false;if(closed)await nativeInvoke('position_local_access',{bounds:null});else resize();}
  catch(e){await cleanup();content.replaceChildren(node('p','run-error','Desktop permissions could not open. '+String(e)),button('Back to Computer',()=>openSettings('computer'),'outline-button'));}
}
function addComputerDialog(){
  const dialog=modal('Add computer','text-dialog computer-device-dialog');
  const address=field('Server address',state.status.public_url||location.origin,'input',{readOnly:true});
  address.input.onclick=()=>address.input.select();
  const actions=node('div','computer-device-actions'),status=node('p','muted small');
  status.setAttribute('role','status');
  const create=button('Create one-use device link',async()=>{
    status.textContent='';
    try{
      const result=await api('/devices/link','POST',{});
      if(!dialog.open)return;
      const link=field('Private device link',result.url,'input',{readOnly:true});
      link.input.onclick=()=>link.input.select();
      const copy=button('Copy device link',async()=>{
        try{await copyText(result.url);status.textContent='Copied. Open the link on your other computer.';}
        catch{link.input.select();status.textContent='Select and copy the link manually.';}
      },'primary','copy');
      actions.before(link.label);
      actions.replaceChildren(button('Done',()=>dialog.close()),copy);
      copy.focus();
    }catch(error){status.textContent=error.message;}
  },'primary');
  actions.append(create);
  dialog.append(node('p','muted small','Open Kindred on your other computer and connect to the same Tailscale network as this server.'),
    address.label,node('p','small','The link grants full access to this workspace. Use it only on your own device. It works once and expires in 10 minutes.'),actions,status);
}
function renameComputerDialog(device,onSaved){
  const dialog=modal('Rename computer','text-dialog computer-device-dialog'),form=node('form','computer-rename');
  const name=field('Computer name',device.name,'input',{required:true,maxLength:100}),actions=node('div','computer-device-actions');
  const save=node('button','primary','Save'),error=node('p','run-error small');
  save.type='submit';error.setAttribute('role','alert');
  name.input.oninput=()=>{save.disabled=!name.input.value.trim();error.textContent='';};
  actions.append(button('Cancel',()=>dialog.close()),save);form.append(name.label,error,actions);dialog.append(form);
  form.onsubmit=async e=>{
    e.preventDefault();
    if(save.disabled||!form.reportValidity())return;
    save.disabled=name.input.disabled=true;
    try{
      const value=name.input.value.trim();
      await api('/local/devices/'+encodeURIComponent(device.id),'PUT',{name:value});
      dialog.close();onSaved(value);
    }catch(e){error.textContent=e.message;save.disabled=name.input.disabled=false;name.input.focus();}
  };
  name.input.select();
}
const desktopAccessModes={
  off:['Off','Files and commands are blocked.'],
  workspace:['Workspace only','Bots can use files in the Kindred workspace. Commands are blocked.'],
  ask:['Ask first','You approve each command and any access outside the workspace.'],
  full:['Full desktop','Bots can use files and run commands on this desktop. Bot and connector policies still apply.'],
};
function savedComputerRow(device,onRenamed){
  const card=node('details','saved-computer'),summary=node('summary','saved-computer-heading computer-columns');
  card.name='saved-computers';
  const name=node('strong'),here=node('span','computer-current muted'),identity=node('span','computer-name'),copy=node('span');
  const status=node('span','computer-online'),access=node('span','computer-access'),count=node('span','computer-bot-count');
  const stack=node('span','computer-bot-stack'),number=node('span');
  copy.append(name,here);identity.append(copy);count.append(stack,number);
  const meta=node('span','computer-metadata');meta.append(status,access);
  summary.append(identity,meta,count,icon('chevron',14));
  const details=node('div','saved-computer-details'),explanation=node('p','muted'),bottom=node('div','saved-computer-bottom');
  const bots=node('div','assigned-computer-bots'),actions=node('div','computer-device-actions');
  const rename=button('Rename',()=>renameComputerDialog(device,onRenamed),'subtle-button','edit');
  const permissions=button('Permissions',settingsDesktopPermissions,'computer-permission-button');
  permissions.setAttribute('aria-label','Desktop permissions');permissions.append(icon('chevron',14));
  actions.append(rename);bottom.append(bots,actions);details.append(explanation,bottom);card.append(summary,details);
  let previous;
  function update(next,current,enabled,assigned){
    device=next;
    const local=current?.device_id===device.id;
    const signature=JSON.stringify([device,local,local&&current.mode,local&&current.error,enabled,assigned.map(b=>[b.id,b.name,b.profile.avatar,b.profile.shape,b.profile.color,b.profile.eyes])]);
    if(signature===previous)return;
    previous=signature;
    if(name.textContent!==device.name){
      name.textContent=device.name;name.title=device.name;
      const kind=/\b(macbook|laptop|notebook)\b/i.test(device.name)?'laptop':/\bmac mini\b/i.test(device.name)?'mini':'computer';
      identity.querySelector('svg')?.remove();identity.prepend(icon(kind,21));
    }
    const mode=local?current.mode||device.mode:device.mode;
    const [label,notice]=desktopAccessModes[mode]||['Unknown','Open this desktop to check its permissions.'];
    here.textContent=local&&!device.pending?(window.__KINDRED_DESKTOP?.platform==='macos'?'This Mac':'This computer'):'';
    status.textContent=local&&current.error?'Disconnected':device.online?'Online':local?'Connecting':'Offline';
    status.classList.toggle('online',status.textContent==='Online');
    access.textContent=enabled?label:'Paused';
    explanation.textContent=enabled?notice:'Local access is paused. Saved permission · '+label;
    rename.hidden=!!device.pending;
    if(local&&!permissions.parentElement)actions.append(permissions);
    if(!local)permissions.remove();
    stack.replaceChildren();bots.replaceChildren();
    number.textContent=String(assigned.length);
    count.setAttribute('aria-label',assigned.length+(assigned.length===1?' bot assigned':' bots assigned'));
    count.title=assigned.map(b=>b.name).join(', ');
    if(!assigned.length)bots.append(node('span','muted','No bots assigned'));
    for(const [index,bot] of assigned.entries()){
      const badge=node('span','assigned-bot-badge'),still={...portrait(bot),animated:false};
      if(index<3)stack.append(character(still,23));
      badge.append(character(still,23),node('span','',bot.name));bots.append(badge);
    }
  }
  return {card,update};
}
async function settingsComputer(){
  const root=$('settings-content'),signal=settingsRequest.signal;
  const access=node('div','settings-pane computer-local-access'),toggle=settingSwitch('Allow local access',state.general.local_access===true);
  const help=node('span','muted settings-device-status');help.id='local-access-help';
  toggle.input.setAttribute('aria-label','Allow local access');toggle.input.setAttribute('aria-describedby',help.id);
  toggle.label.firstElementChild.append(help);access.append(toggle.label);
  const group=settingsGroup('Saved computers',[button('Add computer',addComputerDialog,'subtle-button','plus')]);
  const total=node('span','computer-total'),list=node('div','saved-computers'),labels=node('div','computer-columns computer-labels');
  group.root.classList.add('computer-devices');group.root.querySelector('h3').append(total);
  for(const label of ['Name','Status','Access','Bots'])labels.append(node('span','',label));
  labels.setAttribute('aria-hidden','true');
  const info=node('p','muted small computer-device-info'),note=node('p','muted remote-permission-note');
  info.setAttribute('role','status');info.textContent='Loading computers…';
  note.append(icon('lock',13),node('span','','Change permissions on the computer they apply to.'));
  note.hidden=labels.hidden=true;
  group.body.append(info,labels,list);group.root.append(note);
  root.replaceChildren(access,group.root);
  let devices=[],current=null,revision=0,timer,opened=false;
  const rows=new Map();
  function setInfo(message){
    if(info.textContent!==message)info.textContent=message;
  }
  function refreshAccess(){
    const text=toggle.input.checked?'Bots also need Local access enabled and a computer assigned in their settings.':'Access is paused on all computers. Your assignments are saved.';
    if(help.textContent!==text)help.textContent=text;
  }
  function paint(){
    refreshAccess();
    const bots=state.bots.filter(b=>!profile(b).archived&&profile(b).local_access);
    const ids=new Set(devices.map(d=>d.id));
    for(const [id,row] of rows)if(!ids.has(id)){row.card.remove();rows.delete(id);}
    if(total.textContent!==String(devices.length))total.textContent=String(devices.length);
    labels.hidden=!devices.length;
    note.hidden=!devices.some(d=>d.id!==current?.device_id);
    for(const [index,device] of devices.entries()){
      let row=rows.get(device.id);
      if(!row){
        row=savedComputerRow(device,value=>{
          const saved=devices.find(d=>d.id===device.id);
          if(saved&&list.isConnected){saved.name=value;paint();void refreshDevices();}
        });
        rows.set(device.id,row);
      }
      row.update(device,current,toggle.input.checked,bots.filter(b=>[device.id,'*'].includes(b.profile.local_device_id)));
      const before=list.children[index];
      if(before!==row.card)list.insertBefore(row.card,before||null);
      if(!opened&&device.id===current?.device_id){
        if(!list.querySelector('[open]'))row.card.open=true;
        opened=true;
      }
    }
  }
  async function refreshDevices(){
    clearTimeout(timer);
    const mine=++revision;
    try{
      const [result,local]=await Promise.all([
        api('/local/devices','GET',undefined,{signal}),
        window.__KINDRED_LOCAL_ACCESS?nativeInvoke('local_access_status').catch(e=>({error:e.message})):null,
      ]);
      if(signal.aborted||mine!==revision||!list.isConnected)return;
      current=local;devices=[...(result.devices||[])];
      if(local?.device_id&&!devices.some(d=>d.id===local.device_id))devices.unshift({id:local.device_id,name:'This computer',online:false,pending:true});
      devices.sort((a,b)=>Number(b.id===local?.device_id)-Number(a.id===local?.device_id));
      info.classList.toggle('run-error',!!local?.error);
      setInfo(local?.error?'This computer’s local connection is unavailable: '+local.error:
        local&&!local.device_id?'Starting this computer’s local connection…':
        devices.length?'':'Open the Kindred desktop app in this workspace to save a computer.');
      paint();
    }catch(error){
      if(!signal.aborted&&mine===revision&&list.isConnected){
        info.classList.add('run-error');setInfo('Could not refresh computers. '+error.message);
      }
    }finally{
      if(!signal.aborted&&mine===revision&&list.isConnected)timer=setTimeout(refreshDevices,3000);
    }
  }
  signal.addEventListener('abort',()=>clearTimeout(timer),{once:true});
  toggle.input.onchange=async()=>{
    const enabled=toggle.input.checked;
    toggle.input.disabled=true;
    try{
      const settings=await api('/settings');
      state.general=await api('/settings','PUT',{...settings,local_access:enabled});
      toggle.input.checked=state.general.local_access===true;
    }catch(e){toggle.input.checked=!enabled;notice(e.message,true);}
    finally{toggle.input.disabled=false;paint();}
  };
  refreshAccess();
  await refreshDevices();
}
// Launching QEMU does not prove the guest booted. Check the guest RPC without
// rebooting, reinstalling, or changing its disk; stale checks cannot overwrite
// a later shutdown/reboot or a different settings pane.
async function checkComputerStartup({probe,active,report,now=()=>Date.now(),sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms)),timeout=300000,onResponding=()=>{}}) {
  const deadline=now()+timeout;
  let lastError='';
  while(active()&&now()<deadline){
    try{
      const resources=await probe();
      if(!active())return;
      if(!Number.isFinite(resources?.uptime_seconds))throw new Error('The computer returned an incomplete health response.');
      report('Guest resources are responding. Screen connection is checked separately.',false);
      await onResponding();
      return;
    }catch(error){
      if(!active())return;
      lastError=error.message||'Connection unavailable.';
    }
    if(now()<deadline)await sleep(5000);
  }
  if(active())report('The computer has not connected yet. Its disk is preserved. Connection error: '+lastError,true);
}
async function settingsBotComputer() {
  const root = $("settings-content");
  root.replaceChildren();
  const resources = section("Live computer");
  resources.classList.add("computer-settings-section");
  const screenChoice=select(state.bots.filter(b=>!profile(b).archived).map(b=>[b.id,b.name+'’s screen']),screenBotId());
  screenChoice.id='computer-settings-screen';screenChoice.setAttribute('aria-label','Preview bot screen');screenChoice.disabled=!!state.teaching;
  screenChoice.onchange=()=>perform(()=>selectComputerScreen(screenChoice.value,{workspace:true}));
  resources.firstElementChild.classList.add('computer-preview-heading');resources.firstElementChild.append(screenChoice);
  const preview = button(
    "",
    () => {
      $("settings-dialog").close();
      return openComputer(false,true);
    },
    "computer-preview",
  );
  const img = node("img");
  img.id = "computer-settings-preview-image";
  img.dataset.computerPreview = screenBotId();
  img.alt = (state.bots.find(b=>b.id===screenBotId())?.name||'Bot')+'’s screen';
  const openLabel=node("span", "preview-open");openLabel.append(icon("expand"),node("span","","Open"));
  preview.append(img, openLabel);
  preparePreview(img);
  const overview = node("div", "computer-overview");
  overview.append(preview);
  const stats = node("div", "resource-stats");
  stats.dataset.resources = "";
  overview.append(stats);
  resources.append(overview);
  root.append(resources);
  refreshPreview();
  refreshResources();
  const machine = section("Shared bot computer");
  machine.classList.add("computer-settings-section");
  machine.append(
    node("div", "setting-box", state.status.vm || "Virtual machine"),
  );
  const machineActions = node("div", "row-actions");
  const machineStatus=node('p','muted small');machineStatus.id='computer-action-status';machineStatus.setAttribute('role','status');machineStatus.setAttribute('aria-live','polite');machineStatus.hidden=true;
  let machineControlBusy=false, computerStartCheck=0;
  async function controlComputer(action){
    if(machineControlBusy)return;
    machineControlBusy=true;machineActions.dataset.busy='true';
    const check=++computerStartCheck;
    const context={token:state.token,chat:currentConversationId(),bot:screenBotId(),generation:state.desktopGeneration,panelOpen:!$('computer-panel').hidden};
    const current=()=>check===computerStartCheck&&machineStatus.isConnected&&$('settings-dialog').open
      &&state.token===context.token&&currentConversationId()===context.chat&&screenBotId()===context.bot&&state.desktopGeneration===context.generation;
    for(const control of machineActions.children)control.disabled=true;
    machineStatus.hidden=false;machineStatus.className='muted small';
    machineStatus.textContent={start:'Starting the computer…',reboot:'Restarting the computer…',shutdown:'Shutting down the computer…'}[action];
    try{
      const result=await api('/vm/'+action,'POST',{});
      if(!current())return;
      if(typeof result?.state!=='string'||!result.state.trim()||result.state.trim()==='unknown')throw new Error('The computer returned an incomplete action response. Reconnect manually to check its state.');
      if(action!=='shutdown'&&['shut off','stopped','paused'].includes(result.state.trim().toLowerCase()))throw new Error('The computer did not report a running state. Its screen has not been reconnected.');
      machineStatus.textContent=action==='shutdown'?'Shutdown requested. Screen disconnected.':'Computer action accepted. Waiting for guest resources…';
      if(action!=='shutdown')void checkComputerStartup({
        probe:()=>api('/computer/resources'),active:current,
        report:(message,failed)=>{machineStatus.className=failed?'run-error small':'muted small';machineStatus.textContent=message;},
        onResponding:async()=>{
          if(!current())return;
          if(!context.panelOpen||$('computer-panel').hidden){machineStatus.textContent='Guest resources are responding. Open computer to check the screen.';return;}
          if(state.desktopControlRequested||state.status.takeover){machineStatus.textContent='Guest resources are responding. Reconnect the screen manually while control is active.';return;}
          const connectionCurrent=()=>current()&&!$('computer-panel').hidden&&!state.desktopControlRequested&&!state.status.takeover;
          const connecting=connectDesktop({isCurrent:connectionCurrent,allowRetry:false});context.generation=state.desktopGeneration;
          await connecting;
          if(!connectionCurrent())return;
          const rfb=state.rfb;if(!rfb){machineStatus.textContent='Guest resources are responding. Screen connection is not ready.';return;}
          const connected=()=>{if(connectionCurrent()&&state.rfb===rfb&&state.desktopConnected)machineStatus.textContent='Screen connected. Guest resources are responding.';};
          const disconnected=()=>{if(connectionCurrent()&&state.rfb===rfb){machineStatus.className='run-error small';machineStatus.textContent='Guest resources are responding, but the screen connection closed. Reconnect the screen to try again.';}};
          machineStatus.textContent='Guest resources are responding. Connecting the selected screen…';
          if(state.desktopConnected)connected();else rfb.addEventListener('connect',connected,{once:true});
          rfb.addEventListener('disconnect',disconnected,{once:true});
        },
      });
    }catch(error){if(current()){machineStatus.className='run-error small';machineStatus.textContent=error.message;}}
    finally{machineControlBusy=false;delete machineActions.dataset.busy;renderComputerPower();void refreshResources();}
  }
  machineActions.append(
    button(
      "Open computer",
      () => {
        $("settings-dialog").close();
        return openComputer();
      },
      "outline-button",
      "computer",
    ),
    button("Start computer", () => controlComputer('start')),
    button("Reboot computer", async () => {
      if (!confirm("Reboot the shared bot computer? All bot screens will restart.")) return;
      disconnectDesktop();
      await controlComputer('reboot');
    }),
    button("Shut down", async () => {
      if (!confirm("Shut down the bot computer?")) return;
      disconnectDesktop();
      await controlComputer('shutdown');
    }),
  );
  for(const action of machineActions.children)action.classList.add('outline-button');
  for(const [i,control] of [...machineActions.children].entries())control.dataset.computerAction=['open','start','reboot','shutdown'][i];
  const powerStatus=node('p','muted small','Checking computer power…');powerStatus.id='computer-power-status';powerStatus.setAttribute('role','status');
  machine.append(powerStatus,machineActions,machineStatus);renderComputerPower();
  root.append(machine);
  const maintenance=section('Computer updates'),updateStatus=node('p','muted small');maintenance.classList.add('computer-settings-section');updateStatus.id='computer-maintenance-status';
  const updateSwitch=settingSwitch('Update automatically',true),updateLabel=updateSwitch.label,updateToggle=updateSwitch.input;updateToggle.id='computer-maintenance-enabled';updateToggle.setAttribute('aria-label','Update the bot computer automatically');
  const updateNow=button('Update now',()=>{},'outline-button','refresh');updateNow.disabled=true;
  updateNow.onclick=async()=>{
    updateNow.disabled=true;updateNow.dataset.submitting='true';
    try{showMaintenance(await api('/computer/maintenance','POST',{}));}
    catch(e){delete updateNow.dataset.submitting;renderComputerMaintenance();updateStatus.textContent=e.message;return;}
    delete updateNow.dataset.submitting;renderComputerMaintenance();
  };updateNow.id='computer-maintenance-now';updateNow.title='Update Linux and all provider runtimes, then restart the computer';
  const updateActions=node('div','row-actions computer-update-actions');updateActions.append(updateLabel,updateNow);
  const updateProgress=node('progress');updateProgress.id='computer-maintenance-progress';updateProgress.setAttribute('aria-label','Updating bot computer');updateProgress.hidden=true;updateProgress.style.width='100%';
  const updateItems=node('ul','computer-update-items');updateItems.id='computer-maintenance-items';updateItems.hidden=true;
  maintenance.append(updateActions,updateProgress,node('p','muted small','Automatic updates run during downtime, at most once every three days.'),updateStatus,updateItems);root.append(maintenance);
  function showMaintenance(value){state.status.maintenance=value;updateToggle.checked=value.enabled;renderComputerMaintenance();}
  updateToggle.disabled=true;
  api('/computer/maintenance').then(value=>{if(maintenance.isConnected){showMaintenance(value);updateToggle.disabled=false;}}).catch(e=>{updateStatus.textContent=e.message;});
  updateToggle.onchange=()=>{updateToggle.disabled=true;api('/computer/maintenance','PUT',{enabled:updateToggle.checked}).then(showMaintenance).catch(e=>{updateToggle.checked=!updateToggle.checked;updateStatus.textContent=e.message;}).finally(()=>{updateToggle.disabled=false;});};
  const server = section("Server");
  server.classList.add("computer-settings-section");
  const address=node('p','muted small','This app is connected to ');
  address.append(node('code','server-address-badge',location.origin));
  server.append(address);
  if (state.status.public_url && state.status.public_url !== location.origin)
    server.append(
      node(
        "p",
        "muted small",
        "Private network address: " + state.status.public_url,
      ),
      button("Copy server address", async () => {
        await navigator.clipboard.writeText(state.status.public_url);
        notice("Address copied.");
      }),
    );
  server.append(
    node(
      "p",
      "muted small",
      "Chat history and browser data stay on your server and VM. AI providers receive the prompts, screenshots and tool results needed for a task.",
    ),
  );
  root.append(server);
  // Same caption-and-card pattern as the other settings pages.
  for(const group of [resources,machine,maintenance,server]){const body=node('div','settings-pane settings-group-body');body.append(...[...group.children].slice(1));group.append(body);group.classList.add('organized-settings','settings-group');}
}
function screenBotId() {
  return state.screenBotId || state.bot?.id || "";
}
function chatScreenBots() {
  const members=state.chat?.shared?state.chat.participants.filter(p=>p.kind==='bot').map(p=>p.bot_id):state.chat?.members || [state.bot?.id];
  return members.map(id=>state.bots.find(b=>b.id===id)).filter(b=>b&&!profile(b).archived);
}
async function selectComputerScreen(id,{workspace=false}={}){
  if(state.teaching){notice('Finish teaching before switching screens.');return;}
  const candidates=workspace?state.bots.filter(b=>!profile(b).archived):chatScreenBots();
  if(!candidates.some(b=>b.id===id))return;
  if(workspace&&!$('computer-panel').hidden&&!chatScreenBots().some(b=>b.id===id))await chooseBot(candidates.find(b=>b.id===id));
  state.screenBotId=id;state.desktopRetry=0;
  const choice=$('computer-settings-screen'),img=$('computer-settings-preview-image');
  if(choice)choice.value=id;
  if(img){img.dataset.computerPreview=id;img.alt=(state.bots.find(b=>b.id===id)?.name||'Bot')+'’s screen';img.removeAttribute('src');img.style.opacity='0';const fallback=img.parentElement.querySelector('.preview-fallback');if(fallback){fallback.hidden=false;fallback.lastElementChild.textContent='Loading preview…';}}
  renderScreenPicker();renderComputerRoutines();
  computerPopout?.sync();
  await Promise.all([refreshPreview(),!$('computer-panel').hidden?connectDesktop():Promise.resolve()]);
}
// A floating screen is always passive. It owns neither the main RFB connection
// nor a control lease, and merely selecting a sleeping bot must not wake it.
async function connectComputerPopout({host,botId,signal,onReady,onFailure}){
  const phase=await api('/computer/screen-state?bot_id='+encodeURIComponent(botId),'GET',undefined,{signal});
  if(signal.aborted)return;
  if(phase.state!=='ready'){
    const labels={asleep:'Screen asleep · Click to open',waking:'Screen waking…',sleeping:'Screen sleeping…',off:'Computer is off · Click to open',paused:'Computer paused · Click to open',failed:'Screen unavailable · Click to open'};
    throw Object.assign(new Error('Screen unavailable'),{screenLabel:labels[phase.state]||'Screen unavailable · Click to open'});
  }
  // A distinct endpoint fails closed on older servers: do not fall back to
  // the ordinary viewer's startup-capable session admission.
  const result=await api('/computer/observe-session','POST',{control:false,bot_id:botId},{signal,timeoutMs:180000}).catch(error=>{if(error?.status===404)error.screenLabel='Update server to pop out computer';throw error;});
  if(signal.aborted)return;
  const url=new URL('/vnc',location.href);url.protocol=location.protocol==='https:'?'wss:':'ws:';url.searchParams.set('ticket',result.ticket);
  const container=node('div','computer-popout-rfb');host.append(container);
  const rfb=new RFB(container,url.href);let stopped=false;
  rfb.viewOnly=true;rfb.focusOnClick=false;rfb.scaleViewport=true;rfb.resizeSession=false;rfb.clipViewport=false;rfb.qualityLevel=9;rfb.compressionLevel=2;rfb.background='transparent';
  const stop=()=>{if(stopped)return;stopped=true;clearTimeout(timeout);signal.removeEventListener('abort',stop);rfb.disconnect();container.remove();};
  const fail=()=>{if(stopped||signal.aborted)return;stop();onFailure(new Error('Screen disconnected'));};
  const timeout=setTimeout(fail,35000);
  signal.addEventListener('abort',stop,{once:true});
  rfb.addEventListener('connect',()=>{if(!stopped&&!signal.aborted){clearTimeout(timeout);onReady();}});
  rfb.addEventListener('disconnect',fail);rfb.addEventListener('securityfailure',fail);
  return stop;
}
function renderScreenPicker() {
  let picker = $("screen-picker");
  if (!picker) {
    const wrap=node('div','screen-picker-wrap');
    picker = button('',()=>{
      const menu=$('screen-picker-menu');
      if(!menu.hidden){closeScreenPicker(true);return;}
      menu.hidden=false;picker.setAttribute('aria-expanded','true');
      (menu.querySelector('[aria-checked="true"]')||menu.firstElementChild)?.focus();
    },'screen-picker-trigger');
    picker.id = "screen-picker";
    picker.setAttribute('aria-haspopup','menu');picker.setAttribute('aria-expanded','false');picker.setAttribute('aria-controls','screen-picker-menu');
    const menu=node('div','screen-picker-menu');menu.id='screen-picker-menu';menu.hidden=true;menu.setAttribute('role','menu');menu.setAttribute('aria-label','Chat screens');
    wrap.append(picker,menu);$("computer-panel").querySelector(".panel-header > strong").replaceWith(wrap);
    picker.addEventListener('keydown',e=>{if(['ArrowDown','ArrowUp'].includes(e.key)){e.preventDefault();if(menu.hidden)picker.click();const options=[...menu.children];(e.key==='ArrowUp'?options.at(-1):options[0])?.focus();}});
    menu.addEventListener('keydown',e=>{
      const options=[...menu.children],index=options.indexOf(document.activeElement);
      if(e.key==='Escape'){e.preventDefault();closeScreenPicker(true);}
      else if(e.key==='Tab')closeScreenPicker(true);
      else if(['ArrowDown','ArrowUp','Home','End'].includes(e.key)){e.preventDefault();const next=e.key==='Home'?0:e.key==='End'?options.length-1:(index+(e.key==='ArrowDown'?1:-1)+options.length)%options.length;options[next]?.focus();}
    });
  }
  const bots=chatScreenBots(),current=screenBotId(),selected=bots.find(b=>b.id===current);
  const menu=$('screen-picker-menu'),key=JSON.stringify([bots.map(b=>[b.id,b.name]),current,!!state.teaching]);
  if(picker.dataset.key!==key){
    const hadFocus=menu.contains(document.activeElement);closeScreenPicker(hadFocus);
    picker.dataset.key=key;picker.value=current;
    picker.replaceChildren(node('span','',selected?selected.name+'’s screen':'No screens'),icon('chevron'));
    picker.setAttribute('aria-label','Bot screen: '+(selected?.name||'none'));
    menu.replaceChildren();
    for(const b of bots){
      const item=button('',()=>{closeScreenPicker(true);return selectComputerScreen(b.id);},'screen-picker-option');
      item.setAttribute('role','menuitemradio');item.setAttribute('aria-checked',String(b.id===current));item.tabIndex=-1;item.dataset.botId=b.id;
      item.append(node('span','',b.name+'’s screen'),icon('check'));menu.append(item);
    }
  }
  picker.disabled = !!state.teaching || !bots.length;
  const settingsChoice=$('computer-settings-screen');if(settingsChoice){settingsChoice.value=current;settingsChoice.disabled=!!state.teaching;}
}
function closeScreenPicker(focus=false){
  const menu=$('screen-picker-menu'),picker=$('screen-picker');if(menu)menu.hidden=true;
  picker?.setAttribute('aria-expanded','false');if(focus)picker?.focus();
}
document.addEventListener('pointerdown',e=>{if(!e.target.closest('.screen-picker-wrap'))closeScreenPicker();});
function disconnectDesktop() {
  state.desktopNavigationHidden=false;state.desktopNavigationBot=null;
  if(state.teaching){state.teaching.paused=true;renderTeaching();}
  state.stopDesktopGlass?.();state.stopDesktopGlass=null;
  state.stopDesktopFit?.();state.stopDesktopFit=null;
  state.stopComputerPointer?.();state.stopComputerPointer=null;
  clearTimeout(state.desktopRetryTimer);
  clearTimeout(state.desktopTimeout);
  state.desktopGeneration++;
  state.desktopConnected = false;
  state.desktopConnecting = null;
  state.rfb?.disconnect();
  state.rfb = null;
  $("desktop").replaceChildren();
  $("desktop-loading")?.remove();
}
// Fit the viewer to protocol dimensions, never to its high-DPI presentation
// buffer. Extra vertical space belongs below the screen controls and routines.
function fitDesktopToScreen(host){
  // The installed iOS adapter already owns its aspect fit, keyboard and hinge
  // bounds. Its controls are rearranged into a separate native layout.
  if(window.__KINDRED_MOBILE_PLATFORM==='ios')return ()=>{};
  const panel=$('computer-panel'),area=$('desktop'),canvas=host.querySelector('canvas');
  if(!canvas)return ()=>{};
  let stopped=false;
  const number=value=>Number.parseFloat(value)||0;
  const fit=()=>{
    if(stopped||!host.isConnected||panel.hidden||panel.inert)return;
    const width=Number(canvas.dataset.framebufferWidth)||canvas.width,height=Number(canvas.dataset.framebufferHeight)||canvas.height;
    if(!(width>0&&height>0))return;
    const ratio=width/height,p=getComputedStyle(panel),a=getComputedStyle(area);
    const availableWidth=panel.clientWidth-number(p.paddingLeft)-number(p.paddingRight)-number(a.marginLeft)-number(a.marginRight);
    if(availableWidth<1)return;
    let fittedHeight=availableWidth/ratio;
    if(panel.classList.contains('expanded')||panel.matches(':fullscreen')){
      let routineSpace=0;
      let occupied=number(p.paddingTop)+number(p.paddingBottom)+number(a.marginTop)+number(a.marginBottom);
      for(const child of panel.children){
        if(child===area)continue;
        const style=getComputedStyle(child);if(style.display==='none')continue;
        const size=child.id==='computer-routines'?(routineSpace=Math.min(155,child.scrollHeight)):child.getBoundingClientRect().height;
        occupied+=size+number(style.marginTop)+number(style.marginBottom);
      }
      // At large accessibility sizes the pane can scroll rather than crushing
      // its desktop or hiding the controls. Normal layouts fit without scrolling.
      fittedHeight=Math.min(fittedHeight,Math.max(Math.min(120,fittedHeight),panel.clientHeight-occupied));
      const room=Math.max(routineSpace,panel.clientHeight-occupied+routineSpace-fittedHeight);
      const next=Math.round(room*100)/100+'px';
      if(panel.style.getPropertyValue('--screen-routines-height')!==next)panel.style.setProperty('--screen-routines-height',next);
    }
    for(const [key,value] of [['width',fittedHeight*ratio],['height',fittedHeight]]){
      const next=Math.round(value*100)/100+'px';
      if(area.style.getPropertyValue('--screen-fit-'+key)!==next)area.style.setProperty('--screen-fit-'+key,next);
    }
  };
  panel.classList.add('screen-sized');
  const resize=new ResizeObserver(fit);
  const observe=()=>{resize.observe(panel);for(const child of panel.children)if(child!==area)resize.observe(child);fit();};
  const layout=new MutationObserver(observe);layout.observe(panel,{childList:true,attributes:true,attributeFilter:['class','hidden','inert']});
  const pixels=new MutationObserver(fit);pixels.observe(canvas,{attributes:true,attributeFilter:['data-framebuffer-width','data-framebuffer-height','width','height']});
  state.fitDesktop=fit;observe();
  return ()=>{
    stopped=true;resize.disconnect();layout.disconnect();pixels.disconnect();
    if(state.fitDesktop===fit)state.fitDesktop=null;
    panel.classList.remove('screen-sized');panel.style.removeProperty('--screen-routines-height');for(const key of ['width','height'])area.style.removeProperty('--screen-fit-'+key);
  };
}
// Sample only a tiny decorative copy; the actual VNC canvas stays untouched.
function desktopGlass(host) {
  const glass=node('canvas','desktop-glass');glass.setAttribute('aria-hidden','true');
  glass.width=240;glass.height=150;$('desktop').prepend(glass);
  const context=glass.getContext('2d',{alpha:false});let timer,stopped=false;
  const stop=()=>{stopped=true;clearTimeout(timer);glass.remove();};
  if(!context){stop();return stop;}
  function paint(){
    if(stopped)return;
    if(!host.isConnected||$('computer-panel').hidden){stop();return;}
    const source=host.querySelector('canvas');
    if(!document.hidden&&source?.width>1&&source.height>1&&context){
      const scale=240/Math.max(source.width,source.height),width=Math.max(1,Math.round(source.width*scale)),height=Math.max(1,Math.round(source.height*scale));
      if(glass.width!==width||glass.height!==height){glass.width=width;glass.height=height;}
      try{context.drawImage(source,0,0,width,height);glass.classList.add('ready');}
      catch{stop();return;}
    }
    timer=setTimeout(paint,500);
  }
  paint();return stop;
}
// The live screen fades in over the connecting state instead of cutting to it.
function revealDesktop(host) {
  const loading=$("desktop-loading");
  if(!motionAllowed()){loading?.remove();return;}
  const timing={duration:260,easing:'cubic-bezier(.2,.8,.2,1)'};
  trackMotion(host.animate([{opacity:0,transform:'scale(.985)'},{opacity:1,transform:'none'}],timing),timing.duration,()=>{if(host.isConnected)refitComputer();});
  if(loading){loading.id='';loading.inert=true;trackMotion(loading.animate([{opacity:1},{opacity:0}],{duration:200,easing:'ease-out',fill:'forwards'}),200,()=>loading.remove());}
}
// A still of the last frame lets a closing pane fade out showing its screen.
function desktopStill() {
  const source=$("desktop").querySelector('.desktop-canvas canvas');
  if(!source?.width||!source.isConnected||!motionAllowed())return null;
  const still=node('canvas','desktop-still'),box=source.getBoundingClientRect();
  still.width=source.width;still.height=source.height;still.setAttribute('aria-hidden','true');
  still.style.width=box.width+'px';still.style.height=box.height+'px';
  try{still.getContext('2d').drawImage(source,0,0);}catch{return null;}
  return still;
}
function desktopLoading(label = "Connecting") {
  $("desktop-loading")?.remove();
  const loading = node("div", "desktop-loading");
  loading.id = "desktop-loading";
  loading.setAttribute("role", "status");
  const bot = state.bots.find((b) => b.id === screenBotId());
  const face = character(portrait(bot),46);
  if(!face.dataset.tribute)face.classList.add('adaptive-white');
  face.classList.remove('animated');
  face.classList.add('static-connecting-bot');
  loading.append(face, node("span", "working-glimmer", label));
  $("desktop").append(loading);
  $("desktop-mode").textContent = label;
}
const screenPhaseLabels={asleep:'Computer screen asleep…',waking:'Computer screen waking…',sleeping:'Computer screen sleeping…',off:'Computer is off',paused:'Computer is paused',failed:'Computer screen couldn’t start',unavailable:'Checking screen connection…'};
async function readScreenPhase(bot=screenBotId()) {
  if(state.screenStateUnsupported===state.token)return null;
  try{const value=await api('/computer/screen-state?bot_id='+encodeURIComponent(bot));return ['ready',...Object.keys(screenPhaseLabels)].includes(value.state)?value.state:null;}
  catch(error){if(error.status===404){state.screenStateUnsupported=state.token;return null;}return 'unavailable';}
}
function showScreenPhase(phase) {
  if($('desktop').dataset.screenState===phase&&$('desktop-mode').textContent===screenPhaseLabels[phase]&&$('desktop-loading')&&!state.rfb)return;
  const still=desktopStill();disconnectDesktop();state.desktopScreenPhase=phase;
  desktopLoading(screenPhaseLabels[phase]||'Screen disconnected');
  $('desktop').dataset.screenState=phase;
  const loading=$('desktop-loading');loading.querySelector('.working-glimmer')?.classList.toggle('working-glimmer',['waking','sleeping'].includes(phase));
  if(['asleep','failed'].includes(phase))loading.append(button('Wake screen',()=>{state.desktopRetry=0;return connectDesktop({wake:true});},'outline-button'));
  if(phase==='off')loading.append(node('span','muted','Start the computer in Bot Computer settings.'));
  if(phase==='paused')loading.append(node('span','muted','Resume the computer before waking its screen.'));
  $('desktop-error').hidden=phase!=='failed';
  if(phase==='failed')$('desktop-error').textContent='The screen service failed. The computer may still be running. Try Wake screen again.';
  if(still){still.classList.add('desktop-sleep-still');$('desktop').append(still);trackMotion(still.animate([{opacity:1},{opacity:0}],{duration:220,easing:'ease-out',fill:'forwards'}),220,()=>still.remove());}
}
async function refreshScreenPhase() {
  if(($('computer-panel').hidden||$('computer-panel').inert)||document.hidden||state.desktopConnected||state.rfb||state.desktopConnecting!=null||state.screenProbePending)return;
  const generation=state.desktopGeneration,bot=screenBotId(),token=state.token;
  state.screenProbePending=true;
  try{
    const phase=await readScreenPhase(bot);
    if(generation!==state.desktopGeneration||bot!==screenBotId()||token!==state.token||($('computer-panel').hidden||$('computer-panel').inert)||!phase)return;
    const previous=state.desktopScreenPhase;
    if(phase==='ready'){
      if(['asleep','sleeping','waking','off','paused','failed'].includes(previous)){state.desktopRetry=0;await connectDesktop({wake:false});}
    }else if(phase!=='unavailable'&&!(previous==='failed'&&phase==='asleep'))showScreenPhase(phase);
  }finally{state.screenProbePending=false;}
}
setInterval(()=>{if(state.token)void refreshScreenPhase();},2500);
async function retryDesktop(generation, message, allowRetry=true, explicitPhase=null) {
  if (generation !== state.desktopGeneration || ($("computer-panel").hidden||$("computer-panel").inert))
    return;
  clearTimeout(state.desktopTimeout);
  clearTimeout(state.desktopRetryTimer);
  state.desktopConnected = false;
  state.stopDesktopGlass?.();state.stopDesktopGlass=null;
  state.stopDesktopFit?.();state.stopDesktopFit=null;
  let phase=explicitPhase||await readScreenPhase();
  if(generation!==state.desktopGeneration||($('computer-panel').hidden||$('computer-panel').inert))return;
  if(message&&['asleep','waking'].includes(phase))phase='failed';
  if(['asleep','sleeping','waking','off','paused','failed'].includes(phase)){showScreenPhase(phase);if(phase==='failed'&&message)$('desktop-error').textContent=message;return;}
  state.desktopScreenPhase=phase;
  const reason=message || (phase==='ready'?'The computer screen is running, but the viewer disconnected. Reconnecting the viewer…':'The screen connection was lost. Checking its connection…');
  $("desktop-error").textContent=reason;
  $("desktop-error").hidden=false;
  if (!allowRetry || (state.desktopRetry || 0) >= 3) {
    desktopLoading("Screen unavailable");
    $("desktop-error").textContent=reason+" Check Computer settings, then use Reconnect desktop to try again.";
    return;
  }
  desktopLoading("Reconnecting…");
  const delay = Math.min(
    15000,
    1000 * 2 ** Math.min(state.desktopRetry || 0, 4),
  );
  state.desktopRetry = (state.desktopRetry || 0) + 1;
  state.desktopRetryTimer = setTimeout(() => perform(() => connectDesktop({wake:false})), delay);
}
async function openComputer(controlRequested = false, expanded = false) {
  if(!leaveDocumentReview())return;
  state.view="details";
  hidePane($("details-panel"));
  if(state.desktopNavigationHidden && state.rfb && state.desktopConnected && state.desktopNavigationBot===screenBotId() && (!controlRequested||state.desktopControlRequested)){
    state.desktopNavigationHidden=false;state.controlPaneEngaged=true;showPane($('computer-panel'));setComputerExpanded(expanded||state.desktopNavigationExpanded);renderControlNotice();syncBotCenter();return;
  }

  // Workspace settings may preview any bot; opening it enters that bot's chat.
  if(!chatScreenBots().some(b=>b.id===screenBotId())){
    const selected=state.bots.find(b=>b.id===screenBotId()&&!profile(b).archived);
    if(selected)await chooseBot(selected);
  }
  state.desktopControlRequested = controlRequested === true;
  state.desktopRetry = 0;
  hidePane($("details-panel"));
  state.controlPaneEngaged=true;
  showPane($("computer-panel"));
  renderControlNotice();
  setComputerExpanded(expanded);
  renderComputerRoutines();
  renderScreenPicker();
  syncBotCenter();
  await Promise.all([connectDesktop({wake:controlRequested===true}), refreshResources()]);
}
async function connectDesktop({isCurrent=()=>true,allowRetry=true,wake=true}={}) {
  disconnectDesktop();
  const candidates=chatScreenBots();
  if(!candidates.some(b=>b.id===screenBotId()))state.screenBotId=candidates[0]?.id||'';
  if(state.desktopRetryBot!==screenBotId()){state.desktopRetryBot=screenBotId();state.desktopRetry=0;}
  renderScreenPicker();
  if(!candidates.length){desktopLoading('No screens in this chat');return;}
  const generation = state.desktopGeneration;
  state.desktopConnecting=generation;
  $("desktop-error").hidden = true;
  desktopLoading();
  try {
    const phase=await readScreenPhase();
    if(generation!==state.desktopGeneration||!isCurrent()||($('computer-panel').hidden||$('computer-panel').inert))return;
    state.desktopScreenPhase=phase;
    if(['off','paused','sleeping'].includes(phase)||(!wake&&['asleep','failed','waking'].includes(phase))){showScreenPhase(phase);return;}
    if(['asleep','waking','failed'].includes(phase)){desktopLoading(screenPhaseLabels.waking);$('desktop').dataset.screenState='waking';}
    // Read the selected screen directly; a concurrent chat refresh may still be in flight.
    const status = await api("/status");
    if (generation !== state.desktopGeneration || !isCurrent()) return;
    state.status = status;
    state.statusEpoch=(state.statusEpoch||0)+1;
    if(!isCurrent())return;
    const control = !!state.desktopControlRequested && !!state.status.takeover;
    if(!state.status.takeover)state.desktopControlRequested=false;
    // Screen startup completes before the server issues the 30-second ticket.
    const result = await api("/computer/session", "POST", { control }, {timeoutMs:180000});
    if (generation !== state.desktopGeneration || ($("computer-panel").hidden||$("computer-panel").inert) || !isCurrent())
      return;
    const url = new URL("/vnc", location.href);
    url.protocol = location.protocol === "https:" ? "wss:" : "ws:";
    url.searchParams.set("ticket", result.ticket);
    const host = node("div", "desktop-canvas");
    $("desktop").prepend(host);
    const rfb = new RFB(host, url.href);
    const previewOpen=button('',()=>setComputerExpanded(true),'desktop-preview-open');
    previewOpen.setAttribute('aria-label','Open computer screen');const openLabel=node('span');openLabel.append(icon('expand'),node('span','','Open'));previewOpen.append(openLabel);previewOpen.hidden=true;host.append(previewOpen);
    let failed=false;
    const fail=message=>{if(failed||generation!==state.desktopGeneration)return;failed=true;rfb.disconnect();if(state.rfb===rfb)state.rfb=null;void retryDesktop(generation,message,allowRetry);};
    state.rfb = rfb;
    state.stopComputerPointer?.();
    state.stopComputerPointer = computerClickIndicator(host, () => state.status, () => screenBotId());
    rfb.viewOnly = !control;
    rfb.scaleViewport = true;
    rfb.resizeSession = false;
    rfb.qualityLevel = 9;
    rfb.compressionLevel = 2;
    rfb.background = "transparent";
    state.desktopTimeout = setTimeout(() => {
      if (generation === state.desktopGeneration) {
        fail("The computer did not finish connecting within 35 seconds.");
      }
    }, 35000);
    rfb.addEventListener("connect", () => {
      if (failed || generation !== state.desktopGeneration) return;
      if(!isCurrent()){
        failed=true;clearTimeout(state.desktopTimeout);rfb.disconnect();
        if(state.rfb===rfb){state.rfb=null;state.desktopConnected=false;}
        return;
      }
      clearTimeout(state.desktopTimeout);
      state.desktopRetry = 0;
      state.desktopConnected = true;
      state.desktopScreenPhase='ready';$('desktop').dataset.screenState='ready';
      state.stopDesktopFit?.();state.stopDesktopFit=fitDesktopToScreen(host);
      state.stopDesktopGlass?.();state.stopDesktopGlass=desktopGlass(host);
      revealDesktop(host);
      $("desktop-error").hidden = true;
      updateDesktopState();
    });
    rfb.addEventListener("disconnect", () => fail());
    rfb.addEventListener("securityfailure", () => fail("The computer rejected the screen connection. Check its screen service and retry."));
  } catch (e) {
    if (generation !== state.desktopGeneration || !isCurrent()) return;
    await retryDesktop(generation,e.message,allowRetry,e.screenState);
  }finally{if(state.desktopConnecting===generation)state.desktopConnecting=null;}
  updateDesktopState();
}
const COMPUTER_UPDATE_LABELS={codex:'Codex',claude:'Claude Code',kimi:'Kimi',pi:'Pi',linux:'Linux packages',network:'Network rules'};
function renderComputerUpdateItems(value){
  const list=$('computer-maintenance-items');if(!list)return;
  const items=Array.isArray(value.items)?value.items:[];list.hidden=!items.length;
  list.replaceChildren(...items.map(item=>{
    const row=node('li','computer-update-item is-'+(item.status||'current'));
    const state=item.status==='failed'?'Not updated':item.status==='updated'?'Updated':'Up to date';
    row.append(node('span','computer-update-name',COMPUTER_UPDATE_LABELS[item.id]||item.id),node('span','computer-update-version',[item.version,state].filter(Boolean).join(' · ')));
    if(item.error)row.append(node('span','computer-update-error',item.error));
    return row;
  }));
}
function renderComputerMaintenance(){
  const value=state.status.maintenance,status=$('computer-maintenance-status'),toggle=$('computer-maintenance-enabled');if(!value||!status||!toggle)return;
  if(!toggle.disabled)toggle.checked=value.enabled;
  const updateNow=$('computer-maintenance-now');if(updateNow){updateNow.disabled=!!updateNow.dataset.submitting||!!value.requested||['starting','updating','checking','rebooting'].includes(value.phase);}
  const progress=$('computer-maintenance-progress');if(progress)progress.hidden=!['starting','updating','checking','rebooting'].includes(value.phase);
  renderComputerUpdateItems(value);
  const items=Array.isArray(value.items)?value.items:[],failed=items.filter(item=>item.status==='failed');
  status.textContent=value.error||(value.phase==='rebooting'?'Restarting the computer…':['starting','updating','checking','rebooting'].includes(value.phase)?(value.detail||'Updating the computer. New tasks are queued.'):value.requested?(computerIsOff()?'Update queued. Computer is off; choose Start computer to install it.':value.waiting||value.detail||'Update queued. Waiting for the computer to be available.'):failed.length&&value.last_success&&value.phase==='completed'?'Last updated '+new Date(value.last_success*1000).toLocaleString()+' · '+failed.map(item=>COMPUTER_UPDATE_LABELS[item.id]||item.id).join(', ')+(failed.length===1?' kept its previous version.':' kept their previous versions.'):value.reboot_recommended?'Updates installed · reboot recommended.':value.last_success?'Last updated '+new Date(value.last_success*1000).toLocaleString():value.enabled?'Waiting for downtime.':'Automatic updates off.');
}
function updateDesktopState() {
  renderComputerMaintenance();
  if($('computer-control-error').dataset.botId!==screenBotId())$('computer-control-error').hidden=true;
  const takeover = !!state.status.takeover && !!state.desktopControlRequested,
    updating = ["starting","updating","checking","rebooting"].includes(state.status.maintenance?.phase),
    recovering = state.status.computer_recovering_seconds || 0,
    busy = state.allRuns.some((r) => r.bot_id === screenBotId() && active(r) && r.status !== "awaiting_user"),
    human = pendingHumanTask();
  const controlLabel = state.takingControl ? (state.returningControl ? "Returning control…" : "Switching control…") : updating ? "Updating computer…" : takeover
    ? "Return control"
    : state.status.takeover
      ? "Use screen"
      : recovering
      ? `Wait ${recovering}s`
      : busy
        ? "Stop task & take control"
        : "Take control";
  $('computer-panel').classList.toggle('is-controlling',takeover&&!!state.desktopConnected);
  const previewOpen=$('desktop').querySelector('.desktop-preview-open');if(previewOpen)previewOpen.hidden=!state.desktopConnected;
  $('done-subtask').hidden = !human || !takeover;
  $('done-subtask').disabled = state.takingControl;
  const signin=$('sign-in-subtask');
  signin.hidden=!(takeover&&human?.authentication?.method==='signin'&&websiteLoginAvailable());
  signin.disabled=state.takingControl||signin.dataset.pending==='true';
  if(!signin.hidden)signin.title='Release manual control and check the sign-in page. The bot stays paused.';
  // A control change alone doesn't invalidate the chat transcript.
  for(const card of document.querySelectorAll('.human-task[data-status="pending"]'))card.syncHumanControl?.();
  $('take-control').hidden = !!human && takeover;
  renderControlNotice();
  $('teach-task').hidden = !!human;
  $("take-control").disabled = state.takingControl || recovering > 0 || updating;
  screenAction($('take-control'),controlLabel,updating?'refresh':recovering?'clock':takeover?'back':'pointer');
  screenAction($('teach-task'),state.teaching?'Review lesson':'Teach a task',state.teaching?'book':'record');
  screenAction($('done-subtask'),'Done with subtask','check');
  $("teach-task").disabled = state.takingControl || recovering > 0 || updating;
  if (state.desktopConnected)
    $("desktop-mode").textContent = takeover
      ? "You have control"
      : updating ? "Updating computer" : "Watching live";
  $("desktop-paste").disabled = !takeover || !state.desktopConnected || !computerInputReady() || $("desktop-paste").dataset.pending==='true';
  if(state.teaching && (!takeover || !state.desktopConnected) && !state.teaching.paused){state.teaching.paused=true;renderTeaching();}
  $("desktop-address").textContent = location.host;
}
function screenAction(control,label,symbol) {
  control.classList.add('desktop-action');control.title=label;control.setAttribute('aria-label',label);
  if(control.dataset.label===label)return;
  control.dataset.label=label;control.replaceChildren(icon(symbol,16),node('span','desktop-action-label',label));
}
async function toggleControl() {
  if(state.takingControl)return;
  const targetBotId=screenBotId();
  state.returningControl=!!state.status.takeover&&!!state.desktopControlRequested;
  $('computer-control-error').hidden=true;
  state.statusEpoch=(state.statusEpoch||0)+1;
  state.takingControl = true;
  updateDesktopState();
  try {
    if (state.status.takeover && state.desktopControlRequested) {
      const task = pendingHumanTask();
      if(task) { await finishHumanTask(task); return; }
      let pause=pausedScreens().find(p=>p.bot_id===targetBotId);
      if(!pause){
        // The toolbar's takeover flag can outlive its pause projection. Read
        // this screen explicitly rather than silently dropping the user's tap.
        const status=await api('/status?bot_id='+encodeURIComponent(targetBotId));
        if(screenBotId()!==targetBotId)return;
        state.status=status;state.statusEpoch++;
        if(!status.takeover){
          state.desktopControlRequested=false;
          if(!$('computer-panel').hidden)await connectDesktop();
          return;
        }
        pause=pausedScreens().find(p=>p.bot_id===targetBotId);
      }
      if(!pause)throw new Error('Could not find this bot’s pause. Use Return control in chat.');
      await returnScreenControl(pause);
      return;
    }
    if(state.status.takeover){
      state.desktopControlRequested=true;
      await connectDesktop();
      return;
    }
    const running = state.allRuns.filter(
      (r) => r.bot_id === screenBotId() && active(r) && r.status !== 'awaiting_user',
    );
    if (running.length) {
      for (const run of running)
        await api("/runs/" + run.id + "/cancel", "POST", {});
      const botId=targetBotId,deadline=Date.now()+75000;
      while(true){
        if(screenBotId()!==botId)return;
        const status=await api('/status?bot_id='+encodeURIComponent(botId));
        if(screenBotId()!==botId)return;
        state.status=status;updateDesktopState();
        if(!status.computer_busy&&!status.computer_recovering_seconds)break;
        if(Date.now()>=deadline)throw new Error('The computer is still finishing a stopped command. Try taking control again.');
        await new Promise(resolve=>setTimeout(resolve,150));
      }
    }
    if(screenBotId()!==targetBotId)return;
    await api("/takeover", "POST", { enabled: true, bot_id:targetBotId, reason: state.startingTeaching?'teaching':'manual' });
    if(screenBotId()!==targetBotId)return;
    state.desktopControlRequested=true;
    await refresh();
    await connectDesktop();
  } catch(error) {
    // An interrupted response can still be a confirmed release after the
    // shared helper reconciles status. Keep the successful watching state.
    if(state.returningControl&&!state.status.takeover&&screenBotId()===targetBotId)return;
    if(screenBotId()===targetBotId&&!$('computer-panel').hidden){
      $('computer-control-error').textContent=error instanceof TypeError
        ? (state.returningControl ? 'Could not reach the server. Control may not have been returned. Try again.' : 'Could not reach the server. Try again.')
        : error.message||'Could not return control. Try again.';
      $('computer-control-error').dataset.botId=targetBotId;
      $('computer-control-error').hidden=false;
      error.controlFeedbackShown=true;
    }
    throw error;
  } finally {
    state.takingControl = false;
    state.returningControl = false;
    updateDesktopState();
  }
}
async function openApp(app) {
  if (
    state.allRuns.some((r) => r.bot_id === screenBotId() && active(r)) ||
    state.status.computer_recovering_seconds
  )
    throw new Error(
      "Stop the active task and wait for it to finish before opening an app.",
    );
  if (!state.status.takeover) await api("/takeover", "POST", { enabled: true, reason: 'open_app' });
  disconnectDesktop();
  await api("/computer", "POST", {
    tool: "computer_open_url",
    args: { url: app.url },
  });
  $("settings-dialog").close();
  await openComputer(true);
}
for (const [id, symbol] of Object.entries({
  "new-bot": "plus",
  "search-trigger": "search",
  "sidebar-toggle": "panel",
  "show-computer": "computer",
  "composer-actions": "plus",
  send: "send",
  "bot-settings": "settings",
  "details-back": "back",
  "details-close": "close",
  "computer-expand": "expand",
  "computer-close": "close",
  "desktop-reconnect": "refresh",
  "settings-close": "close",
}))
  $(id).append(icon(symbol));
$("desktop-paste").prepend(icon("paste"));
$("settings-button").append(icon("settings"), node("span", "", "Settings"));
for (const b of document.querySelectorAll("[data-close]")) {
  b.append(icon("close"));
  b.onclick = () => $(b.dataset.close).close();
}
const greeter=character({shape:"pebble"},95);
$("connect-character").append(greeter);
idleCompanion(greeter);
$("remember-device").checked = typeof window.__KINDRED_REMEMBER_SESSION === 'boolean'
  ? window.__KINDRED_REMEMBER_SESSION
  : Boolean(localStorage.getItem("kindred-token")) || Boolean(window.__KINDRED_PROFILE_HOST);
const pairCode = new URLSearchParams(location.hash.slice(1)).get("pair");
if (pairCode) {
  history.replaceState(null, "", location.pathname + location.search);
  $("connect-form").querySelector("p").textContent =
    "Connect this device to the shared Kindred workspace with full access.";
  $("token").required = false;
  $("token").closest("label").hidden = true;
  $("connect-form").querySelector("button").textContent = "Connect this device";
}
$("connect-form").onsubmit = (e) => {
  e.preventDefault();
  resetChatMedia();
  clearPrivateEntries();state.token = $("token").value.trim();
  perform(async () => {
    try {
      if (pairCode) {
        const response = await fetch("/device/claim", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ code: pairCode }),
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Device link failed");
        state.token = result.token;
      }
      await connect();
      $("token").value = "";
    } catch (e) {
      $("connect-error").textContent = e.message;
      throw e;
    }
  });
};
$("new-bot").onclick = () => {
  $("new-menu").hidden = !$("new-menu").hidden;
};
$("search").oninput = renderSidebar;
$("mobile-menu").onclick = () => $("app").classList.toggle("sidebar-open");
$("settings-button").onclick = () => perform(() => openSettings());
$("identity-button").onclick = toggleIdentityMenu;
window.addEventListener("resize", profilesUI.positionAccountMenus);
new ResizeObserver(profilesUI.positionAccountMenus).observe($("identity-row"));
$("settings-title").parentElement.prepend(settingsHeaderArt());
$("settings-close").onclick = () => $("settings-dialog").close();
$('settings-dialog').addEventListener('close',()=>{if($('settings-dialog').open)return;settingsRevision++;settingsRequest?.abort('settings-navigation');settingsMotion?.cancel();settingsMotion=null;});
$("bot-details").onclick = () => {
  if(state.chat&&!state.chat.id.startsWith('dm-'))return editChat(state.chat);
  // The identity is the same toggle from every bot-center tab. Keep the native
  // mobile navigation contract; desktop can close it without reaching across.
  if(!document.documentElement.hasAttribute('data-mobile')&&window.__KINDRED_MOBILE_PLATFORM!=='ios'){
    const panel=rightPanes().find(p=>!p.hidden&&!p.inert);
    if(panel)return $(panel.id==='computer-panel'?'computer-close':'details-close').click();
  }
  openDetails();
};
$("bot-settings").onclick = () => openDetails("settings");
$("details-back").onclick = () => openDetails();
$("details-close").onclick = () => {if(state.desktopNavigationHidden){$('computer-close').click();state.desktopNavigationHidden=false;}hidePane($("details-panel"));botCenter?.hidePreview();};
$("composer-actions").onclick = toggleComposerMenu;
$("show-computer").onclick = () => perform(openComputer);
$("computer-close").onclick = () => {
  state.desktopNavigationHidden=false;
  botCenter?.hidePreview();
  leaveControlPane();
  const still=desktopStill();
  disconnectDesktop();
  if(still)$("desktop").append(still);
  hidePane($("computer-panel"));
  renderControlNotice(true);
};
$("computer-expand").onclick = () => setComputerExpanded(!$("computer-panel").classList.contains("expanded"));
$('desktop').addEventListener('pointerdown',e=>{
  if(e.target.tagName!=='CANVAS'||$('computer-panel').classList.contains('expanded'))return;
  e.preventDefault();e.stopImmediatePropagation();setComputerExpanded(true);
},true);
$("desktop-reconnect").onclick = () => {state.desktopRetry=0;return perform(connectDesktop);};
$("take-control").onclick = () => perform(()=>state.teaching && state.desktopControlRequested ? reviewTeaching() : toggleControl());
$("teach-task").onclick = () => perform(()=>state.teaching ? reviewTeaching() : startTeaching());
$("computer-settings-link").onclick = () =>
  perform(() => openSettings("bot-computer"));
// Geometry recovery must not revive an earlier clipboard read or paste chunk.
let computerPasteRevision=0;
function computerInputReady(){return window.__KINDRED_MOBILE_PLATFORM!=='ios'||$('app').dataset.mobileResizing!=='true';}
async function pasteIntoComputer(value, pasteRevision=computerPasteRevision) {
  if (!state.rfb || !state.status.takeover || !state.desktopControlRequested)
    throw new Error("Take control of the computer first.");
  if(pasteRevision!==computerPasteRevision||!computerInputReady())throw new Error("The computer view is adjusting. Try Paste again when it settles.");
  if (!value) throw new Error("Your clipboard has no text to paste.");
  if (value.length > 16000) throw new Error("Paste up to 16,000 characters at a time.");
  // Use the current control session: the HTTP input path must evict its VNC lease.
  const rfb = state.rfb;
  let sent = 0;
  for (const character of value.replace(/\r\n?/g, "\n")) {
    if (state.rfb !== rfb || !state.desktopConnected || !state.status.takeover || !state.desktopControlRequested)
      throw new Error("Computer control ended before the paste finished.");
    if(pasteRevision!==computerPasteRevision||!computerInputReady())throw new Error(sent?"The computer view changed before the paste finished. Check the text before trying again.":"The computer view is adjusting. Try Paste again when it settles.");
    const point = character.codePointAt(0);
    const key = character === "\n" ? 0xff0d : character === "\t" ? 0xff09 : point <= 0xff ? point : 0x01000000 | point;
    rfb.sendKey(key);
    if (++sent % 32 === 0) await new Promise(resolve => setTimeout(resolve, 10));
  }
}
$("desktop-paste").onclick = async () => {await perform(async () => {
  if(!state.rfb||!state.desktopConnected||!state.status.takeover||!state.desktopControlRequested)throw new Error("Take control of the computer first.");
  if(!computerInputReady())throw new Error("The computer view is adjusting. Try Paste again when it settles.");
  const expectedRFB=state.rfb,pasteRevision=computerPasteRevision;
  let value;
  try {
    value = window.__KINDRED_NATIVE_CLIPBOARD_TEXT
      ? await window.__TAURI__.core.invoke('read_clipboard_text')
      : await navigator.clipboard.readText();
  } catch (error) {
    // Native paste is already the user's explicit action. Do not route native
    // failures through WebKit's second Paste prompt or the manual browser form.
    if(window.__KINDRED_NATIVE_CLIPBOARD_TEXT)throw error;
    if(state.rfb!==expectedRFB)throw new Error("The computer connection changed. Check the current computer before trying Paste again.");
    if(pasteRevision!==computerPasteRevision||!computerInputReady())throw new Error("The computer view is adjusting. Try Paste again when it settles.");
    // Some browsers deny clipboard reads. Keep a direct paste target outside chat.
    $("paste-text").value = "";
    $("text-dialog").showModal();
    $("paste-text").focus();
    return;
  }
  if(state.rfb!==expectedRFB)throw new Error("The computer connection changed. Check the current computer before trying Paste again.");
  await pasteIntoComputer(value,pasteRevision);
}, $("desktop-paste"));updateDesktopState();};
$("text-form").onsubmit = (e) => {
  e.preventDefault();
  perform(async () => {
    await pasteIntoComputer($("paste-text").value);
    $("paste-text").value = "";
    $("text-dialog").close();
  }, e.submitter);
};
// Modifier state drives the glyph only. Capture delivery from the actual
// activation event, before command lookup or any other asynchronous work.
const queueOnMac=window.__KINDRED_DESKTOP?.platform==='macos'||(!window.__KINDRED_DESKTOP&&/Mac/.test(navigator.platform));
let queueModifierHeld=false;
function queueModifier(event){
  return !event.shiftKey&&!event.altKey&&(queueOnMac?event.metaKey:event.ctrlKey);
}
function canQueueMessage(){
  if(questionComposerMode()||$('composer').classList.contains('is-dictating'))return false;
  const id=composerChatId(),chat=state.chat||state.chats.find(c=>c.id===id);
  if(!chat||chat.shared)return false;
  return state.allRuns.some(r=>(r.chat_id===id||'dm-'+r.bot_id===id)&&(active(r)||r.status==='queued')&&!isMonitorRun(r));
}
function syncSendAction(){
  const send=$('send'),queue=queueModifierHeld&&canQueueMessage();
  const label=questionComposerMode()?'Send response':queue?'Queue message':'Send message';
  if(send.classList.contains('is-queue')!==queue){
    send.classList.toggle('is-queue',queue);
    send.replaceChildren(icon(queue?'queue':'send'));
  }
  if(send.title!==label)send.title=label;
  if(send.getAttribute('aria-label')!==label)send.setAttribute('aria-label',label);
}
function trackQueueModifier(event){
  const held=!!event&&queueModifier(event);
  if(queueModifierHeld===held)return;
  queueModifierHeld=held;
  syncSendAction();
}
window.addEventListener('keydown',trackQueueModifier,true);
window.addEventListener('keyup',trackQueueModifier,true);
window.addEventListener('blur',()=>trackQueueModifier());
document.addEventListener('visibilitychange',()=>{if(document.hidden)trackQueueModifier();});
$('send').addEventListener('click',event=>{
  if(!event.defaultPrevented&&queueModifier(event)&&canQueueMessage()){
    event.preventDefault();
    submitComposerMessage('queue');
  }
});
$("composer").onsubmit = (e) => {
  e.preventDefault();
  submitComposerMessage('steer');
};
function submitComposerMessage(deliveryMode){
  if(document.querySelector('dialog.composer-model-picker[open]'))return;
  const answer=questionComposerMode();
  if(answer){
    const text=$('prompt').value.trim();questionDrafts.set(answer.q.id,$('prompt').value);
    if(!text||questionPending.has(answer.q.id))return;
    if(text.length>4000){notice('Responses are limited to 4,000 characters.',true);return;}
    void perform(()=>submitQuestion(answer.q,{custom:text}),$('send')).finally(syncQuestionComposer);return;
  }
  let settleSend;
  perform(async () => {
    const commandDraft=$("prompt").value,commandChat=composerChatId();
    const library=state.chat?.shared?false:await commandsUI?.beforeSend();
    if(commandDraft!==$("prompt").value||commandChat!==composerChatId())return;
    if(library) {
      $("prompt").value="";saveDraft();await openSettings("skills");return;
    }
    normalizePromptMentions();
    const selectedChatId = composerChatId();
    if(queueEditBusy.has(state.token+':'+selectedChatId))throw new Error('Wait for the queued message to be restored before sending.');
    const files = [...(pendingFiles.get(selectedChatId) || [])];
    if(files.length>5)throw new Error('A message can have up to five files. Remove a file before sending.');
    if(files.some(f=>f.loading))throw new Error('Wait for your files to finish uploading.');
    if(files.some(f=>f.error||!f.id))throw new Error('Retry or remove the interrupted attachment before sending.');
    const submittedDraft = $("prompt").value;
    const submittedReply = state.replyDrafts.get(selectedChatId);
    const prompt = submittedDraft.trim() || (files.length ? 'Please review the attached files.' : '');
    if (!prompt || (!state.bot&&!state.chat)) return;
    if (new TextEncoder().encode(prompt).length > 64000)
      throw new Error("Message is too long (64 KB maximum).");
    const mentions = [...$("prompt").querySelectorAll("[data-mention]:not([data-channel])")].map(
      (n) => n.dataset.mention,
    );
    const chat =
      state.chat || state.chats.find((c) => c.id === `dm-${state.bot.id}`);
    followChatLatest();
    // Replacing the transcript and collapsing the draft can both clamp scrollTop.
    // Keep the send pinned through layout, unless a gesture or chat switch cancels it.
    settleSend=beginChatLayoutChange('send');
    if (chat) {
      const payload={prompt,delivery_mode:deliveryMode,mentions:state.chat?[...new Set([...mentions,...(state.draftRecipients.get(selectedChatId)||[])])]:[],files:files.map(f=>f.id),reply_to:submittedReply?.seq??null,...(submittedReply?.excerpt?{reply_excerpt:submittedReply.excerpt}:{})};
      const old=state.pendingSends.get(selectedChatId);
      // Retrying after a lost response must keep the same key and delivery
      // even if the user released the modifier or the previous turn ended.
      try{const prior=JSON.parse(old?.signature||'null');if(prior&&['queue','steer'].includes(prior.delivery_mode)&&JSON.stringify({...prior,delivery_mode:deliveryMode})===JSON.stringify(payload))payload.delivery_mode=prior.delivery_mode;}catch{}
      const signature=JSON.stringify(payload);
      const send=old?.signature===signature?old:{signature,request_id:crypto.randomUUID()};
      state.pendingSends.set(selectedChatId,send);persistConversation();
      await api("/chats/"+chat.id+"/messages","POST",{...payload,request_id:send.request_id});
      if(state.pendingSends.get(selectedChatId)===send)state.pendingSends.delete(selectedChatId);
    }
    else await api("/runs", "POST", { bot_id: state.bot.id, prompt });
    // Keep the draft's space until the accepted message is in the conversation.
    // Otherwise a slow history fetch exposes the previous message during collapse.
    if(chat && composerChatId()===selectedChatId){
      const entry=conversationHistory(chat.id);
      try{
        // A poll started before POST may not contain the newly accepted message.
        if(entry.pending)await entry.pending;
        if(composerChatId()===selectedChatId)await renderSharedChat(chat,true);
      }catch{/* Sending succeeded; the normal refresh below retries history. */}
    }
    const pending = pendingFiles.get(selectedChatId) || [];
    for (const file of files) {const index=pending.indexOf(file);if(index>=0)pending.splice(index,1);releasePendingPreview(file);}
    renderPendingFiles();
    if(state.replyDrafts.get(selectedChatId)===submittedReply)state.replyDrafts.delete(selectedChatId);
    renderReplyDraft();
    if(state.drafts?.get(selectedChatId)===submittedDraft){state.draftRecipients.delete(selectedChatId);state.draftModes.delete(selectedChatId);}
    if(state.drafts?.get(selectedChatId)===submittedDraft)state.drafts.delete(selectedChatId);
    if(composerChatId()===selectedChatId && $("prompt").value===submittedDraft){
      $("prompt").value = "";
      $("prompt").style.height = "auto";
      resizeComposer();
      updateMentions();
    }
    persistConversation();
    await refresh(true);
  }, $("send")).finally(()=>settleSend?.());
}
// WKWebView paints native text feedback separately from the DOM. Keep the
// Mac writing surface at its final coordinates, including during reply changes.
// Inline predictions are independent of autocorrect and spelling underlines.
const macComposer=window.__KINDRED_DESKTOP?.platform==='macos';
if(macComposer)$('prompt').setAttribute('writingsuggestions','false');
const composerMotionAllowed=()=>!macComposer&&motionAllowed();

function resizeComposer(refit=false) {
  const editor=$('prompt'),form=$('composer');
  const text=composerText(editor).replace(/\u200b/g,'');
  const previousText=form._layoutText||'';form._layoutText=text;
  const empty=String(!text.trim());
  if(editor.dataset.empty!==empty)editor.dataset.empty=empty;
  if(editor.style.height!=='auto')editor.style.height='auto';dictationUI?.render();voiceUI?.render();syncQuestionComposer();
  // Dock has one writing width. Never collapse or move a live editor to
  // measure it, particularly during macOS autocorrection or composition.
  if(!document.documentElement.hasAttribute('data-mobile')){
    const expanded=form.classList.contains('is-multiline');
    if(expanded&&(editor.dataset.composing==='true'||(!refit&&previousText&&text.startsWith(previousText))))return;
    const wrapped=!!text&&(text.includes('\n')||editor.scrollHeight>Math.ceil(parseFloat(getComputedStyle(editor).lineHeight))+1);
    if(wrapped!==expanded)form.classList.toggle('is-multiline',wrapped);
    return;
  }
  if(!form.getClientRects().length||form.matches('.is-replying,.has-files,.is-dictating')){
    form.classList.remove('is-multiline');return;
  }
  const css=getComputedStyle(editor),line=Math.max(parseFloat(css.minHeight)||0,parseFloat(css.lineHeight)+parseFloat(css.paddingTop)+parseFloat(css.paddingBottom));
  // Keep the live scrolling editor stable on each keystroke. The minimum
  // writing height includes the breathing room in an empty composer.
  if(form.classList.contains('is-multiline')&&editor.scrollHeight>Math.ceil(line)+1)return;
  // Recheck the multiline state when the draft returns to a single line.
  form.classList.remove('is-multiline');
  form.classList.toggle('is-multiline',editor.scrollHeight>Math.ceil(line)+1);
}
$('prompt').addEventListener('compositionstart',()=>{
  $('prompt').dataset.composing='true';$('mention-options').hidden=true;
});
$('prompt').addEventListener('compositionend',()=>{
  delete $('prompt').dataset.composing;
  updateMentions();resizeComposer(true);
});
let composerWidth=0,composerFont='',composerMode='';
function updateComposerLayout(){
  const form=$('composer'),width=form.clientWidth,font=getComputedStyle($('prompt')).fontSize,
    mode=['is-replying','has-files','is-dictating','dictation-enabled','dictation-empty','is-voice-calling'].filter(c=>form.classList.contains(c)).join(' ');
  if(width===composerWidth&&font===composerFont&&mode===composerMode)return;
  composerWidth=width;composerFont=font;composerMode=mode;resizeComposer(true);
}
let composerLayoutFrame=0;
const composerLayout=new ResizeObserver(()=>{
  // Changing the composer height inside observer delivery can resize the
  // earlier chat observations in WebKit. Refit in the next rendering phase.
  cancelAnimationFrame(composerLayoutFrame);composerLayoutFrame=requestAnimationFrame(updateComposerLayout);
});
new MutationObserver(updateComposerLayout).observe($('composer'),{attributes:true,attributeFilter:['class']});
composerLayout.observe($('composer'));document.fonts.ready.then(resizeComposer);
const composerResizeMotion=installComposerResizeMotion($('composer'),$('prompt'),{allowed:composerMotionAllowed,chat:()=>state.token+':'+composerChatId()});
// Align the desktop reading column with its composer on overlay and classic
// scrollbar platforms. Height-only composer changes do no measurement or style
// work here; native mobile retains its existing layout entirely.
if(window.__KINDRED_MOBILE_PLATFORM!=='ios'){
  let widths='',gutter=-1,frame=0;
  const content=$('content');
  new ResizeObserver(([entry])=>{
    const next=[entry.borderBoxSize?.[0]?.inlineSize,entry.contentRect.width].join(':');
    if(next===widths)return;
    widths=next;cancelAnimationFrame(frame);
    frame=requestAnimationFrame(()=>{
      const size=content.offsetWidth-content.clientWidth;
      if(size===gutter)return;
      gutter=size;content.style.setProperty('--chat-scrollbar-width',size+'px');
    });
  }).observe(content);
}
window.addEventListener('kindred-interface-font-change',()=>requestAnimationFrame(()=>{$('composer').classList.remove('is-multiline');resizeComposer();}));
// The composer remains a floating surface. Reserve space for all chat rows,
// including working avatars and collaboration waits.
const composerSpace={height:null,target:0,frame:0,untrackedGrowth:0};
// The surface and viewport share one animation clock. Only scrollTop changes
// between frames; transcript padding is reserved once, and text is never scaled.
let composerReadingMotion=null;
function moveComposerReadingEdge(top){
  const content=$('content'),before=content.scrollTop;
  content.scrollTop=top;
  const moved=content.scrollTop-before;
  chatScroll.top=content.scrollTop;
  if(chatScroll.anchor)for(const anchor of [chatScroll.anchor,...(chatScroll.anchor.backups||[])])anchor.offset-=moved;
}
function finishComposerReadingMotion(settle=true){
  const motion=composerReadingMotion;if(!motion)return;
  composerReadingMotion=null;cancelAnimationFrame(motion.frame);
  const content=$('content'),before=content.scrollTop;
  content.style.paddingBottom=motion.padding+'px';
  // Shrinking may clamp the scroll offset; include that in anchor correction.
  const clamped=content.scrollTop-before;
  if(chatScroll.anchor)for(const anchor of [chatScroll.anchor,...(chatScroll.anchor.backups||[])])anchor.offset-=clamped;
  if(settle&&chatScroll.follow)return restoreChatPosition();
  moveComposerReadingEdge(settle?motion.target:content.scrollTop);
  updateJumpLatest();
}
function animateComposerReadingEdge(animation,from,target,padding,reserved,startPadding){
  const motion={target,padding,visiblePadding:startPadding,reserved,frame:0,chat:chatScroll.view};
  composerReadingMotion=motion;
  const step=()=>{
    if(composerReadingMotion!==motion)return;
    if(chatScroll.view!==motion.chat)return finishComposerReadingMotion(false);
    if(!motionAllowed()||document.hidden||animation.playState==='idle')return finishComposerReadingMotion();
    const timing=animation.effect.getComputedTiming();
    const progress=animation.playState==='finished'||animation.currentTime>=timing.endTime?1:timing.progress??0;
    // Interpolate only the composer. Transcript changes (including a whole
    // new reply) must move the reading edge in full on their first frame.
    motion.visiblePadding=startPadding+(padding-startPadding)*progress;
    if(chatScroll.follow)restoreChatPosition();
    else moveComposerReadingEdge(from+(target-from)*progress);
    if(progress>=1)return finishComposerReadingMotion();
    motion.frame=requestAnimationFrame(step);
  };
  step();
}
function setComposerClearance(height,moveReadingEdge=false){
  const mode=document.documentElement.hasAttribute('data-mobile');
  if(composerSpace.height===height&&composerSpace.mobile===mode)return;
  const previousHeight=composerSpace.height,previousMotion=composerReadingMotion;
  if(previousMotion){cancelAnimationFrame(previousMotion.frame);composerReadingMotion=null;}
  composerSpace.mobile=mode;composerSpace.height=height;
  const content=$('content'),previousTop=content.scrollTop;
  if(document.documentElement.hasAttribute('data-mobile')){
    // Native adapters own keyboard, safe-area and split-screen spacing.
    content.style.removeProperty('padding-bottom');content.style.removeProperty('scroll-padding-bottom');
    $('composer-area').closest('.conversation').style.setProperty('--composer-clearance',height+'px');
  }else{
    // An inherited variable on the conversation invalidates every message and
    // avatar on every animation frame. These two properties affect only the
    // scroll container, avoiding full-transcript style work during typing.
    const padding=height+10,animation=moveReadingEdge?composerResizeMotion.animation():null;
    content.style.scrollPaddingBottom=(height+12)+'px';
    // A draft may have grown while a scroll gesture owned the viewport.
    // Undo only the part of that growth that actually moved the reader.
    const delta=height-(previousHeight??height);
    const skipped=moveReadingEdge&&!chatScroll.follow?Math.min(composerSpace.untrackedGrowth,Math.max(0,-delta)):0;
    composerSpace.untrackedGrowth-=skipped;
    const target=(previousMotion?.target??previousTop)+delta+skipped;
    if(animation&&motionAllowed()&&!chatScroll.disclosureSummary){
      // Keep the old space during shrink so the browser cannot clamp to the
      // final offset before the surface has moved. Release it on completion.
      const startPadding=previousMotion?.visiblePadding??(previousHeight??height)+10;
      const reserved=Math.max(padding,startPadding);
      content.style.paddingBottom=reserved+'px';
      const maximum=Math.max(0,content.scrollHeight-content.clientHeight-reserved+padding);
      animateComposerReadingEdge(animation,previousTop,chatScroll.follow?maximum:Math.min(maximum,Math.max(0,target)),padding,reserved,startPadding);
      return;
    }
    content.style.paddingBottom=padding+'px';
    if(moveReadingEdge&&!chatScroll.follow&&previousHeight!==null){
      // Account for browser clamping as well as our own adjustment.
      const clamped=content.scrollTop-previousTop;
      if(chatScroll.anchor)for(const anchor of [chatScroll.anchor,...(chatScroll.anchor.backups||[])])anchor.offset-=clamped;
      moveComposerReadingEdge(target);updateJumpLatest();
    }
  }
  if(chatScroll.follow&&!chatOpening&&!chatScroll.rendering)restoreChatPosition();
}
function settleComposerClearance(){
  finishComposerReadingMotion();
  cancelAnimationFrame(composerSpace.frame);composerSpace.frame=0;
  setComposerClearance(composerSpace.target);
}
const composerClearance=new ResizeObserver(()=>{
  const area=$('composer-area'),chat=composerChatId(),to=area.hidden?0:area.getBoundingClientRect().height+24;
  const width=area.offsetWidth,from=composerSpace.height??to,sameChat=chatScroll.view===chat;
  const sameLayout=sameChat&&composerSpace.chat===chat&&composerSpace.mobile===false&&composerSpace.width===width&&!chatOpening&&!chatScroll.rendering&&!chatScroll.layout;
  const moveReadingEdge=sameLayout&&performance.now()>=chatScroll.gestureUntil;
  if(!sameLayout||chatScroll.follow)composerSpace.untrackedGrowth=0;
  else if(!moveReadingEdge)composerSpace.untrackedGrowth=Math.max(0,composerSpace.untrackedGrowth+to-from);
  composerSpace.chat=chat;composerSpace.width=width;composerSpace.target=to;
  cancelAnimationFrame(composerSpace.frame);composerSpace.frame=0;
  // WebKitGTK must lay out and repaint the scrolling SVG transcript after each
  // padding change. A line wrap needs one adjustment, not a second layout loop
  // competing with typing and avatar motion. Native mobile owns its spacing.
  // Native reply morphs own their height transition; do not animate them twice.
  if(!document.documentElement.hasAttribute('data-mobile')||!sameChat||Math.abs(to-from)<1||!chatScroll.follow||chatOpening||$('composer').classList.contains('is-morphing')||!motionAllowed())return setComposerClearance(to,moveReadingEdge);
  const start=performance.now(),duration=180;
  const step=now=>{
    if(!motionAllowed()||composerChatId()!==chat)return settleComposerClearance();
    const t=Math.min(1,(now-start)/duration);
    setComposerClearance(from+(to-from)*(1-(1-t)**3));
    composerSpace.frame=t<1?requestAnimationFrame(step):0;
  };
  composerSpace.frame=requestAnimationFrame(step);
});
composerClearance.observe($('composer-area'));
document.addEventListener('visibilitychange',()=>{if(document.hidden)settleComposerClearance();});
function isDraftingFor(id) {
  const selected=state.chat ? state.chat.members.includes(id) : state.bot?.id===id;
  return selected && (document.activeElement===$("prompt")||window.__KINDRED_NATIVE_COMPOSER_FOCUSED===true) && Date.now()-(state.lastTyped||0)<6500;
}
let typingReactionChat=null;
function wakeCuriousBot() {
  const now=Date.now(),chat=composerChatId();
  const alreadyTyping=typingReactionChat===chat&&now-(state.lastTyped||0)<6500;
  state.lastTyped=now;typingReactionChat=(document.activeElement===$("prompt")||window.__KINDRED_NATIVE_COMPOSER_FOCUSED===true)?chat:null;
  // The first input changes expression. Subsequent keys only extend the typing
  // deadline; the normal activity tick maintains timers and animation phase.
  if(!alreadyTyping)updateReactions();
}
$("prompt").addEventListener("blur",()=>{typingReactionChat=null;updateReactions();});
$("prompt").oninput = (e) => {
  if(questionComposerMode()){saveDraft();resizeComposer();syncQuestionComposer();return;}
  // An exact @name replaces its text node with a chip. Leave marked text and
  // its selection under the input method's control until compositionend.
  if(!e.isComposing&&!$("prompt").dataset.composing)updateMentions();
  resizeComposer();
  wakeCuriousBot();
};
$("prompt").onkeydown = (e) => {
  if(e.isComposing||$("prompt").dataset.composing)return;
  if(questionComposerMode()){
    if(e.key==='Escape'){e.preventDefault();if(!questionPending.has(questionComposerMode().q.id))leaveQuestionComposer(true);return;}
    if(e.key==='Enter'&&!e.shiftKey&&window.__KINDRED_MOBILE_PLATFORM!=='ios'){e.preventDefault();$('composer').requestSubmit();}return;
  }
  if(commandsUI?.keydown(e))return;
  if(!$("mention-options").hidden&&['ArrowDown','ArrowUp'].includes(e.key)){
    e.preventDefault();const list=$("mention-options"),items=[...list.querySelectorAll('button')];
    const index=(Number(list.dataset.selected||0)+(e.key==='ArrowDown'?1:-1)+items.length)%items.length;
    list.dataset.selected=index;items.forEach((item,i)=>item.classList.toggle('selected',i===index));items[index]?.scrollIntoView({block:'nearest'});return;
  }
  if (
    (e.key === "Enter" || e.key === "Tab") &&
    !$("mention-options").hidden
  ) {
    e.preventDefault();
    $("mention-options").querySelectorAll("button")[Number($("mention-options").dataset.selected||0)]?.click();
    return;
  }
  if (e.key === "Escape") $("mention-options").hidden = true;
  if(composerLists?.keydown(e))return;
  if (e.key === "Enter" && !e.shiftKey && window.__KINDRED_MOBILE_PLATFORM !== "ios") {
    e.preventDefault();
    if(e.repeat)return;
    if(queueModifier(e)&&canQueueMessage())submitComposerMessage('queue');
    else $("composer").requestSubmit();
  }
};
$("new-avatar-button").onclick = () =>
  pickAvatar({...state.newProfile,name:$("bot-form").elements.name.value}, (p) => {
    const {name:_,...appearance}=p;state.newProfile = appearance;state.newAvatarExplicit ||= state.avatarBodySelected;
    replaceCharacter($("new-avatar-button"),{...p,name:$("bot-form").elements.name.value},90);
  });
$("bot-form").elements.name.addEventListener("change",()=>replaceCharacter($("new-avatar-button"),{...state.newProfile,name:$("bot-form").elements.name.value},90));
$("save-avatar").onclick = () => {
  $("avatar-dialog").close();
};
$("bot-form").onsubmit = (e) => {
  e.preventDefault();
  perform(async () => {
    const f = e.target.elements;
    const draft = {
      avatar_default:!state.newAvatarExplicit,
      id: "",
      name: f.name.value,
      instructions: f.instructions.value,
      memory: "",
      provider: f.provider.value,
      model: f.model.value,
      reasoning_effort: f.reasoning_effort.value,
      auto_approve: false,
      approval_mode: "inherit",
      profile: {
        ...state.newProfile,
        provider_account_id:f.provider.dataset.accountId || '',
        label: f.label.value,
        description: f.description.value,
      },
    };
    const proposal = state.botProposal;
    const b = proposal
      ? await api('/bot-drafts/'+proposal.id+'/create','POST',{bot:draft})
      : await api('/bots','POST',draft);
    $("bot-dialog").close();
    botArrivals.set(b.id,Date.now());
    if(proposal){state.botProposal=null;await refresh(true);notice(b.name+' joined your team.');}
    else await chooseBot(b);
  });
};
$("routine-form").onsubmit = (e) => {
  e.preventDefault();
  perform(async () => {
    const f = e.target.elements;
    const schedule=f.schedule_mode.value==='daily'?{timezone:f.timezone.value.trim(),days:[1,2,3,4,5,6,7],start:f.daily_time.value,end:f.daily_time.value,every_minutes:1440}:['weekly','window'].includes(f.schedule_mode.value)?{timezone:f.timezone.value.trim(),days:[...e.target.querySelectorAll('[name=weekday]:checked')].map(n=>Number(n.value)),start:f.start.value,end:f.schedule_mode.value==='window'?f.end.value:f.start.value,every_minutes:f.schedule_mode.value==='window'?Number(f.every_minutes.value):1440}:null;
    if(schedule && !schedule.days.length)throw new Error('Choose at least one day.');
    try{new Intl.DateTimeFormat(undefined,{timeZone:f.timezone.value.trim()}).format();}catch{throw new Error('Choose a valid time zone.');}
    const runAt=f.schedule_mode.value==='once'?(await api('/settings/timezone/resolve','POST',{local:f.run_date.value+'T'+f.once_time.value,timezone:f.timezone.value.trim()})).run_at:null;
    if(runAt!==null&&(!Number.isFinite(runAt)||f.enabled.checked&&runAt<=Date.now()/1000))throw new Error('Choose a future one-time date.');
    const interval=runAt!==null?60:schedule?schedule.every_minutes*60:Number(f.interval.value)*60;
    const old=state.editRoutine;
    if(old?.id){
      const patch={name:f.name.value,prompt:f.prompt.value,enabled:f.enabled.checked,expected_prompt:old.prompt};
      if((old.run_at||null)!==runAt||JSON.stringify(old.schedule||null)!==JSON.stringify(schedule)||old.interval_seconds!==interval){
        if(runAt!==null)patch.run_at=runAt;else if(schedule)patch.schedule=schedule;else patch.interval_seconds=interval;
      }
      await api('/routines/'+old.id,'PATCH',patch);
    }else await api('/routines','POST',{id:'',bot_id:f.bot_id.value,name:f.name.value,prompt:f.prompt.value,interval_seconds:interval,schedule,run_at:runAt,next_run:0,enabled:f.enabled.checked});
    $("routine-dialog").close();
    await refresh(true);
    if(state.settings==='routines'&&$('settings-dialog').open)await settingsRoutines();
    notice("Routine saved.");
  },e.target.querySelector('button[type="submit"]'));
};
document.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k" && (!document.querySelector("dialog[open]")||navigationSearch?.isOpen)) {
    e.preventDefault();
    navigationSearch?.open();
  }
});
matchMedia("(prefers-color-scheme:dark)").addEventListener(
  "change",
  applyGeneral,
);
// Background suspension is not evidence of a broken connection. Keep the last
// status quiet during one bounded foreground recovery; never refresh its age.
let activityWasHidden=document.hidden,activityResumeUntil=0;
const ACTIVITY_RESUME_GRACE_MS=10000;
function activityConnectionLost(){
  return !!(state.activityReadAt&&Date.now()-state.activityReadAt>15000&&!document.hidden&&!pageHidden&&Date.now()>=activityResumeUntil);
}
function beginActivityResume(){
  if(!activityWasHidden)return;
  activityWasHidden=false;activityResumeUntil=Date.now()+ACTIVITY_RESUME_GRACE_MS;
  updateReactions();
}
async function refreshActivityPoll(force=false){
  try {await refresh(force);}
  catch(error){
    // Only automatic reads may recover silently. User actions and expired
    // sessions continue through their usual error/reauthentication handling.
    if(state.activityReadAt&&(document.hidden||Date.now()<activityResumeUntil)&&!error?.status)return;
    if(state.activityReadAt&&(document.hidden||Date.now()<activityResumeUntil)&&error?.status>=500)return;
    throw error;
  }
}
let lastForegroundRefresh=-Infinity;
function refreshOnForeground(event){
  if(!document.hidden)beginActivityResume();
  if(!state.token||pageSuspended)return;
  // Focus and online often arrive just before the new route is ready. The
  // read they started may be stuck on the old socket, even inside the debounce.
  const switched=event?.type==='kindred-route-changed';
  if(switched)void connectLive();
  if(document.hidden||(!switched&&performance.now()-lastForegroundRefresh<400))return;
  lastForegroundRefresh=performance.now();
  // Discard a suspended polling snapshot, never an approval/send or other write.
  state.refreshController?.abort('foreground-refresh');
  void perform(()=>refreshActivityPoll(true));
}
window.addEventListener('focus',refreshOnForeground);
window.addEventListener('kindred-desktop-resume',refreshOnForeground);
window.addEventListener('kindred-route-changed',refreshOnForeground);
function recheckNetwork(){
  if(state.token&&!pageSuspended&&window.__KINDRED_CONNECTION_ROUTES===true){
    void nativeInvoke('connection_routes',{refresh:true}).catch(()=>{});
  }
}
window.addEventListener('online',()=>{recheckNetwork();refreshOnForeground();});
navigator.connection?.addEventListener?.('change',recheckNetwork);
document.addEventListener('visibilitychange',()=>{if(document.hidden){activityWasHidden=true;updateReactions();}else refreshOnForeground();});
window.addEventListener('pagehide',()=>{activityWasHidden=true;});
window.addEventListener('pageshow',()=>{if(!document.hidden)beginActivityResume();});
// Live updates: the server signals any change the app shows (a message, task
// step, approval, notification…) and the app refreshes at once. Polling stays
// as a slow safety net while connected and the 2.5 s cadence when it is not
// (an older server, or a network that drops the stream).
// The server sends ready immediately, then a change or a ping every 20s.
// A new request gets its own deadline so a silent stream cannot block retries.
const LIVE_READY_MS=12000,LIVE_IDLE_MS=45000;
async function readLiveStream(token,control,onReady){
  const request=new AbortController();
  const current=()=>liveAbort===control&&!request.signal.aborted&&state.token===token&&!pageSuspended;
  let timer,reader;
  const stop=()=>request.abort();
  const arm=ms=>{clearTimeout(timer);timer=setTimeout(stop,ms);};
  // Some WebViews can leave a body read pending after a network change.
  // Release the reconnect loop even if the old reader settles much later.
  const stopped=new Promise(resolve=>request.signal.addEventListener('abort',()=>{
    reader?.cancel().catch(()=>{});
    resolve();
  },{once:true}));
  async function read(){
    const res=await fetch('/api/live',{headers:{Authorization:'Bearer '+token},cache:'no-store',signal:request.signal});
    if(!current())return;
    // Older servers (and test fixtures) answer with an error or an ordinary page.
    if([401,403,404,405].includes(res.status)||res.ok&&!String(res.headers.get('content-type')).startsWith('text/event-stream'))return 'unsupported';
    if(!res.ok||!res.body)throw Error('live unavailable');
    reader=res.body.pipeThrough(new TextDecoderStream()).getReader();
    let buffer='',ready=false;
    while(current()){
      const {value,done}=await reader.read();
      if(done||!current())return;
      buffer+=value;let end;
      while((end=buffer.indexOf('\n\n'))>=0){
        const block=buffer.slice(0,end);buffer=buffer.slice(end+2);
        if(!/^data:/m.test(block))continue;
        if(/^event: ready$/m.test(block)){
          ready=true;onReady();
        }else liveChanged();
      }
      if(ready)arm(LIVE_IDLE_MS);
    }
  }
  control.signal.addEventListener('abort',stop,{once:true});
  arm(LIVE_READY_MS);
  try{return await Promise.race([read(),stopped]);}
  finally{
    clearTimeout(timer);
    control.signal.removeEventListener('abort',stop);
    stop();
  }
}
async function connectLive(){
  const token=state.token;if(!token)return;
  liveAbort?.abort();
  clearTimeout(liveTimer);liveTimer=0;
  const control=new AbortController();liveAbort=control;liveToken=token;liveConnected=false;
  let delay=1500,connectedBefore=false;
  const onReady=()=>{
    liveConnected=true;delay=1500;
    // A reconnect may have missed changes while the stream was down.
    if(connectedBefore)liveChanged();connectedBefore=true;
  };
  while(!pageSuspended&&!control.signal.aborted&&state.token===token){
    try{
      if(await readLiveStream(token,control,onReady)==='unsupported')break;
    }catch{/* Reconnect below; polling covers the gap. */}
    if(liveAbort!==control)return;
    liveConnected=false;
    if(control.signal.aborted||state.token!==token||pageSuspended)break;
    await new Promise(r=>setTimeout(r,delay));delay=Math.min(delay*2,30000);
  }
  if(liveAbort===control){liveAbort=null;liveToken='';liveConnected=false;}
}
function liveChanged(){
  if(!state.token||state.token!==liveToken){liveAbort?.abort();return;}
  if(window.__KINDRED_DESKTOP)void nativeInvoke('wake_notifications',{}).catch(()=>{});
  else void pollBrowserNotifications();
  if(document.hidden||liveTimer)return;
  liveTimer=setTimeout(runLiveRefresh,Math.max(0,250-(performance.now()-liveLast)));
}
function runLiveRefresh(){
  liveTimer=0;
  if(!state.token||document.hidden)return;
  if(state.refreshing){liveTimer=setTimeout(runLiveRefresh,100);return;}
  liveLast=performance.now();
  void perform(()=>refreshActivityPoll());
}
setInterval(() => {
  // On a quiet live stream allow a poll interval and network latency before
  // the 15s stale warning. Only a successful read resets the snapshot age.
  if (state.token && !document.hidden && (!liveConnected || Date.now()-(state.activityReadAt||0)>=10000)) perform(() => refreshActivityPoll());
}, 2500);
setInterval(() => {
  if (state.token && !document.hidden) updateReactions();

}, 1000);
setInterval(() => {
  if (state.token && !document.hidden) refreshPreview();
}, 6000);
if (window.__KINDRED_TOKEN__) {
  state.token = window.__KINDRED_TOKEN__;
  delete window.__KINDRED_TOKEN__;
}
let startingWorkspace=false;
async function openInitialWorkspace(){
  if(startingWorkspace||window.__KINDRED_STARTUP?.failed)return;startingWorkspace=true;
  const status=$('startup-status');status.replaceChildren(node('span','','Opening Kindred…'));
  document.documentElement.dataset.starting='';status.hidden=false;
  try{
    for(let attempt=0;;attempt++){
      try{
        await profilesUI.init(pairCode);
        if(window.__KINDRED_STARTUP?.failed)return;
        if(state.token&&!pairCode)await connect();
        if(window.__KINDRED_STARTUP?.failed)return;
        window.__KINDRED_STARTUP?.finish();
        delete document.documentElement.dataset.starting;status.hidden=true;break;
      }catch(e){
        if(window.__KINDRED_STARTUP?.failed)return;
        if(e.status===401){$('app').hidden=true;$('connect').hidden=false;clearPrivateEntries();state.token='';resetChatMedia();sessionStorage.removeItem('kindred-token');localStorage.removeItem('kindred-token');continue;}
        if(attempt<3){status.replaceChildren(node('span','','Reconnecting to your workspace…'));await new Promise(r=>setTimeout(r,1500));continue;}
        if(window.__KINDRED_STARTUP){window.__KINDRED_STARTUP.fail();break;}
        status.replaceChildren(node('span','','Your server isn’t responding.'),button('Try again',()=>location.reload(),'outline-button'));
        if(window.__KINDRED_PROFILE_HOST)status.append(button('Accounts',()=>nativeInvoke('open_profile_home',{theme:document.documentElement.dataset.theme||'dark'}),'subtle-button'));
        notice(e.message||'Could not open your workspace.',true);break;
      }
    }
  }finally{startingWorkspace=false;}
}
void openInitialWorkspace();

// Shared conversations and typed mentions.
async function chooseChat(chat) {
  if(voiceUI&&!voiceUI.canNavigate(chat.id))return;
  if(state.teaching){notice("Finish teaching before switching conversations.");return;}
  if(state.chat?.id===chat.id){captureUnreadBoundary(chat.id);$('app').classList.remove('sidebar-open');await renderChat(true,'cached');return;}
  if(currentConversationId()!==chat.id&&!leaveDocumentReview())return;
  cancelQuotedNavigation();
  dictationUI?.cancel();
  $('details-content').querySelector('.artifact-library')?.remove();
  rememberChatPosition();
  captureUnreadBoundary(chat.id);
  if(state.desktopNavigationHidden){leaveControlPane();disconnectDesktop();}
  state.screenBotId = chat.shared?chat.participants.find(p=>p.kind==='bot'&&state.bots.some(b=>b.id===p.bot_id))?.bot_id||'':chat.members[0];
  if (!$("computer-panel").hidden) {
    disconnectDesktop();
    if(chat.shared)$("computer-panel").hidden=true;else setTimeout(() => perform(connectDesktop), 0);
  }
  saveDraft();
  state.chat = chat;
  state.bot = state.bots.find((b) => b.id === chat.members[0]) || state.bot;
  restoreDraft();
  persistConversation();
  state.chatKey = "";
  state.headerKey = "";
  state.panelKey = "";
  $("details-panel").hidden = true;
  $("app").classList.remove("sidebar-open");
  renderSidebar();
  renderHeader();
  await showCachedConversation();
  await refresh(true);
}
function modal(title, cls = "text-dialog") {
  const d = node("dialog", cls),
    head = node("header", "dialog-header");
  head.append(
    node("h2", "", title),
    iconButton("close", "Close", () => d.close()),
  );
  if(cls==='screenshot-dialog'){
    d.addEventListener('click',event=>{if(event.target===d)d.close();});
  }
  d.setAttribute('aria-label',title);
  d.append(head);
  d.onclose = () => d.remove();
  document.body.append(d);
  d.showModal();
  return d;
}
async function editChat(chat = null) {
  if(chat?.shared||(!chat&&await serverChatsUI.available())){$("new-menu").hidden=true;return serverChatsUI.edit(chat);}
  $("new-menu").hidden = true;
  const d = modal(chat ? "Chat settings" : "New chat", "chat-dialog");
  const f = node("form"),
    name = field("Chat name", chat?.name || "", "input", {
      required: true,
      maxLength: 100,
      placeholder: "The team",
    });
  const description=field("Description",chat?.description||"","textarea",{maxLength:2000,placeholder:"What this chat is for, how updates should look, and who coordinates."});
  description.input.rows=3;
  f.append(
    name.label,description.label,
    node(
      "p",
      "muted small",
      "Choose up to six bots. Address a bot by name or @mention. General messages reach the group; bots can work together.",
    ),
  );
  const members = node("div", "chat-members"),
    selected = new Set(chat?.members || []);
  for (const b of state.bots.filter((b) => !profile(b).archived)) {
    const label = node("label", "member-option"),
      check = node("input");
    check.type = "checkbox";
    check.value = b.id;
    check.checked = selected.has(b.id);
    check.onchange = () => {
      check.checked ? selected.add(b.id) : selected.delete(b.id);
    };
    label.append(
      check,
      buddy(b, 30),
      node("span", "", b.name),
      node("small", "muted", profile(b).label),
    );
    members.append(label);
  }
  const botOnly=settingSwitch("Bot-only conversation",chat?.bot_only===true);
  f.append(members,botOnly.label);
  const save = node(
    "button",
    "primary wide",
    chat ? "Save chat" : "Create chat",
  );
  f.append(save);
  f.onsubmit = (e) => {
    e.preventDefault();
    perform(async () => {
      if (selected.size < 1 || selected.size > 6)
        throw new Error("Choose one to six bots.");
      const c = await api(
        chat ? "/chats/" + chat.id : "/chats",
        chat ? "PUT" : "POST",
        {
          id: chat?.id || "",
          name: name.input.value,
          description: description.input.value,
          bot_only: botOnly.input.checked,
          members: [...selected],
          archived: false,
        },
      );
      d.close();
      await chooseChat(c);
    }, save);
  };
  d.append(f);
  if (chat && !chat.id.startsWith("dm-"))
    d.append(
      button(
        "Archive chat",
        async () => {
          if(state.chat?.id===chat.id&&!leaveDocumentReview())return;
          await api("/chats/" + chat.id, "PUT", { ...chat, archived: true });
          if(state.chat?.id===chat.id)state.chat = null;
          d.close();
          await refresh(true);
        },
        "danger-text",
      ),
    );
}
let chatContextMenu,chatContextTrigger;
function closeChatMenu(focus=false){
  chatContextMenu?.remove();chatContextMenu=null;
  chatContextTrigger?.setAttribute('aria-expanded','false');
  if(focus){
    let trigger=chatContextTrigger;
    // Polling rebuilds sidebar entries. Restore focus to the same bot/chat's
    // current control, rather than dropping keyboard users onto the page body.
    if(trigger&&!trigger.isConnected){
      const {sidebarId,sidebarKind}=trigger.dataset,more=trigger.classList.contains('nav-more');
      trigger=[...document.querySelectorAll('button[data-sidebar-id]')].find(n=>n.dataset.sidebarId===sidebarId&&n.dataset.sidebarKind===sidebarKind&&n.classList.contains('nav-more')===more);
    }
    trigger?.focus({preventScroll:true});
  }
  chatContextTrigger=null;
  hidePinPreview();
}
function muteMenuAction(kind,id){
  const until=state.attention.mutes?.[kind+':'+id]||0,muted=until===-1||until>Date.now()/1000;
  const save=async seconds=>{
    state.attention.mutes=await api('/notification-mutes/'+kind+'/'+encodeURIComponent(id),'PUT',{seconds});
    await refresh(true);
  };
  return muted?['Unmute',()=>save(0)]:['Mute conversation',[
    ['For 1 hour',()=>save(3600)],['For 24 hours',()=>save(86400)],['Indefinitely',()=>save(-1)]
  ]];
}
let lastMenuInput='keyboard';
document.addEventListener('pointerdown',()=>{lastMenuInput='pointer';},true);
document.addEventListener('keydown',()=>{lastMenuInput='keyboard';},true);
function showConversationMenu(title,trigger,x,y,actions){
  closeChatMenu();chatContextTrigger=trigger;
  trigger.setAttribute('aria-expanded','true');
  const menu=node('div','chat-context-menu');menu.setAttribute('role','menu');menu.setAttribute('aria-label',title);
  for(const [label,action,symbol] of actions){
    const nested=Array.isArray(action);
    const item=button(label,()=>{if(nested){openSubmenu(true);return;}closeChatMenu(true);return action();},'chat-context-item',symbol);
    let submenu;
    function openSubmenu(focus=false){
      for(const other of menu.querySelectorAll('.conversation-submenu'))if(other!==submenu){other.hidden=true;other._trigger?.setAttribute('aria-expanded','false');}
      if(!submenu){
        submenu=node('div','chat-context-menu conversation-submenu');submenu.setAttribute('role','menu');submenu.setAttribute('aria-label',label);submenu._trigger=item;
        for(const [text,fn] of action){const choice=button(text,()=>{closeChatMenu(true);return fn();},'chat-context-item');choice.setAttribute('role','menuitem');choice.tabIndex=-1;submenu.append(choice);}
        menu.append(submenu);
        submenu.addEventListener('keydown',e=>{
          e.stopPropagation();const choices=[...submenu.children],i=choices.indexOf(document.activeElement);
          if(e.key==='ArrowLeft'||e.key==='Escape'){e.preventDefault();submenu.hidden=true;item.setAttribute('aria-expanded','false');item.focus();}
          else if(e.key==='Tab')closeChatMenu(true);
          else if(['ArrowDown','ArrowUp','Home','End'].includes(e.key)){e.preventDefault();choices[e.key==='Home'?0:e.key==='End'?choices.length-1:(i+(e.key==='ArrowDown'?1:-1)+choices.length)%choices.length].focus();}
        });
      }
      submenu.hidden=false;submenu.classList.toggle('keyboard-open',lastMenuInput==='keyboard');item.setAttribute('aria-expanded','true');
      const r=item.getBoundingClientRect(),w=submenu.offsetWidth;
      submenu.style.left=Math.max(8,r.right+w+8>innerWidth?r.left-w:r.right)+'px';
      submenu.style.top=Math.max(8,Math.min(r.top,innerHeight-submenu.offsetHeight-8))+'px';
      if(focus)submenu.firstElementChild.focus();
    }
    if(nested){
      item.setAttribute('aria-haspopup','menu');item.setAttribute('aria-expanded','false');item.append(icon('chevron',12));item.classList.add('has-submenu');
      item.addEventListener('pointerenter',()=>openSubmenu());
      item.addEventListener('keydown',e=>{if(e.key==='ArrowRight'){e.preventDefault();e.stopPropagation();openSubmenu(true);}});
    }else item.addEventListener('pointerenter',()=>{for(const sub of menu.querySelectorAll('.conversation-submenu')){sub.hidden=true;sub._trigger.setAttribute('aria-expanded','false');}});

    item.setAttribute('role','menuitem');item.tabIndex=-1;menu.append(item);
  }
  (trigger.closest('dialog')||document.body).append(menu);chatContextMenu=menu;
  menu.classList.toggle('keyboard-open',lastMenuInput==='keyboard');
  menu.style.left=Math.max(8,Math.min(x,innerWidth-menu.offsetWidth-8))+'px';menu.style.top=Math.max(8,Math.min(y,innerHeight-menu.offsetHeight-8))+'px';
  menu.firstElementChild.focus({preventScroll:true});
  menu.addEventListener('contextmenu',e=>e.preventDefault());
  menu.addEventListener('keydown',e=>{
    const items=[...menu.children].filter(n=>n.matches('button')),i=items.indexOf(document.activeElement);
    if(e.key==='Escape'){e.preventDefault();e.stopPropagation();closeChatMenu(true);}
    else if(e.key==='Tab')closeChatMenu(true);
    else if(['ArrowDown','ArrowUp','Home','End'].includes(e.key)){e.preventDefault();items[e.key==='Home'?0:e.key==='End'?items.length-1:(i+(e.key==='ArrowDown'?1:-1)+items.length)%items.length]?.focus();}
  });
}
function showChatMenu(chat,trigger,x,y){
  const current=()=>state.chats.find(c=>c.id===chat.id)||chat,actions=[];
  if(!chat.shared||chat.can_manage)actions.push(['Rename',()=>renameChat(current()),'edit']);
  actions.push(
    [current().pinned?'Unpin':'Pin',async()=>{const c=current();await api('/chats/'+c.id+'/pin','PUT',{pinned:!c.pinned});state.navKey='';await refresh(true);},'pin'],
    muteMenuAction('chat',chat.id),
    ['Chat settings',()=>editChat(current()),'settings'],
    ['Archive chat',async()=>{if(state.chat?.id===chat.id&&!leaveDocumentReview())return;const fresh=(await api('/chats/'+chat.id+'?limit=1')).chat;await api('/chats/'+chat.id,'PUT',chat.shared?{archived:true}:{...fresh,archived:true});if(state.chat?.id===chat.id)state.chat=null;await refresh(true);}]
  );
  showConversationMenu('Chat actions',trigger,x,y,actions);
}
function showBotMenu(bot,trigger,x,y){
  const current=()=>{
    const b=state.bots.find(b=>b.id===bot.id&&!profile(b).archived);
    if(!b)throw new Error('This bot is no longer available.');
    return b;
  };
  showConversationMenu('Bot actions',trigger,x,y,[
    ['Edit bot',async()=>{const b=current();await chooseBot(b);if(!state.chat&&state.bot?.id===b.id)openDetails('settings');},'edit'],
    [profile(current()).pinned?'Unpin':'Pin',async()=>{const b=current();await api('/bots/'+b.id+'/pin','PUT',{pinned:!profile(b).pinned});state.navKey='';await refresh(true);},'pin'],
    muteMenuAction('bot',bot.id),
    ['Instructions',()=>editBotText(current().id,'instructions')],
    ['Memory',()=>editBotText(current().id,'memory')],
    ['Archive bot',()=>archiveBot(current().id)]
  ]);
}
async function animateBotArchive(id) {
  if(!motionAllowed())return;
  const entries=[...document.querySelectorAll('[data-sidebar-id]')].filter(n=>n.dataset.sidebarId===id).map(n=>n.closest('.nav-entry,.pinned-entry')).filter((n,i,all)=>n&&all.indexOf(n)===i);
  await Promise.all(entries.map(async entry=>{
    let avatar=entry.querySelector('.character');if(!avatar)return;
    entry.inert=true;
    const bounds=avatar.getBoundingClientRect(),stage=node('span','archive-burial');
    stage.style.width=bounds.width+'px';stage.style.height=bounds.height+'px';
    avatar.replaceWith(stage);stage.append(avatar);
    // Illustrated tribute avatars first settle into their underlying bot shape;
    // keep their cached artwork untouched for a later restore.
    if(avatar._character?.tribute){
      const original=avatar,ordinary=character({...avatar._character.p,name:''},bounds.width);
      stage.append(ordinary);
      const out=original.animate([{opacity:1},{opacity:0}],{duration:180,fill:'forwards'});
      const incoming=ordinary.animate([{opacity:0},{opacity:1}],{duration:180});
      await Promise.all([out.finished,incoming.finished].map(p=>p.catch(()=>{})));
      original.remove();out.cancel();avatar=ordinary;
    }
    setActivity(avatar,'powering-down');
    const fade=stage.animate([{opacity:1},{opacity:0}],{duration:700,easing:'ease-out',fill:'forwards'});
    await fade.finished.catch(()=>{});
    const height=entry.getBoundingClientRect().height;
    entry.style.overflow='hidden';
    await entry.animate([{height:height+'px',opacity:1},{height:'0px',opacity:0,marginTop:'0px',marginBottom:'0px'}],{duration:240,easing:'cubic-bezier(.2,.8,.2,1)',fill:'forwards'}).finished.catch(()=>{});
    fade.cancel();setActivity(avatar,'idle',{immediate:true});
  }));
}
async function archiveBot(id){
  if(archivingBots.has(id))return;
  if(state.teaching?.botId===id)throw new Error('Finish teaching before archiving this bot.');
  if(state.allRuns.some(r=>r.bot_id===id&&(active(r)||r.status==='queued')))throw new Error('Wait for or stop this bot’s tasks before archiving.');
  const b=(await api('/bots')).find(b=>b.id===id);
  if(!b)throw new Error('This bot is no longer available.');
  if(currentConversationId()===`dm-${id}`&&!leaveDocumentReview())return;
  archivingBots.add(id);
  try {
    await api('/bots/'+id,'PUT',{...b,preserve_text:true,profile:{...profile(b),archived:true,pinned:false}});
    await animateBotArchive(id);
    if(state.bot?.id===id){hidePane($('details-panel'));hidePane($('computer-panel'));disconnectDesktop();}
  } finally {archivingBots.delete(id);state.navKey='';}
  await refresh(true);
  notice('Archived. Restore it in Settings → Archived.');
}
function renameChat(chat){
  const d=modal('Rename chat','rename-chat-dialog'),form=node('form'),name=field('Chat name',chat.name,'input',{required:true,maxLength:100});
  const save=node('button','primary wide','Save');form.append(name.label,save);d.append(form);
  form.onsubmit=e=>{e.preventDefault();if(!form.reportValidity())return;perform(async()=>{
    const value=name.input.value.trim();if(!value)throw new Error('Enter a chat name.');
    const fresh=(await api('/chats/'+chat.id+'?limit=1')).chat;
    await api('/chats/'+chat.id,'PUT',chat.shared?{name:value}:{...fresh,name:value});d.close();state.navKey='';state.headerKey='';await refresh(true);
  },save);};name.input.focus();name.input.select();
}
document.addEventListener('pointerdown',e=>{if(!e.target.closest('.chat-context-menu'))closeChatMenu();});
window.addEventListener('resize',()=>closeChatMenu());
function channelCandidates(extra=state.chat) {
  const source=extra&&!state.chats.some(c=>c.id===extra.id)?[...state.chats,extra]:state.chats;
  const chats=source.filter(c=>!c.archived&&!c.id.startsWith('dm-')&&(!c.shared||c.participants?.some(p=>p.kind==='bot')||c.participants?.length>2));
  const slug=c=>c.name.normalize('NFKC').toLocaleLowerCase().replace(/^#+/,'').replace(/[^\p{L}\p{N}_-]+/gu,'-').replace(/^-+|-+$/g,'')||'channel';
  return chats.map(c=>({id:c.id,name:slug(c)+(chats.filter(other=>slug(other)===slug(c)).length>1?'-'+c.id.slice(-8):''),channel:true,chat:c}));
}
function channelTitle(chat) {const c=channelCandidates(chat).find(c=>c.id===chat?.id);return c?'#'+c.name:chat?.name;}
function mentionBadge(bot,interactive=false) {
  const chip = node("span", "mention-badge");
  chip.contentEditable = "false";
  chip.dataset.mention = bot.id;
  chip.dataset.name = bot.name;
  if(bot.channel){chip.dataset.channel=bot.id;chip.append(node('span','channel-symbol','#'),node('span','',bot.name));}
  else chip.append(bot.kind?serverChatsUI.avatar(bot,19):buddy(bot, 19), node("span", "", bot.name));
  const target=bot.channel?bot.chat:state.bots.find(b=>b.id===bot.id||b.id===bot.bot_id);
  if(interactive&&target){
    chip.classList.add('mention-link');chip.tabIndex=0;chip.setAttribute('role','link');chip.setAttribute('aria-label','Open '+(bot.channel?'#':'')+bot.name);
    const open=()=>bot.channel?chooseChat(target):chooseBot(target);
    chip.onclick=e=>{e.stopPropagation();void open();};chip.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();e.stopPropagation();void open();}};
  }
  return chip;
}
function renderMentions(text,interactive=false) {
  const wrap = node("span");
  let rest = text;
  const bots = [...(state.chat?.shared?state.chat.participants:state.bots),...channelCandidates()].sort((a, b) => b.name.length - a.name.length);
  while (rest) {
    let best = null;
    for (const b of bots) {
      const needle = (b.channel?"#":"@") + b.name;
      const at = rest.toLocaleLowerCase().indexOf(needle.toLocaleLowerCase());
      if (
        at >= 0 && (!at||!/[\p{L}\p{N}_/#@-]/u.test(rest[at-1])) &&
        (!best || at < best.at) &&
        (!rest[at + needle.length] ||
          !/[\p{L}\p{N}_-]/u.test(rest[at + needle.length]))
      )
        best = { at, b, len: needle.length };
    }
    if (!best) {
      wrap.append(document.createTextNode(rest));
      break;
    }
    wrap.append(
      document.createTextNode(rest.slice(0, best.at)),
      mentionBadge(best.b,interactive),
    );
    rest = rest.slice(best.at + best.len);
  }
  return wrap;
}
function mentionCandidates() {
  if(state.chat?.shared)return state.chat.participants.filter(p=>p.id!==state.chat.me);
  return state.bots.filter(
    (b) =>
      !profile(b).archived &&
      (!state.chat || state.chat.members.includes(b.id)),
  );
}
function updateMentions() {
  if(questionComposerMode())return;
  const list = $("mention-options"),
    sel = getSelection();
  list.replaceChildren();
  list.dataset.selected=0;
  list.hidden = true;
  if (
    !sel?.rangeCount ||
    !$("prompt").contains(sel.anchorNode) ||
    sel.anchorNode.nodeType !== Node.TEXT_NODE
  )
    return;
  const text = sel.anchorNode.textContent.slice(0, sel.anchorOffset),
    match = text.match(/(?:^|\s)([@#])([^@#\n]{0,80})$/);
  if (!match) return;
  const query = match[2].toLocaleLowerCase(),
    candidates = (match[1]==='#'?channelCandidates():mentionCandidates()).filter((b) =>
      b.name.toLocaleLowerCase().startsWith(query),
    );
  const exact = candidates.filter((b) => b.name.toLocaleLowerCase() === query);
  const range = sel.getRangeAt(0).cloneRange();
  range.setStart(sel.anchorNode, sel.anchorOffset - query.length - 1);
  const insert = (b) => {
    range.deleteContents();
    const chip = mentionBadge(b),
      space = document.createTextNode("\u00a0");
    range.insertNode(space);
    range.insertNode(chip);
    const end = document.createRange();
    end.setStartAfter(space);
    end.collapse(true);
    sel.removeAllRanges();
    sel.addRange(end);
    list.hidden = true;
    $("prompt").focus();
  };
  if (exact.length === 1 && match[1]==='@') {
    insert(exact[0]);
    return;
  }
  for (const b of candidates.slice(0, 6)) {
    const item = button("", () => insert(b), "mention-option");
    item.onmousedown = (e) => e.preventDefault();
    item.append(b.channel?node('span','channel-symbol','#'):b.kind?serverChatsUI.avatar(b,24):buddy(b, 24), node("span", "", b.name));
    if(!list.children.length)item.classList.add('selected');
    list.append(item);
  }
  list.hidden = !list.children.length;
}
const questionDrafts=new Map(),questionPending=new Set();
let questionFocus=null;

const planningPending=new Set();
const planningWorkBusy=new Set(),planningWorkRequests=new Map();
function planningFeedback(){const feedback=node('p','run-error small');feedback.setAttribute('role','alert');feedback.hidden=true;return feedback;}
function planningError(message,feedback){
  if(feedback?.closest('dialog[open],.artifact-library')){feedback.textContent=message;feedback.hidden=false;}
  else notice(message,true);
}
async function planningPatch(kind,record,patch,feedback,beforeRefresh){
  if(planningPending.has(record.id))return null;
  if(feedback)feedback.hidden=true;
  planningPending.add(record.id);let saved=null;
  try{
    saved=await api(`/chats/${encodeURIComponent(record.chat_id)}/${kind}/${encodeURIComponent(record.id)}`,'PATCH',{expected_revision:record.revision,...patch});
  }catch(e){planningError(e.message,feedback);}
  finally{planningPending.delete(record.id);}
  if(saved&&beforeRefresh)await beforeRefresh(saved);
  if(saved)document.querySelector('.artifact-library-record[data-artifact-id="'+CSS.escape(saved.id)+'"] .artifact-record-body')?.dispatchEvent(new CustomEvent('kindred-planning-saved',{detail:saved}));
  // A confirmed save remains successful even if refreshing the conversation fails.
  state.chatKey='';
  try{await renderChat(true);}
  catch(e){
    if(saved)notice('Saved, but the conversation could not refresh. '+e.message,true);
    try{await renderChat(true,'cached');}catch{/* Preserve the save result and its notice. */}
  }
  return saved;
}
function planningSources(sources){
  const refs=node('div','planning-sources');
  for(const source of sources||[]){
    let url;try{url=new URL(source.url);}catch{continue;}
    if(!['http:','https:'].includes(url.protocol)||url.username||url.password)continue;
    const a=node('a','',source.title);a.href=url.href;a.target='_blank';a.rel='noopener noreferrer';refs.append(a);
  }
  return refs;
}
async function workOnChecklistItem(list,item,feedback){
  const key=list.id+':'+item.id;if(planningWorkBusy.has(key))return;
  planningWorkBusy.add(key);let confirmed=false;
  try{
    const saved=await planningPatch('checklists',list,{item_id:item.id,state:'current'},feedback);if(!saved)return;
    let payload=planningWorkRequests.get(key);
    if(!payload){payload={prompt:`Let's work on “${item.title}” from “${list.title}”. Read the current saved checklist and its source context, then help me carry out this item. Keep the checklist updated as we go.`,mentions:(state.chats.find(c=>c.id===list.chat_id)?.members||[]).includes(list.bot_id)?[list.bot_id]:[],request_id:crypto.randomUUID()};planningWorkRequests.set(key,payload);}
    await api('/chats/'+encodeURIComponent(list.chat_id)+'/messages','POST',payload);confirmed=true;planningWorkRequests.delete(key);
    await refresh();
  }catch(error){planningError(confirmed?'Work request sent. The conversation could not refresh: '+error.message:'Focus saved, but the work request could not be confirmed. Retry Work on this to check the same request. '+error.message,feedback);}
  finally{planningWorkBusy.delete(key);state.chatKey='';await renderChat(true,'cached');}
}
function checklistCard(list){
  const card=node('section','planning-card checklist-card');card.dataset.list=list.id;
  card.setAttribute('aria-label',list.title);
  const heading=node('div','planning-heading'),summary=node('div');
  summary.append(node('h3','',list.title),node('span','muted small',`${list.items.filter(i=>i.state==='done').length} of ${list.items.length} done${list.local_date?' · '+list.local_date:''}${list.archived?' · Archived':''}`));
  heading.append(summary,button('Edit',()=>editChecklist(list),'subtle-button small-button'));card.append(heading);
  const rows=node('ol','checklist-items'),feedback=planningFeedback();
  for(const item of list.items){
    const row=node('li','checklist-item '+item.state),label=node('label','checklist-label'),check=node('input');
    check.type='checkbox';check.checked=item.state==='done';check.disabled=!!list.archived||planningPending.has(list.id);check.setAttribute('aria-label','Mark '+item.title+' done');
    check.onchange=async()=>{
      check.disabled=true;
      const saved=await planningPatch('checklists',list,{item_id:item.id,state:check.checked?'done':'pending'},feedback);
      check.checked=(saved?.items?.find(i=>i.id===item.id)||item).state==='done';
      check.disabled=!!list.archived||planningPending.has(list.id);
    };
    const content=node('div','checklist-content');label.append(check,node('span','',item.title));content.append(label);
    const meta=node('div','checklist-meta');meta.append(node('span','muted small',item.owner==='bot'?'Bot task':'Your task'));
    if(item.state==='current')content.append(node('span','current-label','Current'));
    if(item.details||item.sources?.length){
      const details=node('details','checklist-description'),toggle=node('summary','','See more');
      details.append(toggle,meta);
      if(item.details)details.append(node('p','muted small',item.details));
      if(item.sources?.length)details.append(planningSources(item.sources));
      details.ontoggle=()=>{toggle.textContent=details.open?'See less':'See more';};
      content.append(details);
    }
    row.append(content);
    if(!list.archived&&item.state!=='done'){
      const actions=node('div','checklist-actions');
      const work=button('Work on this',()=>workOnChecklistItem(list,item,feedback),'subtle-button small-button');work.disabled=planningWorkBusy.has(list.id+':'+item.id);actions.append(work);
      row.append(actions);
    }
    rows.append(row);
  }
  card.append(rows,feedback);
  if(!list.items.length)card.append(node('p','muted','No items yet. Use Edit to add one.'));
  return decisionReceipt(card,{key:'checklist:'+list.id,title:list.title,outcome:list.archived?'Archived':'Completed',terminal:!!list.archived||(list.items.length>0&&list.items.every(item=>item.state==='done'))});
}
function editChecklist(list){
  const d=modal('Edit checklist','planning-dialog checklist-edit-dialog'),form=node('form','planning-form'),title=field('List title',list.title,'input',{required:true,maxLength:200});
  const rows=node('div','planning-edit-items');let items=structuredClone(list.items);
  const render=()=>{
    rows.replaceChildren();
    items.forEach((item,index)=>{
      const row=node('div','planning-edit-item'),name=field('Item '+(index+1),item.title,'input',{required:true,maxLength:500});
      name.input.oninput=()=>item.title=name.input.value;row.append(name.label);
      const controls=node('div','planning-edit-controls');
      if(index>0)controls.append(iconButton('chevronUp','Move up',()=>{[items[index-1],items[index]]=[items[index],items[index-1]];render();}));
      if(index<items.length-1)controls.append(iconButton('chevronDown','Move down',()=>{[items[index+1],items[index]]=[items[index],items[index+1]];render();}));
      controls.append(iconButton('trash','Remove item '+(index+1),()=>{items.splice(index,1);render();}));row.append(controls);rows.append(row);
    });
  };
  render();
  const add=button('Add item',()=>{items.push({title:'',state:'pending',owner:'user',sources:[]});render();rows.lastElementChild?.querySelector('input')?.focus();},'outline-button');
  const archived=node('input');archived.type='checkbox';archived.checked=!!list.archived;const archiveLabel=node('label','planning-archive');archiveLabel.append(archived,document.createTextNode('Archive this list'));
  const save=button('Save',()=>{},'primary');save.onclick=null;save.type='submit';
  const feedback=planningFeedback(),footer=node('div','checklist-edit-footer');footer.append(button('Cancel',()=>d.close(),'subtle-button'),save);form.append(title.label,rows,add,archiveLabel,feedback,footer);d.append(form);
  form.onsubmit=async e=>{e.preventDefault();if(!form.reportValidity())return;save.disabled=true;const saved=await planningPatch('checklists',list,{title:title.input.value,items,archived:archived.checked},feedback);if(saved)d.close();else save.disabled=false;};
}
function reminderWhen(reminder){
  const date=new Date(reminder.run_at*1000),now=new Date(),zone=reminder.timezone;
  const day=d=>{const parts=new Intl.DateTimeFormat('en-US',{timeZone:zone,year:'numeric',month:'numeric',day:'numeric'}).formatToParts(d),part=k=>Number(parts.find(p=>p.type===k).value);return Date.UTC(part('year'),part('month')-1,part('day'));};
  const offset=(day(date)-day(now))/86400000;
  const dateLabel=offset===0?'Today':offset===1?'Tomorrow':date.toLocaleDateString([],{timeZone:zone,month:'short',day:'numeric',...(new Date(day(date)).getUTCFullYear()!==new Date(day(now)).getUTCFullYear()?{year:'numeric'}:{weekday:'short'})});
  const time=date.toLocaleTimeString([],{timeZone:zone,hour:'numeric',minute:'2-digit'});
  const zoneLabel=new Intl.DateTimeFormat([],{timeZone:zone,timeZoneName:'short'}).formatToParts(date).find(p=>p.type==='timeZoneName')?.value||zone;
  return {label:dateLabel+', '+time,zone:zone===Intl.DateTimeFormat().resolvedOptions().timeZone?'':zoneLabel,full:date.toLocaleString([],{timeZone:zone,dateStyle:'full',timeStyle:'short'})+' · '+zone};
}
function isProgressMember(m){
  return ['assistant','task_progress'].includes(m.kind)&&m.progress?.mode==='summaries'&&m.progress.phase==='commentary'&&m.progress.work_qualified!==false&&m.progress.run_id===m.run_id&&m.progress.group_id&&!m.status_notice;
}
// Tool use establishes ownership, not the need for a long-job disclosure.
// Use the recorded work span rather than queue age or a client-side timer, and
// retain an earned disclosure through partial refreshes of the same group.
function substantialProgress(items){
  const commentary=items.filter(m=>m.kind==='assistant'&&m.text?.trim());
  if(new Set(commentary.map(m=>m.seq)).size>=4||items.some(m=>m.progress?.marker&&Number.isInteger(m.progress.commentary_count)&&m.progress.commentary_count>=4))return true;
  if(items.some(m=>{const p=m.progress?.presentation;return Array.isArray(p?.stages)&&p.stages.length>=2&&p.stages.length<=8&&p.stages.every(s=>typeof s==='string'&&s.trim());}))return true;
  const evidence=items.map(m=>m.progress?.activity).filter(a=>a&&Number.isFinite(a.seconds)&&Number.isFinite(a.completed));
  // Older servers did not supply activity evidence. Preserve their persisted
  // disclosures instead of inventing a classification from message prose.
  if(!evidence.length)return true;
  return evidence.some(a=>a.seconds>=180&&a.completed>=3);
}
function progressGroups(messages,entry=null){
  const groups=new Map();
  for(const m of messages)if(isProgressMember(m)){const items=groups.get(m.progress.group_id)||[];items.push(m);groups.set(m.progress.group_id,items);}
  for(const [key,items] of groups){
    const persisted=items.find(m=>m.kind==='task_progress');
    if(persisted){groups.set(key,items.filter(m=>m.sender===persisted.sender));continue;}
    // Page boundaries may omit the original marker. The server supplies its
    // persisted identity; project a disclosure without changing history cursors.
    const source=items.find(m=>{const marker=m.progress.marker;return marker&&Number.isSafeInteger(marker.seq)&&marker.seq>0&&Number.isFinite(marker.created)&&typeof marker.run_id==='string'&&marker.run_id&&marker.sender===m.sender;});
    if(!source){groups.delete(key);continue;}
    const marker=source.progress.marker;
    const owned=items.filter(m=>m.sender===marker.sender);groups.set(key,owned);
    owned.unshift({seq:marker.seq,created:marker.created,sender:marker.sender,run_id:marker.run_id,kind:'task_progress',text:'',projectedProgress:true,progress:{...source.progress,run_id:marker.run_id,task_title:marker.task_title||source.progress.task_title}});
  }
  // Only validated, same-bot group members can supply work evidence.
  for(const [key,items] of groups){
    const substantial=substantialProgress(items);
    // The first three owned updates stay inline; the fourth gathers them once.
    if(!substantial&&!entry?.trackedProgressGroups?.has(key)){groups.delete(key);continue;}
    if(substantial&&entry){entry.trackedProgressGroups??=new Set();entry.trackedProgressGroups.add(key);while(entry.trackedProgressGroups.size>CHAT_WINDOW_SIZE)entry.trackedProgressGroups.delete(entry.trackedProgressGroups.values().next().value);}
  }
  return groups;
}
function taskPresentation(items,entry){
  entry.taskPresentations??=new Map();const key=items[0].progress.group_id;
  const candidate=items.map(m=>m.progress.presentation).filter(p=>p?.mode==='staged'&&p.promoted===true&&Array.isArray(p.stages)&&p.stages.length>=2&&p.stages.length<=8&&p.stages.every(s=>typeof s==='string'&&s.trim())&&Number.isInteger(p.current_stage)&&p.current_stage>=0&&p.current_stage<p.stages.length).at(-1);
  const saved=entry.taskPresentations.get(key);
  // An incomplete reconnect snapshot must not demote a verified tracker. Stage
  // progress is monotonic only for the same persisted plan; never infer steps.
  if(candidate){const same=saved&&JSON.stringify(saved.stages)===JSON.stringify(candidate.stages);entry.taskPresentations.set(key,{...candidate,current_stage:same?Math.max(saved.current_stage,candidate.current_stage):candidate.current_stage});}
  return entry.taskPresentations.get(key)||{mode:'compact'};
}
// Only persisted, same-conversation question links join a rendered task.
function taskQuestions(items,entry){
  const key=items[0].progress.group_id,seen=new Set();
  return (entry.messages||[]).filter(m=>{
    const q=m.question;
    if(!q||seen.has(q.id)||q.task_group_id!==key||(q.delivery_chat_id||q.chat_id)!==entry.id||!items.some(i=>i.sender===q.bot_id&&(i.run_id===q.run_id||i.run_id===q.continuation_run_id)))return false;
    seen.add(q.id);return true;
  });
}
// Review ownership requires a persisted task identity or an explicit activity anchor.
function taskReviewGroup(message,groups,chatId,messages=[]){
  // Delivery is part of the conversation. Keep the same email row visible
  // through approval, dispatch and outcome, even when its job is collapsed.
  if(message.connector_artifact?.email_send)return null;
  const review=message.connector_artifact||message.approval;
  if(!review)return null;
  if(review.chat_id&&review.chat_id!==chatId)return null;
  const runId=review.run_id||message.run_id,sender=review.bot_id||message.sender;
  if(!runId||!sender)return null;
  const key=review.task_group_id||message.progress?.group_id,anchor=review.progress_message_seq;
  if(!key&&!anchor&&message.approval&&Number.isSafeInteger(message.seq)){
    // Approval history has a persisted sequence. The nearest preceding task
    // member for this exact run and bot establishes its phase boundary.
    const prior=[...groups].flatMap(([group,items])=>items.filter(m=>m.sender===sender&&m.run_id===runId&&m.seq<=message.seq).map(m=>({group,seq:m.seq}))).sort((a,b)=>b.seq-a.seq);
    const owner=prior[0];if(!owner)return null;
    if(messages.some(m=>m.sender===sender&&m.run_id===runId&&m.seq>owner.seq&&m.seq<message.seq&&m.progress?.phase==='final_answer'))return null;
    return owner.group;
  }
  for(const [group,items] of groups){
    if(key?group!==key:!anchor)continue;
    if(items.some(m=>m.sender===sender&&m.run_id===runId&&(key||m.seq===anchor)))return group;
  }
  return null;
}
function attachTaskReview(row,key,trackers,pending=false){
  const tracker=key&&trackers.get(key);if(!tracker)return row;
  row.dataset.taskOwner=key;
  const identity=row.dataset.message||(row.dataset.approval&&'approval-'+row.dataset.approval)||(row.dataset.run&&'run-'+row.dataset.run);
  if(identity)row.dataset.taskReview=identity;
  // A disclosure can hide history, never an action the person still owes.
  if(pending){row.classList.add('task-attention');row.dataset.taskAttention=key;row.hidden=false;return row;}
  row.classList.add('task-owned-review');row.dataset.taskCommentary=key;
  row.hidden=!tracker.querySelector('details').open;return row;
}
// Only explicitly linked receipts enter the drawer. Proximity never establishes
// ownership, and a pending decision must remain visible outside collapsed work.
function taskConnectorMessages(items,entry){
  const key=items[0].progress.group_id,groups=new Map([[key,items]]),seen=new Set();
  return (entry.messages||[]).filter(m=>{
    const card=m.connector_artifact;
    if(!card||!card.id||seen.has(card.id)||['pending','changes_requested'].includes(card.status)||taskReviewGroup(m,groups,entry.id)!==key)return false;
    seen.add(card.id);return true;
  }).sort((a,b)=>a.seq-b.seq);
}
function taskConnectorDrawer(items,entry){
  const messages=taskConnectorMessages(items,entry);if(!messages.length)return null;
  const key=items[0].progress.group_id,notes=items.filter(m=>m.kind==='assistant'&&m.progress?.phase==='commentary');
  entry.taskConnectorOpen??=new Set();
  const drawer=node('details','task-connector-drawer');drawer.dataset.taskConnectorDrawer=key;drawer.dataset.connectorIds=messages.map(m=>m.connector_artifact.id).join(' ');drawer.open=entry.taskConnectorOpen.has(key);
  const heading=connectorBatchSummary(messages,'task-connector-heading');
  const body=node('div','task-connector-body'),batches=new Map();
  for(const m of messages){const anchor=m.connector_artifact.progress_message_seq;const batchKey=String(anchor||'unplaced');if(!batches.has(batchKey))batches.set(batchKey,[]);batches.get(batchKey).push(m);}
  for(const [anchor,calls] of batches){
    const note=notes.find(m=>String(m.seq)===anchor),marker=items.find(m=>String(m.seq)===anchor&&m.kind==='task_progress');
    // Use an actual update excerpt. No fabricated task stages or inferred
    // success ("after upload") when the saved update did not say that.
    const excerpt=note?plain(note.text||'').replace(/\s+/g,' ').trim():'';
    const label=excerpt?'After: '+(excerpt.length>88?excerpt.slice(0,87)+'…':excerpt):marker?'Before the first update':'Other linked calls';
    const batch=node('section','task-connector-batch');batch.dataset.connectorAnchor=anchor;
    const title=node('div','task-connector-batch-heading');title.append(node('span','',label),node('span','task-connector-batch-count',calls.length+' call'+(calls.length===1?'':'s')));
    if(excerpt)title.title=excerpt;
    const rows=node('div','task-connector-rows');
    for(const m of calls){const row=connectorMessage(m,entry.id);conversationRenderSignatures.set(row,conversationSignature(row));rows.append(row);}
    batch.append(title,rows);body.append(batch);
  }
  drawer.append(heading,body);animateChatDisclosure(drawer,body);
  heading.addEventListener('click',()=>{const opening=!drawer.open||drawer.classList.contains('is-collapsing');opening?entry.taskConnectorOpen.add(key):entry.taskConnectorOpen.delete(key);},{capture:true});
  // Retain the disclosure and real connector cards across refreshes, arrivals
  // and revision changes. Their action closures must keep current revisions.
  drawer.syncTaskConnectors=fresh=>{
    drawer.dataset.connectorIds=fresh.dataset.connectorIds;
    patchConversationText(heading,fresh.querySelector(':scope>summary'));
    const old=new Map([...body.children].map(n=>[n.dataset.connectorAnchor,n])),keep=[];
    for(const next of fresh.querySelector('.task-connector-body').children){
      const previous=old.get(next.dataset.connectorAnchor);
      if(previous){patchConversationText(previous.querySelector('.task-connector-batch-heading'),next.querySelector('.task-connector-batch-heading'));reconcileConversation(previous.querySelector('.task-connector-rows'),next.querySelector('.task-connector-rows'),false);keep.push(previous);}
      else keep.push(next);
    }
    for(const child of [...body.children])if(!keep.includes(child))child.remove();
    let cursor=body.firstChild;for(const child of keep){if(child===cursor){cursor=cursor.nextSibling;continue;}body.insertBefore(child,cursor);}
    drawer.refreshDisclosure?.();
  };
  return drawer;
}
function focusTaskQuestion(id){
  const receipt=$('content').querySelector('[data-task-question="'+CSS.escape(id)+'"]');
  const target=receipt?.hidden?$('content').querySelector('[data-progress-group="'+CSS.escape(receipt.dataset.taskCommentary||'')+'"]>details>summary'):receipt?.querySelector(':scope>summary');
  target?.focus({preventScroll:true});
}
function reopenTaskQuestion(q,entry){
  const mode=questionComposerMode();if(mode&&mode.q.id!==q.id)leaveQuestionComposer();
  const model=trayState.get(entry.id)||{};model.key='question:'+q.id;model.minimized=false;trayState.set(entry.id,model);
  entry.questionReturn=q.id;renderRequestTray({id:entry.id},entry);
  const card=$('request-tray').querySelector('[data-question-id="'+CSS.escape(q.id)+'"]');
  if(card){card.focus({preventScroll:true});card.scrollIntoView({block:'nearest',behavior:'instant'});}
  state.chatKey='';void renderChat(true,'cached');
}
function taskQuestionReceipt(m,entry,key,taskStarted){
  const q={...m.question,question:decisionText(m.question.question),context:decisionText(m.question.context),answer:decisionText(m.question.answer)},pending=q.status==='pending',answered=q.status==='answered',outcome=pending?'Waiting for your answer':answered?'You chose: '+q.answer:q.status==='dismissed'?'Dismissed without an answer.':'This question was cancelled.';
  entry.questionDetails??=new Set();
  const receipt=node('details','task-question-receipt');receipt.dataset.taskQuestion=q.id;receipt.dataset.message=String(m.seq);receipt.open=!pending&&entry.questionDetails.has(q.id);
  const heading=node('summary','task-question-heading'),glyph=node('span','task-question-glyph',answered?'✓':'?'),text=node('span','task-question-title',q.question),chevron=node('span','task-question-chevron','›');glyph.setAttribute('aria-hidden','true');chevron.setAttribute('aria-hidden','true');heading.append(glyph,text,chevron);
  heading.setAttribute('aria-label',(pending?'Question waiting for your answer: ':answered?'Answered question: ':'Question: ')+q.question+'. '+outcome);
  const detail=node('div','task-question-detail');detail.id='task-question-detail-'+encodeURIComponent(q.id);
  const trayModel=trayState.get(entry.id),dockOpen=!trayModel?.minimized&&(!trayModel?.key||trayModel.key==='question:'+q.id);
  heading.setAttribute('aria-controls',pending?'question-card-'+encodeURIComponent(q.id):detail.id);heading.setAttribute('aria-expanded',String(pending?dockOpen:receipt.open));
  if(Number.isFinite(q.created)&&taskStarted>0&&q.created>=taskStarted)heading.append(node('span','progress-update-time task-question-time',elapsedTime(q.created-taskStarted)));
  const answer=node('div','task-question-answer');
  if(answered){answer.append(node('span','muted','You chose: '),node('span','',q.answer));}
  else answer.textContent=pending?'Needs your answer · '+(dockOpen?'Answer above composer':'Select to answer'):outcome;
  answer.classList.toggle('muted',!answered);
  detail.append(node('p','',q.question));if(q.context)detail.append(node('p','',q.context));
  if(answered){detail.append(node('p','',q.answer));if(q.answered_at>0)detail.append(node('p','muted','Answered at '+new Date(q.answered_at*1000).toLocaleTimeString([],{timeZone:botTimezone(),hour:'numeric',minute:'2-digit'})));}else if(!pending)detail.append(node('p','',outcome));
  heading.append(answer);receipt.append(heading,detail);
  if(pending)heading.onclick=e=>{e.preventDefault();reopenTaskQuestion(q,entry);};
  else {
    animateChatDisclosure(receipt,detail);
    heading.addEventListener('click',()=>{
      const opening=!receipt.open||receipt.classList.contains('is-collapsing');
      opening?entry.questionDetails.add(q.id):entry.questionDetails.delete(q.id);
      // Receipt expansion is independent of the activity tracker.
      heading.setAttribute('aria-expanded',String(opening));
    },{capture:true});
  }
  return readableDecision(receipt);
}
function appendProgressTimestamp(content,m,entry,run){
  if(!Number.isFinite(m.created)||m.created<=0)return;
  entry.progressTimePins??=new Set();
  const date=new Date(m.created*1000),stamp=node('span','progress-update-time'),clock=node('time','progress-update-clock','('+date.toLocaleTimeString([],{timeZone:botTimezone(),hour:'numeric',minute:'2-digit'})+')');
  clock.dateTime=date.toISOString();const fullDate=date.toLocaleString([],{timeZone:botTimezone(),dateStyle:'full',timeStyle:'short'});clock.setAttribute('aria-label',fullDate);clock.title=fullDate;
  const started=[run?.progress_started,run?.created].find(value=>Number.isFinite(value)&&value>0);
  if(started&&started<=m.created){const key=String(m.seq),elapsed=elapsedTime(m.created-started),toggle=button(elapsed,()=>{},'progress-update-time-toggle');toggle.setAttribute('aria-label',elapsed+' after task start. '+fullDate+'. Toggle timestamp.');
    const paint=()=>{const pinned=entry.progressTimePins.has(key);stamp.dataset.pinned=String(pinned);toggle.setAttribute('aria-pressed',String(pinned));};
    toggle.onclick=()=>{if(!toggle.isConnected||currentConversationId()!==entry.id)return;entry.progressTimePins.has(key)?entry.progressTimePins.delete(key):entry.progressTimePins.add(key);paint();};paint();stamp.append(toggle);
  }else stamp.dataset.pinned='true';
  stamp.append(clock);const last=content.lastElementChild;(last?.tagName==='P'?last:content).append(document.createTextNode(' '),stamp);
}
function setTaskCommentaryExpanded(key,expanded,animate=true){
  const rows=[...$('content').querySelectorAll('[data-task-commentary-block], [data-task-commentary]')].filter(n=>(n.dataset.taskCommentaryBlock===key||n.dataset.taskCommentary===key)&&!n.parentElement.closest('[data-task-commentary-block]'));
  setTaskCommentaryRowsExpanded(rows,key,expanded,animate);
}
function setTaskCommentaryRowExpanded(row,key,expanded,animate=true){
  setTaskCommentaryRowsExpanded([row],key,expanded,animate);
}
function setTaskCommentaryRowsExpanded(rows,key,expanded,animate){
  // Reveal and measure the whole disclosure in batches. Interleaving a hidden
  // write with the next row's geometry read forces a full chat layout per update.
  const moving=rows.filter(row=>row.finishTaskCommentary||row.hidden===expanded);
  if(!moving.length)return;
  const animated=animate&&motionAllowed(),focus=!expanded&&moving.some(row=>row.contains(document.activeElement));
  const states=moving.map(row=>{
    const tween=animated&&!row.classList.contains('task-owned-review');
    const style=tween&&!row.hidden?getComputedStyle(row):null;
    return {row,tween,height:tween&&!row.hidden?row.getBoundingClientRect().height:0,opacity:style?.opacity||0,margin:style?.marginBlock||'0px'};
  });
  for(const {row,tween} of states){row.finishTaskCommentary?.();row.hidden=tween?false:!expanded;}
  for(const state of states)if(state.tween){
    state.target=expanded?state.row.getBoundingClientRect().height:0;
    state.targetMargin=expanded?getComputedStyle(state.row).marginBlock:'0px';
  }
  if(focus)$('content').querySelector('[data-progress-group="'+CSS.escape(key)+'"]>details>summary')?.focus({preventScroll:true});
  for(const {row,tween,height,opacity,margin,target,targetMargin} of states){
    if(!tween)continue;
    row.style.overflow='hidden';
    const motion=row.animate([{height:height+'px',opacity,marginBlock:margin},{height:target+'px',opacity:expanded?1:0,marginBlock:targetMargin}],{duration:220,easing:'cubic-bezier(.22,1,.36,1)',fill:'both'});
    const finish=()=>{motion.cancel();row.hidden=!expanded;row.style.removeProperty('overflow');delete row.finishTaskCommentary;delete row.refreshTaskCommentary;};
    const control=trackMotion(motion,220,finish);row.finishTaskCommentary=()=>control.finish();row.refreshTaskCommentary=()=>setTaskCommentaryRowExpanded(row,key,expanded);
  }
}
function cancelProgressCompletion(group){
  const pending=group._progressCompletion;
  if(pending){cancelAnimationFrame(pending.frame);clearTimeout(pending.timer);group._progressCompletion=null;}
  group._progressRevision=(group._progressRevision||0)+1;
}
function scheduleProgressCompletion(group,requested){
  const entry=group._progressEntry,key=group.dataset.progressGroup,runId=group._progressRunId,prior=group._progressCompletion;
  const continuing=prior&&prior.entry===entry&&prior.key===key&&prior.runId===runId;
  // Refresh replaces the render revision, but must not postpone a pending close.
  const deadline=continuing?prior.deadline:performance.now()+32;
  cancelProgressCompletion(group);
  if(!(requested||continuing)||group.dataset.progressFinished!=='true')return;
  const revision=group._progressRevision,pending={entry,key,runId,deadline,frame:0,timer:0};
  group._progressCompletion=pending;
  const finish=()=>{
    if(group._progressCompletion!==pending||group._progressRevision!==revision)return;
    cancelProgressCompletion(group);
    const details=group.querySelector('.summary-progress-disclosure'),body=details?.querySelector('.summary-progress-body');
    if(!group.isConnected||group._progressEntry!==entry||group.dataset.progressGroup!==key||group._progressRunId!==runId||group.dataset.progressFinished!=='true'||entry.progressOpen.has(key)||!details?.open||details.classList.contains('is-collapsing'))return;
    const summary=details.querySelector('summary');
    if(body.contains(document.activeElement))summary.focus({preventScroll:true});
    setTaskCommentaryExpanded(key,false);
    summary.onclick({preventDefault(){}});
  };
  pending.frame=requestAnimationFrame(finish);
  // A delayed/abandoned frame must not strand an automatic completion request.
  // 32ms plus the existing 320ms disclosure fallback stays within its 400ms bound.
  pending.timer=setTimeout(finish,Math.max(0,deadline-performance.now()));
}
// Keep live activity in the owning task header; never borrow another run's
// status just because it belongs to the same bot.
function updateTaskStatus(label){
  const runId=label.dataset.taskStatusRun,run=state.allRuns.find(r=>r.id===runId)||state.details.get(runId)?.run;
  const activity=run&&liveActivity(run.bot_id),current=activity?.run_id===runId;
  let text=label.dataset.taskStatusFixed||label.dataset.taskStatusFallback||'Working';
  if(!label.dataset.taskStatusFixed&&current){
    text=activity.label||text;
    if(run.status==='running'&&activity.provider_retry?.phase==='retrying'&&activity.provider_retry.scope!=='routine')text=`Connection issue - retrying (${activity.provider_retry.attempt}/5)`;
    if(activityConnectionLost())text='Connection lost · last known: '+text;
  }
  const stale=state.activityReadAt&&(Date.now()-state.activityReadAt)/1000>15;
  if(current&&activity.model_progress_state==='writing'&&!label.dataset.taskStatusFixed)text=label.querySelector('.work-caption')?.textContent||label.dataset.taskStatusFallback||'Working';
  settleWorkPresentation(label,text,'avatar',!!label.dataset.taskStatusFixed||stale||activityConnectionLost()||run?.status!=='running'||activity?.provider_retry?.phase==='retrying');
  label.classList.toggle('working-glimmer',run?.status==='running'&&!label.dataset.taskStatusFixed&&!stale&&!activityConnectionLost()&&!(current&&(activity.awaiting||activity.offline||activity.reconnecting||activity.provider_retry?.phase==='retrying'&&activity.provider_retry.scope!=='routine')));
  label.title=text;
}
function taskUpdateTools(items,entry,key,started){
  if(!items.length)return null;
  entry.progressToolOpen??=new Set();
  const details=node('details','task-update-tools'),summary=node('summary','task-update-tools-heading');
  const count=items.reduce((n,item)=>n+(Number(item.count)||1),0),failed=items.reduce((n,item)=>n+(item.failed?(Number(item.count)||1):0),0);
  const labels=[...new Set(items.map(item=>item.label))];
  summary.append(node('span','task-update-tools-chevron','›'),node('span','', (labels.length===1?labels[0]:'Recorded work')+' · '+count+' call'+(count===1?'':'s')+(failed?' · '+failed+' failed':'')));
  const body=node('div','task-update-tools-body');
  for(const item of items){const row=node('div','task-update-tool');row.append(node('span','',item.label+' · '+(Number(item.count)||1)+' call'+(Number(item.count)===1?'':'s')+(item.failed?' · Failed':'')));if(started&&item.created>=started)row.append(node('span','task-update-tool-time',elapsedTime(item.created-started)));body.append(row);}
  details.open=entry.progressToolOpen.has(key);details.append(summary,body);animateChatDisclosure(details,body);
  summary.addEventListener('click',()=>{const opening=!details.open||details.classList.contains('is-collapsing');opening?entry.progressToolOpen.add(key):entry.progressToolOpen.delete(key);},{capture:true});
  return details;
}
function summaryProgress(items,entry,runs,ownedWaits=[],ownsRun=()=>true){
  const first=items.find(m=>m.kind==='task_progress'),key=first.progress.group_id,brief=!substantialProgress(items)&&!entry.trackedProgressGroups?.has(key),presentation=taskPresentation(items,entry),staged=presentation.mode==='staged',questions=taskQuestions(items,entry);
  const rootRun=runs.find(r=>r.id===first.run_id)||state.allRuns.find(r=>r.id===first.run_id)||state.details.get(first.run_id)?.run;
  const memberRuns=[...new Set([...items.map(m=>m.run_id),...questions.map(m=>m.question.continuation_run_id).filter(Boolean)])];
  const currentRunId=memberRuns.at(-1)||first.run_id,run=[...runs,...state.allRuns].find(r=>r.id===currentRunId)||state.details.get(currentRunId)?.run;
  const activity=items.map(m=>m.progress.activity).filter(Boolean).at(-1);
  const phaseFinal=entry.messages.findLast(m=>m.progress?.group_id===key&&m.progress.phase==='final_answer'&&m.run_id===currentRunId);
  const projectedWait=entry.waitingStates?.find(w=>w.run_id===currentRunId),humanWait=projectedWait?.reasons?.some(w=>['approval','user','question'].includes(w.kind));
  const waiting=entry.waitingStates?!!humanWait:questions.some(m=>m.question.status==='pending');
  entry.progressOpen??=new Set();entry.progressClosed??=new Set();entry.taskTerminalRuns??=new Map();
  // Terminal state is sticky for this phase. A delayed reconnect snapshot must
  // not resurrect it; an explicit continuation has its own live run evidence.
  const terminalKey=JSON.stringify([key,currentRunId]),terminal=entry.taskTerminalRuns.get(terminalKey),endedEvent=state.details.get(run?.id)?.events?.findLast(e=>e.kind==='run_finished');
  const finished=!waiting&&(!!terminal||!!phaseFinal||!!(run&&!active(run)&&run.status!=='queued'));
  // Parent-only history pages must not erase a child's terminal receipt. Keep
  // recent phase/run pairs within the existing conversation-window bound.
  if(finished){
    entry.taskTerminalRuns.delete(terminalKey);
    entry.taskTerminalRuns.set(terminalKey,terminal||{id:currentRunId,status:['completed','failed','cancelled','interrupted'].includes(run?.status)?run.status:phaseFinal?'completed':run?.status,ended:phaseFinal?.created||endedEvent?.created||activity?.last_at||items.at(-1).created});
    while(entry.taskTerminalRuns.size>CHAT_WINDOW_SIZE)entry.taskTerminalRuns.delete(entry.taskTerminalRuns.keys().next().value);
  }
  // A terminal update must not close history the reader explicitly opened.
  // A persisted marker retains a compact completion receipt without inventing stages.
  const group=node('article','summary-progress task-activity '+(staged?'task-staged':'task-compact')+(brief?' brief-progress':' task-gather'));group.dataset.message=String(first.seq);group.dataset.scrollMessages=items.map(m=>String(m.seq)).join(' ');group.dataset.progressGroup=key;group.dataset.activityCreated=String(first.created||0);group.dataset.progressFinished=String(finished);
  if(first.projectedProgress){group.dataset.message='progress:'+key;group.dataset.scrollMessages=items.filter(m=>!m.projectedProgress).map(m=>String(m.seq)).join(' ');}
  const previous=[...$('content').querySelectorAll('[data-progress-group]')].find(n=>n.dataset.progressGroup===key),manual=entry.progressOpen.has(key);
  const completing=finished&&!manual&&previous?.dataset.progressFinished==='false'&&previous.querySelector('details')?.open&&!previous.querySelector('details').classList.contains('is-collapsing');
  group._progressCompleting=completing;group._progressEntry=entry;group._progressRunId=currentRunId;
  const details=node('details','summary-progress-disclosure');details.open=completing||manual||(staged&&!finished&&!entry.progressClosed.has(key));
  const title=node('summary','summary-progress-heading'),bot=state.bots.find(b=>b.id===first.sender);
  const chevron=node('span','summary-progress-chevron','⌄');chevron.setAttribute('aria-hidden','true');title.append(chevron);
  if(bot)group.style.setProperty('--activity-bot-color',portrait(bot).color||'var(--line)');
  if(bot&&!brief){
    // A completed receipt belongs to this task, not the bot's next activity.
    const avatar=finished?stillMessageAvatar(bot):buddy(bot,32);
    avatar.classList.add('summary-progress-avatar');
    avatar.setAttribute('aria-hidden','true');title.append(avatar,node('span','summary-progress-author',bot.name));
  }
  const status=finished?({completed:'Finished',failed:'Failed',cancelled:'Stopped',interrupted:'Interrupted'}[(terminal?.status||run?.status)]||'Finished'):!run?'Recorded activity':humanWait?projectedWait.label:(waiting||run?.status==='awaiting_user')?(pendingHumanTask(run.bot_id)?.run_id===run.id?'Needs you':'Waiting for your answer'):(run?.status==='cancelling'||stoppingTasks.has(run?.id))?'Stopping':run?.status==='awaiting_approval'?'Waiting for your approval':run?.status==='queued'?'Queued':null;
  const live=!finished&&run&&(active(run)||run.status==='queued')&&ownsRun(run.id,run.bot_id,key);
  const waits=live&&!brief?ownedWaits.filter(w=>w.parent_run_id===currentRunId):[];
  group._progressWaits=waits;
  const helpers=[...new Set(waits.map(w=>w.bot_id))].map(id=>state.bots.find(b=>b.id===id)).filter(Boolean);
  const waitingLabel=helpers.length?'Waiting on '+helpers.map(b=>b.name).join(', '):'';
  const phase={preparing:'Preparing the next action',thinking:'Thinking through the next step',writing:'Writing a response',waiting:'Waiting for the model'}[activity?.phase];
  const current=activity?.current?.label||activity?.current_label;
  const taskName=(first.progress.task_title||rootRun?.task_title||'').trim();
  const label=brief?'Activity':staged?(taskName||'Task progress'):finished?(taskName||status):(taskName||current||phase||'Activity');
  const task=node('span','summary-progress-task'),text=node('span','summary-progress-name',label);task.title=label;task.append(text);title.append(task);
  const started=[rootRun?.progress_started,rootRun?.created].find(value=>Number.isFinite(value)&&value>0);
  const ended=terminal?.ended||phaseFinal?.created||(finished?(endedEvent?.created||activity?.last_at||items.at(-1).created):run?Math.floor(Date.now()/1000):(activity?.last_at||items.at(-1).created));
  if(!brief&&started&&ended>=started){const timer=node('span','muted small summary-progress-time',elapsedTime(ended-started));if(!finished&&run)timer.dataset.groupStarted=String(started);title.append(timer);}
  if(live&&!brief){
    group.dataset.taskStatus='live';
    const stateLabel=node('span','muted small summary-progress-count summary-progress-live-status');
    stateLabel.dataset.taskStatusRun=run.id;
    stateLabel.dataset.taskStatusFixed=status||waitingLabel||'';
    const latestUpdate=items.findLast(m=>m.kind==='assistant'&&m.progress?.phase==='commentary'&&m.run_id===currentRunId);
    stateLabel.dataset.taskStatusFallback=current||phase||plain(latestUpdate?.text||'').slice(0,320)||(staged?presentation.stages[presentation.current_stage]:'Working');
    updateTaskStatus(stateLabel);stateLabel.prepend(workPulse());title.append(stateLabel);
    // Only staged work has a real position. An indeterminate job keeps its
    // live status without an invented percentage or a ticking progress bar.
    if(staged&&presentation.stages.length>1){
      const meter=node('progress','summary-progress-stages');
      meter.max=presentation.stages.length;meter.value=presentation.current_stage+1;
      meter.setAttribute('aria-label','Current stage');
      meter.setAttribute('aria-valuetext','Stage '+meter.value+' of '+meter.max);
      title.append(meter);
    }
  }else if(!brief)title.append(node('span','muted small summary-progress-count summary-progress-live-status',status||(staged?presentation.stages[presentation.current_stage]:'Recorded activity')));
  const body=node('div','summary-progress-body');
  const connectorDrawer=taskConnectorDrawer(items,entry);if(connectorDrawer)body.append(connectorDrawer);
  if(staged){const stages=node('ol','task-stages');stages.setAttribute('aria-label','Task stages');presentation.stages.forEach((label,index)=>{const stage=node('li','task-stage',label);if(index<presentation.current_stage)stage.dataset.state='done';else if(index===presentation.current_stage){stage.dataset.state=finished?'ended':'current';stage.setAttribute('aria-current','step');if(finished)stage.setAttribute('aria-label',label+' · '+status);}else stage.dataset.state='pending';stages.append(stage);});body.append(stages);}
  const receipt=node('div','summary-progress-activity');receipt.setAttribute('aria-label','Recorded activity');
  const narration=items.filter(m=>m.kind==='assistant'&&m.progress?.phase==='commentary');
  // New servers supply exact milestone ownership. Legacy history keeps an honest
  // compact receipt instead of pretending its four recent groups are a timeline.
  const timeline=Array.isArray(activity?.timeline)?activity.timeline:null;
  const unplaced=timeline?timeline.filter(item=>!narration.some(m=>m.seq===item.message_seq)):(activity?.recent||[]);
  const tools=taskUpdateTools(unplaced,entry,key+':unplaced',started);if(tools)receipt.append(tools);
  if(activity?.timeline_omitted)receipt.append(node('div','muted small',activity.timeline_omitted+' earlier calls · see task details'));
  if(!timeline&&activity)receipt.append(node('div','muted small',Number(activity.completed||0)+' completed calls'+(activity.failed?' · '+activity.failed+' failed':'')));
  if(receipt.children.length)body.append(receipt);
  details.append(title,body);group.append(details);
  if(live&&bot&&!brief)group.append(taskStopButton(bot,run,'stop'));
  animateChatDisclosure(details,body);
  title.addEventListener('click',()=>{cancelProgressCompletion(group);const opening=!details.open||details.classList.contains('is-collapsing');if(opening){entry.progressOpen.add(key);entry.progressClosed.delete(key);}else{entry.progressOpen.delete(key);entry.progressClosed.add(key);}setTaskCommentaryExpanded(key,opening);},{capture:true});
  for(const event of ['pointerdown','keydown'])group.addEventListener(event,()=>cancelProgressCompletion(group),{capture:true});
  scheduleProgressCompletion(group,completing);
  return group;
}
async function dismissReminder(reminder,feedback,focusedCard=null){
  const saved=await planningPatch('reminders',reminder,{dismiss:true},feedback,async saved=>{
    const animations=[];
    for(const previous of document.querySelectorAll('.reminder-card[data-reminder="'+CSS.escape(reminder.id)+'"]')){
      const height=previous.getBoundingClientRect().height,focused=previous===focusedCard||previous.contains(document.activeElement),next=reminderCard(saved);
      const pager=previous.querySelector('.notice-pager');if(pager)next.append(pager);
      previous.replaceWith(next);
      if(focused){next.tabIndex=-1;next.focus({preventScroll:true});}
      const end=next.getBoundingClientRect().height;
      if(motionAllowed()&&height>end){
        next.style.overflow='hidden';
        const motion=next.animate([{height:height+'px'},{height:end+'px'}],{duration:240,easing:'cubic-bezier(.22,1,.36,1)'});
        animations.push(motion.finished.catch(()=>{}).finally(()=>{next.style.overflow='';}));
      }
    }
    await Promise.all(animations);
  });
  // The confirmed refresh may replace the receipt focused by the animation.
  // Restore only a lost focus; never take it from another user-selected control.
  if(saved&&focusedCard&&document.activeElement===document.body){
    const receipt=$('content').querySelector('.reminder-dismissed[data-reminder="'+CSS.escape(reminder.id)+'"]');
    if(receipt){receipt.tabIndex=-1;receipt.focus({preventScroll:true});}
  }
  return saved;
}
function reminderReceipt(reminder,delivered,entry){
  entry.reminderDetails??=new Set();
  const status=reminder.dismissed_at?'Dismissed':({cancelled:'Cancelled',paused:'Paused',delivered:'Delivered'}[reminder.status]||'');
  const details=node('details','activity-reminder'),heading=node('summary','activity-reminder-heading'),back=node('span','activity-reminder-back');
  back.append(activityArrow(-1));
  heading.append(back,icon('bell',18),node('span','activity-reminder-title',reminder.message),node('span','activity-reminder-when',(status?status+' · ':'')+reminderWhen(reminder).label));
  details.dataset.reminderStatus=status.toLowerCase();
  heading.setAttribute('aria-label',(status?status+' reminder: ':'Reminder: ')+reminder.message+', '+reminderWhen(reminder).full);
  const body=node('div','activity-reminder-body');body.append(reminderCard(reminder,delivered));
  details.open=entry.reminderDetails.has(reminder.id);details.append(heading,body);animateChatDisclosure(details,body);
  heading.addEventListener('click',()=>{const opening=!details.open||details.classList.contains('is-collapsing');opening?entry.reminderDetails.add(reminder.id):entry.reminderDetails.delete(reminder.id);},{capture:true});
  return details;
}
function reminderCard(reminder,delivered=false){
  if(reminder.dismissed_at){
    const card=node('section','planning-card reminder-card reminder-dismissed'),when=reminderWhen(reminder);
    card.dataset.reminder=reminder.id;card.dataset.status='dismissed';
    card.setAttribute('aria-label','Dismissed reminder: '+reminder.message+', '+when.full);
    const text=node('span','reminder-dismissed-text',reminder.message),time=node('time','reminder-dismissed-time',when.label);
    text.title=reminder.message;time.dateTime=new Date(reminder.run_at*1000).toISOString();time.title=when.full;
    card.append(icon('check',13),text,time);return card;
  }
  const card=node('section','planning-card reminder-card'),feedback=planningFeedback(),when=reminderWhen(reminder);card.dataset.reminder=reminder.id;card.dataset.status=reminder.status;
  const title=delivered?'Reminder':reminder.status==='pending'?'Reminder set':`Reminder ${reminder.status}`;
  card.setAttribute('aria-label',title+', '+when.label);
  card.append(node('h3','reminder-accessible-title',title));
  const meta=node('div','reminder-meta'),schedule=node('div','reminder-schedule'),time=node('time','reminder-time',when.label);time.dateTime=new Date(reminder.run_at*1000).toISOString();time.title=when.full;
  schedule.append(icon('bell',15),time);
  if(when.zone){const zone=node('span','reminder-zone',when.zone);zone.title=reminder.timezone;schedule.append(zone);}
  if(delivered||reminder.status!=='pending')schedule.append(node('span','reminder-status',delivered||reminder.status==='delivered'?'Delivered':reminder.status==='cancelled'?'Cancelled':reminder.status==='paused'?'Paused':reminder.status));
  meta.append(schedule);
  if(delivered||reminder.status==='delivered'){
    const actions=node('div','reminder-actions'),dismiss=button('Dismiss',()=>{},'subtle-button small-button');
    dismiss.onclick=()=>{
      // perform() disables its control before calling the action, which blurs
      // it in Chromium. Capture the keyboard destination before that boundary.
      const focusedCard=card.contains(document.activeElement)?card:null;
      return perform(()=>dismissReminder(reminder,feedback,focusedCard),dismiss);
    };
    actions.append(dismiss);meta.append(actions);
  }else{
    const actions=node('div','reminder-actions');actions.append(button(reminder.status==='cancelled'?'Reschedule':'Edit',()=>editReminder(reminder),'subtle-button small-button'));
    if(reminder.status!=='cancelled')actions.append(button('Cancel',async()=>{await planningPatch('reminders',reminder,{cancel:true},feedback);},'subtle-button small-button'));
    meta.append(actions);
  }
  const excerpt=node('p','reminder-message',reminder.message);excerpt.classList.add('notice-excerpt');card.append(meta,excerpt);
  if(reminder.message.length>180||reminder.sources?.length){const details=node('details','notice-details');details.append(node('summary','','Details'),node('p','reminder-message',reminder.message),planningSources(reminder.sources));card.append(details);}
  if(delivered&&reminder.delivered_at-reminder.run_at>60)card.append(node('p','muted small','Delivered after its scheduled time when the server and conversation were available.'));
  if(reminder.status==='paused')card.append(node('p','muted small','Paused after transfer. Edit to choose a future delivery time.'));
  card.append(feedback);return card;
}
function editReminder(reminder){
  const resuming=['cancelled','paused'].includes(reminder.status),d=modal(resuming?'Reschedule reminder':'Edit reminder','planning-dialog reminder-edit-dialog'),form=node('form','reminder-edit-form');
  const heading=d.querySelector('h2');heading.prepend(icon('bell',16));
  const message=field('Remind me to',reminder.message,'textarea',{required:true,maxLength:2000,rows:1,placeholder:'What would you like to remember?'});
  message.label.className='reminder-edit-message';message.input.setAttribute('aria-label','Remind me to');
  const when=node('section','reminder-edit-when'),label=node('h3','','When'),quick=node('div','reminder-date-shortcuts');quick.setAttribute('aria-label','Quick dates');
  const [initialDate,initialTime]=(reminder.local_time||localDateInput(new Date(),reminder.timezone)).split('T');
  const date=field('Date',initialDate,'input',{type:'date',required:true}),time=field('Time',initialTime?.slice(0,5)||'09:00','input',{type:'time',required:true,step:60});
  const timing=node('div','reminder-edit-timing');timing.append(date.label,time.label);
  const zones=[...new Set([reminder.timezone,'UTC',...(Intl.supportedValuesOf?.('timeZone')||['America/New_York','Europe/London','Asia/Tokyo'])])].filter(Boolean);
  const zoneName=z=>z==='UTC'?'UTC':z.split('/').at(-1).replaceAll('_',' ')+' · '+z.split('/').slice(0,-1).join(' / ').replaceAll('_',' ');
  const zone=select(zones.map(z=>[z,zoneName(z)]),reminder.timezone);zone.setAttribute('aria-label','Time zone');zone.dataset.searchable='true';zone.dataset.searchPlaceholder='Search time zones…';zone.dataset.searchEmpty='No matching time zones';
  const zoneRow=node('label','reminder-edit-zone','Time zone');zoneRow.append(zone);zoneRow.hidden=true;
  const zoneInfo=node('div','reminder-zone-info'),zoneText=node('span'),changeZone=button('Change',()=>{zoneRow.hidden=false;zoneInfo.hidden=true;changeZone.setAttribute('aria-expanded','true');zone.focus({preventScroll:true});},'subtle-button');changeZone.setAttribute('aria-label','Change time zone');changeZone.setAttribute('aria-expanded','false');zoneInfo.append(zoneText,changeZone);
  const preview=node('p','reminder-edit-preview');preview.setAttribute('aria-live','polite');
  const feedback=planningFeedback(),actions=node('div','reminder-edit-actions'),cancel=button('Cancel',()=>d.close(),'subtle-button'),save=button(resuming?'Reschedule':'Save reminder',()=>{},'primary');save.onclick=null;save.type='submit';
  actions.append(cancel,save);if(reminder.status==='paused')when.append(node('p','reminder-edit-preview','Paused after transfer. Choose a time to resume.'));when.append(label,quick,timing,preview,zoneInfo,zoneRow);form.append(message.label,when,feedback,actions);d.append(form);
  // Calendar shortcuts use the selected zone's civil date, never a 24-hour
  // duration: crossing a daylight-saving boundary must not change the day.
  const quickDate=days=>{const today=localDateInput(new Date(),zone.value).slice(0,10),civil=new Date(today+'T12:00:00Z');civil.setUTCDate(civil.getUTCDate()+days);return civil.toISOString().slice(0,10);};
  for(const [text,days] of [['Today',0],['Tomorrow',1],['Next week',7]]){const b=button(text,()=>{date.input.value=quickDate(days);feedback.hidden=true;update();},'subtle-button');b.dataset.days=days;quick.append(b);}
  // Resolve only a unique local minute for the preview. The server remains
  // authoritative and rejects nonexistent or ambiguous daylight-saving times.
  function scheduledInstant(){
    const local=date.input.value+'T'+time.input.value,civil=Date.parse(local+':00Z');if(!Number.isFinite(civil))return null;
    const offsets=[-36,0,36].map(hours=>{const sample=civil+hours*3600000;return Date.parse(localDateInput(new Date(sample),zone.value)+':00Z')-sample;});
    const matches=[...new Set(offsets)].map(offset=>new Date(civil-offset)).filter(instant=>localDateInput(instant,zone.value)===local);
    return matches.length===1?matches[0]:null;
  }
  function update(){
    message.input.setCustomValidity(message.input.value.trim()?'':'Enter a reminder.');
    for(const b of quick.children)b.setAttribute('aria-pressed',String(date.input.value===quickDate(Number(b.dataset.days))));
    const instant=scheduledInstant(),past=instant&&instant.getTime()<=Date.now(),invalid=!instant;
    save.disabled=past||invalid||!message.input.value.trim();
    const abbreviation=new Intl.DateTimeFormat([],{timeZone:zone.value,timeZoneName:'short'}).formatToParts(instant||new Date()).find(p=>p.type==='timeZoneName')?.value||'';
    zoneText.textContent='Time zone: '+zoneName(zone.value).split(' · ')[0]+(abbreviation&&abbreviation!==zoneName(zone.value)?' ('+abbreviation+')':'');
    preview.classList.toggle('is-warning',!!past||invalid);
    if(past)preview.textContent='That time has already passed. Choose a future time.';
    else if(invalid)preview.textContent=date.input.value&&time.input.value?'This time is skipped or repeated by the clock change. Choose another time.':'Choose a date and time.';
    else{preview.textContent=instant.toLocaleString([],{timeZone:zone.value,weekday:'short',month:'short',day:'numeric',...(date.input.value.slice(0,4)!==localDateInput(new Date(),zone.value).slice(0,4)?{year:'numeric'}:{}),hour:'numeric',minute:'2-digit'});if(zone.value!==deviceTimezone())preview.textContent+=' · '+instant.toLocaleString([],{timeZone:deviceTimezone(),weekday:'short',hour:'numeric',minute:'2-digit'})+' your time';}
  }
  const resize=()=>{message.input.style.height='auto';message.input.style.height=message.input.scrollHeight+'px';};
  form.addEventListener('input',()=>{feedback.hidden=true;update();resize();});const closeZone=()=>{zoneRow.hidden=true;zoneInfo.hidden=false;changeZone.setAttribute('aria-expanded','false');changeZone.focus({preventScroll:true});};
  zone.addEventListener('change',()=>{update();closeZone();});
  zoneRow.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();closeZone();}});
  update();resize();let width=message.input.clientWidth;
  const observer=new ResizeObserver(()=>{if(message.input.clientWidth!==width){width=message.input.clientWidth;resize();}});observer.observe(message.input);d.addEventListener('close',()=>observer.disconnect(),{once:true});
  if(resuming)date.input.focus({preventScroll:true});else{message.input.focus({preventScroll:true});message.input.setSelectionRange(message.input.value.length,message.input.value.length);}
  form.addEventListener('keydown',e=>{if((e.metaKey||e.ctrlKey)&&e.key==='Enter'){e.preventDefault();if(!save.disabled)form.requestSubmit();}});
  let saving=false;d.addEventListener('cancel',e=>{if(saving)e.preventDefault();});
  form.onsubmit=async e=>{
    e.preventDefault();if(saving)return;update();if(save.disabled||!form.reportValidity())return;
    const patch={message:message.input.value.trim(),local_time:date.input.value+'T'+time.input.value,timezone:zone.value};
    saving=true;form.setAttribute('aria-busy','true');const controls=[...d.querySelectorAll('button,input,textarea,select')];controls.forEach(control=>control.disabled=true);save.textContent='Saving…';
    try{const saved=await planningPatch('reminders',reminder,patch,feedback);if(saved)d.close();}
    finally{saving=false;form.removeAttribute('aria-busy');controls.forEach(control=>control.disabled=false);save.textContent=resuming?'Reschedule':'Save reminder';update();}
  };
}

async function openArtifacts(){
  const bot=state.bot;if(!bot||!leaveDocumentReview())return;state.view='artifacts';state.panelKey='';syncBotCenter();
  showPane($('details-panel'));hidePane($('computer-panel'));disconnectDesktop();
  $('details-title').textContent='Artifacts';$('details-back').hidden=false;$('bot-settings').hidden=true;
  const root=node('section','artifact-library'),intro=node('p','muted','Files, shards, hosted artifacts, lists and reminders saved by '+bot.name+'. Ask in chat to create or update them.'),toolbar=node('div','artifact-library-toolbar');
  const kind=select([['','All artifacts'],['file','Files'],['snippet','Shards'],['visual','Shopping, finance & charts'],['checklist','Lists'],['reminder','Reminders'],['workspace','Hosted artifacts']],'');kind.setAttribute('aria-label','Artifact type');
  const feedback=node('p','muted'),content=node('div','artifact-library-records'),pages=node('div','artifact-library-pages');feedback.setAttribute('role','status');
  const reloadButton=iconButton('refresh','Refresh artifacts',()=>load(cursor));toolbar.append(kind,reloadButton);root.append(intro,toolbar,feedback,content,pages);$('details-content').replaceChildren(root);
  let cursor='',previous=[],generation=0;
  const current=()=>root.isConnected&&state.view==='artifacts'&&state.bot?.id===bot.id;
  async function load(before){
    const version=++generation;feedback.textContent='Loading artifacts…';content.setAttribute('aria-busy','true');reloadButton.disabled=true;
    // Drop previous records and any running iframe instead of accumulating pages.
    content.replaceChildren();pages.replaceChildren();
    try{
      const data=await api('/bots/'+encodeURIComponent(bot.id)+'/artifacts?kind='+encodeURIComponent(kind.value)+'&before='+encodeURIComponent(before));if(!current()||version!==generation)return;
      cursor=before;feedback.textContent=data.items.length?'':'No saved artifacts yet.';
      for(const item of data.items){
        const row=node('details','artifact-library-record'),summary=node('summary'),label=node('span','artifact-record-title',item.title),meta=node('span','muted small',({file:'File',checklist:'List',reminder:'Reminder'}[item.kind]||'Artifact')+(item.status?' · '+item.status:'')+' · '+new Date(item.created*1000).toLocaleDateString()),body=node('div','artifact-record-body');summary.append(label,meta);row.append(summary,body);content.append(row);let expansion=0;
        row.dataset.artifactId=item.id;
        body.addEventListener('kindred-planning-saved',event=>{const record=event.detail;if(record.id!==item.id)return;label.textContent=record.title||record.message;body.replaceChildren(item.kind==='checklist'?checklistCard(record):reminderCard(record));});
        row.addEventListener('toggle',async()=>{
          const attempt=++expansion;body.replaceChildren();if(!row.open)return;
          // Keep one expanded record, including one running preview, at a time.
          for(const other of content.children)if(other!==row)other.open=false;
          if(item.kind==='file'){renderAttachments(body,[{...item,name:item.title}]);return;}
          body.append(node('p','muted','Loading saved record…'));
          try{const record=await api('/bots/'+encodeURIComponent(bot.id)+'/artifacts/'+encodeURIComponent(item.kind)+'/'+encodeURIComponent(item.id));if(!current()||!row.isConnected||!row.open||attempt!==expansion)return;
            if(item.kind==='snippet'){body.replaceChildren();for(const [i,snippet] of (record.snippets||[]).entries())body.append(snippet.error?node('p','muted',snippet.error):inlineShard(snippet.source,snippet.language,(snippet.language==='html'?'HTML':'React')+' shard '+(i+1)));if(!body.children.length)body.append(node('p','muted','No complete shard is available in this message.'));}
            else body.replaceChildren(item.kind==='workspace'?workspaceArtifactCard(record,{api,markdown,baseUrl:state.status.public_url||location.origin}):item.kind==='visual'?visualPanel(record):item.kind==='checklist'?checklistCard(record):reminderCard(record));}
          catch(e){if(row.isConnected&&row.open&&attempt===expansion)body.replaceChildren(node('p','run-error',e.message),button('Retry',()=>{row.open=false;queueMicrotask(()=>row.open=true);},'outline-button small-button'));}
        });
      }
      if(previous.length)pages.append(button('Previous',()=>{const before=previous.pop();void load(before);},'outline-button small-button'));
      if(data.next_cursor)pages.append(button('Next',()=>{previous.push(cursor);void load(data.next_cursor);},'outline-button small-button'));
    }catch(e){if(current()&&version===generation){feedback.textContent=e.message;pages.append(button('Retry',()=>load(before),'outline-button small-button'));}}
    finally{if(current()&&version===generation){content.setAttribute('aria-busy','false');reloadButton.disabled=false;}}
  }
  kind.onchange=()=>{previous=[];void load('');};await load('');
}

// Answer mode owns only the visible editor. Ordinary draft maps, files and reply
// metadata stay in their conversation, including while an upload finishes.
const questionComposerModes=new Map();
function questionComposerMode(){const mode=questionComposerModes.get(composerChatId());return mode?.token===state.token?mode:null;}
function syncQuestionComposer(){
  const mode=questionComposerMode(),prompt=$('prompt');
  $('composer').classList.toggle('is-answering',!!mode);
  $('composer-actions').hidden=!!mode;
  syncSendAction();
  if(mode){
    prompt.setAttribute('data-placeholder','Your response…');prompt.setAttribute('aria-label','Your response');prompt.setAttribute('aria-describedby','question-composer-title');
    $('mention-options').hidden=true;
    const disabled=!prompt.value.trim()||prompt.value.length>4000||questionPending.has(mode.q.id)||$('composer').classList.contains('is-dictating');
    if($('send').disabled!==disabled)$('send').disabled=disabled;$('send').setAttribute('aria-disabled',String(disabled));
  }else{prompt.removeAttribute('aria-describedby');prompt.setAttribute('aria-label','Message');const disabled=$('send').dataset.pending==='true'||($('composer').classList.contains('is-dictating')&&!$('composer').classList.contains('dictation-send'))||$('composer').dataset.attachmentsBlocked==='true';if($('send').disabled!==disabled)$('send').disabled=disabled;$('send').setAttribute('aria-disabled',String(disabled));}
}
const questionComposerStatus=node('span');questionComposerStatus.id='question-composer-status';questionComposerStatus.setAttribute('role','status');questionComposerStatus.setAttribute('aria-live','polite');$('composer-area').append(questionComposerStatus);
function announceQuestionComposer(text){questionComposerStatus.textContent=text;}
function beginQuestionComposer(q){
  if(q.status!=='pending'||questionPending.has(q.id))return;
  const chatId=composerChatId();saveDraft();
  questionComposerModes.set(chatId,{q,token:state.token});
  const model=trayState.get(chatId);if(model){model.key='question:'+q.id;model.minimized=false;}
  closeComposerMenu();restoreDraft();
  renderRequestTray({id:chatId},conversationHistory(chatId));
  // Remain in the activating tap's stack so WebKit can show its keyboard.
  $('prompt').focus({preventScroll:true});announceQuestionComposer('Answering: '+q.question);
}
function leaveQuestionComposer(focusOptions=false){
  const chatId=composerChatId(),mode=questionComposerMode();if(!mode)return;
  questionDrafts.set(mode.q.id,$('prompt').value);questionComposerModes.delete(chatId);announceQuestionComposer('Question options. Normal draft restored.');restoreDraft();renderPendingFiles();
  const tray=$('request-tray');if(tray)tray.dataset.signature='';
  renderRequestTray({id:chatId},conversationHistory(chatId));
  if(focusOptions)tray?.querySelector('.question-custom')?.focus({preventScroll:true});else $('prompt').focus({preventScroll:true});
}
function finishQuestionComposer(q,external){
  const chatId=[...questionComposerModes].find(([,mode])=>mode.token===state.token&&mode.q.id===q.id)?.[0];if(!chatId)return;
  const text=chatId===composerChatId()?$('prompt').value:questionDrafts.get(q.id)||'';
  questionComposerModes.delete(chatId);
  if(chatId===composerChatId())announceQuestionComposer('Question resolved. Normal draft restored.');
  if(chatId===composerChatId()){restoreDraft();renderPendingFiles();$('prompt').focus({preventScroll:true});}
  if(external&&text.trim()){questionDrafts.set(q.id,text);notice('This question was resolved. Your response was kept.',false,{label:'Copy response',run:()=>copyText(text)});}
}
function setQuestionControlsPending(id,pending){
  for(const card of document.querySelectorAll('[data-question-id]'))if(card.dataset.questionId===id){
    if(pending)card.setAttribute('aria-busy','true');else card.removeAttribute('aria-busy');
    for(const control of card.querySelectorAll('button'))control.disabled=pending;
  }
  // The dismiss control lives in the tray header, outside the scrolling card.
  for(const control of document.querySelectorAll('[data-question-dismiss]'))if(control.dataset.questionDismiss===id)control.disabled=pending;
}
async function submitQuestion(q,body){
    const token=state.token;
    if(questionPending.has(q.id))return;questionPending.add(q.id);syncQuestionComposer();setQuestionControlsPending(q.id,true);
    try{
      const saved=await api(q.shared_seq?'/server-chats/'+q.chat_id+'/questions/'+q.shared_seq+'/answer':'/questions/'+q.id+(body.dismiss?'/dismiss':'/answer'),'POST',body);if(state.token!==token)return;questionDrafts.delete(q.id);finishQuestionComposer(q,false);
      for(const entry of chatHistory.values())for(const m of entry.messages)if(m.question?.id===q.id)m.question=saved;
      await refresh(true);
    }catch(error){
      // A rejected stale decision may already have a server-confirmed receipt.
      // Refresh without replaying the answer; preserve genuine errors otherwise.
      if([400,409].includes(error.status)){
        try{await refresh(true);}catch{}
        const resolved=[...chatHistory.values()].flatMap(entry=>entry.messages||[]).find(m=>m.question?.id===q.id&&['answered','dismissed','cancelled'].includes(m.question.status));
        if(resolved){finishQuestionComposer(q,true);return;}
      }
      throw error;
    }finally{questionPending.delete(q.id);if(state.token===token){setQuestionControlsPending(q.id,false);state.chatKey='';await renderChat(true,'cached');syncQuestionComposer();}}
}

// Private values belong to this page and session only. Keep them out of
// chat models, the composer and the drafts saved for reload/profile changes.
function rememberPrivateField(key,input,name){
  const draft=privateDrafts.get(key),selection=draft?.focus;
  // Restore only mounted fields, after chat reconciliation has compared the
  // new card. Private characters must not enter a row's render signature.
  if(draft?.values.has(name))queueMicrotask(()=>{
    if(!input.isConnected||privateDrafts.get(key)!==draft)return;
    input.value=draft.values.get(name);
    input.dispatchEvent(new Event('select'));
  });
  const remember=()=>{
    if(!input.isConnected||pendingPrivateActions.has(key))return;
    const current=privateDrafts.get(key)||{values:new Map()};
    current.values.set(name,input.value);
    if(document.activeElement===input)current.focus={name,start:input.selectionStart,end:input.selectionEnd};
    privateDrafts.set(key,current);
  };
  for(const event of ['input','change','focus','select','keyup','click'])input.addEventListener(event,remember);
  input.addEventListener('blur',()=>setTimeout(()=>{
    const current=privateDrafts.get(key);
    if(input.isConnected&&document.activeElement!==input&&current?.focus?.name===name)current.focus=null;
  },0));
  if(selection?.name===name)requestAnimationFrame(()=>{
    if(!input.isConnected||input.disabled||privateDrafts.get(key)!==draft||document.activeElement!==document.body)return;
    input.focus({preventScroll:true});
    input.setSelectionRange(selection.start,selection.end);
    input.dispatchEvent(new Event('select'));
  });
}
function resetPrivateCard(card){
  for(const input of card.querySelectorAll('input')){
    input.value='';input.hidePrivateValue?.();input.dispatchEvent(new Event('input'));
  }
}
function clearPrivateEntry(key){
  for(const card of document.querySelectorAll('[data-private-entry]'))if(card.dataset.privateEntry===key)resetPrivateCard(card);
  privateDrafts.delete(key);
}
function clearPrivateEntries(){
  websiteLogins.lock();
  pendingPrivateActions.clear();
  for(const card of document.querySelectorAll('[data-private-entry]')){
    resetPrivateCard(card);syncPrivateControls(card,card.dataset.privateEntry);
  }
  privateDrafts.clear();
}
window.addEventListener('pagehide',clearPrivateEntries);
document.addEventListener('visibilitychange',()=>{
  if(document.hidden)for(const input of document.querySelectorAll('.secret-field input'))input.hidePrivateValue?.();
});
function syncPrivateControls(card,key){
  card.dataset.privateEntry=key;
  const busy=pendingPrivateActions.has(key);
  if(busy)card.setAttribute('aria-busy','true');else card.removeAttribute('aria-busy');
  for(const control of card.querySelectorAll('input,button'))control.disabled=busy;
}
async function privateAction(key,action){
  if(pendingPrivateActions.has(key))return;
  const operation=Symbol(),sync=()=>{
    for(const card of document.querySelectorAll('[data-private-entry]'))if(card.dataset.privateEntry===key)syncPrivateControls(card,key);
  };
  pendingPrivateActions.set(key,operation);sync();
  try{await action();}
  finally{
    if(pendingPrivateActions.get(key)===operation){pendingPrivateActions.delete(key);sync();}
  }
}

// One native input supports autofill, paste and accessible navigation.
function codeSlotEntry(input,expected,stripHyphens=false,autoSix=false){
  const entry=node('div','verification-code-entry'),slots=node('div','verification-code-slots');slots.setAttribute('aria-hidden','true');
  input.type='text';input.autocomplete='one-time-code';input.spellcheck=false;input.autocapitalize='off';
  input.setAttribute('autocorrect','off');input.setAttribute('writingsuggestions','false');
  input.minLength=expected||4;input.maxLength=expected||16;input.required=true;
  entry.append(slots,input);
  const renderSlots=()=>{
    const count=expected||Math.max(6,Math.min(16,input.value.length)),position=input.selectionStart??input.value.length;
    entry.style.setProperty('--code-columns',Math.min(count,8));
    slots.replaceChildren(...Array.from({length:count},(_,i)=>{
      const slot=node('span','verification-code-slot',input.value[i]||'');
      slot.classList.toggle('is-current',i===Math.min(position,count-1));
      slot.classList.toggle('is-selected',i>=position&&i<(input.selectionEnd??position));return slot;
    }));
  };
  for(const event of ['input','change','keyup','click','select','focus'])input.addEventListener(event,renderSlots);
  input.addEventListener('paste',e=>{
    const value=e.clipboardData?.getData('text/plain');if(value==null)return;
    e.preventDefault();
    const start=input.selectionStart??0,end=input.selectionEnd??input.value.length;
    const room=Math.max(0,input.maxLength-input.value.length+end-start);
    const code=value.replace(stripHyphens?/[\s-]/g:/\s/g,'');
    // Never submit just the first six digits of a longer pasted value.
    if(!room||!code||(autoSix&&code.length>room))return;
    input.setRangeText(code.slice(0,room),start,end,'end');
    input.dispatchEvent(new Event('input',{bubbles:true}));
  });
  if(autoSix){
    // Submit through the same protected form as the button. Restoration
    // dispatches 'select' only and must never submit a remembered draft.
    let composing=false,complete=false;
    const maybeSubmit=event=>{
      if(composing||event.isComposing)return;
      if(!/^[0-9]{6}$/.test(input.value)){complete=false;return;}
      if(complete||!input.isConnected||input.disabled||!input.form)return;
      complete=true;input.form.requestSubmit();
    };
    input.addEventListener('compositionstart',()=>{composing=true;});
    input.addEventListener('compositionend',event=>{composing=false;queueMicrotask(()=>maybeSubmit(event));});
    input.addEventListener('input',maybeSubmit);
    input.addEventListener('change',maybeSubmit);
    input.addEventListener('beforeinput',event=>{
      if(!composing&&!event.isComposing&&event.data?.length>6)event.preventDefault();
    });
  }
  renderSlots();
  return entry;
}
function requestSymbol(name){
  const symbol=node('span','request-symbol');
  symbol.setAttribute('aria-hidden','true');symbol.append(icon(name,20));return symbol;
}
// Only public metadata appears in the transcript. Resolve a short-lived URL
// after an explicit click and pass it straight to the owner's browser.
function ownerSignInCard(r){
  const browser=r.interaction==='device_link',key='owner:'+r.id;
  const card=node('section','secret-card owner-sign-in');card.dataset.secretRequest=r.id;
  card.setAttribute('aria-label',r.title);
  const head=node('div','secret-card-head'),badge=node('span','secret-card-badge');
  badge.append(requestSymbol(browser?'external':'lock'),node('span','',browser?'In your browser':'On your device'));
  head.append(badge,node('strong','secret-card-title',r.title));card.append(head);
  if(r.status!=='pending'){
    card.classList.add('is-resolved');
    const receipt=node('p','secret-card-receipt'),success=['verified','confirmed'].includes(r.status);
    receipt.append(icon(success?'check':'close',15),node('span','',({verified:'VM connected',confirmed:'Approval reported',declined:'Skipped',expired:'Expired'})[r.status]||'Cancelled'));
    card.append(receipt);return card;
  }
  const reason=browser?'Check the device and network on login.tailscale.com before approving. Kindred will continue when the VM connects.':'Approve the sign-in prompt on your device, then confirm here.';
  card.append(node('p','secret-card-reason',reason));
  if(!browser&&r.destination)card.append(node('p','secret-card-reason',r.destination));
  const actions=node('div','secret-card-actions'),feedback=node('p','secret-card-feedback');
  feedback.setAttribute('role','status');
  const wait='Waiting for Tailscale to confirm the connection…';
  if(browser&&r.opened)feedback.textContent=wait;
  const respond=action=>privateAction(key,async()=>{
    const token=state.token,opening=action==='open',native=!!window.__KINDRED_EXTERNAL_LINKS;
    const popup=opening&&!native?authPopup():null;
    if(opening&&!native&&!popup){feedback.textContent='Allow pop-ups for Kindred, then try again.';return;}
    let launched=false;
    if(opening)feedback.textContent='Checking the bot VM…';
    try{
      const reply=await api('/secret-requests/'+encodeURIComponent(r.id),'POST',{action,run_id:r.run_id,bot_id:r.bot_id});
      if(state.token!==token||pageSuspended){popup?.close();return;}
      if(opening&&!reply.connected){
        if(typeof reply.url!=='string'||!/^https:\/\/login\.tailscale\.com\/a\/[A-Za-z0-9_-]{8,256}$/.test(reply.url))throw Error('Tailscale returned an unexpected sign-in address.');
        if(native)await nativeInvoke('open_external_url',{url:reply.url});
        else if(!popup.closed)popup.location.replace(reply.url);
        else throw Error('The sign-in window was closed. Try opening it again.');
        launched=true;feedback.textContent=wait;
      }else popup?.close();
      await refresh(true);
    }catch(error){
      if(!launched)popup?.close();
      if(token!==state.token)return;
      feedback.textContent=error?.message||'Could not complete this step. Please try again.';
    }
  });
  const primary=button(browser?'Open Tailscale':'I approved it',()=>respond(browser?'open':'confirm'),'notice-primary',browser?'external':'check');
  actions.append(primary,button('Skip this step',()=>respond('decline'),'subtle-button'));
  card.append(actions,feedback);syncPrivateControls(card,key);
  return card;
}
function secretCard(r){
  const key='secret:'+r.id;
  if(r.status!=='pending')privateDrafts.delete(key);
  const bot=state.bots.find(b=>b.id===r.bot_id)?.name||'Your bot';
  const card=node('section','secret-card');card.dataset.secretRequest=r.id;card.setAttribute('aria-label','Secure entry: '+r.title);
  const head=node('div','secret-card-head'),badge=node('span','secret-card-badge');badge.append(requestSymbol('lock'),node('span','','Secure entry'));
  head.append(badge,node('strong','secret-card-title',r.title));card.append(head);
  if(r.status!=='pending'){
    card.classList.add('is-resolved');
    const done=r.status==='submitted';
    const receipt=node('p','secret-card-receipt');receipt.append(icon(done?'check':'close',15),node('span','',done?'Sent securely':r.status==='declined'?'Declined':r.status==='expired'?'Expired · nothing was sent':'No longer needed · nothing was sent'));
    card.append(receipt);return card;
  }
  if(r.reason)card.append(node('p','secret-card-reason',r.reason));
  if(r.url&&/^https:\/\//.test(r.url)){const link=document.createElement('a');link.className='secret-card-link';link.href=r.url;link.target='_blank';link.rel='noopener noreferrer';link.append(icon('external',14),node('span','',(()=>{try{return 'Open '+new URL(r.url).hostname;}catch{return 'Open page';}})()));card.append(link);}
  const form=document.createElement('form');form.className='secret-card-form';form.autocomplete='off';form.noValidate=false;
  const inputs=[],codeOnly=r.fields?.length===1&&r.fields[0].kind==='code';
  // A generic verification code may contain letters or have a different
  // length. Never infer a single-use numeric code from a title or a URL.
  const sixDigits=f=>/\b(?:6|six)[\s-‐‑–]*digits?\b/i.test(f.label)&&!/(?:\d|four|five)\s*(?:to|or|[-‐‑–])\s*(?:6|six)\b/i.test(f.label);
  const autoSix=codeOnly&&sixDigits(r.fields[0]);
  for(const f of r.fields||[]){
    const row=node('label','secret-field'),input=document.createElement('input'),secret=f.kind!=='text';
    input.name=f.name;input.required=true;input.setAttribute('aria-label',f.label);input.spellcheck=false;input.autocapitalize='off';input.setAttribute('autocorrect','off');
    input.setAttribute('writingsuggestions','false');
    rememberPrivateField(key,input,f.name);
    row.append(node('span','secret-field-label',f.label));
    if(f.kind==='code'){
      const fixed=sixDigits(f);
      input.inputMode=fixed||/\bdigits?\b/i.test(f.label)?'numeric':'text';input.pattern=fixed?'[0-9]{6}':'.{4,16}';
      row.append(codeSlotEntry(input,fixed?6:null,input.inputMode==='numeric',autoSix));
    }else{
      input.type=secret?'password':'text';input.autocomplete='off';input.maxLength=8192;
      const box=node('div','secret-field-input');box.append(input);
      if(secret){
        const show=visible=>{
          input.type=visible?'text':'password';
          reveal.replaceChildren(icon(visible?'eyeOff':'eye',16));
          reveal.title=(visible?'Hide ':'Show ')+f.label;reveal.setAttribute('aria-label',reveal.title);reveal.setAttribute('aria-pressed',String(visible));
        };
        const reveal=iconButton('eye','Show '+f.label,()=>{show(input.type==='password');input.focus({preventScroll:true});});
        input.hidePrivateValue=()=>{if(input.type==='text')show(false);};
        reveal.classList.add('secret-reveal');reveal.setAttribute('aria-pressed','false');box.append(reveal);
      }else row.append(node('span','secret-field-note',`Visible to ${bot}`));
      row.insertBefore(box,row.querySelector('.secret-field-note'));
    }
    inputs.push(input);form.append(row);
  }
  const foot=node('div','secret-card-foot'),note=node('p','secret-card-note');
  note.append(icon('lock',13),node('span','',autoSix?'Sends after six digits. Your code stays out of chat.':codeOnly?'Your code stays out of chat and is used only for this task.':'Private values stay out of chat and are used only for this task.'));
  const actions=node('div','secret-card-actions'),feedback=node('p','secret-card-feedback');feedback.setAttribute('role','status');
  const respond=action=>privateAction(key,async()=>{
    const token=state.token,body={action};
    if(action==='submit')body.values=Object.fromEntries(inputs.map(input=>[input.name,input.value]));
    if(action!=='submit'||autoSix)clearPrivateEntry(key);
    try{await api('/secret-requests/'+encodeURIComponent(r.id),'POST',body);}
    finally{delete body.values;}
    if(token!==state.token)return;
    clearPrivateEntry(key);feedback.textContent=action==='submit'?'Sent securely.':'Declined.';
    await refresh(true);
  });
  const decline=button('Decline',()=>respond('decline'),'subtle-button');
  const send=document.createElement('button');send.type='submit';send.className='notice-primary secret-send';send.append(icon('lock',15),node('span','','Send securely'));
  actions.append(decline,send);foot.append(note,actions);form.append(foot,feedback);card.append(form);
  form.onsubmit=e=>{e.preventDefault();if(!send.disabled&&form.reportValidity())void perform(()=>respond('submit'),send);};
  syncPrivateControls(card,key);
  return card;
}
function questionCard(q){
  q={...q,question:decisionText(q.question),answer:decisionText(q.answer),options:q.options.map(decisionText)};
  const card=node('section','question-card');card.id='question-card-'+encodeURIComponent(q.id);card.dataset.questionId=q.id;card.tabIndex=-1;card.setAttribute('aria-label',q.question);
  const title=node('strong','question-title',q.question);card.append(title);
  if(q.context){
    const paragraphs=q.context.trim().split(/\n\s*\n/),brief=paragraphs[0];
    const short=q.context.length<=280,showBrief=!short&&brief.length<=180&&paragraphs.length>1;
    if(short||showBrief){const context=markdown(short?q.context:brief);context.className='question-context';card.append(context);}
    if(!short){const details=node('details','question-details'),summary=node('summary','','Details'),body=markdown(showBrief?paragraphs.slice(1).join('\n\n'):q.context);body.className='question-context';details.append(summary,body);card.append(details);}
  }
  if(q.status!=='pending'){
    const receipt=node('div','question-receipt');
    if(q.status==='answered'){
      if(q.selected!==null && q.selected!==undefined)receipt.append(node('span','question-letter',String.fromCharCode(65+q.selected)));
      receipt.append(node('span','',q.answer),icon('check',16));
    }else receipt.append(node('span','muted',q.status==='dismissed'?'Dismissed without an answer.':'This question was cancelled.'));
    card.append(receipt);return decisionReceipt(card,{key:'question:'+q.id,title:q.question,outcome:q.status==='answered'?'Answered':q.status==='dismissed'?'Dismissed':'Cancelled',terminal:true,compact:true});
  }
  const choices=node('div','question-choices');
  const submit=body=>submitQuestion(q,body);
  q.options.forEach((label,i)=>{
    const option=button('',()=>submit({selected:i}),'question-option');option.dataset.questionFocus='option-'+i;
    option.append(node('span','question-letter',String.fromCharCode(65+i)),node('span','',label));choices.append(option);
  });
  const custom=button('',()=>beginQuestionComposer(q),'question-option question-custom');custom.dataset.questionFocus='custom';
  custom.append(node('span','question-letter',String.fromCharCode(65+q.options.length)),node('span','','Write my own response'));choices.append(custom);
  const dismiss=iconButton('close','Dismiss question',()=>submit({dismiss:true}));dismiss.classList.add('question-dismiss');dismiss.dataset.questionFocus='dismiss';dismiss.dataset.questionDismiss=q.id;dismiss.title='Dismiss without answering or restarting the bot';
  const heading=node('div','question-heading');heading.append(title,dismiss);card.prepend(heading);card.append(choices);
  if(questionPending.has(q.id)){card.setAttribute('aria-busy','true');for(const control of card.querySelectorAll('button,textarea'))control.disabled=true;}
  return decisionReceipt(card,{key:'question:'+q.id,title:q.question,terminal:false});
}
function messageTools(run, events, includeTaskCards=true) {
  const block = node("div");
  const tools = events.filter(
    (e) =>
      ["tool_requested", "tool_result", "approval", "handoff"].includes(
        e.kind,
      ) && e.body.tool !== "react_to_message",
  );
  if (!isMonitorRun(run) && state.general.show_activity === true && tools.some((e) => e.kind === "tool_requested")) {
    const details = node("details", "activity");
    details.open = state.openActivity.has(run.id);
    details.append(node("summary", "", "View activity"));
    const body = node("div", "activity-body");
    for (const e of tools) {
      const row = node("div", "activity-event");
      row.append(
        node("strong", "", connectorActivityLabel(e.body) || e.body.tool || e.kind.replaceAll("_", " ")),
        node(
          "pre",
          "",
          e.body.args
            ? JSON.stringify(e.body.args, null, 2)
            : e.body.text || JSON.stringify(e.body, null, 2),
        ),
      );
      body.append(row);
    }
    details.append(body);
    details.ontoggle = () =>
      details.open
        ? state.openActivity.add(run.id)
        : state.openActivity.delete(run.id);
    block.append(details);
  }
  if(includeTaskCards)block.append(taskCards(run));
  return block;
}
function currentConversationId(){return state.chat?.id || `dm-${state.bot?.id}`;}
const readReceipts=new Map(),readRequests=new Map();let readReceiptTimer;
const unreadBoundaries=new Map();
function captureUnreadBoundary(id){
  conversationHistory(id).openingAttention=true;
  const attention=state.attention.chats[id];
  if(attention?.unread){const previous=unreadBoundaries.get(id);if(previous?.through===attention.cursor&&previous.after===(attention.read_cursor||0)&&previous.first===attention.first_unread_seq)return;unreadBoundaries.set(id,{after:attention.read_cursor||0,through:attention.cursor,seenAt:0,positioned:false,first:attention.first_unread_seq,fetched:false});}
  else unreadBoundaries.delete(id);
}
const unreadObserver=new IntersectionObserver(entries=>{
  for(const item of entries){if(!item.isIntersecting)continue;
    const boundary=unreadBoundaries.get(item.target.dataset.chat);
    if(boundary&&!boundary.seenAt){
      boundary.seenAt=Date.now();const id=item.target.dataset.chat;
      setTimeout(()=>{if(unreadBoundaries.get(id)!==boundary)return;unreadBoundaries.delete(id);if(currentConversationId()===id)void renderChat(true,'cached');},motionAllowed()?7800:0);
    }
    if(boundary)item.target.style.animationDelay=(6000-(Date.now()-boundary.seenAt))+'ms';
    item.target.classList.add('is-seen');unreadObserver.unobserve(item.target);
  }
},{root:$('content'),threshold:1});

function acceptAttention(attention){
  state.attention=attention;
  for(const [id,value] of Object.entries(attention.chats)){
    value.read_cursor=Math.max(value.read_cursor||0,readReceipts.get(id)||0);
    value.unread=value.cursor>value.read_cursor;
  }
}
function addUnreadDot(control,id,bot){
  const avatar=control.querySelector('.character,.participant-stack');
  avatar?.querySelector(':scope > .primary-bot-badge')?.remove();control.querySelector('.bot-title-row>.primary-bot-mark')?.remove();
  if(bot?.id===primaryBotId()&&avatar){
    avatar.append(primaryBotBadge('primary-bot-badge',true));control.querySelector('.bot-title-row>strong')?.after(primaryBotBadge('primary-bot-mark',true));
    control.setAttribute('aria-label',(control.getAttribute('aria-label')||bot.name)+', primary bot');
  }
  avatar?.querySelector(':scope > .conversation-muted')?.remove();
  const mutedUntil=key=>{const until=state.attention.mutes?.[key]||0;return until===-1||until>Date.now()/1000;};
  const muted=mutedUntil('chat:'+id)||(bot&&(mutedUntil('bot:'+bot.id)||profile(bot).notifications===false));
  control.classList.toggle('is-muted',!!muted);
  if(muted&&avatar){
    const badge=node('span','conversation-muted');badge.append(icon('bell-off',12));badge.title='Conversation muted';badge.setAttribute('aria-hidden','true');avatar.append(badge);
    control.setAttribute('aria-label',(control.getAttribute('aria-label')||'Conversation')+', muted');
  }
  if(!state.attention.chats[id]?.unread)return;
  const color=bot?profile(bot).color:null;
  control.classList.add('has-unread');
  control.style.setProperty('--unread-color',color==='#ffffff'?'var(--fg)':/^#[0-9a-f]{6}$/i.test(color||'')?color:'var(--muted)');
  const dot=node('span','unread-dot');dot.setAttribute('role','img');dot.setAttribute('aria-label','Unread activity');dot.title='Unread activity';
  // Installed iOS rails hide a pin's final span as its legacy label.
  // Pin placement happens after this function, so keep the marker first.
  control.prepend(dot);
}
function scheduleReadReceipt(){clearTimeout(readReceiptTimer);readReceiptTimer=setTimeout(markVisibleConversationRead,300);}
async function markVisibleConversationRead(){
  const id=currentConversationId(),attention=state.attention.chats[id],entry=chatHistory.get(id),content=$('content');
  if(chatOpening||!attention?.unread||readRequests.has(id)||document.hidden||!clientFocused()||document.querySelector('dialog[open]')||!chatScroll.follow||!entry?.loaded||entry.openingAttention||entry.hasAfter||state.renderedChatId!==id)return;
  if(!$('computer-panel').hidden&&$('computer-panel').classList.contains('expanded'))return;
  if(!entry.messages.some(m=>m.seq===attention.latest_message_seq))return;
  const bounds=content.getBoundingClientRect();if(!bounds.width||!bounds.height||content.scrollHeight-content.scrollTop-content.clientHeight>80)return;
  // The floating composer overlaps the bottom of #content. Test the exposed
  // reading area, not the composer, when deciding whether history is obscured.
  const x=bounds.left+bounds.width/2,composer=$('composer-area').getBoundingClientRect();
  const bottom=x>=composer.left&&x<=composer.right?Math.min(bounds.bottom,composer.top):bounds.bottom;
  const y=Math.min(innerHeight-1,bottom-12);
  if(y<=Math.max(0,bounds.top))return;
  const visible=document.elementFromPoint(x,y);
  if(!visible||!content.contains(visible))return;
  const cursor=attention.cursor;readRequests.set(id,cursor);
  try{
    const result=await api('/chats/'+encodeURIComponent(id)+'/read','PUT',{cursor});
    readReceipts.set(id,Math.max(readReceipts.get(id)||0,result.read_cursor));
    const current=state.attention.chats[id];
    if(current){current.read_cursor=Math.max(current.read_cursor,result.read_cursor);if(result.cursor>current.cursor){current.cursor=result.cursor;current.latest_message_seq=result.latest_message_seq;}current.unread=current.cursor>current.read_cursor;}
    renderSidebar();
  }catch{/* Keep the dot until a later visible refresh can save the receipt. */}
  finally{readRequests.delete(id);}
}
window.addEventListener('focus',scheduleReadReceipt);
document.addEventListener('visibilitychange',scheduleReadReceipt);
$('content').addEventListener('scroll',scheduleReadReceipt,{passive:true});
function conversationHistory(id){
  let entry=chatHistory.get(id);
  if(!entry)entry={id,messages:[],loaded:false,hasBefore:false,hasAfter:false,pending:null,scroll:null,error:null};
  chatHistory.delete(id);chatHistory.set(id,entry);
  while(chatHistory.size>CHAT_CACHE_SIZE)chatHistory.delete(chatHistory.keys().next().value);
  return entry;
}
function rememberChatPosition(){
  if(chatOpening)return;
  if(chatScroll.view!==state.renderedChatId)return;
  if(!chatScroll.rendering)captureChatAnchor();
  const entry=chatHistory.get(chatScroll.view);
  if(entry)entry.scroll={follow:chatScroll.follow,anchor:chatScroll.anchor,top:chatScroll.top};
}
async function showCachedConversation(){
  const id=currentConversationId(),entry=chatHistory.get(id),boundary=unreadBoundaries.get(id);
  if(cachedConversationReady(entry,boundary)){
    if(chatOpening)showConversationOpening(id);
    return renderChat(true,'cached');
  }
  showConversationOpening(id);
}
function cachedConversationReady(entry,boundary=unreadBoundaries.get(entry?.id)){
  return entry?.ready&&(!entry.hasBefore||entry.messages.length>=CHAT_PAGE_SIZE)&&(!boundary||!entry.hasAfter);
}
function showConversationOpening(id){
  if(currentConversationId()!==id||chatOpening?.id===id)return;
  $('chat-loading')?.remove();
  const area=$('content'),loading=node('div','chat-loading');
  loading.id='chat-loading';loading.setAttribute('role','status');loading.setAttribute('aria-live','polite');
  loading.append(node('span','','Opening conversation…'));
  chatOpening={id,loading};chatResize.disconnect();cancelAnimationFrame(chatScroll.frame);chatScroll.frame=0;
  area.replaceChildren();state.chatKey='';releaseScreenshotUrls();
  area.inert=true;area.setAttribute('aria-busy','true');area.parentElement.classList.add('is-loading');area.after(loading);
}
function clearConversationOpening(){
  if(!chatOpening)return;
  chatOpening.loading.remove();chatOpening=null;
  const area=$('content');area.inert=false;area.removeAttribute('aria-busy');area.parentElement.classList.remove('is-loading');
}
function failConversationOpening(id,error){
  if(error==='pagehide'||error==='foreground-refresh')return;
  if(!chatOpening||chatOpening.id!==id||currentConversationId()!==id||chatOpening.failed)return;
  chatOpening.failed=true;const loading=chatOpening.loading;
  loading.classList.add('is-error');loading.replaceChildren(node('span','','Could not load conversation.'),node('span','small',error.message||'Please try again.'),button('Retry',async()=>{
    if(currentConversationId()!==id)return;
    chatOpening=null;showConversationOpening(id);state.chatKey='';await refresh(true);
  },'subtle-button'));
  $('content').setAttribute('aria-busy','false');
}
function messagePage(entry,query={},signal){
  return api('/chats/'+entry.id+'?'+new URLSearchParams({limit:CHAT_PAGE_SIZE,...query}),'GET',undefined,{signal});
}
function acceptHistoryPage(entry,data){
  // Count only fresh incoming replies, never old pages, tools, progress or our
  // own sends. Seed from the known tail so opening history cannot invent unread.
  const cursor=Math.max(0,...data.messages.map(m=>Number(m.seq)||0));
  const previous=entry.latestArrivalCursor;
  if(previous!==undefined&&!entry.hasAfter&&!data.page?.has_after&&chatScroll.view===entry.id&&!chatScroll.follow){
    entry.latestUnread??=new Set();
    for(const m of data.messages)if(m.seq>previous&&!m.mine&&!['user','system'].includes(m.sender)&&['message','result'].includes(m.kind))entry.latestUnread.add(m.seq);
  }
  entry.latestArrivalCursor=Math.max(previous||0,cursor,Number(state.attention.chats[entry.id]?.cursor)||0);
  entry.pendingWaits=data.pending_waits||[];entry.waitingStates=data.waiting_states;entry.commands=data.commands||[];entry.sharedWorkers=data.workers||[];
  entry.queuedMessages=data.queued_messages||[];
  entry.messages=data.messages.slice(-CHAT_WINDOW_SIZE);entry.loaded=true;
  entry.hasBefore=!!data.page?.has_before;entry.hasAfter=!!data.page?.has_after;entry.error=null;entry.wantLatest=false;
}
function followingHistory(entry){
  // A request can finish while a different conversation is on screen.
  return chatScroll.view===entry.id?chatScroll.follow:(entry.scroll?.follow??true);
}
async function syncChatHistory(entry,signal){
  if(entry.pending){
    await entry.pending;
    if(entry.pending||!entry.wantLatest||!followingHistory(entry)||currentConversationId()!==entry.id)return;
  }
  const query={limit:Math.max(CHAT_PAGE_SIZE,entry.messages.length)};
  if(entry.loaded && entry.messages.length && !(followingHistory(entry) && (!entry.hasAfter || entry.wantLatest))){
    query.after=entry.messages[0].seq;query.inclusive=true;
    if(entry.hasAfter)query.before=entry.messages.at(-1).seq;
    else query.limit=CHAT_WINDOW_SIZE;
  }
  const boundary=unreadBoundaries.get(entry.id),opening=boundary&&!boundary.fetched;
  // Unread chats open on the newest page; the "New" divider marks where unread starts if it is on it.
  if(opening){delete query.before;delete query.after;delete query.inclusive;query.limit=CHAT_PAGE_SIZE;entry.wantLatest=true;if(currentConversationId()===entry.id){chatScroll.follow=true;chatScroll.anchor=null;}}
  entry.pending=(async()=>{
    const data=await messagePage(entry,query,signal);
    // A bounded poll started before Send or Latest cannot satisfy a request
    // for the tail. Keep that request intact for the next history read.
    if(query.after!==undefined&&data.page?.has_after&&entry.wantLatest&&followingHistory(entry))return;
    if(opening)boundary.fetched=true;
    entry.pendingWaits=data.pending_waits||[];entry.waitingStates=data.waiting_states;entry.commands=data.commands||[];
    // A reading gesture during a tail refresh takes precedence over removing its anchor.
    const anchor=chatScroll.view===entry.id && !chatScroll.follow && chatScroll.anchor?.key;
    const members=new Set(chatScroll.anchor?.members||[anchor]);
    if(!opening && anchor && entry.messages.some(m=>members.has(String(m.seq))) && !data.messages.some(m=>members.has(String(m.seq)))){
      entry.hasAfter=true;return;
    }
    // Refreshing visible messages must not dismiss a failed page's Retry action.
    // Only an explicit retry or navigation to a different range resolves it.
    const pageError=!opening&&!entry.wantLatest?entry.error:null;
    acceptHistoryPage(entry,data);
    if(pageError&&(pageError.direction==='older'?entry.hasBefore:entry.hasAfter))entry.error=pageError;
    // Opening on the latest unread item can return only one message. Include
    // the preceding page before exposing the conversation and its scroll area.
    if((opening||!entry.ready||chatOpening?.id===entry.id)&&entry.hasBefore&&entry.messages.length<CHAT_PAGE_SIZE&&entry.messages.length){
      const older=await messagePage(entry,{before:entry.messages[0].seq,limit:CHAT_PAGE_SIZE-entry.messages.length},signal);
      entry.messages=[...older.messages,...entry.messages].filter((m,i,all)=>all.findIndex(other=>other.seq===m.seq)===i);
      entry.hasBefore=!!older.page?.has_before;
    }
  })();
  try{await entry.pending;}finally{entry.pending=null;}
}
async function loadHistoryPage(direction,fromScroll=false){
  const id=currentConversationId(),entry=chatHistory.get(id);
  if(!entry?.loaded)return;
  // A reader can reach an edge while the background refresh is in flight.
  // Keep that request instead of requiring another scroll after it finishes.
  if(entry.pending){
    try{await entry.pending;}catch{return;}
    if(currentConversationId()!==id||chatHistory.get(id)!==entry||entry.pending||(fromScroll&&entry.error))return;
    const area=$('content');
    if(fromScroll&&(direction==='older'?area.scrollTop>=180:area.scrollHeight-area.scrollTop-area.clientHeight>=180))return;
  }
  if(!(direction==='older'?entry.hasBefore:entry.hasAfter)||fromScroll&&chatScroll.follow&&entry.wantLatest)return;
  // A short transcript can expose the older edge without a reading gesture.
  // Fill spare space without unpinning the tail or paging it out of the window.
  if(direction==='older'&&fromScroll&&chatScroll.follow){
    if(entry.hasAfter||entry.messages.length+CHAT_PAGE_SIZE>CHAT_WINDOW_SIZE)return;
  }else if(direction==='older')chatScroll.follow=false;
  captureChatAnchor();entry.error=null;
  const query=direction==='older'?{before:entry.messages[0].seq}:{after:entry.messages.at(-1).seq};
  const control=$('content').querySelector('[data-history="'+direction+'"]');
  if(control){control.textContent='Loading messages…';control.disabled=true;}
  entry.pending=(async()=>{
    const data=await messagePage(entry,query),merged=[...new Map([...entry.messages,...data.messages].map(m=>[m.seq,m])).values()].sort((a,b)=>a.created-b.created || (a.history_order && b.history_order ? a.history_order.localeCompare(b.history_order) : a.seq-b.seq));
    if(entry.wantLatest&&followingHistory(entry))return;
    let start=direction==='older'?0:Math.max(0,merged.length-CHAT_WINDOW_SIZE);
    const anchor=chatScroll.view===id && !chatScroll.follow && chatScroll.anchor?.key;
    const members=new Set(chatScroll.anchor?.members||[anchor]);
    const inWindow=anchor&&merged.slice(start,start+CHAT_WINDOW_SIZE).some(m=>members.has(String(m.seq)));
    const index=anchor&&!inWindow?merged.findIndex(m=>members.has(String(m.seq))):-1;
    if(index>=0 && (index<start || index>=start+CHAT_WINDOW_SIZE))start=Math.max(0,Math.min(index-25,merged.length-CHAT_WINDOW_SIZE));
    const previousBefore=entry.hasBefore,previousAfter=entry.hasAfter;
    entry.queuedMessages=data.queued_messages||[];
    entry.messages=merged.slice(start,start+CHAT_WINDOW_SIZE);entry.historyChanged=true;
    entry.hasBefore=start>0 || (direction==='older'?!!data.page?.has_before:previousBefore);
    entry.hasAfter=start+CHAT_WINDOW_SIZE<merged.length || (direction==='newer'?!!data.page?.has_after:previousAfter);
  })();
  try{await entry.pending;}catch(error){entry.error={direction,message:error.message};}
  finally{entry.pending=null;}
  if(currentConversationId()===id)await renderChat(true,'page');
}
function historyEdge(entry,direction){
  const failed=entry.error?.direction===direction;
  const b=failed?button('Could not load messages · Retry',()=>loadHistoryPage(direction),'history-edge'):node('div','history-edge history-sentinel');
  b.dataset.history=direction;if(failed)b.title=entry.error.message;else b.setAttribute('role','status');return b;
}
function loadVisibleHistoryEdge(){
  if(chatOpening||chatScroll.rendering||state.renderedChatId!==currentConversationId())return;
  const area=$('content'),entry=chatHistory.get(currentConversationId());
  if(!entry?.loaded||entry.pending||entry.error)return;
  if(entry.hasBefore&&area.scrollTop<180)void perform(()=>loadHistoryPage('older',true));
  else if(entry.hasAfter&&area.scrollHeight-area.scrollTop-area.clientHeight<180)void perform(()=>loadHistoryPage('newer',true));
}
function positionNotice(){
  const composer=$('composer-area'),top=composer?.getBoundingClientRect().top;
  $('notice').style.bottom=Number.isFinite(top)&&!composer.hidden&&top>0?`${Math.max(25,innerHeight-top+10)}px`:'25px';
}
const noticeLayout=new ResizeObserver(positionNotice);noticeLayout.observe($('composer-area'));
window.addEventListener('resize',positionNotice);
function connectorBatches(messages,_boundary,runs=[],owner=()=>null){
  const batches=new Map();let batch=[];
  const flush=()=>{if(batch.length>2)batches.set(batch[0].seq,batch);batch=[];};
  for(const m of messages){
    const previous=batch.at(-1);
    // Quiet routine completions are invisible, so they do not divide receipts.
    if(m.interruption_hidden||m.status_notice?.continued_by||m.kind==='continuation'||!m.text?.trim()||(hiddenCompletionMessage(m)&&!runs.find(r=>r.id===m.run_id)?.error))continue;
    if(m.connector_artifact?.email_send||!['completed','preparing','approved','ready','executing','failed','interrupted','cancelled'].includes(m.connector_artifact?.status)){flush();continue;}
    // Consecutive calls belong together even across scheduled runs and long gaps.
    if(previous&&(previous.sender!==m.sender||owner(previous)!==owner(m)))flush();
    batch.push(m);
  }
  flush();return batches;
}
function connectorMessage(m,id){
  const group=node('article','message-group connector-message');group.dataset.message=String(m.seq);group.tabIndex=-1;
  const receipt=connectorCard(m.connector_artifact,{inline:true,onEmailOpen:revealChatEmail,onEmailSend:()=>{
    // Sending ends draft review, even if fitting a tall email had anchored
    // the reader. As with a chat send, a new gesture cancels the follow.
    if(id!==currentConversationId()||!group.isConnected)return;
    followChatLatest();
    return beginChatLayoutChange('send');
  },heading:connectorHeading,button,api,onChange:async()=>{await refresh(true);},onDiscuss:()=>startMessageReply(id,m),botName:state.bots.find(b=>b.id===m.connector_artifact.bot_id)?.name,
    sanitizeHtml:text=>{const fragment=DOMPurify.sanitize(text,{RETURN_DOM_FRAGMENT:true,ALLOWED_TAGS:['p','br','div','span','strong','em','b','i','u','ul','ol','li','blockquote','table','thead','tbody','tr','td','th','a'],ALLOWED_ATTR:['href','title']});for(const a of fragment.querySelectorAll('a')){try{const url=new URL(a.getAttribute('href'));if(!['https:','http:','mailto:'].includes(url.protocol)||url.username||url.password)a.removeAttribute('href');else{a.target='_blank';a.rel='noopener noreferrer';}}catch{a.removeAttribute('href');}}return fragment;}});
  const card=m.connector_artifact;
  // Only requests for a user decision expand automatically; execution receipts
  // occupy a single line until the person asks to inspect them.
  if(card.email_send||['pending','changes_requested'].includes(card.status)){group.append(receipt);return group;}
  const disclosure=node('details','connector-call'),summary=connectorCallSummary(card);
  const entry=conversationHistory(id);entry.openConnectorCalls??=new Set();
  disclosure.open=entry.openConnectorCalls.has(card.id);
  disclosure.ontoggle=()=>{if(disclosure.isConnected){const open=disclosure.open&&!disclosure.classList.contains('is-collapsing');open?entry.openConnectorCalls.add(card.id):entry.openConnectorCalls.delete(card.id);summary.setAttribute('aria-expanded',String(open));body.inert=!open;}};
  const body=node('div','chat-disclosure-body');body.append(receipt);body.inert=!disclosure.open;body.id='connector-details-'+encodeURIComponent(card.id);summary.setAttribute('aria-controls',body.id);summary.setAttribute('aria-expanded',String(disclosure.open));
  disclosure.append(summary,body);animateChatDisclosure(disclosure,body);group.append(disclosure);return group;
}
const simpleApprovalTools=new Set(['bot_instructions_update','guest_exec','computer_open_url','computer_click','computer_type','computer_key','computer_scroll','computer_browser_task','routine_create','routine_update','routine_control','inbox_monitor_save','share_file']);
function simpleApproval(a){return simpleApprovalTools.has(a.tool)&&!a.args?.artifact_id&&!a.connector_artifact;}
const trayState=new Map(),queueEditBusy=new Set(),withdrawnQueueMessages=new Set();
function approvalChat(run){const source=state.chats.find(c=>c.id===run?.chat_id);return source&&!source.bot_only&&!source.archived?source.id:run?'dm-'+run.bot_id:'';}
function renderRequestTray(chat,entry){
  const holder=$('composer-area');let tray=$('request-tray');
  if(!tray){tray=node('section','request-tray');tray.id='request-tray';tray.setAttribute('aria-label','Pending requests');$('queue-status').after(tray);}
  // Blurring a one-line phone draft can move the tray before a synthesized
  // touch click. Keep its geometry through activation, without cancelling
  // pointer defaults or intercepting keyboard/assistive activation.
  if(!tray.requestActivationBound){
    tray.requestActivationBound=true;let releaseTimer,press;
    const release=()=>{press=null;clearTimeout(releaseTimer);requestAnimationFrame(()=>$('composer').classList.remove('is-request-activating'));};
    tray.addEventListener('pointerdown',e=>{if(document.documentElement.hasAttribute('data-mobile')&&e.isPrimary&&e.button===0&&$('composer').contains(document.activeElement)){press={x:e.clientX,y:e.clientY};$('composer').classList.add('is-request-activating');clearTimeout(releaseTimer);releaseTimer=setTimeout(release,1000);}});
    tray.addEventListener('click',release);tray.addEventListener('pointercancel',release);
    tray.addEventListener('pointermove',e=>{if(press&&Math.hypot(e.clientX-press.x,e.clientY-press.y)>10)release();});
    // Composer clearance can scroll the chat during pointer activation. Only
    // user scroll gestures cancel the guard; layout scrolling must not.
    for(const type of ['wheel','touchmove'])document.addEventListener(type,()=>{if(press)release();},{capture:true,passive:true});
  }

  // Pending feeds and conversation pages are separate reads. Once this chat
  // has a server-confirmed terminal receipt, an older feed must not resurrect
  // its controls. Retain only identities, including when that page is unloaded.
  const resolved=entry.resolvedTrayRequests??=new Set();
  for(const m of entry.messages||[]){
    if(m.approval&&['approved','denied','expired','cancelled'].includes(m.approval.status))resolved.add('approval:'+m.approval.id);
    if(m.question&&['answered','dismissed','cancelled'].includes(m.question.status))resolved.add('question:'+m.question.id);
  }
  for(const q of state.questions||[])if((q.delivery_chat_id||q.chat_id)===chat.id&&['answered','dismissed','cancelled'].includes(q.status))resolved.add('question:'+q.id);
  const answering=questionComposerMode();
  if(answering&&resolved.has('question:'+answering.q.id))finishQuestionComposer(answering.q,true);
  const requests=[];
  for(const a of state.approvals){const run=requestRun(a);if((a.status||'pending')==='pending'&&!resolved.has('approval:'+a.id)&&simpleApproval(a)&&approvalChat(run)===chat.id)requests.push({key:'approval:'+a.id,created:a.created??run.created,seq:a.message_seq??0,a,run});}
  for(const m of entry.messages||[])if(m.question?.status==='pending'&&!resolved.has('question:'+m.question.id))requests.push({key:'question:'+m.question.id,created:m.question.created??m.created,seq:m.seq,q:m.question});
  for(const q of state.questions||[])if(q.status==='pending'&&!resolved.has('question:'+q.id)&&(q.delivery_chat_id||q.chat_id)===chat.id&&!requests.some(r=>r.key==='question:'+q.id))requests.push({key:'question:'+q.id,created:q.created,seq:q.message_seq??0,q});
  requests.sort((a,b)=>a.created-b.created||a.seq-b.seq||a.key.localeCompare(b.key));
  const model=trayState.get(chat.id)||{minimized:false,key:''};trayState.set(chat.id,model);
  const selected=requests.findIndex(r=>r.key===model.key),index=selected<0?0:selected;model.key=requests[index]?.key||'';
  const answerMode=questionComposerMode(),isAnswering=!!answerMode&&model.key==='question:'+answerMode.q.id;
  const signature=JSON.stringify([chat.id,requests,isAnswering,model.minimized,model.key]);
  if(tray.dataset.signature===signature)return;tray.dataset.signature=signature;
  const wasAnswering=tray.classList.contains('is-answering')&&tray.dataset.chat===chat.id;
  const focused=tray.contains(document.activeElement),focusKey=document.activeElement?.dataset.questionFocus;
  tray.replaceChildren();tray.hidden=!requests.length;if(!requests.length){if(focused)$('prompt').focus({preventScroll:true});return;}
  tray.dataset.chat=chat.id;
  const item=requests[index],card=item.q?questionCard(item.q):approvalCard(item.a,item.run);
  card.classList.add('in-request-tray');card.querySelector('.task-card-title')?.remove();
  const heading=card.querySelector('.question-title,.task-description,h3');
  const title=heading?.textContent||'Review request';
  tray.classList.toggle('is-answering',isAnswering);tray.classList.toggle('is-minimized',model.minimized&&!isAnswering);
  tray.setAttribute('aria-label',isAnswering?'Answering: '+title:'Pending requests');
  if(model.minimized&&!isAnswering&&requests.length===1&&item.q&&[...progressGroups(entry.messages||[],entry).values()].some(items=>taskQuestions(items,entry).some(m=>m.question.id===item.q.id))){tray.hidden=true;if(focused)focusTaskQuestion(item.q.id);return;}
  if(model.minimized&&!isAnswering){
    const expand=button('',()=>{model.minimized=false;renderRequestTray(chat,entry);},'request-tray-expand');
    expand.setAttribute('aria-label',requests.length+' pending request'+(requests.length===1?'':'s'));
    expand.setAttribute('aria-expanded','false');expand.dataset.questionFocus='expand';
    expand.append(node('span','request-tray-preview',title),node('span','request-tray-count',requests.length+' request'+(requests.length===1?'':'s')),icon('chevron',14));
    tray.append(expand);if(focused)expand.focus({preventScroll:true});return;
  }
  const header=node('div','request-tray-header'),bar=node('div','request-tray-bar'),page=node('span','request-tray-page',(index+1)+' / '+requests.length);
  if(!isAnswering)header.append(requestSymbol(item.q?'chat':'lock'));
  if(isAnswering){const options=button('‹ Options',()=>leaveQuestionComposer(true),'question-back');options.dataset.questionFocus='options';options.disabled=questionPending.has(item.q.id);header.append(options);}
  if(heading){heading.classList.add('request-tray-heading');heading.title=title;if(isAnswering)heading.id='question-composer-title';header.append(heading);}
  const step=delta=>{const next=index+delta;if(next<0||next>=requests.length)return;if(questionComposerMode())leaveQuestionComposer();model.key=requests[next].key;renderRequestTray(chat,entry);};
  if(requests.length>1){
    const previous=iconButton('chevron','Previous request',()=>step(-1)),next=iconButton('chevron','Next request',()=>step(1));
    previous.classList.add('request-tray-prev');previous.dataset.questionFocus='previous-request';next.dataset.questionFocus='next-request';
    previous.disabled=index===0;next.disabled=index===requests.length-1;bar.append(previous,page,next);
  }
  const minimize=iconButton('chevron','Minimize pending requests',()=>{model.minimized=true;renderRequestTray(chat,entry);state.chatKey='';void renderChat(true,'cached');if(entry.questionReturn){focusTaskQuestion(entry.questionReturn);}});
  minimize.classList.add('request-tray-minimize');minimize.dataset.questionFocus='minimize';minimize.setAttribute('aria-expanded','true');if(!isAnswering)bar.append(minimize);
  const dismiss=card.querySelector('.question-dismiss');if(dismiss)bar.append(dismiss);
  card.querySelector('.question-heading')?.remove();
  header.append(bar);
  const details=card.querySelector('.task-details>summary');if(details)details.textContent='Details';
  tray.append(header,card);
  if(isAnswering){
    card.inert=true;const height=card.getBoundingClientRect().height;
    if(!wasAnswering&&!chatMotionReduced()&&height){card.animate([{height:height+'px',opacity:1,overflow:'hidden',transform:'translateY(0)'},{height:'0px',opacity:0,overflow:'hidden',transform:'translateY(-4px)'}],{duration:180,easing:'cubic-bezier(.2,.8,.2,1)',fill:'forwards'}).finished.then(()=>{card.hidden=true;}).catch(()=>{});}else card.hidden=true;
    syncQuestionComposer();return;
  }
  if(wasAnswering&&!chatMotionReduced()){const height=card.getBoundingClientRect().height;card.animate([{height:'0px',opacity:0,overflow:'hidden',transform:'translateY(-4px)'},{height:height+'px',opacity:1,overflow:'hidden',transform:'translateY(0)'}],{duration:180,easing:'cubic-bezier(.2,.8,.2,1)'});}
  if(focused){
    const target=focusKey==='expand'?card.querySelector('button:not(:disabled),textarea:not(:disabled)'):focusKey&&[...tray.querySelectorAll('[data-question-focus]')].find(n=>n.dataset.questionFocus===focusKey&&!n.disabled);
    (target||tray.querySelector('button:not(:disabled)'))?.focus({preventScroll:true});
  }
}
function queuedMessageWaiting(message){
 const deliveries=message.delivery||[];
 return deliveries.length>0&&deliveries.every(d=>d.status==='queued');
}
// Normal sends can briefly have queued runs too. Only hold back an explicit
// queue request, and only until its first recipient picks it up.
function pendingQueueMessage(message){
  return message.sender==='user'&&message.kind==='message'&&queuedMessageWaiting(message)&&
    message.delivery.every(d=>d.mode==='queue'&&!d.steer_requested&&!d.into_run_id);
}
function renderQueuedMessages(chatId,messages){
  const list=$('queued-messages');
  const key=JSON.stringify(messages.map(m=>[m.seq,m.text,m.files,m.reply_to]));
  if(list.dataset.chat===chatId&&list.queueKey===key)return;
  const focused=list.contains(document.activeElement)?document.activeElement.closest('[data-queue-seq]')?.dataset.queueSeq:null;
  const previousTop=list.scrollTop,atBottom=list.scrollHeight-list.clientHeight-previousTop<2;
  list.dataset.chat=chatId;
  list.queueKey=key;
  list.hidden=!messages.length;
  list.replaceChildren(...messages.map(m=>{
    const item=node('div','queued-message');
    item.dataset.queueSeq=m.seq;
    const body=node('div','queued-copy'),text=node('span','queued-text',m.text);
    text.title=m.text;
    body.append(text);
    if(m.files?.length){
      const names=m.files.map(file=>file.name||'Attachment').join(', ');
      const files=node('span','queued-files',names);
      files.prepend(icon('paperclip',13));
      files.title=names;
      body.append(files);
    }
    const edit=iconButton('edit','Edit queued message',()=>editQueuedMessage(m,chatId));
    item.append(icon('queue',15),body,edit);
    return item;
  }));
  if(!list.hidden){
    list.scrollTop=atBottom?list.scrollHeight:previousTop;
    if(focused)list.querySelector('[data-queue-seq="'+focused+'"] button')?.focus({preventScroll:true});
  }
}
function withdrawnQueueMessage(message,chatId){
  return message.kind==='withdrawn'||withdrawnQueueMessages.has(state.token+':'+chatId+':'+message.seq)||
    (message.sender==='user'&&(message.delivery||[]).length>0&&message.delivery.every(d=>d.status==='withdrawn'));
}
function applyQueuedEdit(claim,payload){
  const chatId=claim.chat_id,key=chatId+':'+claim.seq,visible=composerChatId()===chatId&&!questionComposerMode();
  if(visible)saveDraft();
  state.drafts??=new Map();
  const base=state.drafts.get(chatId)||'';
  state.drafts.set(chatId,base?base+'\n\n'+payload.text:payload.text);
  pendingFiles.set(chatId,[...new Map([...(pendingFiles.get(chatId)||[]),...(payload.files||[])].map(f=>[f.id||f,f])).values()]);
  if(!state.replyDrafts.has(chatId)&&payload.reply_to){
    const quoted=conversationHistory(chatId).messages?.find(m=>m.seq===payload.reply_to);
    const excerpt=payload.reply_excerpt||'';
    state.replyDrafts.set(chatId,{seq:payload.reply_to,sender:quoted?.sender||'',text:excerpt?excerpt.slice(0,500):quoted?plainMessage(quoted.text).slice(0,500):'Quoted message',...(excerpt?{excerpt}:{})});
  }
  state.draftRecipients.set(chatId,[...new Set([...(state.draftRecipients.get(chatId)||[]),...(payload.mentions||[])])]);
  state.draftModes.set(chatId,'queue');
  withdrawnQueueMessages.add(state.token+':'+key);
  const old=conversationHistory(chatId).messages?.find(m=>m.seq===claim.seq);if(old)old.kind='withdrawn';
  state.queueEdits.delete(key);
  if(visible){$('prompt').value=state.drafts.get(chatId);normalizePromptMentions();renderPendingFiles();renderReplyDraft();resizeComposer();}
  persistConversation();
}
async function restoreQueuedEdit(claim,focus=false){
  const originalToken=state.token,chatId=claim.chat_id,key=chatId+':'+claim.seq,busyKey=originalToken+':'+chatId;
  if(queueEditBusy.has(busyKey))return;
  queueEditBusy.add(busyKey);
  try{
    const payload=claim.payload||await api('/chats/'+encodeURIComponent(chatId)+'/messages/'+claim.seq,'PATCH',{restore_to_composer:true,expected_text:claim.expected_text,request_id:claim.request_id});
    if(state.token!==originalToken)return;
    // Persist the receipt before applying it, so reloads can finish a successful withdrawal.
    claim.payload=payload;persistConversation();applyQueuedEdit(claim,payload);
    if(focus&&composerChatId()===chatId&&!questionComposerMode())$('prompt').focus();
  }catch(error){
    if(state.token!==originalToken)return;
    if([400,409].includes(error.status)&&error.message.includes('already reached')){state.queueEdits.delete(key);persistConversation();}
    notice(error.message,true);return;
  }finally{queueEditBusy.delete(busyKey);}
  // Refresh errors must not turn a successful restore into another edit attempt.
  if(state.token===originalToken)try{
    const chat=state.chats.find(c=>c.id===chatId);
    if(chat&&currentConversationId()===chatId)await renderPreparedSharedChat(chat,true,'cached');
    await refresh(true);
  }catch(error){notice(error.message,true);}
}
function resumeQueuedEdits(chatId){
  const token=state.token;
  queueMicrotask(async()=>{
    for(const claim of [...state.queueEdits.values()]){
      if(state.token!==token||composerChatId()!==chatId)return;
      if(claim.chat_id===chatId)await restoreQueuedEdit(claim);
    }
  });
}
function editQueuedMessage(message,chatId){
  if(composerChatId()!==chatId||queueEditBusy.has(state.token+':'+chatId))return;
  if(questionComposerMode())leaveQuestionComposer();
  const files=pendingFiles.get(chatId)||[];
  if(files.some(f=>f.loading)){notice('Wait for your files to finish uploading.',true);return;}
  if(files.length+(message.files||[]).length>5){notice('A message can have up to five files. Remove a draft attachment before editing this message.',true);return;}
  const key=chatId+':'+message.seq;
  let claim=state.queueEdits.get(key);
  if(!claim){claim={request_id:crypto.randomUUID(),expected_text:message.text,seq:message.seq,chat_id:chatId};state.queueEdits.set(key,claim);persistConversation();}
  void restoreQueuedEdit(claim,true);
}

const connectorIssues=new Set(['failed','interrupted','cancelled']);
const connectorActivity={preparing:'Preparing',approved:'Queued',ready:'Queued',executing:'Calling'};
function connectorActivityDots(){
  const dots=node('span','connector-call-dots');dots.setAttribute('aria-hidden','true');
  for(let i=0;i<3;i++)dots.append(node('span','','.'));
  return dots;
}
function connectorCallSummary(card){
  const brand=connectorBrand(card.connection,card.tool,card.connector),summary=node('summary','connector-call-summary');
  const verbs={...connectorActivity,completed:card.email_send?'Sent via':'Called',denied:'Declined',interrupted:'Interrupted',failed:'Failed',cancelled:'Cancelled'};
  const tool=String(card.tool||'').split('__').at(-1);
  const label=node('span','connector-call-label',`${verbs[card.status]||card.status} ${brand.name}`);
  if(tool)label.append(node('span','connector-call-tool',` (${tool})`));
  summary.title=`${label.textContent} · ${card.source||'Connector'} · ${state.bots.find(b=>b.id===card.bot_id)?.name||'Your bot'}`;
  summary.classList.toggle('has-issue',connectorIssues.has(card.status));
  summary.append(connectorLogo(brand),label);
  if(['preparing','executing'].includes(card.status))label.append(connectorActivityDots());
  summary.append(icon('chevron',14));return summary;
}
function connectorBatchSummary(messages,className){
  const summary=node('summary',className),logos=node('span','connector-stack-logos'),copy=node('span','connector-stack-copy');
  const cards=messages.map(m=>m.connector_artifact);
  const brands=[...new Map(cards.map(c=>{const b=connectorBrand(c.connection,c.tool,c.connector);return[b.key,b];})).values()];
  for(const brand of brands.slice(0,3))logos.append(connectorLogo(brand));
  const failed=cards.filter(c=>connectorIssues.has(c.status)).length;
  const active=cards.filter(c=>connectorActivity[c.status]);
  copy.append(node('span','',`${cards.length} tool ${cards.length===1?'call':'calls'}`));
  if(failed)copy.append(node('span','connector-stack-failures',` · ${failed} ${failed===1?'issue':'issues'}`));
  // Surface ongoing work even when a later call finishes first.
  if(active.length){
    const c=active[0],status=active.length===1?`${connectorActivity[c.status]} ${connectorBrand(c.connection,c.tool,c.connector).name}`:`${active.length} active`;
    const activity=node('span','connector-stack-active');
    activity.append(node('span','connector-stack-separator',' · '),status,connectorActivityDots());copy.append(activity);
  }
  summary.append(logos,copy,icon('chevron',14));
  summary.title=brands.map(b=>b.name).join(', ');
  summary.setAttribute('aria-label',copy.textContent+' · '+summary.title);
  return summary;
}
function connectorStack(messages,entry){
  const key=String(messages[0].seq),group=node('article','connector-stack-group');group.dataset.message=key;group.dataset.scrollMessages=messages.map(m=>m.seq).join(' ');
  const details=node('details','connector-stack');details.dataset.connectorStack=key;
  entry.openConnectorStacks??=new Set();details.open=messages.some(m=>entry.openConnectorStacks.has(String(m.seq)));
  const summary=connectorBatchSummary(messages,'connector-stack-summary');
  const body=node('div','connector-stack-body');for(const m of messages){const card=connectorMessage(m,entry.id);conversationRenderSignatures.set(card,conversationSignature(card));body.append(card);}
  const expansion=node('div','chat-disclosure-body');expansion.append(body);
  details.append(summary,expansion);animateChatDisclosure(details,expansion);details.ontoggle=()=>{if(!details.isConnected)return;for(const id of group.dataset.scrollMessages.split(' '))details.open?entry.openConnectorStacks.add(id):entry.openConnectorStacks.delete(id);};
  group.append(details);return group;
}
async function renderSharedChat(chat, force, mode='sync', signal) {
  const entry=conversationHistory(chat.id);
  // Use the refreshed unread cursor on initial load and each explicit visit,
  // without moving a reader when background activity arrives.
  if(mode==='sync'&&(entry.openingAttention||state.renderedChatId!==chat.id))captureUnreadBoundary(chat.id);
  if(chatOpening?.id===chat.id&&chatOpening.failed)return;
  if((state.renderedChatId!==chat.id||chatOpening)&&!cachedConversationReady(entry))showConversationOpening(chat.id);
  if(mode==='cached'&&!cachedConversationReady(entry))return;
  try{await renderPreparedSharedChat(chat,force,mode,signal);}
  catch(error){if(error!=='foreground-refresh')failConversationOpening(chat.id,error);throw error;}
}
// Keep queued direct-message turns together without rewriting send timestamps or
// storage cursors. Explicit steering remains interleaved with its active turn.
function orderedDirectMessages(messages,runs){
  const ordered=[...messages].sort((a,b)=>a.created-b.created||(a.history_order&&b.history_order?a.history_order.localeCompare(b.history_order):a.seq-b.seq));
  const runMap=new Map(runs.map(r=>[r.id,r])),sources=new Map();
  for(const m of messages)for(const d of m.delivery||[])sources.set(d.run_id,m);
  for(const input of messages.filter(m=>m.sender==='user').sort((a,b)=>a.seq-b.seq)){
    if(input.delivery?.length!==1)continue;
    const delivery=input.delivery[0];
    if(delivery.status==='steered'||delivery.into_run_id)continue;
    const own=runMap.get(delivery.run_id);
    let anchor=-1;
    for(let i=0;i<ordered.length;i++){
      const m=ordered[i];if(m===input)continue;
      if(m.sender==='user'){
        if(m.seq<input.seq&&m.delivery?.some(d=>d.bot_id===delivery.bot_id))anchor=i;
        continue;
      }
      if(m.sender!==delivery.bot_id||!m.run_id||m.run_id===delivery.run_id)continue;
      const source=sources.get(m.run_id),run=runMap.get(m.run_id);
      // Source sequence handles multiple sends in the same second. Older history
      // may omit the source page, in which case only a strictly older run qualifies.
      if(source?source.seq<input.seq:own&&run&&run.created<own.created)anchor=i;
    }
    const current=ordered.indexOf(input);
    if(anchor>current){ordered.splice(current,1);ordered.splice(anchor,0,input);}
  }
  return ordered;
}
// Old interruptions remain inspectable, but stop asking for attention once
// the person has moved on. Time alone never retires the latest blocked work.
function pastInterruption(message,run,messages,now=Date.now()/1000){
  if(!run||!['failed','cancelled','interrupted'].includes(run.status)||message.routine_incident?.active)return false;
  if(!Number.isFinite(message.created)||message.created>now)return false;
  const later=messages.filter(m=>m.sender==='user'&&m.kind==='message'&&m.created>=message.created&&m.seq>message.seq);
  const age=now-message.created;
  return later.length>0&&age>=600||later.length>=2&&age>=120;
}
// Back-to-back failures read as one incident: the latest stays in full with its
// action, and the earlier ones fold under a single line until opened.
function stackConsecutiveFailures(area,entry){
  const stacks=[];let current=[];
  const flush=()=>{if(current.length>1)stacks.push(current);current=[];};
  for(const child of [...area.children]){
    if(child.matches('.chat-status-group[data-failure]:not(.past-interruption-group):not([data-recovery])'))current.push(child);
    else if(!child.matches('.chat-timestamp'))flush();
  }
  flush();
  for(const groups of stacks){
    const lead=groups.at(-1),earlier=groups.slice(0,-1),first=groups[0],key=first.dataset.message;
    for(let n=first.nextElementSibling;n&&n!==lead;){const next=n.nextElementSibling;if(n.matches('.chat-timestamp'))n.remove();n=next;}
    const stack=node('div','failure-stack');stack.dataset.failureStack=key;first.before(stack);
    const same=earlier.every(g=>g.dataset.failureReason===lead.dataset.failureReason);
    const when=group=>{
      const at=new Date(Number(group.dataset.created)*1000),zone=botTimezone(),day=d=>d.toLocaleDateString(undefined,{timeZone:zone});
      if(!Number(group.dataset.created))return '';
      return at.toLocaleString(undefined,{timeZone:zone,...(day(at)===day(new Date())?{}:{month:'short',day:'numeric'}),hour:'numeric',minute:'2-digit'});
    };
    const details=node('details','failure-stack-earlier'),summary=node('summary'),body=node('div','failure-stack-body chat-disclosure-body');
    summary.append(icon('chevron',12),node('span','','Failed '+groups.length+' times'+(when(first)?' since '+when(first):'')+(same?' · same reason':'')));
    for(const group of earlier){
      group.classList.add('failure-stack-item');group.classList.toggle('same-reason',group.dataset.failureReason===lead.dataset.failureReason);
      if(when(group))group.prepend(node('time','failure-stack-time',when(group)));body.append(group);
    }
    const leadLabel=lead.querySelector('.chat-status-label');if(leadLabel&&when(lead))leadLabel.append(node('span','failure-stack-lead-time',' · '+when(lead)));
    details.append(summary,body);
    entry.openFailureStacks??=new Set();details.open=entry.openFailureStacks.has(key);
    details.ontoggle=()=>{if(details.isConnected)details.open?entry.openFailureStacks.add(key):entry.openFailureStacks.delete(key);};
    stack.append(details,lead);animateChatDisclosure(details,body);
  }
}
function quietPastInterruption(group,message,entry){
  const details=node('details','past-interruption'),summary=node('summary'),body=node('div','past-interruption-body chat-disclosure-body');
  summary.append(icon('chevron',12),node('span','',message.routine_incident?'Earlier check':'Earlier task'));
  summary.title='Previous issue. Open to review details or retry.';
  body.append(...group.childNodes);details.append(summary,body);group.append(details);group.classList.add('past-interruption-group');
  entry.openPastInterruptions??=new Set();details.open=entry.openPastInterruptions.has(message.seq);
  details.ontoggle=()=>{if(details.isConnected)details.open?entry.openPastInterruptions.add(message.seq):entry.openPastInterruptions.delete(message.seq);};
  animateChatDisclosure(details,body);
}
async function renderPreparedSharedChat(chat, force, mode='sync', signal) {
  const id=chat.id,entry=conversationHistory(id),liveArea=$('content'),area=node('div');
  if(mode==='sync')await syncChatHistory(entry,signal);
  if(currentConversationId()!==id || chatHistory.get(id)!==entry || !entry.loaded)return;
  // A poll can still be loading run details when Send renders a newer page.
  // Only commit details and rows belonging to the current history snapshot.
  const snapshot=entry.messages;
  const current=()=>currentConversationId()===id && chatHistory.get(id)===entry && entry.messages===snapshot;
  renderNametagStatus();
  renderRequestTray(chat,entry);
  const data={messages:entry.messages.filter(m=>!withdrawnQueueMessage(m,id))},visibleRuns=new Set(data.messages.filter(m=>['assistant','result','task_progress'].includes(m.kind)).map(m=>m.run_id).filter(Boolean));
  const listedRuns=state.allRuns.filter(r=>r.chat_id===id && !isMonitorRun(r) && (visibleRuns.has(r.id) || entry.workingRuns?.has(r.id) || (!entry.hasAfter && (active(r)||r.status==='queued'))));
  // Keep previously discovered shares available when paging past their result.
  // Only conversation-owned cached runs with a share inside this page qualify.
  const pageTimes=data.messages.map(m=>m.created),pageStart=Math.min(...pageTimes),pageEnd=Math.max(...pageTimes);
  const attachmentOwners=[...state.details].filter(([,detail])=>detail.run?.chat_id===id&&detail.attachments?.some(file=>{
    const created=detail.events?.find(event=>event.kind==='attachment'&&event.body?.id===file.id)?.created||file.created;
    return created&&(!entry.hasBefore||created>=pageStart)&&(!entry.hasAfter||created<=pageEnd);
  })).map(([runId])=>runId);
  const wanted=[...new Set([...visibleRuns,...listedRuns.map(r=>r.id),...attachmentOwners])];
  if(mode!=='cached'){
    const pending=wanted.filter(runId=>{
      const listed=state.allRuns.find(r=>r.id===runId),cached=state.details.get(runId);
      return !cached || active(cached.run) || (listed && (active(listed) || cached.run.status!==listed.status));
    });
    // Old visible results may no longer be in the recent-runs feed.
    for(let i=0;i<pending.length;i+=8){
      if(!current())return;
      await Promise.all(pending.slice(i,i+8).map(async runId=>{
        const detail=await api('/runs/'+runId,'GET',undefined,{signal});
        if(current())state.details.set(runId,detail);
      }));
    }
  }
  if(!current())return;
  const durableReplies=data.messages.some(m=>Object.hasOwn(m,'source_event_seq'));
  if(mode==='sync' && durableReplies && !entry.hasAfter) {
    const persisted=new Set(data.messages.map(m=>m.source_event_seq)),latest=data.messages.at(-1)?.created||0;
    if(listedRuns.some(r=>(state.details.get(r.id)?.events||[]).some(e=>e.kind==='assistant' && e.created>=latest && !persisted.has(e.seq)))) {
      await syncChatHistory(entry,signal);data.messages=entry.messages.filter(m=>!withdrawnQueueMessage(m,id));
      if(currentConversationId()!==id)return;
    }
  }
  if(mode==='sync')entry.openingAttention=false;
  const runs=wanted.map(runId=>state.allRuns.find(r=>r.id===runId)||state.details.get(runId)?.run).filter(Boolean);
  // Keep page cursors intact. Queued messages can be older than the visible
  // page after a long stream, so the server also returns those separately.
  const queued=new Map();
  if(!chat.shared){
    for(const m of entry.queuedMessages||[])if(pendingQueueMessage(m)&&!withdrawnQueueMessage(m,id))queued.set(m.seq,m);
    for(const m of data.messages){
      if(pendingQueueMessage(m))queued.set(m.seq,m);
      else queued.delete(m.seq);
    }
    if(queued.size)data.messages=data.messages.filter(m=>!queued.has(m.seq));
  }
  renderQueuedMessages(id,[...queued.values()].sort((a,b)=>a.seq-b.seq));
  if(chat.id.startsWith('dm-')&&!chat.shared)data.messages=orderedDirectMessages(data.messages,runs);
  const workers=prepareChatPresentation(entry,runs,data.messages,mode);
  const groupWorkers=chat.shared?sharedConversationWorkers(chat,entry.sharedWorkers||[],state.allRuns):workers.map(r=>({...r,label:state.activities[r.bot_id]?.run_id===r.id?liveActivity(r.bot_id).label:undefined,participant:r.bot_id,name:state.bots.find(b=>b.id===r.bot_id)?.name||'Bot'}));
  const keep=new Set(runs.map(r=>r.id));
  for(const [runId,detail] of state.details){if(state.details.size<=200)break;if(!keep.has(runId)&&!active(detail.run))state.details.delete(runId);}
  const pastIssues=new Set(data.messages.filter(m=>pastInterruption(m,runs.find(r=>r.id===m.run_id),data.messages)).filter(m=>{
    const row=liveArea.querySelector(`[data-message="${m.seq}"]`),selection=getSelection();
    return row?.classList.contains('past-interruption-group')||!row?.contains(document.activeElement)&&!(selection&&!selection.isCollapsed&&(row?.contains(selection.anchorNode)||row?.contains(selection.focusNode)));
  }).map(m=>m.seq));
  const key = JSON.stringify([
    id,
    data.messages,[...pastIssues],
    helperWork(chat.id.startsWith('dm-')?chat.id.slice(3):null),entry.pendingWaits,entry.commands,groupWorkers,unreadBoundaries.get(id)?.through,
    chat.shared?state.allRuns.filter(r=>r.chat_id===id&&active(r)).map(r=>[r.id,r.bot_id,r.status,stoppingTasks.has(r.id)]):null,
    entry.hasBefore,entry.hasAfter,entry.error,state.general.show_activity === true,state.general.name,
    state.bots.map(b=>[b.id,b.name,b.profile]),
    runs,
    workers.map(r=>r.id),
    state.approvals,
    state.userTasks,
    runs.map((r) => [state.details.get(r.id)?.events,state.details.get(r.id)?.attachments]),
  ]);
  if (state.chatKey === key && state.renderedChatId===id) return;
  state.chatKey = key;
  state.renderedChatId = id;
  beginChatRender(id);
  unreadObserver.disconnect();
  if(entry.hasBefore)area.append(historyEdge(entry,'older'));
  if (!queued.size && !data.messages.length && !runs.length && !entry.pendingWaits?.length && !entry.commands?.length && !helperWork(chat.id.startsWith('dm-')?chat.id.slice(3):null) && !pendingHumanRequests().some(t=>humanRequestChat(t)===id||'dm-'+t.bot_id===id||delegationContext(state.allRuns.find(r=>r.id===t.run_id))?.target?.id===id) && !state.approvals.some(a=>(a.status||'pending')==='pending'&&(requestRun(a)?.status==='awaiting_approval'&&'dm-'+requestRun(a).bot_id===id))) {
    const empty = node("div", "empty"),
      avatars = chat.id.startsWith('dm-')?buddy(state.bot,55):participantStack(chat,'tile');
    empty.append(
      avatars,
      node(
        "h1",
        "",
        chat.id.startsWith("dm-") ? `Hey, I'm ${state.bot.name}.` : chat.name,
      ),
      node(
        "p",
        "",
        (chat.shared||chat.members.length > 1)
          ? "A place to think and work together. Use @ to bring someone in."
          : profile(state.bot).description || "What can I take off your plate?",
      ),
    );
    area.append(empty);
    const restoreActivityFocus=prepareActivityCarousels(liveArea);
  const animateActivity=mode==='sync'&&!entry.historyChanged;
  reconcileConversation(liveArea,area,animateActivity);
  syncActivityCarousels(liveArea,entry,{motion:motionAllowed,animate:animateActivity,following:()=>chatScroll.follow,onNavigate:(row,offset)=>{
    chatScroll.follow=false;chatScroll.anchor={key:row.dataset.message,offset};restoreChatPosition();
  }});restoreActivityFocus();entry.historyChanged=false;
    endChatRender();
    return;
  }

  let sequenceAvatar = null, previousSender = null,
    previousTime = 0;
  function appendTranscriptTimestamp(created){
    if (created - previousTime > 1800) {
      area.append(
        node(
          "div",
          "chat-timestamp",
          new Date(created * 1000).toLocaleString(undefined, {timeZone:botTimezone(),
            month: "short",
            day: "numeric",
            hour: "numeric",
            minute: "2-digit",
          }),
        ),
      );
      previousSender = null;
    }
    previousTime = created;
  }
  const boundary=unreadBoundaries.get(id);let unreadInserted=false;
  const attachmentPlan=transcriptAttachments(data.messages,runs,state.details,{...entry,directOrder:chat.id.startsWith('dm-')&&!chat.shared});
  const fallbackAttachments=new Set();
  const remainingAttachments=files=>(files||[]).filter(file=>{if(attachmentPlan.projected.has(file.id)||fallbackAttachments.has(file.id))return false;fallbackAttachments.add(file.id);return true;});
  // Group only adjacent documents from the same run in the same transcript
  // slot. A message, media item or timestamp divider always starts a new group.
  function shareRows(slot){
    const items=attachmentPlan.rows.get(slot)||[],rows=[];
    const documentFile=({file})=>file.kind==='file'&&!chatMediaType(file);
    for(let start=0;start<items.length;){
      const first=items[start];let end=start+1;
      if(documentFile(first))while(end<items.length&&items[end].run.id===first.run.id&&documentFile(items[end])&&items[end].created-items[end-1].created<=1800)end++;
      const block=items.slice(start,end);
      if(block.length>3)rows.push({kind:'shared_attachment',text:'Shared files',attachment:first,shares:block});
      else for(const attachment of block)rows.push({kind:'shared_attachment',text:'Shared file',attachment});
      start=end;
    }
    return rows;
  }
  const transcript=data.messages.flatMap((m,i)=>[...shareRows(i),m]);
  transcript.push(...shareRows(data.messages.length));
  const stacked=new Set(),reminderGroups=new Map(),summaries=progressGroups(data.messages,entry),taskQuestionSeqs=new Set([...summaries.values()].flatMap(items=>taskQuestions(items,entry).map(m=>m.seq)));
  const batches=connectorBatches(transcript,boundary,runs,m=>taskReviewGroup(m,summaries,id,data.messages));
  // A run/bot pair must name exactly one persisted task. Ambiguous or absent
  // ownership keeps the standalone status instead of hiding unrelated work.
  const taskOwners=new Map();
  for(const [key,items] of summaries)for(const m of items){
    const identity=JSON.stringify([m.run_id,m.sender]);
    if(!taskOwners.has(identity))taskOwners.set(identity,key);
    else if(taskOwners.get(identity)!==key)taskOwners.set(identity,null);
  }
  const waitGroups=new Map();
  if(!entry.hasAfter)for(const wait of entry.pendingWaits||[]){
    const key=taskOwners.get(JSON.stringify([wait.parent_run_id,wait.requester_bot_id]));
    if(key&&state.bots.some(b=>b.id===wait.bot_id)){const waits=waitGroups.get(key)||[];waits.push(wait);waitGroups.set(key,waits);}
  }
  for(const m of data.messages)if(m.kind==='reminder_card'&&m.planning?.batch_id){const key=m.planning.batch_id,items=reminderGroups.get(key)||[];items.push(m);reminderGroups.set(key,items);}
  const taskTrackers=new Map([...summaries].map(([key,items])=>[key,summaryProgress(items,entry,runs,waitGroups.get(key),(runId,botId,group)=>taskOwners.get(JSON.stringify([runId,botId]))===group)]));
  const ownedWaits=new Set([...taskTrackers.values()].flatMap(t=>t._progressWaits||[]));
  const workerTask=run=>{
    const key=taskOwners.get(JSON.stringify([run.id,run.bot_id||run.participant])),tracker=key&&taskTrackers.get(key);
    return tracker?._progressRunId===run.id&&!tracker.classList.contains('brief-progress')&&tracker.dataset.progressFinished==='false'?key:null;
  };
  // Emit at the first owned transcript row, even when persisted commentary
  // precedes its marker. Keep the marker identity and every message in order.
  const trackerAnchors=new Map(),anchoredTasks=new Set();
  for(const m of transcript){const key=m.progress?.group_id;if(!anchoredTasks.has(key)&&summaries.get(key)?.includes(m)){trackerAnchors.set(m.seq,taskTrackers.get(key));anchoredTasks.add(key);}}

  for (const m of transcript) try {
    if(m.kind==='voice_call'){const receipt=node('div','voice-call-receipt');receipt.dataset.message=String(m.seq);receipt.append(icon('phone',14),node('span','',m.text));area.append(receipt);previousSender=null;continue;}
    if(m.kind==='shared_attachment'){
      const {file,run,created}=m.attachment,group=node('article','message-group shared-attachment-message');
      appendTranscriptTimestamp(created);
      group.dataset.message='attachment:'+file.id;group.dataset.run=run.id;
      if(!chat.id.startsWith('dm-')){
        const bot=state.bots.find(b=>b.id===run.bot_id),member=chat.participants?.find(p=>p.bot_id===run.bot_id||p.id===run.bot_id);
        const author=node('div','message-author');author.append(node('strong','',member?.name||bot?.name||'Bot'));group.append(author);
      }
      if(m.shares){
        group.dataset.scrollMessages=m.shares.map(s=>'attachment:'+s.file.id).join(' ');
        previousTime=m.shares.at(-1).created;
      }
      renderAttachments(group,m.shares?.map(s=>s.file)||[file]);area.append(group);previousSender=null;continue;
    }
    const anchoredTracker=trackerAnchors.get(m.seq);
    if(m.interruption_hidden||m.status_notice?.continued_by){
      const files=node('article','message-group');files.dataset.message=String(m.seq);
      if(m.files?.length)files.append(fileLinks(m.files));
      renderAttachments(files,remainingAttachments(m.attachments||state.details.get(m.run_id)?.attachments));
      if(files.children.length)area.append(files);
      continue;
    }
    if(stacked.has(m.seq)||m.kind==='continuation'||(!m.text?.trim()&&!m.secret_request&&!m.connector_artifact&&m.kind!=='task_progress')){
      if(anchoredTracker){appendTranscriptTimestamp(m.created);area.append(anchoredTracker);}
      continue;
    }
    if(m.kind==='task_progress'&&!summaries.has(m.progress?.group_id))continue;
    if(hiddenCompletionMessage(m) && !runs.find(r=>r.id===m.run_id)?.error)continue;
    if(boundary&&!unreadInserted&&!['connector_artifact','task_progress'].includes(m.kind)&&(chat.shared?!m.mine:m.sender!=='user')&&m.sender!=='system'&&m.seq>boundary.after&&m.seq<=boundary.through){
      unreadInserted=true;
      const divider=node('div','unread-divider','New');divider.dataset.chat=id;divider.setAttribute('role','separator');divider.setAttribute('aria-label','New activity since your last visit');
      if(boundary.seenAt&&Date.now()-boundary.seenAt>8000)divider.classList.add('has-faded');
      area.append(divider);unreadObserver.observe(divider);
    }
    if(anchoredTracker){appendTranscriptTimestamp(m.created);area.append(anchoredTracker);}
    if(m.kind==='task_progress'){previousSender=null;continue;}
    if(taskQuestionSeqs.has(m.seq)){const owner=runs.find(r=>r.id===m.question.run_id)||state.allRuns.find(r=>r.id===m.question.run_id)||state.details.get(m.question.run_id)?.run;area.append(attachTaskReview(taskQuestionReceipt(m,entry,m.question.task_group_id,owner?.progress_started||owner?.created||0),m.question.task_group_id,taskTrackers,m.question.status==='pending'));previousSender=null;continue;}
    if(m.secret_request){
      const group=node('article','message-group secret-message');group.dataset.message=String(m.seq);group.append(m.secret_request.interaction?ownerSignInCard(m.secret_request):secretCard(m.secret_request));area.append(group);previousSender=null;continue;
    }
    if(m.kind==='connection_card'&&validConnectionCard(m.text)){
      const group=node('article','message-group connection-message');group.dataset.message=String(m.seq);group.append(chatConnectionCard(m.text));area.append(group);previousSender=null;continue;
    }
    if(m.approval){const reviewGroup=taskReviewGroup(m,summaries,id,data.messages);if(m.approval.status==='pending'&&!reviewGroup){previousSender=null;continue;}const group=node('article','message-group approval-message');group.dataset.message=String(m.seq);const run=runs.find(r=>r.id===m.run_id)||state.allRuns.find(r=>r.id===m.run_id)||{id:m.run_id,chat_id:chat.id,bot_id:m.sender};group.append(approvalCard(m.approval,run));area.append(attachTaskReview(group,reviewGroup,taskTrackers,(m.approval.status||'pending')==='pending'));previousSender=null;continue;}
    if(m.visual_panel){
      const group=node('article','message-group visual-message');group.dataset.message=String(m.seq);
      group.append(visualPanel(m.visual_panel,{...workflowOptions(chat.id,m.visual_panel),onDiscuss:pick=>{const text=`Let's discuss ${pick.name} (${pick.url}) from the saved comparison “${m.visual_panel.title}” (panel ${pick.panel_key}, product ${pick.product_id}).`; $('prompt').value=text;resizeComposer();$('prompt').dispatchEvent(new Event('input',{bubbles:true}));$('prompt').focus();}}));
      area.append(group);previousSender=null;continue;
    }
    if(m.workspace_artifact&&m.artifact_action==='updated'){
      const group=node('article','message-group artifact-update-message');group.dataset.message=String(m.seq);group.dataset.activityCreated=String(m.created||0);
      group.append(artifactUpdateRow(m.workspace_artifact,chatArtifactOptions()));
      area.append(group);previousSender=null;continue;
    }
    if(m.workspace_artifact){const group=node('article','message-group chat-artifact');group.dataset.message=String(m.seq);group.append(workspaceArtifactCard(m.workspace_artifact,chatArtifactOptions()));area.append(group);previousSender=null;continue;}
    if(m.kind==='model_change'){
      area.append(modelChangeNotice(m));previousSender=null;sequenceAvatar=null;continue;
    }
    if(m.connector_artifact){
      const reviewGroup=taskReviewGroup(m,summaries,id,data.messages);
      if(reviewGroup&&!['pending','changes_requested'].includes(m.connector_artifact.status)&&taskTrackers.get(reviewGroup)?.querySelector('.task-connector-drawer')?.dataset.connectorIds.split(' ').includes(m.connector_artifact.id)){previousSender=null;continue;}
      const candidate=batches.get(m.seq),batch=candidate?.every(item=>taskReviewGroup(item,summaries,id,data.messages)===reviewGroup)?candidate:null;if(batch)for(const item of batch)stacked.add(item.seq);
      area.append(attachTaskReview(batch?connectorStack(batch,entry):connectorMessage(m,id),reviewGroup,taskTrackers,['pending','changes_requested'].includes(m.connector_artifact.status)));previousSender=null;continue;
    }
    if (m.planning) {
      const batch=m.kind==='reminder_card'&&m.planning.batch_id?reminderGroups.get(m.planning.batch_id):undefined;
      if(batch)for(const item of batch)stacked.add(item.seq);
      const records=m.kind==='checklist'||m.kind==='reminder'?[m.planning]:(m.planning_batch?.length?m.planning_batch:batch?.map(item=>item.planning)||[m.planning]);
      for(const [index,record] of records.entries()){
        const group=node('article','message-group planning-message');group.dataset.message=index?String(m.seq)+':'+record.id:String(m.seq);group.dataset.scrollMessages=String(m.seq);
        const original=batch?.find(item=>item.planning.id===record.id);if(original)group.dataset.message=String(original.seq);else if(batch)group.dataset.message=String(m.seq)+':'+record.id;
        if(m.kind==='checklist')group.append(checklistCard(record));
        else {group.dataset.reminderRevision=String(record.revision||0);group.dataset.activityKey=m.kind+':'+record.id;group.dataset.activityCreated=String(original?.created||m.created||0);group.classList.add('activity-reminder-message');group.append(reminderReceipt(record,m.kind==='reminder',entry));}
        area.append(group);
      }
      previousSender=null;continue;
    }
    if (m.kind === 'workspace_import' && m.workspace_import) {
      const group=node('article','message-group');group.dataset.message=String(m.seq);group.append(workspaceUI.card(m.workspace_import));area.append(group);previousSender=null;continue;
    }
    if (m.kind === 'bot_draft' && m.draft) {
      const group = node('article','message-group');group.dataset.message=String(m.seq);group.append(botDraftCard(m.draft));area.append(group);
      previousSender=null;continue;
    }
    if (m.kind === "collaboration" && m.linked_chat_id) {
      const target = state.chats.find(c => c.id === m.linked_chat_id);
      if (target) {
        const link = button("", () => chooseChat(target), "collaboration-link");
        link.dataset.message=String(m.seq);link.dataset.activityCreated=String(m.created||0);
        link.append(icon("network", 18), node("span", "", m.text), icon("chevron", 14));
        area.append(link);
        previousSender=null;
      }
      continue;
    }
    appendTranscriptTimestamp(m.created);
    const statusRun=runs.find(r=>r.id===m.run_id)||state.details.get(m.run_id)?.run;
    const statusNotice=m.status_notice||(m.kind==='notice'?{label:'Status',text:m.text}:m.kind==='result'&&statusRun&&['failed','cancelled','interrupted'].includes(statusRun.status)?{label:statusRun.status==='cancelled'?'Task stopped':statusRun.status==='interrupted'?'Task interrupted':'Task failed',text:statusRun.error||m.text}:null);
    if(statusNotice&&m.routine_incident){
      const group=node('article','chat-status-group routine-incident');group.dataset.message=String(m.seq);group.dataset.run=m.run_id;group.dataset.routineId=m.routine_incident.routine_id;
      group.dataset.failure='routine';group.dataset.failureReason=m.routine_incident.error||statusNotice.text||'';group.dataset.created=String(m.created);
      group.append(routineIncidentCard(m.routine_incident,statusRun));
      if(pastIssues.has(m.seq))quietPastInterruption(group,m,entry);
      if(m.files?.length)group.append(fileLinks(m.files));renderAttachments(group,remainingAttachments(m.attachments||state.details.get(m.run_id)?.attachments));
      area.append(group);previousSender=null;sequenceAvatar=null;continue;
    }
    if(statusNotice){
      const recovered=!!statusNotice.continued_by;
      let group=recovered?[...area.querySelectorAll('.chat-status-group')].find(n=>n.dataset.recovery===m.run_id):null;
      if(!group){
        group=node('article','chat-status-group');group.dataset.message=String(m.seq);if(m.run_id)group.dataset.run=m.run_id;
        if(!recovered&&statusRun&&['failed','cancelled','interrupted'].includes(statusRun.status)){group.dataset.failure='task';group.dataset.failureReason=statusNotice.text||'';group.dataset.created=String(m.created);}
        if(recovered){
          group.dataset.recovery=m.run_id;
          group.append(taskRecoveryHistory());
        }
        area.append(group);
      }
      const content=recovered?node('div','recovery-message'):group;
      if(recovered){group.tabIndex=-1;content.dataset.message=String(m.seq);content.tabIndex=-1;group.querySelector('.task-recovery-body').append(content);}
      content.append(chatStatusNotice(statusNotice.label,statusNotice.text));
      if(m.files?.length)content.append(fileLinks(m.files));
      if(m.kind==='result'){
        renderAttachments(content,remainingAttachments(m.attachments||state.details.get(m.run_id)?.attachments));
        if(statusRun){content.append(messageTools(statusRun,state.details.get(statusRun.id)?.events||[]));if(!recovered&&['failed','cancelled','interrupted'].includes(statusRun.status))content.append(continueTaskButton(statusRun));}
      }
      if(pastIssues.has(m.seq)&&!recovered)quietPastInterruption(group,m,entry);
      previousSender=null;sequenceAvatar=null;continue;
    }
    const group = node("article", "message-group");
    group.dataset.message = String(m.seq);
    if (m.run_id) group.dataset.run = m.run_id;
    const participant=chat.shared?chat.participants.find(p=>p.id===m.sender):null;
    const bot = participant?.kind==='bot'?{...participant,profile:participant.avatar}:state.bots.find((b) => b.id === m.sender),
      isUser = chat.shared?m.mine===true:m.sender === "user";
    const groupMessage=!isUser&&!chat.id.startsWith('dm-');
    if(groupMessage)group.classList.add('group-message');
    // A separate bot turn can follow without an intervening user message.
    const previousRun=area.lastElementChild?.dataset.run;
    if(!groupMessage&&!isUser&&m.run_id&&previousRun&&m.run_id!==previousRun)previousSender=null;
    if(previousSender!==m.sender)sequenceAvatar=null;
    if (groupMessage && previousSender !== m.sender) {
      const who = node("div", "message-author");
      if (bot) {
        const avatar=stillMessageAvatar(bot);avatar.classList.add('message-avatar');sequenceAvatar=avatar;
        who.append(senderName(bot,avatar));
      } else if(participant?.kind==='person'){sequenceAvatar=serverChatsUI.avatar(participant,32);sequenceAvatar.classList.add('message-avatar');who.append(node('strong','',participant.name));}else who.append(node('strong','',m.sender_name||'Former member'));
      who.append(
        node("span", "muted", clock(m.created)),
      );
      group.append(who);
    }
    group.classList.toggle("same-author", previousSender === m.sender);
    previousSender = m.sender;
    const attachmentOnly=isUser&&m.files?.length&&m.text==='Please review the attached files.';
    const row = node("div", "message-row " + (isUser ? "user" : "assistant"));
    if (m.kind === 'question' && m.question) {
      if(m.question.status==='pending'){previousSender=null;continue;}
      row.append(questionCard(m.question));
    } else if (m.kind === "handoff") {
      const bubble=markdown(m.text,true);bubble.classList.add('handoff-bubble');row.append(bubble);
    } else if (isUser) {
      const bubble = node("div", "message-bubble");
      if(m.command?.command){const badge=node("span","message-command-badge","/"+m.command.command);badge.title="Saved workflow · "+(m.command.source||"Skill");bubble.append(badge);}
      const formatted=markdown(m.text,true,true);
      if(quietCompletionMarker(m.text))formatted.textContent=m.text;
      if(!attachmentOnly){bubble.append(...formatted.childNodes);foldLongMessage(bubble,String(m.seq),entry);}
      else {bubble.classList.add("attachment-only");bubble.append(fileLinks(m.files));}
      row.append(bubble);
    } else row.append(markdown(m.text));
    const bubble=row.lastElementChild;
    const commentary=!isUser&&m.kind==='assistant'&&isProgressMember(m);
    // Live previews keep their transcript ancestry and stay visible when text
    // updates gather. Reparenting an iframe reloads it even if its node survives.
    if(commentary){
      const key=m.progress.group_id,items=summaries.get(key);
      group.classList.add('progress-commentary');
      group.dataset.progressCandidate=key;
      if(items?.includes(m)&&!m.files?.length&&!bubble.querySelector('[data-shard-signature],[data-file-signature],[data-visual-signature],.chat-media,iframe,video,audio')){
        group.classList.add('task-commentary');
        group.dataset.taskCommentary=key;
        const tracker=taskTrackers.get(key);
        if(tracker)group.hidden=!tracker.querySelector('details').open;
        // Elapsed time belongs to the expanded job timeline, not inline chat updates.
        appendProgressTimestamp(bubble,m,entry,statusRun);
        const stamp=bubble.querySelector('.progress-update-time');if(stamp)bubble.append(stamp);
        const timeline=m.progress.activity?.timeline||items.find(item=>item.progress?.activity?.timeline)?.progress.activity.timeline||[];
        const tools=taskUpdateTools(timeline.filter(item=>item.message_seq===m.seq),entry,key+':'+m.seq,statusRun?.progress_started||statusRun?.created);
        if(tools)bubble.append(tools);
      }
    }
    // Inline updates start the same post as the reply. A long job owns its
    // own byline, so its expanded notes must never hide the answer's author.
    const inlineUpdate=commentary&&!groupMessage&&!group.classList.contains('task-commentary');
    if(!isUser&&['message','assistant','result','voice_recap'].includes(m.kind)&&(!commentary||inlineUpdate))group.classList.add('conversation-answer');
    if(!isUser&&m.kind!=='question')foldLongMessage(bubble,String(m.seq),entry);
    if(m.reply_to)bubble.prepend(quotedMessage(chat.id,m.reply_to));
    if(m.reactions?.length)bubble.append(messageReactions(chat.id,m));
    if(['message','assistant','result','handoff','voice_recap'].includes(m.kind)){
      group.tabIndex=0;group.dataset.messageFocus='group';
      const actions=messageActions(chat.id,m);if(attachmentOnly)actions.querySelector('[data-message-action="copy"]')?.remove();row.classList.add('has-message-actions');
      if(isUser&&!chat.shared&&(queuedMessageWaiting(m)||state.queueEdits.has(chat.id+':'+m.seq))){
        const edit=iconButton('edit','Edit queued message',()=>editQueuedMessage(m,chat.id));edit.dataset.messageFocus='edit';edit.dataset.messageAction='edit';actions.append(edit);actions.classList.add('has-queued-edit');
      }
      if(isUser||group.classList.contains('conversation-answer')){
        group.classList.add('chat-post');
        group.classList.toggle('chat-post-self',isUser);
        // Group replies already have participant-specific names and avatars.
        if(!groupMessage){
          const name=isUser?(state.general.name||'You'):(bot?.name||m.sender_name||state.bot?.name||'Kindred');
          group.append(chatByline(name,actions,isUser));
        }
      }
      const anchor=node('div','message-actions-anchor');anchor.append(actions);
      if(isUser)row.prepend(anchor);else row.append(anchor);
    }
    group.append(row);
    // Moving one avatar along the sequence leaves its name at the first message.
    // Anchor to the bubble so wrapped actions cannot pull it below the message.
    if(groupMessage&&sequenceAvatar)bubble.append(sequenceAvatar);
    if(m.files?.length&&!attachmentOnly){
      const images=m.files.filter(imageUpload),documents=m.files.filter(file=>!imageUpload(file));
      if(images.length){const strip=fileLinks(images);strip.classList.add('message-images');group.insertBefore(strip,row);}
      if(documents.length)group.append(fileLinks(documents));
    }
    if (m.kind === "result" || m.kind === "voice_recap") {
      renderAttachments(group, remainingAttachments(m.attachments || state.details.get(m.run_id)?.attachments));
      const run =
        runs.find((r) => r.id === m.run_id) || state.details.get(m.run_id)?.run;
      if (run && m.kind!=="voice_recap") {
        group.insertBefore(taskCards(run),row);
        group.append(messageTools(run, state.details.get(run.id)?.events || [],false));
      }
    }
    area.append(group);
  } catch(error) {
    // One message that cannot be drawn must not keep the whole chat from opening.
    console.error('Message '+m.seq+' could not be displayed',error);
    for(const partial of area.querySelectorAll('[data-message="'+CSS.escape(String(m.seq))+'"]'))partial.remove();
    const group=node('article','message-group message-unavailable');group.dataset.message=String(m.seq);
    group.append(labelledStatusNotice('This message can’t be displayed',typeof m.text==='string'?m.text:''));
    area.append(group);previousSender=null;sequenceAvatar=null;
  }

  if(chat.shared&&!entry.hasAfter)for(const run of state.allRuns.filter(r=>r.chat_id===id&&active(r)&&!workers.some(worker=>worker.id===r.id))){const cards=taskCards(run);if(cards.children.length)area.append(cards);}
  if(entry.hasAfter)area.append(historyEdge(entry,'newer'));
  for (const run of workers
    .filter(() => !entry.hasAfter)
    .reverse()) {
    const bot = state.bots.find((b) => b.id === run.bot_id),
      group = node("article", "message-group"),
      line = chat.id.startsWith("dm-") && !workerTask(run) ? workLine(bot, run) : null;
    group.dataset.run = run.id;
    const cards=taskCards(run);if(cards.children.length)group.append(cards);if(line)group.append(line);
    const events = state.details.get(run.id)?.events || [];
    const persistedEvents = new Set(data.messages.filter(m => m.run_id === run.id).map(m => m.source_event_seq).filter(Number.isInteger));
    for (const e of events.filter((e) => !durableReplies && e.kind === "assistant" && !persistedEvents.has(e.seq))) {
      const row = node("div", "message-row assistant");
      if(e.body.status_notice==='provider_error'){group.append(chatStatusNotice('Provider error',e.body.text));continue;}
      const bubble=markdown(e.body.text);foldLongMessage(bubble,`event:${run.id}:${e.seq}`,entry);row.append(bubble);
      group.append(row);
    }
    const tools=messageTools(run,events,false);if(tools.children.length)group.append(tools);
    if(group.children.length)area.append(attachTaskReview(group,workerTask(run),taskTrackers));
  }
  if(!entry.hasAfter&&!chat.id.startsWith('dm-')){
    const items=visibleGroupWorkers(groupWorkers.filter(run=>!workerTask(run)));
    if(items.length)area.append(groupActivity(items,{node,elapsed:elapsedTime,control:item=>{
      const member=chat.shared?chat.participants?.find(p=>p.id===item.participant):null;
      const run=chat.shared?state.allRuns.find(r=>r.chat_id===id&&r.bot_id===member?.bot_id&&active(r)):state.allRuns.find(r=>r.id===item.id);
      if(!run||(chat.shared&&member?.account!==chat.me?.replace(/^person:/,'')))return null;
      return taskStopButton(state.bots.find(b=>b.id===run.bot_id)||{name:item.name},run);
    },avatar:(item,size)=>{
      if(chat.shared){const member=chat.participants?.find(p=>p.id===item.participant);return serverChatsUI.avatar(member||{kind:'bot',name:item.name},size);}
      return buddy(state.bots.find(b=>b.id===item.participant)||{name:item.name},size,false);
    }}));
  }
  if(!entry.hasAfter && entry.commands?.length){
    const owners=[...new Set(entry.commands.map(job=>job.bot_id))];
    for(const owner of owners){
      const jobs=entry.commands.filter(job=>job.bot_id===owner),bot=state.bots.find(b=>b.id===owner);
      const group=node('div','command-wait');group.dataset.message='command-wait-'+owner;
      const details=node('details','command-progress');details.dataset.command=owner;
      const summary=node('summary',''),label=`${!chat.id.startsWith('dm-')&&bot?bot.name+' · ':''}Waiting for ${jobs.length===1?jobs[0].title:jobs.length+' commands'}`;
      if(bot){const avatar=buddy(bot,22,false);const working=state.allRuns.some(r=>r.bot_id===owner&&active(r));setActivity(avatar,working?reaction(owner).action:'waiting',{immediate:true});summary.append(avatar);}
      summary.append(node('span','command-wait-label',label),icon('chevron',12));summary.title=label;details.append(summary);
      const body=node('div','command-progress-body');details.append(body);
      for(const job of jobs){
        const row=node('div','command-wait-row'),stale=!job.seen||Date.now()/1000-job.seen>20;
        const status=job.stopping?'stopping':stale?'waiting for connection':job.status==='starting'?'starting':elapsedTime(job.progress?.elapsed_seconds||0);
        const text=node('span','command-wait-title',job.title);text.title=job.title;row.append(text,node('span','command-wait-status',status));
        const stop=button('',async()=>{stop.disabled=true;try{await api('/commands/'+job.id+'/stop','POST',{});await refresh();}catch(error){stop.disabled=false;notice(error.message||String(error));}},'icon-button command-stop','close');
        stop.setAttribute('aria-label','Stop '+job.title);stop.title='Stop this command';stop.disabled=job.stopping===true;row.append(stop);body.append(row);
      }
      animateChatDisclosure(details,body);group.append(details);area.append(group);
    }
  }
  const waitsByRequester=new Map();
  if(!entry.hasAfter)for(const wait of entry.pendingWaits||[]){
    if(ownedWaits.has(wait))continue;
    if(!state.bots.some(b=>b.id===wait.bot_id))continue;
    const key=wait.requester_bot_id||'',waits=waitsByRequester.get(key)||[];
    waits.push(wait);waitsByRequester.set(key,waits);
  }
  for(const [requesterId,waits] of waitsByRequester){
    const requester=state.bots.find(b=>b.id===requesterId);
    const helpers=[...new Set(waits.map(w=>w.bot_id))].map(id=>state.bots.find(b=>b.id===id));
    const group=node('article','message-group collaboration-wait'),line=node('div','collaboration-wait-row');
    group.dataset.message='collaboration-wait-'+requesterId;
    const label=(requester?.name||'A teammate')+' is waiting on '+helpers.map(b=>b.name).join(', ');
    line.title=label;
    const text=node('span','collaboration-wait-label');text.append(node('strong','',requester?.name||'A teammate'),document.createTextNode(' is waiting on '));
    helpers.forEach((helper,index)=>{
      if(index)text.append(document.createTextNode(', '));
      text.append(node('strong','',helper.name));
    });line.append(text);
    const stop=iconButton('close','Stop tasks for '+(requester?.name||'requester'),async()=>{const results=await Promise.allSettled([...new Set(waits.map(w=>w.parent_run_id))].map(parent=>api('/runs/'+parent+'/cancel','POST',{})));await refresh();const failed=results.find(result=>result.status==='rejected');if(failed)notice(failed.reason?.message||String(failed.reason));});stop.classList.add('collaboration-stop');line.append(stop);
    group.append(line);area.append(group);
  }
  // Delegated work executes in its own collaboration chat, but the helper's
  // private chat must show why that bot is occupied and user messages are queued.
  const helping=!chat.shared&&chat.id.startsWith('dm-')?helperWork(chat.id.slice(3)):null;
  if(helping&&helping.run.chat_id!==id){
    const bot=state.bots.find(b=>b.id===helping.run.bot_id);
    if(bot){const group=node('article','message-group helper-work'),line=workLine(bot,helping.run,{secondary:true});group.dataset.message='helper-work-'+helping.run.id;
      group.append(line);const queuedRun=runs.find(r=>r.status==='queued'),queued=queuedRun&&area.querySelector('article[data-run="'+CSS.escape(queuedRun.id)+'"]');if(queued)queued.before(group);else area.append(group);}
  }
  // A pending card must remain reachable even when its run is in a bot-only
  // collaboration chat or outside the loaded message page. Never copy history.
  // Legacy approvals may share a worker wrapper with narration and tool history.
  // Extract the card alone; exposing that wrapper would leak working details.
  const placedLegacyApprovals=new Set();
  for(const card of [...area.querySelectorAll('[data-approval][data-task-review-pending]')]){
    if(placedLegacyApprovals.has(card.dataset.approval)){card.remove();continue;}
    placedLegacyApprovals.add(card.dataset.approval);
    const runId=card.dataset.taskReviewRun,run=runs.find(r=>r.id===runId)||state.allRuns.find(r=>r.id===runId)||state.details.get(runId)?.run;
    if(!run)continue;
    const approval=(state.details.get(runId)?.approvals||[]).find(a=>a.id===card.dataset.approval)||state.approvals.find(a=>a.id===card.dataset.approval);
    let anchor=card;while(anchor.parentElement!==area)anchor=anchor.parentElement;
    const group=node('article','message-group approval-message');group.dataset.message='legacy-approval-'+card.dataset.approval;
    // Reviews without an explicit task/phase link retain their standalone place.
    const key=approval&&taskReviewGroup({approval,run_id:runId,sender:run.bot_id},summaries,id,data.messages);
    area.insertBefore(group,anchor);group.append(card);
    attachTaskReview(group,key,taskTrackers,card.dataset.taskReviewPending==='true');
  }
  const requestStrips=node('div','human-request-signposts');requestStrips.dataset.message='human-request-signposts-'+id;
  for(const task of pendingHumanRequests()) {
    const run=requestRun(task),delegation=delegationContext(run),bot=state.bots.find(b=>b.id===task.bot_id);
    const canonical=humanRequestChat(task),helperDM='dm-'+task.bot_id;
    if(canonical===id&&!area.querySelector('[data-user-task="'+CSS.escape(task.id)+'"]')) {
      const cards=taskCards(run),card=[...cards.querySelectorAll('[data-user-task]')].find(n=>n.dataset.userTask===task.id);
      if(card){if(run.chat_id!==id)card.prepend(node('p','muted small',delegation?.name?'Request from a task for '+delegation.name:'Request from a task for another bot'));area.append(card);}
    }
    if(id===helperDM||delegation?.target?.id===id) {
      const strip=node('div','human-request-signpost');
      strip.append(node('span','',(bot?.name||'Your bot')+' needs you'+(id!==helperDM&&delegation?.name?' for '+delegation.name+"'s task":'')+' · '+(task.title||'Computer request')),
        button('Open request',()=>openHumanRequest(task),'outline-button'));requestStrips.append(strip);
    }
  }
  if(requestStrips.children.length)area.prepend(requestStrips);
  for(const approval of state.approvals.filter(a=>(a.status||'pending')==='pending')){
    const run=requestRun(approval);if(!run||run.status!=='awaiting_approval')continue;
    const source=state.chats.find(c=>c.id===run.chat_id),target=source&&!source.bot_only&&!source.archived?source.id:'dm-'+run.bot_id;
    if(target===id&&!simpleApproval(approval)&&!area.querySelector('[data-approval="'+CSS.escape(approval.id)+'"]')){const card=approvalCard({...approval,status:approval.status||'pending'},run);card.dataset.approval=approval.id;area.append(attachTaskReview(card,taskReviewGroup({approval,run_id:run.id,sender:run.bot_id},summaries,id,data.messages),taskTrackers,true));}
  }
  // Human handoffs belong where they were requested, not beneath the live
  // worker or the final answer. Keep one stable card as its status changes.
  const placedHumanTasks=new Set();
  // Only a group's first message marks its visible position. Later members
  // must not move a handoff before an earlier group that spans the request.
  // Hidden history rows have no element and cannot serve as an anchor.
  const humanTaskMessageGroups=new Map();
  for(const group of area.children){
    if(group.dataset.message)humanTaskMessageGroups.set(group.dataset.message,group);
  }
  for(const card of [...area.querySelectorAll('[data-user-task]')]){
    const task=state.userTasks.find(t=>t.id===card.dataset.userTask);
    if(!task)continue;
    if(placedHumanTasks.has(task.id)){card.remove();continue;}
    placedHumanTasks.add(task.id);
    const event=(state.details.get(task.run_id)?.events||[]).find(e=>e.kind==='user_action'&&e.body?.id===task.id);
    const later=data.messages.find(m=>{
      if(!humanTaskMessageGroups.has(String(m.seq)))return false;
      if(m.run_id===task.run_id&&m.kind==='result')return true;
      if(m.run_id===task.run_id&&event&&Number.isInteger(m.source_event_seq))return m.source_event_seq>event.seq;
      return m.created>task.created;
    });
    const anchor=(later&&humanTaskMessageGroups.get(String(later.seq)))
      ||[...area.children].find(n=>n.dataset.run===task.run_id&&!n.dataset.message);
    const group=node('article','message-group human-handoff-message');
    group.dataset.message='human-task-'+task.id;group.append(card);
    // Only a task already underway when this request was persisted owns the
    // handoff. A later task from the same bot must not absorb an earlier request.
    const preceding=data.messages.filter(m=>m.run_id===task.run_id&&m.sender===task.bot_id&&(event&&Number.isInteger(m.source_event_seq)?m.source_event_seq<=event.seq:m.created<task.created)).sort((a,b)=>b.seq-a.seq);
    const phase=preceding.find(m=>isProgressMember(m)||m.kind==='result'||m.progress?.phase==='final_answer');
    const reviewGroup=phase&&isProgressMember(phase)&&summaries.get(phase.progress.group_id)?.includes(phase)?phase.progress.group_id:null;
    attachTaskReview(group,reviewGroup,taskTrackers,card.dataset.status==='pending');
    area.insertBefore(group,anchor||null);
  }
  groupTaskCommentary(area);
  const restoreActivityFocus=prepareActivityCarousels(liveArea);
  const animateActivity=mode==='sync'&&!entry.historyChanged;
  stackConsecutiveFailures(area,entry);
  reconcileConversation(liveArea,area,animateActivity);
  syncActivityCarousels(liveArea,entry,{motion:motionAllowed,animate:animateActivity,following:()=>chatScroll.follow,onNavigate:(row,offset)=>{
    chatScroll.follow=false;chatScroll.anchor={key:row.dataset.message,offset};restoreChatPosition();
  }});restoreActivityFocus();entry.historyChanged=false;
  const artifactTurns=data.messages.filter(m=>m.sender==='user'||m.mine===true||(chat.shared&&chat.participants?.some(p=>p.id===m.sender&&p.kind==='person'))).map(m=>String(m.seq));
  for(const card of liveArea.querySelectorAll('[data-workspace-artifact]'))card.advanceArtifactTurns?.(artifactTurns);
  for(const [seq,at] of entry.replyArrivals){
    const group=[...liveArea.children].find(n=>n.dataset.message===String(seq));
    // Run state can turn a result into a status card even without status_notice.
    // Check the final rendered shape too; only ordinary visible bubbles enter.
    if(group?.matches('.message-group:not(.progress-commentary):not([hidden])')&&group.querySelector(':scope > .message-row > .message-bubble'))revealReply(group,at);
    entry.replyArrivals.delete(seq);
  }
  for(const [seq,at] of entry.progressArrivals){
    const group=[...liveArea.children].find(n=>n.dataset.message===String(seq));
    if(group?.matches('.progress-commentary'))revealProgressNote(group,at);
    // A note born inside Gather is consumed here too. Expanding the header
    // later must not replay it as though it had just arrived.
    entry.progressArrivals.delete(seq);
  }
  releaseScreenshotUrls(true);
  for(const divider of liveArea.querySelectorAll('.unread-divider'))unreadObserver.observe(divider);
  endChatRender();
}
// Adjacent narration shares one disclosure surface. Keep interrupted runs in
// separate blocks so user messages and other bots retain their original order.
// Pending reviews stay flat and visible; settled connectors use the job drawer.
// Rich cards also retain their parents so regrouping never reloads a live frame.
function groupTaskCommentary(area){
  const owners=new Map([...area.querySelectorAll('[data-progress-group]')].map(n=>[n.dataset.progressGroup,n.dataset.progressFinished]));
  let block=null;
  for(const row of [...area.children]){
    if(!row.matches('.task-commentary[data-task-commentary]')||row.querySelector('[data-shard-signature],[data-file-signature],[data-visual-signature],.chat-media,[data-connector-artifact]')){block=null;continue;}
    if(block?.dataset.taskCommentaryBlock!==row.dataset.taskCommentary){
      block=node('div','task-commentary-block');
      block.dataset.taskCommentaryBlock=row.dataset.taskCommentary;
      block.dataset.progressFinished=owners.get(row.dataset.taskCommentary)||'false';
      block.dataset.message='task-commentary-'+row.dataset.taskCommentary+'-'+row.dataset.message;
      block.dataset.scrollMessages='';block.hidden=row.hidden;
      area.insertBefore(block,row);
    }
    block.dataset.scrollMessages+=(block.dataset.scrollMessages?' ':'')+row.dataset.message;
    row.hidden=false;block.append(row);
  }
}
const conversationRenderSignatures=new WeakMap();
function conversationSignature(node){
  if(node.classList.contains('activity-reminder-message')){
    // Open/closed is reader state, not a new reminder. Keep the header, focus
    // and in-flight reveal through polling; a changed record revision still
    // replaces its action closures with the current server revision.
    const copy=node.cloneNode(true);copy.classList.remove('activity-receipt');
    delete copy.dataset.activityHidden;delete copy.dataset.activityItem;
    for(const details of copy.querySelectorAll('details')){details.removeAttribute('open');details.classList.remove('is-collapsing');}
    return copy.outerHTML;
  }
  if(node.classList.contains("group-activity"))return node.dataset.activitySignature;
  if(!node.querySelector('[data-connector-artifact],.connector-call,[data-file-signature],[data-visual-signature],[data-decision-signature],[data-shard-signature]'))return node.outerHTML;
  const connectors=[...node.querySelectorAll('[data-connector-artifact]')].map(connectorCardSignature);
  const copy=node.cloneNode(true);for(const card of copy.querySelectorAll('[data-connector-artifact]')){const marker=document.createElement('span');marker.dataset.connectorArtifact=card.dataset.connectorArtifact;card.replaceWith(marker);}for(const receipt of copy.querySelectorAll('[data-decision-signature]')){const marker=document.createElement('span');marker.dataset.decisionSignature=receipt.dataset.decisionSignature;receipt.replaceWith(marker);}for(const call of copy.querySelectorAll('.connector-call')){call.removeAttribute('open');call.classList.remove('is-collapsing');call.querySelector(':scope>summary')?.removeAttribute('aria-expanded');call.querySelector(':scope>.chat-disclosure-body')?.removeAttribute('inert');}
  // Saved/download progress is local UI state, not a changed chat message.
  // Keep its card and any open preview mounted when incoming messages render.
  for(const panel of copy.querySelectorAll('[data-visual-signature]')){const marker=document.createElement('span');marker.dataset.visualSignature=panel.dataset.visualSignature;panel.replaceWith(marker);}
  for(const file of copy.querySelectorAll('[data-file-signature]')){const marker=document.createElement('span');marker.dataset.fileSignature=file.dataset.fileSignature;file.replaceWith(marker);}
  for(const shard of copy.querySelectorAll('[data-shard-signature]')){const marker=document.createElement('span');marker.dataset.shardSignature=shard.dataset.shardSignature;shard.replaceWith(marker);}
  return JSON.stringify([copy.outerHTML,connectors]);
}
// Patch prose and static activity labels without remounting their reader-owned
// containers. Stateful rich cards and controls keep their own render contracts.
function patchConversationText(before,after){
  if(before.nodeType!==after.nodeType||before.nodeName!==after.nodeName){before.replaceWith(after);return;}
  if(before.nodeType===Node.TEXT_NODE){if(before.data!==after.data)before.data=after.data;return;}
  if(before.nodeType!==Node.ELEMENT_NODE)return;
  if(before.matches('.markdown-code')){const code=before.querySelector('pre'),freshCode=after.querySelector('pre');if(code&&freshCode){if(code.textContent!==freshCode.textContent||before.querySelector('.code-language')?.textContent!==after.querySelector('.code-language')?.textContent){before.querySelector('.code-toolbar')?.replaceWith(after.querySelector('.code-toolbar'));patchConversationText(code,freshCode);}return;}}
  if(before._character&&after._character){if(JSON.stringify(before._character.p)!==JSON.stringify(after._character.p))before.replaceWith(after);return;}
  if(before.matches('.task-connector-drawer')&&after.matches('.task-connector-drawer')&&before.dataset.taskConnectorDrawer===after.dataset.taskConnectorDrawer){before.syncTaskConnectors(after);return;}
  if(before.isEqualNode(after))return;
  if(before.matches('button,a,input,select,textarea,[data-shard-signature],[data-file-signature],[data-visual-signature],.chat-media')){
    // Closures on newly rendered controls refer to the latest message text.
    // Rich attachments are left to preserveShardMessage/the artifact renderer.
    before.replaceWith(after);return;
  }
  if(before.dataset.taskStatusRun!==after.dataset.taskStatusRun){
    clearTimeout(before._workTimer);before._workTextMotion?.finish();before._workSignature=null;before._workPending=null;
  }
  for(const attr of [...before.attributes])if(!after.hasAttribute(attr.name))before.removeAttribute(attr.name);
  for(const attr of after.attributes)if(before.getAttribute(attr.name)!==attr.value)before.setAttribute(attr.name,attr.value);
  if(before.matches('[data-task-status-run]')&&after.matches('[data-task-status-run]')){updateTaskStatus(before);return;}
  const old=[...before.childNodes];let cursor=before.firstChild;
  for(const fresh of [...after.childNodes]){
    const candidate=old.find(n=>n===cursor&&n.nodeType===fresh.nodeType&&n.nodeName===fresh.nodeName)
      ||old.find(n=>n.parentNode===before&&n.nodeType===fresh.nodeType&&n.nodeName===fresh.nodeName&&n.isEqualNode(fresh));
    if(candidate){if(candidate!==cursor)before.insertBefore(candidate,cursor);const following=candidate.nextSibling;patchConversationText(candidate,fresh);cursor=following;old.splice(old.indexOf(candidate),1);}
    else before.insertBefore(fresh,cursor);
  }
  for(const extra of old)extra.remove();
}
function preserveProgressCommentary(previous,next){
  if(!previous.matches('.progress-commentary')||!next.matches('.progress-commentary')||previous.dataset.message!==next.dataset.message||previous.dataset.progressCandidate!==next.dataset.progressCandidate)return false;
  if(previous.querySelector('[data-shard-signature],[data-file-signature],[data-visual-signature],.chat-media'))return false;
  previous.className=next.className;previous.hidden=next.hidden;
  if(next.dataset.taskCommentary){
    previous.dataset.taskCommentary=next.dataset.taskCommentary;
    previous.querySelector(':scope > .chat-byline')?.remove();
  }else delete previous.dataset.taskCommentary;
  return preserveOrdinaryMessage(previous,next);
}
function normalizeActionToolbar(copy){
  // Hover and focus position the toolbar locally. Ignore those offsets when
  // comparing shells so adjacent prose edits don't restart a live preview.
  for(const actions of copy.querySelectorAll('.message-actions')){
    actions.replaceChildren();
    actions.style.removeProperty('left');actions.style.removeProperty('right');
    if(!actions.getAttribute('style'))actions.removeAttribute('style');
  }
}
function preserveOrdinaryMessage(previous,next){
  if(!previous.classList.contains('message-group')||!next.classList.contains('message-group'))return false;
  const before=previous.querySelector('.message-text-content'),after=next.querySelector('.message-text-content');
  if(!before||!after)return false;
  // Iframes, previews and other live cards have separate ownership. Do not
  // move them merely because adjacent Markdown changed.
  if(before.querySelector('[data-shard-signature],[data-file-signature],[data-visual-signature],.chat-media')||after.querySelector('[data-shard-signature],[data-file-signature],[data-visual-signature],.chat-media'))return false;
  const shell=n=>{const copy=n.cloneNode(true);copy.removeAttribute('aria-description');copy.classList.remove('message-menu-open','reply-arriving','same-author','quoted-highlight');if(previous.refreshTaskCommentary){copy.removeAttribute('hidden');copy.style.removeProperty('overflow');if(!copy.getAttribute('style'))copy.removeAttribute('style');}copy.querySelector('.mobile-message-time')?.remove();copy.querySelector('.message-text-content').replaceChildren();normalizeActionToolbar(copy);const viewport=copy.querySelector('.message-text-viewport');viewport.removeAttribute('style');viewport.classList.remove('is-truncated');const toggle=copy.querySelector('.message-expand');if(toggle)toggle.replaceWith(document.createElement('button'));return copy;};
  if(!shell(previous).isEqualNode(shell(next)))return false;
  const focused=document.activeElement,action=previous.contains(focused)?focused.dataset.messageAction:null,focusPath=[];
  if(before.contains(focused))for(let n=focused;n!==before;n=n.parentNode)focusPath.unshift([...n.parentNode.childNodes].indexOf(n));
  previous.classList.toggle('same-author',next.classList.contains('same-author'));
  patchConversationText(before,after);
  previous.querySelector('.message-text-viewport')._updateLongMessage?.();
  previous.refreshTaskCommentary?.();
  const oldActions=previous.querySelector('.message-actions'),newActions=next.querySelector('.message-actions');
  if(oldActions&&newActions)oldActions.replaceChildren(...newActions.childNodes);
  if(action)previous.querySelector('[data-message-action="'+CSS.escape(action)+'"]')?.focus({preventScroll:true});
  else if(focusPath.length&&!focused.isConnected){let replacement=before;for(const index of focusPath)replacement=replacement?.childNodes[index];replacement?.focus?.({preventScroll:true});}
  return true;
}
function retainConversationSelection(target){
  const selection=getSelection();if(!selection||selection.isCollapsed||!target.contains(selection.anchorNode)||!target.contains(selection.focusNode))return ()=>{};
  const endpoint=(node,offset)=>{const row=(node.nodeType===Node.ELEMENT_NODE?node:node.parentElement)?.closest('[data-message]');if(!row)return null;const range=document.createRange();range.selectNodeContents(row);range.setEnd(node,offset);return {row,id:row.dataset.message,node,nodeOffset:offset,nodeText:node.textContent,offset:range.toString().length,text:row.textContent};};
  const anchor=endpoint(selection.anchorNode,selection.anchorOffset),focus=endpoint(selection.focusNode,selection.focusOffset);if(!anchor||!focus)return ()=>{};
  return ()=>{
    const resolve=saved=>{
      if(saved.node.nodeType===Node.TEXT_NODE&&target.contains(saved.node)&&saved.node.textContent===saved.nodeText)return [saved.node,saved.nodeOffset];
      const row=target.contains(saved.row)?saved.row:[...target.querySelectorAll('[data-message]')].find(n=>n.dataset.message===saved.id);if(!row)return null;
      const text=row.textContent;let offset=saved.offset;
      if(text!==saved.text){let prefix=0,suffix=0;while(prefix<Math.min(text.length,saved.text.length)&&text[prefix]===saved.text[prefix])prefix++;while(suffix<Math.min(text.length,saved.text.length)-prefix&&text[text.length-1-suffix]===saved.text[saved.text.length-1-suffix])suffix++;if(offset>prefix)offset=offset>=saved.text.length-suffix?offset+text.length-saved.text.length:Math.min(offset,prefix);}
      const walker=document.createTreeWalker(row,NodeFilter.SHOW_TEXT);let node,last;while(node=walker.nextNode()){last=node;if(offset<=node.length)return [node,offset];offset-=node.length;}return last?[last,last.length]:[row,0];
    };
    const a=resolve(anchor),f=resolve(focus);if(a&&f)selection.setBaseAndExtent(...a,...f);
  };
}
// Completion changes layout once. A bounded inert header paints the outgoing
// deck while the real, readable receipt is already at its final geometry.
function prepareGatherSettlement(group,next,animate){
  if(next.dataset.progressFinished!=='true'){group.finishGatherSettlement?.();return ()=>{};}
  if(group.classList.contains('activity-receipt'))return ()=>{};
  if(!animate||group.dataset.progressFinished!=='false'||!group.classList.contains('task-gather')||!motionAllowed()||!chatScroll.follow)return ()=>{};
  const heading=group.querySelector('.summary-progress-heading'),before=heading.getBoundingClientRect();
  if(before.bottom<0||before.top>innerHeight)return ()=>{};
  const ghost=node('div','gather-settlement-ghost');for(const child of heading.childNodes)ghost.append(child.cloneNode(true));ghost.inert=true;ghost.setAttribute('aria-hidden','true');
  for(const n of ghost.querySelectorAll('[id]'))n.removeAttribute('id');
  // The live avatar remains owned by the task. Its departing copy is static.
  for(const copy of ghost.querySelectorAll('.summary-progress-avatar,.summary-progress-author,.summary-progress-live-status'))copy.remove();
  return ()=>{
    if(!group.isConnected||group.dataset.progressFinished!=='true')return;
    const summary=group.querySelector('.summary-progress-heading'),after=summary.getBoundingClientRect(),box=group.getBoundingClientRect();
    Object.assign(ghost.style,{left:(before.left-box.left)+'px',top:(before.top-box.top)+'px',width:before.width+'px',height:before.height+'px'});group.append(ghost);
    const duration=240,easing='cubic-bezier(.22,1,.36,1)';
    const departure=ghost.animate([{opacity:.8,transform:'none'},{opacity:0,transform:`translate(${after.left-before.left}px,${after.top-before.top}px) scale(1,${Math.max(.45,after.height/before.height)})`}],{duration:180,easing,fill:'both'});
    const arrival=summary.animate([{opacity:0,transform:'translateY(4px)'},{opacity:1,transform:'none'}],{duration,easing});
    const interrupt=()=>group.finishGatherSettlement?.();
    const finish=()=>{departure.cancel();ghost.remove();group.removeEventListener('pointerdown',interrupt,true);group.removeEventListener('keydown',interrupt,true);delete group.finishGatherSettlement;};
    group.addEventListener('pointerdown',interrupt,true);group.addEventListener('keydown',interrupt,true);
    const control=trackMotion(arrival,duration,finish);group.finishGatherSettlement=()=>control.finish();
  };
}
function preserveProgressGroup(previous,next,animate=true){
  if(!previous.classList.contains('summary-progress')||!next.classList.contains('summary-progress')||previous.dataset.progressGroup!==next.dataset.progressGroup||previous.classList.contains('task-staged')!==next.classList.contains('task-staged'))return false;
  const settle=prepareGatherSettlement(previous,next,animate);
  const details=previous.querySelector('.summary-progress-disclosure'),body=details.querySelector('.summary-progress-body'),restarting=previous.dataset.progressFinished==='true'&&next.dataset.progressFinished==='false';
  previous.classList.toggle('brief-progress',next.classList.contains('brief-progress'));
  previous.classList.toggle('task-gather',next.classList.contains('task-gather'));
  previous.dataset.message=next.dataset.message;previous.dataset.scrollMessages=next.dataset.scrollMessages;previous.dataset.progressFinished=next.dataset.progressFinished;previous.dataset.activityCreated=next.dataset.activityCreated;
  if(next.dataset.taskStatus)previous.dataset.taskStatus=next.dataset.taskStatus;else delete previous.dataset.taskStatus;
  const oldStop=previous.querySelector(':scope>.work-stop'),newStop=next.querySelector(':scope>.work-stop'),stopFocused=oldStop===document.activeElement;
  if(oldStop&&newStop){if(!oldStop.isEqualNode(newStop))oldStop.replaceWith(newStop);}
  else if(oldStop)oldStop.remove();else if(newStop)previous.append(newStop);
  if(stopFocused&&!previous.contains(document.activeElement))(previous.querySelector(':scope>.work-stop')||details.querySelector('summary')).focus({preventScroll:true});
  patchConversationText(details.querySelector('summary'),next.querySelector('summary'));
  patchConversationText(body,next.querySelector('.summary-progress-body'));
  details.refreshDisclosure?.();
  if(restarting&&!details.open&&next.querySelector('details').open)details.querySelector('summary').onclick({preventDefault(){}});
  cancelProgressCompletion(next);
  previous.style.setProperty('--activity-bot-color',next.style.getPropertyValue('--activity-bot-color'));
  previous._progressEntry=next._progressEntry;previous._progressRunId=next._progressRunId;
  scheduleProgressCompletion(previous,next._progressCompleting);
  settle();
  return true;
}
function preserveShardMessage(previous,next){
  // Long-message folding owns a content wrapper inside the bubble. Preserve
  // that wrapper and the iframe's ancestors, not only the outer bubble.
  const before=previous.querySelector('.message-text-content')||previous.querySelector('.message-bubble'),after=next.querySelector('.message-text-content')||next.querySelector('.message-bubble');
  if(!before||!after)return false;
  const oldShards=[...before.querySelectorAll('[data-shard-signature]')],newShards=[...after.querySelectorAll('[data-shard-signature]')];
  if(!oldShards.length||oldShards.length!==newShards.length||oldShards.some((s,i)=>s.parentElement!==before||newShards[i].parentElement!==after||s.dataset.shardSignature!==newShards[i].dataset.shardSignature))return false;
  const shell=n=>{const copy=n.cloneNode(true);copy.removeAttribute('aria-description');copy.classList.remove('message-menu-open','reply-arriving');copy.querySelector('.mobile-message-time')?.remove();(copy.querySelector('.message-text-content')||copy.querySelector('.message-bubble')).replaceChildren();copy.querySelector('.message-reactions')?.remove();normalizeActionToolbar(copy);const viewport=copy.querySelector('.message-text-viewport');if(viewport){viewport.removeAttribute('style');viewport.classList.remove('is-truncated');}const toggle=copy.querySelector('.message-expand');if(toggle)toggle.replaceWith(document.createElement('button'));return copy;};
  if(!shell(previous).isEqualNode(shell(next)))return false;
  const focused=previous.contains(document.activeElement)?document.activeElement.dataset.messageFocus:null;
  // Never reparent an existing frame, including when prose is added before it.
  for(const child of [...before.childNodes])if(!oldShards.includes(child))child.remove();
  let cursor=before.firstChild,index=0;
  for(const child of [...after.childNodes]){if(newShards.includes(child)){cursor=oldShards[index++].nextSibling;}else before.insertBefore(child,cursor);}
  previous.querySelector('.message-text-viewport')?._updateLongMessage?.();
  const oldActions=previous.querySelector('.message-actions'),newActions=next.querySelector('.message-actions');
  if(oldActions&&newActions)oldActions.replaceChildren(...newActions.childNodes);
  const oldReactions=previous.querySelector('.message-reactions'),newReactions=next.querySelector('.message-reactions');
  if(oldReactions){if(newReactions)oldReactions.replaceWith(newReactions);else oldReactions.remove();}else if(newReactions)previous.querySelector('.message-bubble').append(newReactions);
  if(focused)previous.querySelector('[data-message-focus="'+CSS.escape(focused)+'"]')?.focus({preventScroll:true});
  if(next.hasAttribute('aria-description'))previous.setAttribute('aria-description',next.getAttribute('aria-description'));
  return true;
}
function connectorStackFormation(target,desired){
  if(!motionAllowed())return [];
  const rows=[...target.children],formations=[];
  for(const group of desired.children){
    if(!group.classList.contains('connector-stack-group')||group.querySelector('.connector-stack').open)continue;
    const index=rows.findIndex(n=>n.dataset.message===group.dataset.message);
    if(index<0||!rows[index].classList.contains('connector-message'))continue;
    const ids=new Set([...group.querySelectorAll('.connector-message')].map(n=>n.dataset.message)),prior=[];
    for(const row of rows.slice(index)){if(!row.classList.contains('connector-message')||!ids.has(row.dataset.message))break;prior.push(row);}
    if(prior.length<2||prior.some(n=>n.querySelector('details[open]')))continue;
    const first=prior[0].getBoundingClientRect(),last=prior.at(-1).getBoundingClientRect();
    if(first.bottom<0&&last.top<0||first.top>innerHeight)continue;
    const ghosts=prior.map(row=>{const summary=row.querySelector('.connector-call-summary'),rect=summary.getBoundingClientRect(),copy=summary.cloneNode(true);copy.className='connector-collapse-row';copy.removeAttribute('tabindex');return {copy,top:rect.top-first.top,height:rect.height};});
    formations.push({group,ghosts,height:last.bottom-first.top,top:first.top,focused:prior.some(row=>row.contains(document.activeElement))});
  }
  return formations;
}
function animateConnectorFormation({group,ghosts,height,top,focused}){
  const summary=group.querySelector('.connector-stack-summary'),rect=group.getBoundingClientRect(),layer=node('div','connector-collapse-ghosts');
  layer.setAttribute('aria-hidden','true');layer.inert=true;group.classList.add('is-forming');
  const duration=240,easing='cubic-bezier(.2,.8,.2,1)',motions=[];
  for(const {copy,top,height} of ghosts){copy.style.top=top+'px';copy.style.height=height+'px';layer.append(copy);motions.push(copy.animate([{opacity:1,transform:'translateY(0)'},{opacity:0,transform:`translateY(${-top}px) scale(.98)`}],{duration:160,easing,fill:'both'}));}
  group.append(layer);if(focused)summary.focus({preventScroll:true});
  motions.push(summary.animate([{opacity:0,transform:'translateY(5px)'},{opacity:1,transform:'translateY(0)'}],{duration:180,delay:60,easing,fill:'both'}));
  let control;
  const finish=()=>{for(const motion of motions)motion.cancel();layer.remove();group.classList.remove('is-forming');group.removeEventListener('pointerdown',interrupt,true);group.removeEventListener('keydown',interrupt,true);};
  const interrupt=()=>control?.finish();group.addEventListener('pointerdown',interrupt,true);group.addEventListener('keydown',interrupt,true);
  control=trackMotion(group.animate([{height:height+'px',transform:`translateY(${top-rect.top}px)`},{height:rect.height+'px',transform:'translateY(0)'}],{duration,easing,fill:'both'}),duration,finish);
}
// Keep the outgoing row's space while its receipt moves to the owning task.
// Only live transitions animate; history loads and reduced motion settle directly.
function connectorTaskTransfers(target,desired){
  const transfers=[];
  for(const row of target.querySelectorAll('.connector-message')){
    if(row.dataset.taskAttention&&[...desired.children].some(n=>n.dataset.taskReview===row.dataset.taskReview&&n.dataset.taskCommentary===row.dataset.taskAttention))continue;
    const card=row.querySelector('[data-connector-artifact]'),id=card?.dataset.connectorArtifact;
    if(!id)continue;
    const destination=[...desired.querySelectorAll('[data-connector-ids]')].find(n=>n.dataset.connectorIds.split(' ').includes(id));
    const incoming=[...desired.querySelectorAll('.connector-message')].find(n=>n.querySelector('[data-connector-artifact]')?.dataset.connectorArtifact===id);
    if(destination&&row.closest('.task-connector-drawer')?.dataset.taskConnectorDrawer===destination.dataset.taskConnectorDrawer)continue;
    const collapsing=!destination&&incoming&&!row.querySelector('.connector-call')&&incoming.querySelector('.connector-call');
    if(!destination&&!collapsing)continue;
    const rect=row.getBoundingClientRect(),viewport=target.getBoundingClientRect();
    if((!rect.height||rect.bottom<viewport.top||rect.top>viewport.bottom)&&!row.contains(document.activeElement))continue;
    const ghost=row.cloneNode(true);
    for(const n of [ghost,...ghost.querySelectorAll('*')])for(const name of [...n.getAttributeNames()])if(name==='id'||name.startsWith('data-'))n.removeAttribute(name);
    ghost.classList.add('connector-transfer-ghost');ghost.inert=true;ghost.setAttribute('aria-hidden','true');
    Object.assign(ghost.style,{position:'fixed',left:rect.left+'px',top:rect.top+'px',width:rect.width+'px',height:rect.height+'px',margin:'0',pointerEvents:'none',overflow:'hidden',zIndex:'30',transformOrigin:'top left'});
    transfers.push({id,rect,ghost,source:row,collapsing:!!collapsing,focused:row.contains(document.activeElement)});
  }
  for(const row of [...target.children].filter(n=>n.dataset.taskAttention)){
    if(!row.dataset.taskReview)continue;
    const next=[...desired.children].find(n=>n.dataset.taskReview===row.dataset.taskReview&&n.dataset.taskCommentary===row.dataset.taskAttention);
    if(!next)continue;
    const rect=row.getBoundingClientRect(),viewport=target.getBoundingClientRect();
    if((!rect.height||rect.bottom<viewport.top||rect.top>viewport.bottom)&&!row.contains(document.activeElement))continue;
    const ghost=row.cloneNode(true);
    for(const n of [ghost,...ghost.querySelectorAll('*')])for(const name of [...n.getAttributeNames()])if(name==='id'||name.startsWith('data-'))n.removeAttribute(name);
    ghost.classList.add('connector-transfer-ghost');ghost.inert=true;ghost.setAttribute('aria-hidden','true');
    Object.assign(ghost.style,{position:'fixed',left:rect.left+'px',top:rect.top+'px',width:rect.width+'px',height:rect.height+'px',margin:'0',pointerEvents:'none',overflow:'hidden',zIndex:'30',transformOrigin:'top left'});
    transfers.push({kind:'review',review:row.dataset.taskReview,key:row.dataset.taskAttention,expanded:!next.hidden,marginBlock:getComputedStyle(row).marginBlock,rect,ghost,source:row,focused:row.contains(document.activeElement)});
  }
  return transfers;
}
function connectorTransferArrival(target,{id,collapsing,kind,review,key}){
  if(kind==='review'){
    const row=[...target.children].find(n=>n.dataset.taskReview===review);
    const receipt=row&&!row.hidden&&(row.querySelector('summary')||row);
    if(receipt){if(!receipt.hasAttribute('tabindex')&&receipt.tagName!=='SUMMARY')receipt.tabIndex=-1;return receipt;}
    return [...target.querySelectorAll('[data-progress-group]')].find(n=>n.dataset.progressGroup===key)?.querySelector('summary');
  }
  const destination=[...target.querySelectorAll('[data-connector-ids]')].find(n=>n.dataset.connectorIds.split(' ').includes(id));
  const row=[...target.querySelectorAll('.connector-message')].find(n=>n.querySelector('[data-connector-artifact]')?.dataset.connectorArtifact===id);
  return [collapsing?row?.querySelector('.connector-call>summary'):destination?.querySelector(':scope>summary,button'),destination?.closest('.summary-progress')?.querySelector('summary'),row?.closest('.connector-stack')?.querySelector(':scope>summary')].find(n=>n?.getClientRects().length);
}
function animateConnectorTaskTransfers(target,transfers){
  const controls=[],duration=300,easing='cubic-bezier(.2,.8,.2,1)';
  for(const transfer of transfers){
    const {id,rect,ghost,collapsing,focused,placeholder}=transfer;
    const row=transfer.kind==='review'?[...target.children].find(n=>n.dataset.taskReview===transfer.review):[...target.querySelectorAll('.connector-message')].find(n=>n.querySelector('[data-connector-artifact]')?.dataset.connectorArtifact===id);
    const arrival=connectorTransferArrival(target,transfer);
    if(!arrival){placeholder?.remove();continue;}
    const end=arrival.getBoundingClientRect(),motions=[];
    if(focused)arrival.focus({preventScroll:true});
    document.body.append(ghost);
    const dx=collapsing?0:Math.max(-rect.width,Math.min(rect.width,end.left-rect.left));
    const dy=collapsing?0:Math.max(-240,Math.min(240,end.top-rect.top));
    motions.push(ghost.animate([{opacity:1,transform:'none'},{opacity:0,transform:`translate(${dx}px,${dy}px) scale(${collapsing||transfer.expanded ? .96 : .3})`}],{duration:240,easing,fill:'both'}));
    motions.push(arrival.animate([{opacity:0},{opacity:1}],{duration:180,delay:120,easing,fill:'both'}));
    if(collapsing&&!row.getClientRects().length){ghost.remove();for(const motion of motions)motion.cancel();continue;}
    const subject=collapsing||transfer.expanded?row:placeholder;
    const height=collapsing||transfer.expanded?row.getBoundingClientRect().height:0;
    subject.style.overflow='hidden';
    const finish=()=>{for(const motion of motions)motion.cancel();ghost.remove();if(placeholder)placeholder.remove();else subject.style.removeProperty('overflow');};
    const from={height:rect.height+'px'},to={height:height+'px'};
    if(transfer.kind==='review'){from.marginBlock=transfer.marginBlock;to.marginBlock=transfer.expanded?getComputedStyle(row).marginBlock:'0px';}
    controls.push(trackMotion(subject.animate([from,to],{duration,easing,fill:'both'}),duration,finish));
  }
  const finish=()=>{for(const control of controls)control.finish();target.removeEventListener('pointerdown',finish,true);target.removeEventListener('keydown',finish,true);if(target.finishConnectorTransfers===finish)delete target.finishConnectorTransfers;};
  target.finishConnectorTransfers=finish;
  target.addEventListener('pointerdown',finish,true);target.addEventListener('keydown',finish,true);
  setTimeout(finish,duration+150);
}
function prepareProgressGather(target,desired,animate){
  if(!animate||chatMotionReduced()||target.id!=='content')return ()=>{};
  const gathers=[];
  for(const header of desired.querySelectorAll(':scope > [data-progress-group]')){
    const key=header.dataset.progressGroup;
    if(target.querySelector('[data-progress-group="'+CSS.escape(key)+'"]'))continue;
    // The first reply can already be on screen when a later poll first binds it
    // to this job. Match the persisted message and run in the new timeline.
    const owned=new Map([...desired.querySelectorAll('.task-commentary[data-message]')].filter(n=>n.dataset.taskCommentary===key).map(n=>[n.dataset.message,n.dataset.run]));
    const rows=[...target.querySelectorAll(':scope > .message-group[data-message][data-run]')].filter(n=>
      owned.get(n.dataset.message)===n.dataset.run && (n.dataset.progressCandidate===key || n.matches('.conversation-answer:not([data-progress-candidate])')) && n.getClientRects().length);
    // A live transition needs previously rendered inline updates. History loads
    // and unrelated groups cannot create a gather animation.
    if(!rows.length)continue;
    const bounds=target.getBoundingClientRect();
    const visible=rows.slice(-3).filter(row=>row.textContent.length<=12000&&!row.querySelector('iframe,video,audio,img,canvas,[data-shard-signature],[data-file-signature],[data-visual-signature],.chat-media')).map(row=>{
      const ghost=row.cloneNode(true);
      // The temporary copy no longer has the preceding post that hid its byline.
      if(row.matches('.chat-post + .chat-post.same-author'))ghost.querySelector(':scope > .chat-byline')?.remove();
      if(row._progressArrival||row._replyArrival){
        const paint=row.querySelector(':scope > .message-row'),copy=ghost.querySelector(':scope > .message-row'),style=getComputedStyle(paint);
        copy.style.transform=style.transform;copy.style.opacity=style.opacity;
      }
      return {ghost,rect:row.getBoundingClientRect()};
    }).filter(({rect})=>rect.bottom>bounds.top&&rect.top<bounds.bottom);
    if(!visible.length)continue;
    gathers.push({key,visible});
  }
  return ()=>requestAnimationFrame(()=>{
    // Chat anchoring has settled by this frame; never animate height/margins or
    // measure the full transcript. Ghosts only explain the one-time regrouping.
    if(!target.isConnected||chatMotionReduced())return;
    for(const {key,visible} of gathers){
      const header=target.querySelector('[data-progress-group="'+CSS.escape(key)+'"]');if(!header)continue;
      const end=(header.querySelector('.summary-progress-heading')||header).getBoundingClientRect();
      if(!end.width||!end.height)continue;
      if(end.bottom<target.getBoundingClientRect().top||end.top>target.getBoundingClientRect().bottom)continue;
      const motion=header.animate([{opacity:.2,transform:'translateY(6px)'},{opacity:1,transform:'translateY(0)'}],{duration:220,easing:'cubic-bezier(.23,1,.32,1)'});trackMotion(motion,220);
      for(const [index,{ghost,rect}] of visible.entries()){
        ghost.hidden=false;ghost.inert=true;ghost.setAttribute('aria-hidden','true');ghost.classList.add('progress-gather-ghost');ghost.dataset.gatherDestination=key;
        for(const el of [ghost,...ghost.querySelectorAll('[id]')])el.removeAttribute('id');
        for(const key of ['message','run','progressCandidate','taskCommentary','scrollMessages'])delete ghost.dataset[key];
        Object.assign(ghost.style,{position:'fixed',left:rect.left+'px',top:rect.top+'px',width:rect.width+'px',height:rect.height+'px',margin:'0',pointerEvents:'none',zIndex:'20'});
        target.append(ghost);
        // At most three text-only notes converge toward the new deck. The real
        // rows retain their identity; only these inert overlays move.
        const duration=280,delay=index*20,dx=Math.max(-240,Math.min(240,end.left+24-rect.left)),dy=Math.max(-240,Math.min(240,end.top+end.height/2-rect.top));
        ghost.style.transformOrigin='top left';
        const effect=ghost.animate([{opacity:1,transform:'translate(0,0) scale(1)'},{opacity:0,transform:`translate(${dx}px,${dy}px) scale(.88)`}],{duration,delay,easing:'cubic-bezier(.23,1,.32,1)',fill:'both'});
        trackMotion(effect,duration+delay,()=>ghost.remove());
      }
    }
  });
}
function reconcileConversation(target,desired,animate=true,priorCommentary=null){
  const pastSettlements=[];
  const focusedCommentary=target.contains(document.activeElement)&&document.activeElement.closest('.progress-commentary')?document.activeElement:null;
  const restoreSelection=retainConversationSelection(target);
  target.finishConnectorTransfers?.();
  const progressGather=prepareProgressGather(target,desired,animate);
  // Snapshot the current paint above, then retire the entrance before Gather
  // hides/reparents the note. Removed rows must not keep detached animations.
  for(const row of target.querySelectorAll('.progress-commentary'))if(row._progressArrival){
    const next=[...desired.children].find(n=>n.dataset.message===row.dataset.message&&n.matches('.progress-commentary:not([hidden]):not([data-task-commentary])'));
    if(!animate||chatMotionReduced()||!next)row._progressArrival.finish();
  }
  const transfers=connectorTaskTransfers(target,desired),animateTransfers=animate&&motionAllowed();
  const focusedQuestion=target.contains(document.activeElement)?document.activeElement?.closest('[data-task-question]')?.dataset.taskQuestion:null;
  const formations=animate?connectorStackFormation(target,desired):[];
  let focusedReceipt=null;
  for(const next of desired.querySelectorAll('.command-progress')){
    const previous=[...target.querySelectorAll('.command-progress')].find(p=>p.dataset.command===next.dataset.command);
    if(previous)next.open=previous.open&&!previous.classList.contains('is-collapsing');
  }
  const old=new Map(priorCommentary||[]);
  for(const n of target.children)if(n.dataset.message)old.set(n.dataset.message,n);
  const commentary=new Map([...target.querySelectorAll('.progress-commentary[data-message]')].map(n=>[n.dataset.message,n])),claimedBlocks=new Set();
  const nodes=[...desired.children].map(next=>{
    const freshLine=next.querySelector(':scope > .in-chat-work');
    const priorWorker=freshLine&&[...target.children].find(n=>n.dataset.run===next.dataset.run&&!n.dataset.message);
    const oldLine=priorWorker?.querySelector(':scope > .in-chat-work');
    if(oldLine){
      const oldAvatar=oldLine.querySelector('.character'),freshAvatar=freshLine.querySelector('.character');
      if(oldAvatar?.dataset.profile!==freshAvatar?.dataset.profile)oldAvatar?.replaceWith(freshAvatar);
      const name=oldLine.querySelector('.work-name'),nextName=freshLine.querySelector('.work-name').textContent;
      if(name.textContent!==nextName)name.textContent=nextName;
      updateWorkLabel(oldLine.querySelector('.work-label'));
      const oldStop=oldLine.querySelector('.work-stop'),newStop=freshLine.querySelector('.work-stop');
      oldStop.disabled=newStop.disabled;oldStop.className=newStop.className;oldStop.title=newStop.title;oldStop.setAttribute('aria-label',newStop.getAttribute('aria-label'));
      // Preserve both the wrapper and visual slot. Fresh siblings (reviews and
      // tool receipts) can change without restarting the avatar or dots.
      const children=[...next.childNodes].map(n=>n===freshLine?oldLine:n),keep=new Set(children);
      for(const child of [...priorWorker.childNodes])if(!keep.has(child))child.remove();
      let cursor=priorWorker.firstChild;
      for(const child of children){if(child===cursor){cursor=cursor.nextSibling;continue;}priorWorker.insertBefore(child,cursor);}
      return priorWorker;
    }

    if(next.dataset.taskCommentaryBlock){
      const members=new Set(next.dataset.scrollMessages.split(' '));
      const previous=[...target.children].find(n=>!claimedBlocks.has(n)&&n.dataset.taskCommentaryBlock===next.dataset.taskCommentaryBlock&&n.dataset.scrollMessages.split(' ').some(id=>members.has(id)));
      const block=previous||node('div','task-commentary-block'),signature=conversationSignature(next);claimedBlocks.add(block);
      if(previous&&(conversationRenderSignatures.get(previous)??conversationSignature(previous))===signature)return previous;
      block.dataset.message=next.dataset.message;block.dataset.taskCommentaryBlock=next.dataset.taskCommentaryBlock;block.dataset.progressFinished=next.dataset.progressFinished;block.dataset.scrollMessages=next.dataset.scrollMessages;
      if(!block.finishTaskCommentary)block.hidden=next.hidden;
      // Reuse rows even if paging or an intervening message splits/joins blocks.
      // This preserves selections and folded text across changed boundaries.
      reconcileConversation(block,next,false,commentary);
      block.refreshTaskCommentary?.();
      conversationRenderSignatures.set(block,signature);return block;
    }
    const artifact=next.querySelector('.workspace-artifact[data-workspace-artifact]');
    if(artifact){const previous=[...target.children].find(n=>n.querySelector('.workspace-artifact[data-workspace-artifact]')?.dataset.workspaceArtifact===artifact.dataset.workspaceArtifact);if(previous){previous.dataset.message=next.dataset.message;const data=conversationHistory(currentConversationId()).messages.find(m=>String(m.seq)===next.dataset.message)?.workspace_artifact;if(data)void previous.querySelector('[data-workspace-artifact]').syncArtifact(data);return previous;}}
    const signature=conversationSignature(next),previous=old.get(next.dataset.message)||[...target.children].find(n=>(next.dataset.progressGroup&&n.dataset.progressGroup===next.dataset.progressGroup)||(next.dataset.recovery&&n.dataset.recovery===next.dataset.recovery)||(next.dataset.failureStack&&n.dataset.failureStack===next.dataset.failureStack));
    if(previous&&(conversationRenderSignatures.get(previous)??conversationSignature(previous))===signature)return previous;
    if(previous?.classList.contains('group-activity')&&next.classList.contains('group-activity')){transitionGroupActivity(previous,next,motionAllowed(),a=>trackMotion(a,280));conversationRenderSignatures.set(previous,signature);return previous;}
    // The third call can arrive while someone is reading one of the first two.
    // Keep the actual open receipt, its scroll position and keyboard focus.
    if(previous?.classList.contains('connector-message')&&next.classList.contains('connector-stack-group')&&next.querySelector('.connector-call[open]')){
      next.querySelector('.connector-stack').open=true;
      for(const row of next.querySelectorAll('.connector-message')){
        const prior=old.get(row.dataset.message);
        if(!prior||conversationRenderSignatures.get(prior)!==conversationRenderSignatures.get(row))continue;
        if(prior.contains(document.activeElement))focusedReceipt=document.activeElement;
        row.replaceWith(prior);
      }
    }
    if(previous?.classList.contains('connector-stack-group')&&next.classList.contains('connector-stack-group')){
      const before=previous.querySelector('.connector-stack'),after=next.querySelector('.connector-stack');
      previous.dataset.scrollMessages=next.dataset.scrollMessages;
      if(before.open)for(const id of previous.dataset.scrollMessages.split(' '))conversationHistory(currentConversationId()).openConnectorStacks.add(id);
      patchConversationText(before.querySelector('summary'),after.querySelector('summary'));
      reconcileConversation(before.querySelector('.connector-stack-body'),after.querySelector('.connector-stack-body'),animate);
      before.refreshDisclosure?.();
      conversationRenderSignatures.set(previous,signature);return previous;
    }
    if(previous&&preserveProgressGroup(previous,next,animate)){conversationRenderSignatures.set(previous,signature);return previous;}
    const beforeHistory=previous?.querySelector('.task-recovery-history'),afterHistory=next.querySelector('.task-recovery-history');
    if(beforeHistory&&afterHistory){previous.dataset.message=next.dataset.message;reconcileConversation(beforeHistory.querySelector('.task-recovery-body'),afterHistory.querySelector('.task-recovery-body'),animate);beforeHistory.refreshDisclosure?.();conversationRenderSignatures.set(previous,signature);return previous;}
    if(previous&&preserveProgressCommentary(previous,next)){conversationRenderSignatures.set(previous,signature);return previous;}
    if(previous&&preserveOrdinaryMessage(previous,next)){conversationRenderSignatures.set(previous,signature);return previous;}
    if(previous&&preserveShardMessage(previous,next)){conversationRenderSignatures.set(previous,signature);return previous;}
    if(animate&&!chatMotionReduced()&&previous?.matches('.chat-status-group:not(.past-interruption-group)')&&next.matches('.past-interruption-group')){
      const disclosure=next.querySelector('.past-interruption');if(!disclosure.open){disclosure.open=true;pastSettlements.push(disclosure);}
    }
    conversationRenderSignatures.set(next,signature);return next;
  });
  for(const transfer of transfers)if(animateTransfers&&!transfer.collapsing&&!transfer.expanded){
    const placeholder=node('div','connector-transfer-space');placeholder.inert=true;placeholder.setAttribute('aria-hidden','true');
    placeholder.style.height=transfer.rect.height+'px';transfer.placeholder=placeholder;
    if(transfer.kind==='review')placeholder.style.marginBlock=transfer.marginBlock;
    const source=transfer.source.closest('.connector-stack-group')||transfer.source;
    let following=source.nextElementSibling,index=-1;
    while(following&&index<0){index=nodes.findIndex(n=>n.dataset.message===following.dataset.message);following=following.nextElementSibling;}
    nodes.splice(index<0?nodes.length:index,0,placeholder);
  }
  // A live refresh may land during the fold. Keep its inert overlay until
  // the animation finishes, provided the destination is still in this view.
  if(target.id==='content' && !chatMotionReduced()){
    for(const ghost of target.querySelectorAll(':scope > .progress-gather-ghost')){
      if(nodes.some(n=>n.dataset.progressGroup===ghost.dataset.gatherDestination))nodes.push(ghost);
    }
  }
  const keep=new Set(nodes);for(const child of [...target.children])if(!keep.has(child))child.remove();
  let cursor=target.firstChild;
  for(const next of nodes){if(next===cursor){cursor=cursor.nextSibling;continue;}target.insertBefore(next,cursor);}
  for(const disclosure of pastSettlements){
    disclosure.collapseDisclosure();const body=disclosure.querySelector('.past-interruption-body');
    trackMotion(body.animate([{opacity:1},{opacity:0}],{duration:180,easing:'ease-out'}),180);
  }
  progressGather();
  for(const formation of formations)animateConnectorFormation(formation);
  focusedReceipt?.focus({preventScroll:true});
  for(const transfer of transfers)if(transfer.focused)connectorTransferArrival(target,transfer)?.focus({preventScroll:true});
  if(animateTransfers&&transfers.length)animateConnectorTaskTransfers(target,transfers);
  if(focusedQuestion&&!target.contains(document.activeElement))target.querySelector('[data-task-question="'+CSS.escape(focusedQuestion)+'"]>summary')?.focus({preventScroll:true});
  observeLongMessages(target);
  // Moving an existing row between blocks preserves its DOM but clears native
  // keyboard focus. Restore only a surviving, visible commentary control;
  // pending reviews keep their separate focus-transfer rules above.
  if(focusedCommentary?.isConnected&&target.contains(focusedCommentary)){
    if(focusedCommentary.getClientRects().length){if(document.activeElement!==focusedCommentary)focusedCommentary.focus({preventScroll:true});}
    else {const key=focusedCommentary.closest('[data-progress-candidate]')?.dataset.progressCandidate;target.querySelector('[data-progress-group="'+CSS.escape(key||'')+'"]>details>summary')?.focus({preventScroll:true});}
  }
  restoreSelection();
  continueLoops(target);
}
function animateChatDisclosure(history,body,falling=false){
  const summary=history.querySelector(':scope>summary');
  const inline=history.classList.contains('connector-call');
  let motion=null,expanded=false,cards=[];
  const transition=opening=>{
    expanded=opening;
    const start=history.open?body.getBoundingClientRect().height:0;
    const starts=falling?[...body.children].map(n=>({opacity:getComputedStyle(n).opacity,transform:getComputedStyle(n).transform})):[];
    motion?.cancel();motion=null;cards.forEach(a=>a.cancel());cards=[];
    if(falling||inline){if(!expanded&&body.contains(document.activeElement))summary.focus({preventScroll:true});body.inert=!expanded;}if(inline)summary.setAttribute('aria-expanded',String(expanded));
    history.classList.toggle('is-collapsing',!expanded);
    history.open=true;
    const finish=()=>{
      history.open=expanded;history.classList.remove('is-collapsing');motion=null;cards.forEach(a=>a.cancel());cards=[];
    };
    if(!motionAllowed()){finish();return;}
    if(inline)cards.push(body.firstElementChild.animate([{opacity:start?getComputedStyle(body.firstElementChild).opacity:0,transform:start?getComputedStyle(body.firstElementChild).transform:'translateY(-5px)'},{opacity:expanded?1:0,transform:expanded?'translateY(0)':'translateY(-5px)'}],{duration:260,easing:'cubic-bezier(.2,.7,.2,1)',fill:'both'}));
    if(falling)for(const [i,card] of [...body.children].entries()){const from=start?starts[i]:{opacity:0,transform:'translateY(-12px)'};cards.push(card.animate([from,{opacity:expanded?1:0,transform:expanded?'translateY(0)':'translateY(-12px)'}],{duration:220,delay:Math.min(expanded?i:body.children.length-1-i,6)*22,easing:'cubic-bezier(.2,.8,.2,1)',fill:'both'}));}
    const duration=falling?380:inline?280:200,easing=falling&&!expanded?'cubic-bezier(.8,0,.8,.2)':'cubic-bezier(.2,.8,.2,1)';
    const animation=body.animate([{height:start+'px'},{height:(expanded?body.scrollHeight:0)+'px'}],{duration,easing,fill:'both'});
    motion=trackMotion(animation,duration,complete=>{if(complete)finish();});
  };
  summary.onclick=e=>{e.preventDefault();transition(motion?!expanded:!history.open);};
  // A live activity refresh can change the destination while a disclosure is
  // moving. Continue from its visible height, keeping the latest user intent.
  history.refreshDisclosure=()=>{if(motion)transition(expanded);};
  history.collapseDisclosure=()=>transition(false);
  // Explicit message navigation must win over an in-flight collapse without
  // replaying a disclosure animation or changing any neighbouring groups.
  history.revealDisclosure=()=>{
    motion?.cancel();motion=null;cards.forEach(a=>a.cancel());cards=[];
    expanded=true;history.open=true;history.classList.remove('is-collapsing');body.inert=false;
    if(inline)summary.setAttribute('aria-expanded','true');
  };
}
function taskRecoveryHistory(){
  const history=node('details','task-recovery-history'),summary=node('summary'),body=node('div','task-recovery-body chat-disclosure-body');
  summary.append(icon('chevron',14),node('span','','Previous attempt · continued'));
  history.append(summary,body);animateChatDisclosure(history,body);
  return history;
}
function showContinuationConfirmation(){/* The current task state is the acknowledgement. */}
function continueTaskButton(run){
  if(run.error==='Connection issue - 5 retries failed.'){
    let sending=false;
    const retry=button('Retry',async()=>{
      if(sending)return;sending=true;retry.disabled=true;
      try{await api('/runs/'+encodeURIComponent(run.id)+'/continue','POST',{});await refresh(true);showContinuationConfirmation();}
      finally{sending=false;retry.disabled=false;}
    },'outline-button provider-retry-button','refresh');return retry;
  }
  return button('Continue task',()=>{
    const dialog=modal('Continue task','text-dialog continue-task-dialog');
    dialog.append(node('p','',run.error||'This task stopped before completion.'),node('p','muted','The bot will review what already completed and continue the remaining work. Previously declined actions stay declined.'));
    const preview=node('details','continue-task-preview');preview.append(node('summary','','Original request'),node('p','',run.prompt));dialog.append(preview);
    const submit=button('Continue',async()=>{
      submit.disabled=true;
      try{
        await api('/runs/'+encodeURIComponent(run.id)+'/continue','POST',{});
        dialog.close();await refresh(true);showContinuationConfirmation();
      }catch(error){submit.disabled=false;throw error;}
    },'primary');
    const actions=node('div','continue-task-actions');actions.append(submit);dialog.append(actions);
  },'subtle-button continue-task-trigger');
}
function chatStatusNotice(label,text) {
  if(text==='Connection issue - 5 retries failed.'){
    const status=node('div','provider-retry-notice',text);status.prepend(icon('alertCircle',16));status.setAttribute('role','status');return status;
  }
  return labelledStatusNotice(label,text);
}
function labelledStatusNotice(label,text) {
  const notice=node('div','chat-status-notice');
  notice.append(node('span','chat-status-label',label),node('span','chat-status-copy',text));
  return notice;
}
function botDraftCard(draft) {
  const card=node('article','bot-draft-card'),bot=draft.bot,info=node('div','bot-draft-info');
  card.dataset.draft=draft.id;
  info.append(node('span','eyebrow',draft.created_bot_id?'Teammate created':'New teammate'),node('strong','',bot.name),node('span','muted',bot.profile.label));
  const header=node('div','bot-draft-header');header.append(character(portrait(bot),58),info);
  card.append(header,node('p','',bot.profile.description));
  const actions=node('div','bot-draft-actions');
  if(draft.created_bot_id) actions.append(button('Open chat',async()=>{const bot=state.bots.find(b=>b.id===draft.created_bot_id);if(bot)await chooseBot(bot);},'outline-button'));
  else actions.append(button('Create',async()=>{
    const created=await api('/bot-drafts/'+draft.id+'/create','POST',{});
    botArrivals.set(created.id,Date.now());await refresh(true);notice(created.name+' joined your team.');
  },'primary'),button('Details',()=>newBot(draft),'outline-button'));
  card.append(actions);return decisionReceipt(card,{key:'bot-draft:'+draft.id,title:bot.name,outcome:'Teammate created',terminal:!!draft.created_bot_id});
}

// Marketplace search is served from the user's Composio project, never a static app list.
async function openMarketplace(initial = "") {
  const d = modal("Marketplace", "marketplace-dialog");
  d.id = "marketplace-dialog";
  let status;try{status=await api("/composio");}catch(e){d.append(node("p","run-error",e.message),button("Try again",()=>{d.close();return openMarketplace(initial);},"outline-button"));return;}
  if (!d.isConnected) return;
  if (!status.configured) {
    const empty = node("div", "marketplace-empty");
    empty.append(
      icon("marketplace", 36),
      node("h3", "", "Connect your apps"),
      node(
        "p",
        "muted",
        "Add your Composio project to browse the marketplace and connect apps for all your bots.",
      ),
      button(
        "Connect Composio",
        () => {
          d.close();
          return openSettings("connections");
        },
        "primary",
      ),
    );
    d.append(empty);
    return;
  }
  let installedOnly=false;
  const head=node('div','marketplace-controls');
  const installed=button(`Connected · ${status.apps.length}`,()=>{
    installedOnly=!installedOnly;installed.setAttribute('aria-pressed',String(installedOnly));
    clearTimeout(state.marketTimer);return load();
  },'outline-button marketplace-connected');
  installed.setAttribute('aria-pressed','false');
  const search=field('Search apps',initial,'input',{type:'search',placeholder:'Search apps…'});
  head.append(search.label,installed);d.append(head);
  const results = node("div", "marketplace-grid");
  d.append(results);
  let generation = 0;
  async function load(cursor = "", append = false) {
    const g = ++generation;
    if (!append) {results.replaceChildren();for(let i=0;i<6;i++)results.append(node("div","market-skeleton"));results.setAttribute("aria-busy","true");}
    try {
      let data;
      if(installedOnly){
        const connected=await api('/composio');
        if(g!==generation||!d.isConnected)return;
        status=connected;installed.textContent='Connected · '+status.apps.length;
        const query=search.input.value.trim().toLocaleLowerCase();
        data={items:status.apps.filter(app=>[app.name,app.id,app.description].filter(Boolean).join(' ').toLocaleLowerCase().includes(query))};
      }else data=await api('/marketplace?search='+encodeURIComponent(search.input.value)+'&cursor='+encodeURIComponent(cursor));
      if (g !== generation || !d.isConnected) return;
      if (!append) results.replaceChildren();
      results.querySelector(".market-more")?.remove();
      const known=new Set([...results.querySelectorAll("[data-app-id]")].map(n=>n.dataset.appId));
      for (const app of data.items) if(!known.has(app.id)){results.append(marketApp(app));known.add(app.id);}
      if (!data.items.length && !append)
        results.append(
          node("p", "muted", "No matching apps. Try a different name."),
        );
      if (data.next_cursor)
        results.append(
          button(
            "Load more",
            () => load(data.next_cursor, true),
            "outline-button market-more",
          ),
        );
    } catch (e) {
      if (g === generation)
        results.replaceChildren(actionMessage(e.message,[button('Try again',()=>load(),'outline-button','refresh'),button('Connection settings',()=>{d.close();return openSettings('connections');},'subtle-button')],'run-error'));
    } finally {
      if(g===generation)results.removeAttribute('aria-busy');
    }
  }
  search.input.oninput=()=>{++generation;clearTimeout(state.marketTimer);state.marketTimer=setTimeout(()=>load(),250);};
  d.addEventListener('close',()=>{++generation;clearTimeout(state.marketTimer);},{once:true});
  await load();
  d.addEventListener('connections-changed',()=>perform(async()=>{status=await api('/composio');if(!d.isConnected)return;installed.textContent='Connected · '+status.apps.length;await load();}));
  function marketApp(app) {
    const box = node("article", "market-app"),
      logo = appLogo(app),
      text = node("div", "market-app-text");
    text.append(
      node("strong", "", app.name || app.id),
      node(
        "p",
        "muted small",
        app.description ||
          app.account?.status?.toLowerCase() ||
          "Connect this app",
      ),
    );
    box.dataset.appId=app.id;
    const details = button("", () => openAppDetails(app), "market-app-open");
    details.append(logo, text);
    box.append(
      details,
      button(
        appAccounts(app).length ? "Added" : "Add",
        () => appAccounts(app).length ? openAppDetails(app) : onboardApp(app),
        appAccounts(app).length ? "subtle-button added-app" : "outline-button",
      ),
    );
    return box;
  }
}
// Connection cards read current account metadata; chat stores only a toolkit id.
const connectionCardMetadata=new Map();
let connectionCardAccounts;
function validConnectionCard(raw){try{const value=JSON.parse(raw);return !!value&&/^[a-zA-Z0-9_-]{1,160}$/.test(value.toolkit||'');}catch{return /^[a-zA-Z0-9_-]{1,160}$/.test(raw);}}
function chatConnectionCard(raw){
  let request={};try{request=JSON.parse(raw);}catch{}const toolkit=request.toolkit||raw;
  if(toolkit==='gmail_events')return slackSetupCard(request,{api,node,button,field,modal,state,service:'gmail',openMonitoring:botId=>openSettings('connections',{botId,showGmail:true}),logo:()=>connectorLogo(connectorBrand('gmail')),openConnection:async options=>{const data=await options.api('/inbox-monitors');if(!options.isCurrent())return;openGmailConnection({api,node,button,field,modal,publicUrl:data.public_url,...options});}});
  if(toolkit==='slack_events')return slackSetupCard(request,{api,node,button,field,modal,state,openMonitoring:openSlackMonitoring,logo:()=>connectorLogo(connectorBrand('slack'))});
  const complete=request.question_id?async account=>{await api('/composio/'+toolkit+'/complete-connection','POST',{account_id:account.id,question_id:request.question_id});card.dataset.completed='true';status.textContent='Connected';status.className='connection-state connected';footer.replaceChildren(node('span','muted small','Connected · setup continuing'));}:null;
  const onboarding={accountName:request.account_name||'',onConnected:complete};
  const card=node('section','chat-connection-card');card.dataset.connectionToolkit=toolkit;
  const brand=connectorBrand(toolkit),head=node('div','chat-connection-head'),copy=node('div','chat-connection-copy');
  const title=button(brand.name,()=>openAppDetails({id:toolkit}),'chat-connection-title');
  const description=node('p','muted small','Loading connection…'),status=node('span','connection-state','Checking');
  copy.append(title,description);head.append(connectorLogo(brand),copy,status);
  const footer=node('div','chat-connection-accounts');card.append(head,footer);
  if(request.completed){status.textContent=request.declined?'Not now':'Connected';description.textContent=request.account_name||'Account setup';footer.append(button('Manage accounts',()=>openAppDetails({id:toolkit}),'subtle-button'));return card;}
  let revision=0;
  async function render(force=false){
    if(card.dataset.completed==='true')return;
    const ticket=++revision;
    try{
      if(force||!connectionCardAccounts||Date.now()-connectionCardAccounts.at>5000)connectionCardAccounts={at:Date.now(),promise:api('/composio')};
      if(!connectionCardMetadata.has(toolkit))connectionCardMetadata.set(toolkit,api('/marketplace/'+encodeURIComponent(toolkit)).catch(()=>null));
      const [inventory,detail]=await Promise.all([connectionCardAccounts.promise,connectionCardMetadata.get(toolkit)]);
      if(ticket!==revision||!card.isConnected)return;
      const accounts=appAccounts((inventory.apps||[]).find(a=>a.id===toolkit)||{}),app={...detail,id:toolkit,name:detail?.name||brand.name,accounts};
      title.textContent=app.name;description.textContent=(detail?.description||'Accounts connected to Kindred')+(Number.isFinite(detail?.tools_count)?' · '+detail.tools_count+' tools':'');description.title=description.textContent;
      if(!head.firstChild.dataset.brand)head.firstChild.replaceWith(appLogo(app,'connector-logo'));
      const active=accounts.filter(a=>a.status==='ACTIVE').length,attention=accounts.length-active;
      status.textContent=attention?'Needs sign-in':active?'Connected':'Not connected';status.className='connection-state '+(attention?'needs-auth':active?'connected':'');
      footer.replaceChildren();
      for(const account of accounts){
        const connected=account.status==='ACTIVE',name=account.name||'default';
        const chip=button(name,()=>complete&&connected?complete(account):connected?openAppDetails(app):repairChatConnection(app,account,onboarding),'connection-account-chip '+(connected?'connected':'needs-auth'),connected?'check':'refresh');
        chip.setAttribute('aria-label',connected&&complete?'Use '+name:connected?name+' · Connected · Manage account':'Reconnect '+name);chip.title=connected?'Manage '+name:'Sign in again to '+name;footer.append(chip);
      }
      footer.append(button(accounts.length?'Add another account':'Add account',()=>onboardApp(app,null,onboarding),'subtle-button connection-add','plus'));

      if(!inventory.configured){status.textContent='Setup needed';description.textContent='Add your Composio key in Connections, then return here to connect this account.';footer.replaceChildren(button('Set up connections',()=>openSettings('connections'),'subtle-button','link'));}
      if(request.question_id&&card.dataset.completed!=='true')footer.append(button('Not now',async()=>{await api('/questions/'+request.question_id+'/answer','POST',{selected:1});card.dataset.completed='true';footer.replaceChildren(node('span','muted small','Not now'));},'subtle-button'));
    }catch(e){if(ticket!==revision||!card.isConnected)return;status.textContent='Unavailable';description.textContent='Couldn’t load connection status.';footer.replaceChildren(button('Retry',()=>render(true),'subtle-button','refresh'));}
  }
  card.refreshConnection=()=>render();
  requestAnimationFrame(()=>{if(card.isConnected)void render();});
  return card;
}
function repairChatConnection(app,account,onboarding={}){
  if(account.status==='INITIATED')return onboardApp(app,account,onboarding);
  const d=modal('Reconnect '+(account.name||app.name),'connector-dialog');
  d.append(node('p','', 'This connection needs a fresh sign-in. Add a replacement account, then select it for any affected routines. Your existing account is kept until you remove it.'),button('Add replacement account',()=>{d.close();return onboardApp(app,null,onboarding);},'primary'));
}
function appAccounts(app) { return app.accounts || (app.account ? [app.account] : []); }
function connectionsChanged() {
  connectionCardAccounts=null;connectionCardMetadata.clear();
  document.querySelectorAll('.chat-connection-card').forEach(card=>card.refreshConnection?.());
  document.querySelector('#marketplace-dialog')?.dispatchEvent(new Event('connections-changed'));
  document.querySelectorAll('.app-detail-dialog').forEach(d=>d.dispatchEvent(new Event('connections-changed')));
  if(state.settings==='connections'&&$('settings-dialog').open)perform(settingsConnections);
}
function authPopup() {
  if(window.__KINDRED_DESKTOP_VERSION)return null;
  const popup=window.open('about:blank','_blank','popup,width=540,height=740');
  if(popup){popup.opener=null;popup.document.title='Connect account';popup.document.body.textContent='Preparing sign-in…';}
  return popup;
}
// The link arrives after a request, so a webview may silently drop window.open
// as an unrequested pop-up. Ask the desktop app to open the browser directly.
async function openSignInBrowser(url) {
  if(window.__KINDRED_EXTERNAL_LINKS)await nativeInvoke('open_external_url',{url});
  else window.open(url,'_blank','noopener,noreferrer');
}
function openAuthLink(url,popup) {
  const u=new URL(url);
  if(u.protocol!=='https:'||u.username||u.password||u.port||!(u.hostname==='composio.dev'||u.hostname.endsWith('.composio.dev')))throw new Error('The provider returned an unexpected sign-in address.');
  if(popup&&!popup.closed)popup.location.replace(u.href);
  else void perform(()=>openSignInBrowser(u.href));
  return u.href;
}
async function onboardApp(app, existing=null, onboarding={}) {
  const d=modal(existing?'Authenticate '+existing.name:'Add '+(app.name||app.id)+' account','connector-dialog');
  const body=node('div','connector-body'),feedback=node('p','inline-feedback');feedback.setAttribute('role','status');d.append(body);
  let timer,attempts=0;
  d.addEventListener('close',()=>clearTimeout(timer));
  function showError(e){feedback.textContent=e.message;feedback.classList.add('error');}
  function waiting(link,name) {
    const a=node('a','outline-button oauth-link','Open sign-in again');a.href=link.redirect_url;a.target='_blank';a.rel='noopener noreferrer';
    const check=async()=>{const result=await api('/composio/'+app.id+'/check','POST',{account_id:link.account_id});
      if(result.status==='ACTIVE'){clearTimeout(timer);if(onboarding.onConnected)await onboarding.onConnected({...result,id:link.account_id});body.replaceChildren(node('p','account-connected','Connected'),node('p','',name+' is ready to use.'),button('Done',()=>{d.close();connectionsChanged();},'primary'));connectionsChanged();return true;}
      feedback.textContent=result.status==='INITIATED'?'Waiting for sign-in…':'Connection status: '+result.status.toLowerCase()+'. You can manage this account from the app details.';return false;};
    body.replaceChildren(node('h3','',name),node('p','muted','Finish signing in in the window that opened.'),a,button('Check connection',async()=>{try{await check();}catch(e){showError(e);}},'primary'),feedback);
    connectionsChanged();
    async function poll(){if(!d.isConnected||++attempts>36)return;try{if(await check())return;}catch(e){showError(e);return;}timer=setTimeout(poll,5000);}
    timer=setTimeout(poll,2500);
  }
  if(existing) {
    const start=async()=>{const popup=authPopup();try{const link=await api('/composio/'+app.id+'/authenticate','POST',{account_id:existing.id});openAuthLink(link.redirect_url,popup);waiting(link,existing.name);}catch(e){popup?.close();body.replaceChildren(node('p','muted','Continue signing in to '+existing.name+'.'),button('Try again',start,'primary'),feedback);showError(e);}};
    body.append(node('p','muted','Opening sign-in…'),feedback);await start();return;
  }
  const form=node('form','account-connect-form');
  const name=field('Account name',onboarding.accountName||'','input',{required:true,maxLength:80,placeholder:'Personal, work, household…',autoComplete:'off'});
  if(!onboarding.accountName)form.append(node('p','muted','Give this account a name so your bots can tell it apart.'));form.append(name.label);
  const google=['gmail','googlecalendar','googledrive'].includes(app.id);
  const access=select(google?[['read','Read-only'],['ask','Read and write']]:[['ask','Read and write']],google?'read':'ask');
  access.setAttribute('aria-label','Access');
  const label=node('label','','Access');label.append(access);form.append(label,node('p','muted small',app.id==='gmail'?'Changes follow your bot’s approval setting.':'Changes follow the bot’s approval setting. Full access skips prompts; the permissions granted at sign-in still apply.'));
  if(app.id==='gmail'){
    label.firstChild.textContent='Bot access';
    form.append(node('p','muted small gmail-auth-disclosure','Google grants Composio full Gmail access plus contacts and profile access. Bot access above is enforced by Kindred. Use custom OAuth for narrower Google permissions.'));
  }
  let authConfig=null;
  if(!google||app.id==='gmail'){
    const advanced=node('details','oauth-help');advanced.append(node('summary','','Use a custom auth configuration'));
    authConfig=select([['','Composio default']],'');authConfig.setAttribute('aria-label','Authentication configuration');
    const configError=node('p','run-error');configError.hidden=true;advanced.append(authConfig,configError);form.append(advanced);
    const choices=authConfig;let loaded=false,loading=false;
    advanced.ontoggle=async()=>{if(!advanced.open||loaded||loading)return;loading=true;configError.hidden=true;
      try{const data=await api('/marketplace/'+app.id+'/configs');if(!choices.isConnected)return;for(const c of data.items)choices.append(new Option(c.name||c.id,c.id));loaded=true;}
      catch(e){if(choices.isConnected){configError.textContent=e.message;configError.hidden=false;}}finally{loading=false;}
    };
  }
  const submit=node('button','primary wide','Continue to sign in');submit.type='submit';form.append(submit,feedback);body.append(form);
  form.onsubmit=e=>{e.preventDefault();if(!form.reportValidity()||submit.disabled)return;const popup=authPopup();perform(async()=>{try{
    const link=await api('/composio/'+app.id+'/connect','POST',{name:name.input.value.trim(),permission:access.value,auth_config_id:authConfig?.value||''});
    openAuthLink(link.redirect_url,popup);waiting(link,name.input.value.trim());
  }catch(e){popup?.close();showError(e);}},submit);};
  name.input.focus();
}
async function refreshResources() {
  const targets = [...document.querySelectorAll("[data-resources]")].filter(
    (n) => n.offsetParent !== null,
  );
  if (!targets.length || state.resourcesLoading) return;
  state.resourcesLoading = true;
  const token=state.token;
  try {
    try{const value=await api('/computer/state');if(state.token!==token)return;state.computerPower={token,power:value.state,ready:value.state==='running'&&computerPower()?.ready===true};}
    catch{if(state.token!==token)return;state.computerPower={token,power:'unknown',ready:false};}
    renderComputerPower();
    if(computerIsOff()){for(const target of targets)target.replaceChildren(node('p','muted small','Computer is off. Resources will appear after it starts.'));for(const img of document.querySelectorAll('[data-computer-preview]'))previewUnavailable(img);return;}
    const r = await api("/computer/resources");
    if(state.token!==token)return;
    if(!["cpu_percent","cpus","memory_used","memory_total","disk_used","disk_total","uptime_seconds","sampled_at"].every(key=>Number.isFinite(r?.[key]))||r.memory_total<=0||r.disk_total<=0)throw new Error("Resource usage unavailable");
    state.computerPower={token,power:'running',ready:true};renderComputerPower();
    const size = (n) => (n / 1024 ** 3).toFixed(1) + " GB";
    for (const target of targets) {
      if(target.closest('#computer-panel')){
        const summary=target.querySelector('.resource-summary')||node('div','resource-summary');summary.setAttribute('aria-label','Computer resources');
        let index=0;
        const compactSize=n=>(n/(n>=1024**4?1024**4:1024**3)).toFixed(1)+(n>=1024**4?' TB':' GB');
        const updated=`Uptime ${Math.floor(r.uptime_seconds/3600)}h ${Math.floor((r.uptime_seconds%3600)/60)}m · Updated ${clock(r.sampled_at)}`;
        for(const [label,value,detail] of [
          ['CPU',r.cpu_percent.toFixed(1)+'%',`${r.cpus} vCPU`],
          ['Memory',`${compactSize(r.memory_used)} / ${compactSize(r.memory_total)}`,''],
          ['Disk',`${compactSize(r.disk_used)} / ${compactSize(r.disk_total)}`,''],
        ]){
          const cell=summary.children[index++]||node('div','resource-summary-item');cell.tabIndex=0;
          cell.title=[label,value,detail,updated].filter(Boolean).join(' · ');
          cell.setAttribute('aria-label',cell.title);
          if(!cell.children.length)cell.append(node('span','muted'),node('span','resource-summary-value'));
          cell.firstElementChild.textContent=label;cell.lastElementChild.textContent=value;
          if(!cell.parentElement)summary.append(cell);
        }
        if(summary.parentElement!==target)target.replaceChildren(summary);continue;
      }
      target.replaceChildren(node("h3", "", "Resources"));
      for (const [label, percent, detail] of [
        ["CPU", r.cpu_percent, `${r.cpus} vCPU · ${r.cpu_percent.toFixed(1)}%`],
        [
          "Memory",
          (100 * r.memory_used) / r.memory_total,
          `${size(r.memory_used)} / ${size(r.memory_total)}`,
        ],
        [
          "Disk",
          (100 * r.disk_used) / r.disk_total,
          `${size(r.disk_used)} / ${size(r.disk_total)}`,
        ],
      ]) {
        const row = node("div", "resource-row"),
          title = node("div");
        title.append(node("span", "", label), node("span", "muted", detail));
        const meter = node("progress");
        meter.max = 100;
        meter.value = percent;
        meter.setAttribute("aria-label", label + " usage");
        row.append(title, meter);
        target.append(row);
      }
      target.append(
        node(
          "p",
          "muted small",
          `Uptime ${Math.floor(r.uptime_seconds / 3600)}h ${Math.floor((r.uptime_seconds % 3600) / 60)}m · Updated ${clock(r.sampled_at)}`,
        ),
      );
    }
    renderComputerRoutines();
  } catch (e) {
    if(state.token!==token)return;
    if(state.computerPower)state.computerPower.ready=false;renderComputerPower();
    for (const n of targets)
      n.replaceChildren(
        node("p", "muted small", computerPower()?.power==='running'?"Computer is running; waiting for guest resources.":"Resource usage unavailable. Power state could not be verified."),
      );
  } finally {
    state.resourcesLoading = false;
  }
}
Object.defineProperty($("prompt"), "value", {
  get() {
    return composerText(this);
  },
  set(v) {
    this.replaceChildren(document.createTextNode(v));
    this.dispatchEvent(new Event("kindred-composer-reset"));
    resizeComposer();
    commandsUI?.refresh();
  },
});
createComposerLinks($("prompt"),{createIcon:key=>connectorLogo({key,name:key})});
composerLists=createComposerLists($("prompt"),chip=>{
  // Native list formatting can omit the decorative SVG; retain the live chip.
  if(!chip.querySelector('.character')){const bot=state.bots.find(b=>b.id===chip.dataset.mention);if(bot)chip.replaceChildren(...mentionBadge(bot).childNodes);}
});
commandsUI=createCommandsUI({editor:$("prompt"),composer:$("composer"),api,
  connected:()=>!!state.token&&!questionComposerMode(),unavailable:()=>questionComposerMode()?'Answer this question first.':state.chat?.shared?'Workspace commands are available in private bot chats.':'',onDraft:saveDraft,openLibrary:()=>openSettings("skills")});
document.addEventListener('paste',async e=>{
  const target=e.target instanceof Element?e.target:null;
  if($('composer-area').hidden||document.querySelector('dialog[open]')||!composerChatId())return;
  if(target?.closest('input,textarea,[contenteditable="true"]')&&!target.closest('#prompt'))return;
  const destination=attachmentDestination();
  e.preventDefault();
  let clipboardFiles=transferFiles(e.clipboardData);
  const pastedText=e.clipboardData?.getData('text/plain')||'';
  if(destination.answer&&clipboardFiles.length){notice("Attachments can't be added to a question response.",true);return;}
  if(!destination.answer&&!clipboardFiles.length&&!pastedText){try{clipboardFiles=await clipboardImages();}catch(error){notice('Could not paste image: '+(error.message||error),true);return;}}
  if(clipboardFiles.length){
    const images=clipboardFiles.map((file,index)=>file.type.startsWith('image/')?new File([file],`Screenshot ${new Date().toISOString().slice(0,19).replaceAll(':','-')}${index?' '+(index+1):''}.${({'image/png':'png','image/jpeg':'jpg','image/webp':'webp','image/gif':'gif'})[file.type]||'png'}`,{type:file.type}):file);
    void perform(()=>queueFiles(images,destination));return;
  }
  if(destination.chatId!==composerChatId()||destination.token!==state.token)return;
  if(!destination.answer&&(pastedText.length>=4000 || pastedText.split(/\r\n|\r|\n/).length>=40)){
    void perform(()=>queueFiles([new File([pastedText],'Pasted text.txt',{type:'text/plain;charset=utf-8'})],destination));
    return;
  }
  const text = pastedText,sel=getSelection();
  if(!sel)return;
  let r=sel.rangeCount?sel.getRangeAt(0):null;
  if(!r||!$('prompt').contains(r.commonAncestorContainer)){r=document.createRange();r.selectNodeContents($('prompt'));r.collapse(false);}
  r.deleteContents();
  const n = document.createTextNode(text);
  r.insertNode(n);
  r.setStartAfter(n);
  r.collapse(true);
  sel.removeAllRanges();
  sel.addRange(r);
  if(questionComposerMode()){saveDraft();syncQuestionComposer();}
  updateMentions();
  resizeComposer();
  wakeCuriousBot();
  $("prompt").dispatchEvent(new Event('input',{bubbles:true}));
});
$("new-menu").append(
  button(
    "New bot",
    () => {
      $("new-menu").hidden = true;
      newBot();
    },
    "menu-item",
    "plus",
  ),
  button("New chat", () => editChat(), "menu-item", "chat"),
);
function mountArtifactNavigation(sidebar,leave){
 const footer=document.querySelector('#sidebar .sidebar-bottom')||document.querySelector('.sidebar-bottom');
 const placeholder=document.createComment('Sidebar navigation');footer.before(placeholder);
 closeIdentityMenu();artifactChatNavigation=leave;
 sidebar.append(footer);const removeResizer=mountLibraryResizer(sidebar);
 return ()=>{closeIdentityMenu();removeResizer();if(artifactChatNavigation===leave)artifactChatNavigation=null;placeholder.replaceWith(footer);};
}
let artifactWorkspace=null,artifactWorkspaceToken=null,artifactChatReturn=null,artifactChatNavigation=null;
function restoreArtifactChat(){const saved=artifactChatReturn;artifactChatReturn=null;if(!saved||saved.chat!==currentConversationId())return;requestAnimationFrame(()=>{const content=$('content');content.scrollTop=saved.scroll;content.querySelector('[data-workspace-artifact="'+CSS.escape(saved.id)+'"] .workspace-artifact-link')?.focus({preventScroll:true});});}
function syncArtifactRoute(){
 const legacy=new URLSearchParams(location.hash.slice(1)).get('artifact'),match=location.pathname.match(/^\/artifacts(?:\/([^/]+))?\/?$/),requested=!!match||!!legacy;
 if(requested&&!leaveDocumentReview()){history.pushState({},'', '/');return;}
 if(artifactWorkspace&&artifactWorkspaceToken!==state.token){artifactWorkspace.dispose();artifactWorkspace=null;}
 if(!state.token)return;
 if(!requested){if(artifactWorkspace){if(!artifactWorkspace.canLeave()){history.pushState({},'',artifactWorkspace.selected?'/artifacts/'+encodeURIComponent(artifactWorkspace.selected):'/artifacts');return;}artifactWorkspace.dispose();artifactWorkspace=null;restoreArtifactChat();}return;}
 if(!artifactWorkspace){artifactWorkspaceToken=state.token;artifactWorkspace=artifactStudio({api,markdown,mountNavigation:mountArtifactNavigation,authorBadge:(artifact,leave,currentKey)=>{if(artifact.created_by!=='bot')return null;const bot=state.bots.find(b=>b.id===artifact.bot_id);if(!bot)return null;const key=JSON.stringify([bot.name,profile(bot)]);if(key===currentKey)return {key};const element=mentionBadge(bot,false);element.classList.add('mention-link');element.tabIndex=0;element.setAttribute('role','link');element.setAttribute('aria-label','Open '+bot.name);const open=()=>{if(leave())void chooseBot(state.bots.find(b=>b.id===bot.id)||bot);};element.onclick=e=>{e.stopPropagation();open();};element.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();open();}};return {element,key};},baseUrl:state.status.public_url||location.origin,chats:state.chats,initialChatId:currentConversationId(),onExit:()=>{artifactWorkspace=null;history.pushState({},'', '/');restoreArtifactChat();},onNavigate:id=>{const path=id?'/artifacts/'+encodeURIComponent(id):'/artifacts';if(location.pathname!==path||location.hash)history.pushState({},'',path);}});$('app').append(artifactWorkspace.root);}
 const id=match?.[1]?decodeURIComponent(match[1]):legacy||null;
 if(artifactWorkspace.selected!==id)void artifactWorkspace.open(id);
}
window.addEventListener('popstate',syncArtifactRoute);
window.addEventListener('hashchange',syncArtifactRoute);
window.addEventListener('hashchange',()=>void openMobileNotification());
async function openMobileNotification(){
  const id=mobileRequestedChat();if(!id||!state.token||!state.restoredReload)return;
  const event=mobileRequestedEvent();
  history.replaceState({},'',location.pathname+location.search);
  if(event){await openNotificationChat({chat_id:id,id:event});return;}
  try {
    if(id.startsWith('dm-')){const bot=state.bots.find(b=>'dm-'+b.id===id);if(bot){await chooseBot(bot);return;}}
    const chat=state.chats.find(c=>c.id===id);
    if(chat)await chooseChat(chat);else notice('This conversation is no longer available in this profile.',true);
  }catch(e){notice(e.message||'Could not open this conversation.',true);}
}
function openArtifactWorkspace(){if(!leaveDocumentReview())return;history.pushState({},'','/artifacts');syncArtifactRoute();}
$('artifacts-button').onclick=openArtifactWorkspace;
$('artifacts-button').replaceChildren(icon('folder'),node('span','','Artifacts'));
$("marketplace-button").onclick = () => perform(openMarketplace);
document.addEventListener("click", (e) => {
  if (!e.target.closest("#new-menu,#new-bot")) $("new-menu").hidden = true;
});
setInterval(() => {
  if (state.token && !document.hidden) refreshResources();
}, 5000);

function normalizePromptMentions() {
  const editor = $("prompt"),
    walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT),
    nodes = [];
  let n;
  while ((n = walker.nextNode()))
    if (!n.parentElement.closest("[data-mention]")) nodes.push(n);
  for (const t of nodes) {
    const replacement = renderMentions(t.textContent);
    if (replacement.querySelector("[data-mention]"))
      t.replaceWith(...replacement.childNodes);
  }
}

function saveDraft() {
  const answer=questionComposerMode();if(answer){questionDrafts.set(answer.q.id,$('prompt').value);return;}
  state.drafts ??= new Map();
  state.drafts.set(state.chat?.id || `dm-${state.bot?.id}`, $("prompt").value);
}
function restoreDraft() {
  resumeQueuedEdits(composerChatId());
  const answer=questionComposerMode();
  if(answer){$('prompt').value=questionDrafts.get(answer.q.id)||'';renderReplyDraft();renderPendingFiles();syncQuestionComposer();return;}
  syncQuestionComposer();
  $("prompt").value =
    state.drafts?.get(state.chat?.id || `dm-${state.bot?.id}`) || "";
  normalizePromptMentions();
  resizeComposer();
  $("mention-options").hidden = true;
  renderReplyDraft();
}

// Dialog backdrops dismiss without requiring the user to scroll to a close button.
let backdropDown = null;
document.addEventListener("pointerdown", (e) => {
  backdropDown = e.target instanceof HTMLDialogElement ? e.target : null;
});
document.addEventListener("click", (e) => {
  const d = e.target;
  if (d === backdropDown && d instanceof HTMLDialogElement) {
    const r = d.getBoundingClientRect();
    if (
      e.clientX < r.left ||
      e.clientX > r.right ||
      e.clientY < r.top ||
      e.clientY > r.bottom
    )
      d.close();
  }
  backdropDown = null;
  if (!e.target.closest("#identity-menu,#identity-button"))
    closeIdentityMenu();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") closeIdentityMenu(true);
});
window.addEventListener("online", () => {
  if (!$("computer-panel").hidden) perform(connectDesktop);
});
function closeIdentityMenu(restoreFocus=false){
  const menu=$('identity-menu');if(!menu)return;
  const focused=menu.contains(document.activeElement);menu.remove();$('identity-button').setAttribute('aria-expanded','false');
  if(restoreFocus&&focused)$('identity-button').focus();
}
function toggleIdentityMenu() {
  if ($("identity-menu")) {
    closeIdentityMenu();
    return;
  }
  const menu = node("div", "identity-menu");
  menu.id = "identity-menu";
  menu.setAttribute("role", "menu");
  menu.append(
    button(
      "Settings",
      () => {
        closeIdentityMenu();
        return openSettings();
      },
      "identity-menu-item",
      "settings",
    ),
  );
  menu.prepend(button("Chats",()=>{closeIdentityMenu();return artifactChatNavigation?artifactChatNavigation():$("prompt").focus();},"identity-menu-item","chat"),button("Artifacts",()=>{closeIdentityMenu();return openArtifactWorkspace();},"identity-menu-item","folder"),button("Marketplace",()=>{closeIdentityMenu();return openMarketplace();},"identity-menu-item","marketplace"));
  menu.addEventListener('keydown',event=>{
    if(!['ArrowDown','ArrowUp','Home','End'].includes(event.key)||event.target.closest('.usage-flyout'))return;
    event.preventDefault();const items=[...menu.querySelectorAll(':scope > button,:scope > .usage-branch > button')].filter(b=>!b.hidden&&!b.disabled),current=items.indexOf(document.activeElement);
    const next=event.key==='Home'?0:event.key==='End'?items.length-1:(current+(event.key==='ArrowUp'?-1:1)+items.length)%items.length;items[next]?.focus();
  });
  if(window.__KINDRED_DESKTOP && state.updateRelease)menu.append(button("Update Kindred client",()=>{closeIdentityMenu();return clientUpdateAction();},"identity-menu-item","download"));
  const branch=node('div','usage-branch'),entry=button('Usage',()=>perform(showUsage),'identity-menu-item','clock'),fly=node('div','usage-flyout provider-usage-list');
  entry.append(icon('chevron',14));entry.setAttribute('aria-haspopup','menu');entry.setAttribute('aria-expanded','false');fly.hidden=true;branch.append(entry,fly);menu.append(branch);
  let catalogSignature='';
  function place(panel,anchor,width) {
    const r=anchor.getBoundingClientRect(),w=Math.min(width,innerWidth-24);
    panel.style.position='fixed';panel.style.width=w+'px';panel.style.right='auto';
    let left=r.right-2,bottom=Math.max(12,innerHeight-r.bottom);
    if(left+w>innerWidth-12)left=r.left-w+2;
    if(left<12){left=Math.max(12,Math.min(r.left,innerWidth-w-12));bottom=Math.max(12,innerHeight-r.top);}
    panel.style.left=left+'px';panel.style.bottom=bottom+'px';panel.style.maxHeight=Math.max(120,Math.min(560,innerHeight-bottom-12))+'px';
  }
  function showUsage() {
    fly.hidden=false;entry.setAttribute('aria-expanded','true');place(fly,branch,210);
      const providers=state.providerAccounts||[];
      const connected=providers.filter(p=>p.connected||p.has_usage||p.accounts?.length>1);
      const signature=JSON.stringify(connected.map(p=>[p.id,p.name,p.connected,p.has_usage,p.accounts?.map(a=>[a.id,a.nickname,a.tokens,a.reported_requests])]));
      if(signature===catalogSignature||fly.contains(document.activeElement)){checkPlanMeters(fly);return;}
      catalogSignature=signature;fly.replaceChildren();
      if(!connected.length)fly.append(node('p','muted small',state.providerAccounts?'No providers connected. Add one in Settings → Connections.':'Provider status will appear here when connected.'));
      for(const provider of connected) {
        const historyOnly=provider.kind==='api'&&!(provider.id==='opencode-go'&&provider.connected);
        const group=node('div','usage-branch'),item=button(provider.name,()=>historyOnly?openProviderUsage(provider):open(),'identity-menu-item'),detail=node('div','usage-flyout provider-usage-detail');
        item.append(icon('chevron',14));item.setAttribute('aria-haspopup',historyOnly?'dialog':'true');item.setAttribute('aria-expanded','false');
        if(!provider.connected&&provider.has_usage&&!(provider.accounts?.length>1))item.title='Disconnected · recorded usage available';
        detail.hidden=true;group.append(item,detail);fly.append(group);
        let fetched=false,busy=false,skipFocus=false;
        async function open() {
          for(const other of fly.querySelectorAll('.provider-usage-detail'))if(other!==detail){other.hidden=true;other.previousElementSibling?.setAttribute('aria-expanded','false');}
          detail.hidden=false;item.setAttribute('aria-expanded','true');place(detail,group,provider.kind==='api'?390:330);
          if(fetched){checkPlanMeters(detail);return;}
          if(busy)return;busy=true;
          try {await renderProviderUsage(detail,provider);fetched=true;}catch(e){detail.replaceChildren(node('p','muted small',e.message));}finally{busy=false;}
        }
        group.onmouseenter=()=>perform(open);item.onfocus=()=>{if(skipFocus){skipFocus=false;return;}perform(open);};
        group.addEventListener('keydown',e=>{if(e.key==='Escape'||e.key==='ArrowLeft'){e.preventDefault();e.stopPropagation();detail.hidden=true;item.setAttribute('aria-expanded','false');skipFocus=document.activeElement!==item;item.focus();}else if(e.key==='ArrowRight'){e.preventDefault();perform(open);}});
      }
  }
  menu.addEventListener('providersupdated',()=>{if(!fly.hidden)showUsage();});
  fly.addEventListener('focusout',()=>queueMicrotask(()=>{if(menu.isConnected&&!fly.hidden&&!fly.contains(document.activeElement))showUsage();}));
  branch.onmouseenter=()=>perform(showUsage);entry.onfocus=()=>perform(showUsage);
  branch.onmouseleave=()=>{if(!branch.contains(document.activeElement)){fly.hidden=true;entry.setAttribute('aria-expanded','false');}};
  for(const item of menu.querySelectorAll('button'))item.setAttribute('role','menuitem');
  document.body.append(menu);
  menu.querySelector('button')?.focus({preventScroll:true});
  $("identity-button").setAttribute("aria-expanded","true");
  profilesUI.positionAccountMenus();
}
async function renderProviderUsage(root,provider) {
  root.replaceChildren();
  if(provider.id!=='codex'||provider.accounts?.length>1)root.append(node('strong','usage-plan',provider.name));
  if(provider.accounts?.length>1){
    // Each meter shows its saved reading at once and updates in place.
    for(const account of provider.accounts){
      const row=node('section','usage-account'),meters=node('div');
      const heading=node('div','subscription-heading');
      heading.append(node('strong','',account.nickname),node('span','subscription-tier'));
      row.append(heading,meters);root.append(row);
      void planMeters(meters,provider,account.id)();
    }
    return;
  }
  if(provider.kind==='subscription'||(provider.id==='opencode-go'&&provider.connected)){
    const account=node('section','usage-account');
    root.append(account);
    void planMeters(account,provider,provider.accounts?.[0]?.id,false)();
    if(provider.id==='codex')return;
  }
  const cached=usageSnapshots.get(provider.id),history=node('section','usage-recorded');
  root.append(history);
  const paint=data=>{
    history.replaceChildren(node('strong','usage-section-title','In Kindred'));
    if(!data.bots.length)history.append(node('p','muted small','No requests recorded yet.'));
    else history.append(usageTable(sortUsageBots(data.bots,provider.kind==='api'?'cost':'tokens',true).slice(0,5),provider,false));
    if(data.bots.length||provider.kind==='api')history.append(button(data.bots.length>5?'View all '+data.bots.length+' bots':'View usage details',()=>openProviderUsage(provider),'usage-view-all'));
    if(data.bots.length>5)history.append(node('p','muted small','Top 5 by '+(provider.kind==='api'?'known cost.':'recorded tokens.')));
  };
  if(cached?.data)paint(cached.data);
  else history.append(node('p','muted small','Loading usage…'));
  try{paint(await recordedProviderUsage(provider));}catch(e){
    if(cached?.data)history.append(node('p','muted small','Showing saved usage. '+e.message));
    else history.replaceChildren(node('p','muted small','Kindred usage history is temporarily unavailable.'));
  }
}
const usageMoney=value=>new Intl.NumberFormat(undefined,{style:'currency',currency:'USD',minimumFractionDigits:2,maximumFractionDigits:4}).format(value||0);
const usageNumber=value=>Number(value||0).toLocaleString();
const usageTokens=b=>Number(b.input_tokens||0)+Number(b.output_tokens||0);
const usageCost=b=>Number(b.reported_cost||0)+Number(b.estimated_cost||0);
const usageKnownCost=b=>Number(b.reported_requests||0)+Number(b.estimated_requests||0)>0;
const usageStatus=b=>b.status|| (b.profile?.archived?'archived':'active');
function sortUsageBots(bots,key,descending) {
  const value=b=>({cost:usageCost(b),tokens:usageTokens(b),input:b.input_tokens||0,output:b.output_tokens||0,cached:b.cached_tokens||0,requests:b.requests||0,recent:b.last_used_at||b.since||0,name:b.name||''})[key];
  return [...bots].sort((a,b)=>{
    if(key==='cost'&&usageKnownCost(a)!==usageKnownCost(b))return usageKnownCost(a)?-1:1;
    const delta=key==='name'?String(value(a)).localeCompare(String(value(b)),undefined,{sensitivity:'base'}):value(a)-value(b);
    return delta*(descending?-1:1)||(a.name||'').localeCompare(b.name||'')||String(a.bot_id||'').localeCompare(String(b.bot_id||''));
  });
}
function usageIdentity(b) {
  const wrap=node('div','usage-bot-identity'),label=node('div','usage-bot-label'),avatar=character({...portrait(b),animated:false},32);
  avatar.setAttribute('aria-hidden','true');label.append(node('strong','',b.name||'Deleted bot'));
  const status=usageStatus(b);if(status!=='active')label.append(node('span','usage-bot-status',status==='deleted'?'Deleted':'Archived'));
  wrap.append(avatar,label);return wrap;
}
function usageCostCell(b) {
  const cost=node('td','usage-cost');
  if(b.reported_requests>0)cost.append(node('div','',usageMoney(b.reported_cost)+' reported'));
  if(b.estimated_requests>0)cost.append(node('div','',usageMoney(b.estimated_cost)+' est.'));
  if(b.unpriced_requests)cost.append(node('div','muted',usageNumber(b.unpriced_requests)+' unpriced'));
  if(!cost.children.length)cost.textContent='Not reported';return cost;
}
function usageTable(bots,provider,full) {
  const table=node('table',full?'usage-history-table':'bot-usage-table'),head=node('tr');
  for(const label of ['Bot','Tokens',...(provider.kind==='api'?['USD']:[]),...(full?['Requests / last used']:[])]){const th=node('th','',label);th.scope='col';head.append(th);}
  const thead=node('thead');thead.append(head);table.append(thead);const body=node('tbody');
  for(const b of bots){
    const row=node('tr'),name=node('td'),tokens=node('td','usage-tokens');row.dataset.botId=b.bot_id||'';row.dataset.status=usageStatus(b);name.append(usageIdentity(b));
    tokens.append(node('div','',usageNumber(usageTokens(b))+(b.unreported_tokens?' + unknown':'')));
    const breakdown=usageNumber(b.input_tokens)+' input · '+usageNumber(b.output_tokens)+' output · '+usageNumber(b.cached_tokens)+' cached input';
    tokens.title=breakdown;if(full)tokens.append(node('div','muted small',breakdown));row.append(name,tokens);
    if(provider.kind==='api')row.append(usageCostCell(b));
    if(full){const last=node('td','usage-last'),stamp=b.last_used_at||b.since;last.append(node('div','',usageNumber(b.requests)+' requests'));if(stamp){const when=node('time','muted small',new Date(stamp*1000).toLocaleDateString(undefined,{timeZone:botTimezone()}));when.dateTime=new Date(stamp*1000).toISOString();when.title=new Date(stamp*1000).toLocaleString(undefined,{timeZone:botTimezone()});last.append(when);}row.append(last);}
    body.append(row);
  }
  table.append(body);return table;
}
async function openProviderUsage(provider) {
  $('identity-menu')?.remove();
  if($('provider-usage-dialog'))return;
  const dialog=node('dialog','provider-usage-dialog');dialog.id='provider-usage-dialog';dialog.setAttribute('aria-labelledby','provider-usage-title');
  const header=node('header','dialog-header'),title=node('h2','',provider.name+' usage');title.id='provider-usage-title';
  header.append(title,iconButton('close','Close usage',()=>dialog.close()));
  const summary=node('div','usage-history-summary'),toolbar=node('div','usage-history-toolbar'),content=node('div','usage-history-content'),count=node('p','usage-history-count muted small'),footer=node('div','usage-history-footer'),status=node('p','muted small');status.setAttribute('role','status');
  const search=node('input');search.type='search';search.placeholder='Search bots';search.setAttribute('aria-label','Search bots');
  function select(label,choices){const wrap=node('label','usage-filter'),text=node('span','muted small',label),input=node('select');input.setAttribute('aria-label',label);for(const [id,name] of choices){const option=node('option','',name);option.value=id;input.append(option);}wrap.append(text,input);toolbar.append(wrap);return input;}
  toolbar.append(search);
  const sort=select('Sort by',[...(provider.kind==='api'?[['cost','Cost']]:[]),['tokens','Total tokens'],['input','Input tokens'],['output','Output tokens'],['cached','Cached tokens'],['requests','Requests'],['recent','Last used'],['name','Name']]);
  let descending=true,data=usageSnapshots.get(provider.id)?.data;
  const direction=iconButton('arrow-down','Sort ascending',()=>{descending=!descending;render();});direction.classList.add('usage-sort-direction');toolbar.append(direction);
  const filter=select('Bot status',[['all','All bots'],['active','Active'],['archived','Archived'],['deleted','Deleted']]);
  const refresh=button('Refresh usage',()=>load(true),'subtle-button');footer.append(status,refresh);
  dialog.append(header,summary,toolbar,count,content,footer);document.body.append(dialog);
  dialog.addEventListener('close',()=>{dialog.remove();$('identity-button').focus();},{once:true});dialog.showModal();
  dialog.addEventListener('keydown',event=>{
    if(event.key!=='Tab')return;
    const controls=[...dialog.querySelectorAll('button:not(:disabled),input:not(:disabled),select:not(:disabled),a[href]')].filter(control=>control.getClientRects().length);
    const first=controls[0],last=controls.at(-1);
    if(event.shiftKey&&document.activeElement===first){event.preventDefault();last?.focus();}
    else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first?.focus();}
  });
  const summaryMetric=(label,value)=>{const box=node('div','usage-summary-metric');box.append(node('span','muted small',label),node('strong','',value));summary.append(box);};
  function render(){
    direction.setAttribute('aria-label',descending?'Sort ascending':'Sort descending');direction.title=descending?'Largest first · sort ascending':'Smallest first · sort descending';direction.textContent=descending?'↓':'↑';
    if(!data){content.replaceChildren(node('p','muted','Loading usage…'));return;}
    summary.replaceChildren();
    const total=data.bots.reduce((a,b)=>{for(const k of Object.keys(a))a[k]+=Number(b[k]||0);return a;},{input_tokens:0,output_tokens:0,reported_cost:0,estimated_cost:0,reported_requests:0,estimated_requests:0,unpriced_requests:0,unreported_tokens:0,requests:0});
    summaryMetric('Recorded tokens',usageNumber(usageTokens(total))+(total.unreported_tokens?' + unknown':''));
    if(provider.kind==='api'){
      summaryMetric('Reported cost',total.reported_requests?usageMoney(total.reported_cost):'Not reported');
      summaryMetric('Estimated cost',total.estimated_requests?usageMoney(total.estimated_cost):'None recorded');
    }else summary.classList.add('usage-subscription-summary');
    summaryMetric('Requests',usageNumber(total.requests)+(provider.kind==='api'&&total.unpriced_requests?' · '+usageNumber(total.unpriced_requests)+' unpriced':''));
    const query=search.value.trim().toLocaleLowerCase(),rows=sortUsageBots(data.bots.filter(b=>(filter.value==='all'||usageStatus(b)===filter.value)&&(!query||(b.name||'').toLocaleLowerCase().includes(query))),sort.value,descending);
    count.textContent=rows.length+' of '+data.bots.length+' bots · Totals include all recorded bots';
    content.replaceChildren(rows.length?usageTable(rows,provider,true):node('p','usage-empty muted',data.bots.length?'No bots match these filters.':'No recorded Kindred usage yet.'));
  }
  function showFreshness(error=''){
    const snapshot=usageSnapshots.get(provider.id),when=snapshot?.updated?new Date(snapshot.updated).toLocaleTimeString([],{timeZone:botTimezone(),hour:'numeric',minute:'2-digit'}):'';
    status.textContent=error?(data?'Showing saved usage. ':'')+error:(when?'Updated '+when+'. ':'')+(data?.scope||'Recorded Kindred requests since usage tracking began. Provider billing is authoritative.')+(provider.kind==='api'?' Cost sorting combines reported and estimated amounts; unpriced requests are excluded.':'');
  }
  async function load(force=false){
    try{const next=await recordedProviderUsage(provider,force);if(!dialog.isConnected)return;data=next;render();showFreshness();}catch(e){if(!dialog.isConnected)return;if(!data)content.replaceChildren(node('p','muted','Usage could not be loaded. Try Refresh usage.'));showFreshness(e.message);}
  }
  search.oninput=render;sort.onchange=()=>{descending=sort.value!=='name';render();};filter.onchange=render;
  render();showFreshness();await load();
}
$("marketplace-button").replaceChildren(
  icon("marketplace"),
  node("span", "", "Marketplace"),
);

async function restartDraftKey(){
  const bytes=new TextEncoder().encode(state.token||"");
  // Plain-HTTP private servers have no SubtleCrypto; keep drafts and the last
  // conversation there too with a local (non-security) hash of the token.
  if(!crypto.subtle){let a=0x811c9dc5,b=0x01000193;for(const v of bytes){a=Math.imul(a^v,0x01000193)>>>0;b=Math.imul(b^v,0x85ebca6b)>>>0;}return "kindred-update-resume-"+a.toString(16).padStart(8,"0")+b.toString(16).padStart(8,"0");}
  const digest=await crypto.subtle.digest("SHA-256",bytes);
  return "kindred-update-resume-"+Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,"0")).join("");
}
async function updateKindred(){
  if(window.__KINDRED_DESKTOP&&state.token)await nativeInvoke('start_desktop',{token:state.token});
  saveDraft();
  const key=await restartDraftKey();
  state.updateResumeKey=key;
  localStorage.setItem(key,JSON.stringify(conversationSnapshot()));
  if(window.__KINDRED_LINUX_UPDATER&&!window.__KINDRED_SERVER_UPDATER)return nativeInvoke('open_linux_update',{});
  // Native navigation is intercepted before leaving the chat. Using the same
  // view also avoids WebKit popup restrictions after asynchronous draft saving.
  window.open("kindred-update://check",['linux','macos'].includes(window.__KINDRED_DESKTOP?.platform)?'_self':'_blank');
}

addEventListener('kindred-before-client-restart',async()=>{
  saveDraft();state.updateResumeKey=await restartDraftKey();
  localStorage.setItem(state.updateResumeKey,JSON.stringify(conversationSnapshot()));
});
addEventListener("beforeunload",()=>{
  if(!state.updateResumeKey)return;
  saveDraft();localStorage.setItem(state.updateResumeKey,JSON.stringify(conversationSnapshot()));
});
function conversationSnapshot(){
  saveDraft();
  return {questionDrafts:[...questionDrafts],drafts:[...state.drafts],replies:[...state.replyDrafts],sends:[...state.pendingSends],queueEdits:[...state.queueEdits],draftRecipients:[...state.draftRecipients],draftModes:[...state.draftModes],files:[...pendingFiles].map(([id,files])=>[id,files.filter(f=>f.id&&!f.loading&&!f.error)]),selection:{bot:state.bot?.id,chat:state.chat?.id}};
}
function persistConversation(){
  if(!state.reloadResumeKey)return;
  try{const snapshot=JSON.stringify(conversationSnapshot());sessionStorage.setItem(state.reloadResumeKey,snapshot);const key=state.mobileDraftKey;if(key)localStorage.setItem(key,snapshot);}catch{/* Storage failure cannot block sending or navigation. */}
}
// Desktop pages can be ended in the background without pagehide; keep the
// conversation and drafts current whenever the window is hidden.
if(!window.__KINDRED_MOBILE)document.addEventListener('visibilitychange',()=>{if(document.hidden)persistConversation();});
let mobileDraftTimer;
if(window.__KINDRED_MOBILE){
  $('prompt').addEventListener('input',()=>{clearTimeout(mobileDraftTimer);mobileDraftTimer=setTimeout(persistConversation,300);});
  document.addEventListener('visibilitychange',()=>{if(document.hidden)persistConversation();});
  $('prompt').addEventListener('blur',persistConversation);
  window.addEventListener('kindred-mobile-suspend',persistConversation);
  window.addEventListener('kindred-mobile-error',event=>notice(String(event.detail||'Could not save this file.'),true));
}
function invalidateNavigationRecovery(){
  navigationGeneration++;
  if(navigationRecovery){cancelAnimationFrame(navigationRecovery.frame);navigationRecovery.resolve(false);navigationRecovery=null;}
}
function beginNavigationRecovery(){
  if(pageHidden||!pageSuspended||navigationRecovery)return;
  const generation=navigationGeneration,recovery={generation};
  recovery.promise=new Promise(resolve=>{recovery.resolve=resolve;});
  navigationRecovery=recovery;
  // A trusted action alone can still reach WebKit's leaving document. Wait
  // until that document renders again; never synthesize/replay the action.
  recovery.frame=requestAnimationFrame(()=>{
    if(generation!==navigationGeneration||pageHidden){recovery.resolve(false);return;}
    navigationRecovery=null;pageSuspended=false;recovery.resolve(true);
    if(state.token)void perform(()=>refresh(true));
  });
}
addEventListener('beforeunload',()=>{
  // WebKit can run timers after navigation starts, before pagehide. Prevent
  // new requests there; keep dispatched writes intact if the user stays.
  pageSuspended=true;invalidateNavigationRecovery();persistConversation();
  for(const [request,method] of pendingApiRequests)if(method==='GET')request.abort('pagehide');
  // Stay has no portable event. A later trusted action plus rendering resumes
  // this document; no timer or RAF alone guesses the navigation outcome.
});
for(const type of ['pointerdown','keydown'])addEventListener(type,event=>{if(event.isTrusted)beginNavigationRecovery();},{capture:true});
addEventListener('pagehide',()=>{
  pageHidden=true;pageSuspended=true;invalidateNavigationRecovery();
  persistConversation();
  for(const request of pendingApiRequests.keys())request.abort('pagehide');
});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&pageSuspended)invalidateNavigationRecovery();});
addEventListener('pageshow',e=>{invalidateNavigationRecovery();pageHidden=false;pageSuspended=false;if(e.persisted&&state.token)void perform(()=>refreshActivityPoll(true));});

// Every finite UI effect must settle even if a webview drops its finish event.
// Cancellation for a new interaction discards the old destination; cancellation
// by the browser, reduced motion or backgrounding settles the current destination.
const motionPreference=matchMedia('(prefers-reduced-motion: reduce)'),activeMotion=new Set();
function motionAllowed() { return !document.hidden && motionFocused() && !state.general.reduced_motion && document.documentElement.dataset.motion!=='off' && !motionPreference.matches; }
function trackMotion(animation,duration,settled=()=>{}) {
  let timer,done=false;
  const settle=complete=>{
    if(done)return;done=true;clearTimeout(timer);activeMotion.delete(control);
    animation.onfinish=null;animation.oncancel=null;animation.cancel();settled(complete);
  };
  const control={cancel:()=>settle(false),finish:()=>settle(true)};
  activeMotion.add(control);animation.onfinish=control.finish;animation.oncancel=control.finish;
  timer=setTimeout(control.finish,duration+120);
  return control;
}
function settleMotion(){if(!motionAllowed())for(const motion of [...activeMotion])motion.finish();}
// Status loops share the document clock. A routine render that recreates their
// dots or label continues the current pulse instead of restarting it.
const statusLoops=new Set(['provider-retry-dot','connector-call-dot','work-phase-pulse','working-glimmer']);
function continueLoops(root){
  if(!root?.getAnimations)return;
  for(const loop of root.getAnimations({subtree:true}))if(statusLoops.has(loop.animationName)&&loop.startTime!==0)loop.startTime=0;
}
motionPreference.addEventListener('change',settleMotion);
document.addEventListener('visibilitychange',settleMotion);
window.addEventListener('blur',()=>{for(const motion of [...activeMotion])motion.finish();});
new MutationObserver(settleMotion).observe(document.documentElement,{attributes:true,attributeFilter:['data-motion']});
// Reserve the final chat layout once, then translate its live surfaces and
// controls together. Only the empty composer background is scaled.
let paneLayoutMotion=null;
const nativePaneMotion=new Map();
const rightPanes=()=>[$('details-panel'),$('computer-panel')];
function paneLayoutSnapshot(){
  const shell=$('app'),chat=shell.querySelector('.conversation'),sidebar=shell.querySelector('.sidebar');
  return {shell:shell.getBoundingClientRect(),sidebar:sidebar.getBoundingClientRect(),chat:chat.getBoundingClientRect(),panels:rightPanes().map(panel=>({panel,visible:!panel.hidden,rect:panel.getBoundingClientRect()})),screen:$('desktop').getBoundingClientRect()};
}
function refitComputer(){state.fitDesktop?.();if(state.rfb)state.rfb.scaleViewport=true;}
function finishComputerTransition(){paneLayoutMotion?.finish();for(const motion of [...nativePaneMotion.values()])motion.finish();refitComputer();}
window.addEventListener('resize',finishComputerTransition);
// Native iOS owns pane geometry (including the Duo list and hinge insets).
// Desktop width reservations and fixed-position slides fight that layout and
// the installed adapter's compatibility animation. Keep geometry in normal
// layout; consecutive tab show/hide mutations settle before the next paint.
function transitionNativePaneLayout(change){
  const settleChat=beginChatLayoutChange();
  paneLayoutMotion?.finish();
  const before=new Map(rightPanes().map(panel=>[panel,{visible:!panel.hidden&&!panel.inert,rect:panel.getBoundingClientRect(),opacity:Number(getComputedStyle(panel).opacity),moving:nativePaneMotion.has(panel)}]));
  change();layoutPanes();settleChat();
  for(const panel of rightPanes()){
    const visible=!panel.hidden&&!panel.inert,prior=before.get(panel);
    if(visible===prior.visible){
      if(!visible&&rightPanes().some(other=>other!==panel&&!other.hidden&&!other.inert))nativePaneMotion.get(panel)?.finish();
      continue;
    }
    nativePaneMotion.get(panel)?.finish();
    const clear=()=>{
      panel.classList.remove('ios-pane-closing');
      for(const key of ['left','top','width','height'])panel.style.removeProperty('--ios-pane-exit-'+key);
      if(panel.hidden&&panel.dataset.clearPaneOnClose){$('details-content').replaceChildren();delete panel.dataset.clearPaneOnClose;}
    };
    // A tab replacement removes its outgoing pane immediately. A true close
    // can fade at its last native bounds, without reserving any layout space.
    const replacing=!visible&&rightPanes().some(other=>other!==panel&&!other.hidden&&!other.inert);
    if(!motionAllowed()||$('app').hidden||replacing){clear();continue;}
    if(!visible){
      for(const key of ['left','top','width','height'])panel.style.setProperty('--ios-pane-exit-'+key,prior.rect[key]+'px');
      panel.classList.add('ios-pane-closing');
    }
    const animation=panel.animate([{opacity:prior.moving?prior.opacity:visible?0:1},{opacity:visible?1:0}],{duration:200,easing:'ease-out',fill:'both'});
    const motion=trackMotion(animation,200,()=>{if(nativePaneMotion.get(panel)===motion){nativePaneMotion.delete(panel);clear();}});
    nativePaneMotion.set(panel,motion);
  }
  refitComputer();
}
function transitionPaneLayout(change){
  if(window.__KINDRED_MOBILE_PLATFORM==='ios')return transitionNativePaneLayout(change);
  const settleChat=beginChatLayoutChange(),before=paneLayoutSnapshot();
  const targets=[$('bot-details').closest('.conversation-header'),$('content'),$('composer-area')];
  const positions=targets.map(n=>n.getBoundingClientRect());
  const form=$('composer'),surface=form.querySelector('.composer-resize-surface'),oldSurface=surface?.getBoundingClientRect();
  const parts=[...form.querySelectorAll(':scope > :not(.composer-bottom), :scope > .composer-bottom > *')].filter(n=>n!==surface&&n.getClientRects().length).map(n=>({node:n,rect:n.getBoundingClientRect()}));
  // Capture the current presentation before canceling: rapid reversals continue
  // from where the previous transition actually reached.
  const reversing=!!paneLayoutMotion;
  paneLayoutMotion?.cancel();stopComposerMotion();
  change();layoutPanes();
  const after=paneLayoutSnapshot();
  const clearClosed=()=>{for(const panel of rightPanes())if(panel.hidden&&panel.dataset.clearPaneOnClose){$('details-content').replaceChildren();delete panel.dataset.clearPaneOnClose;}};
  if(!motionAllowed()||$('app').hidden){clearClosed();refitComputer();settleChat();return;}
  const moving=after.panels.filter((p,i)=>p.visible||before.panels[i].visible);
  if(!moving.length){settleChat();return;}
  const shell=$('app'),reserve=node('div','pane-layout-reservation');reserve.setAttribute('aria-hidden','true');
  shell.querySelector('.conversation').after(reserve);
  // One final chat layout, then translate the chat. Animating the reservation
  // width rewrapped every message and refitted the editor on every frame.
  reserve.style.width=Math.max(0,after.shell.right-after.chat.right)+'px';
  const timing={duration:240,easing:'cubic-bezier(.22,1,.36,1)',fill:'both'},animations=[],restores=[];
  const play=(n,frames)=>{const a=n.animate(frames,timing);animations.push(a);return a;};
  for(const target of moving){
    const prior=before.panels.find(p=>p.panel===target.panel),panel=target.panel;
    const end=target.visible?target.rect:{...prior.rect.toJSON(),x:after.shell.right},start=prior.visible?prior.rect:{...target.rect.toJSON(),x:before.shell.right};
    const style=panel.style.cssText,hidden=panel.hidden,inert=panel.inert;
    restores.push(()=>{const externallyHidden=panel.hidden;panel.style.cssText=style;panel.classList.remove('pane-layout-frame');panel.hidden=hidden||externallyHidden;panel.inert=inert||externallyHidden;});
    panel.hidden=false;panel.classList.add('pane-layout-frame');
    Object.assign(panel.style,{left:end.x+'px',top:end.y+'px',width:end.width+'px',height:end.height+'px'});
    // The fixed pane can resize independently of the chat reservation. When
    // reversing expansion, preserve both displayed edges through the turn.
    const from={transform:`translate(${start.x-end.x}px,${start.y-end.y}px)`},to={transform:'none'};
    if(reversing&&prior.visible&&target.visible&&Math.abs(start.width-end.width)>.5){
      from.width=start.width+'px';to.width=end.width+'px';
    }
    play(panel,[from,to]);
  }
  for(let i=0;i<targets.length;i++){
    const n=targets[i],end=n.getBoundingClientRect(),start=positions[i];
    if(!start.width||!end.width)continue;
    const x=start.left+start.width/2-end.left-end.width/2,y=n===$('composer-area')?0:start.top-end.top;
    if(Math.abs(x)+Math.abs(y)>.5)play(n,[{transform:`translate(${x}px,${y}px)`},{transform:'none'}]);
  }
  // Account for the parent's in-flight translation so each live control starts
  // at its own previous position even when the draft rewraps. The bottom stays fixed.
  for(const {node:n,rect:start} of parts){
    const end=n.getBoundingClientRect();if(!end.width||!end.height)continue;
    const x=start.left-end.left,y=start.top-end.top;
    if(Math.abs(x)+Math.abs(y)>.5)play(n,[{transform:`translate(${x}px,${y}px)`},{transform:'none'}]);
  }
  // Only the empty background scales; text, controls and the caret stay sharp.
  if(surface&&oldSurface?.width){const end=surface.getBoundingClientRect();if(end.width&&end.height)play(surface,[{transform:`scale(${oldSurface.width/end.width},${oldSurface.height/end.height})`},{transform:'none'}]);}
  refitComputer();settleChat();
  const cleanup=()=>{
    for(const animation of animations){animation.oncancel=null;animation.cancel();}
    for(const restore of restores)restore();reserve.remove();paneLayoutMotion=null;
    clearClosed();layoutPanes();refitComputer();settleChat();
  };
  const control=trackMotion(animations[0],timing.duration,cleanup);paneLayoutMotion=control;
  for(const animation of animations.slice(1))animation.oncancel=()=>control.finish();
}
function showPane(panel){
  if(!leaveDocumentReview())return;
  if(!panel.hidden&&!panel.inert)return;
  transitionPaneLayout(()=>{panel.hidden=false;panel.inert=false;});
}
function hidePane(panel){
  if(panel.hidden||panel.inert)return;
  if(panel.contains(document.activeElement)){
    $('bot-details')?.focus({preventScroll:true});
    // Native layouts can hide the return target while a closed pane still
    // renders its exit fade. Release focus if that transfer did not succeed.
    if(panel.contains(document.activeElement))document.activeElement.blur();
  }
  transitionPaneLayout(()=>{
    panel.hidden=true;panel.inert=true;
    if(panel.id==='details-panel'&&state.view==='artifacts'){panel.dataset.clearPaneOnClose='true';state.view='details';state.panelKey='';}
  });
}
function setComputerExpanded(expanded){
  // iOS already uses its native full-size computer layout, including Open links.
  if(window.__KINDRED_MOBILE_PLATFORM==='ios'&&document.documentElement.dataset.iosSlab==='true'&&document.documentElement.dataset.iosDuoInner!=='true')expanded=false;
  const panel=$('computer-panel');
  if(panel.classList.contains('expanded')!==expanded)transitionPaneLayout(()=>panel.classList.toggle('expanded',expanded));
  $('computer-expand').setAttribute('aria-label',expanded?'Collapse computer':'Expand computer');
  $('computer-expand').title=expanded?'Collapse computer':'Expand computer';
  $('computer-expand').replaceChildren(icon(expanded?'chevrons-right':'expand'));
}
// Resizable panes. The sidebar narrows to an avatar rail; right panes and the
// pinned artifact library may grow past their default width. Sizes are saved
// per device and re-clamped whenever the window or open pane changes, keeping
// the conversation at least paneLimits.chat wide wherever the window allows.
const paneLimits={chat:420,sidebar:200,sidebarMax:480,collapse:140,library:200,libraryMax:480,libraryDefault:252,step:16};
const paneSizesKey='kindred-pane-sizes',wideLayout=matchMedia('(min-width:761px)');
let paneSizes={},paneDrag=null,paneSettle=0,paneSignature='';
try{const saved=JSON.parse(localStorage.getItem(paneSizesKey)||'{}');if(saved&&typeof saved==='object'){for(const key of ['sidebar','computer','details','library'])if(Number.isFinite(saved[key])&&saved[key]>0)paneSizes[key]=saved[key];if(saved.rail===true)paneSizes.rail=true;}}catch{}
function savePaneSizes(){for(const key of Object.keys(paneSizes))if(paneSizes[key]==null||paneSizes[key]===false)delete paneSizes[key];try{localStorage.setItem(paneSizesKey,JSON.stringify(paneSizes));}catch{}}
const clampWidth=(value,min,max)=>Math.round(Math.min(Math.max(value,min),Math.max(min,max)));
const railWidth=()=>parseFloat(getComputedStyle($('app')).getPropertyValue('--sidebar-rail'))||76;
function openRightPane(){for(const id of ['details-panel','computer-panel']){const panel=$(id);if(!panel.hidden&&!panel.inert&&!panel.classList.contains('expanded')&&!panel.matches(':fullscreen'))return panel;}return null;}
function naturalPaneWidth(panel){
  const sized=panel.hasAttribute('data-pane-sized');if(sized)panel.removeAttribute('data-pane-sized');
  const width=panel.getBoundingClientRect().width;if(sized)panel.setAttribute('data-pane-sized','');return width;
}
function inFlowWidth(panel){return panel&&getComputedStyle(panel).position!=='absolute'?panel.getBoundingClientRect().width:0;}
function setSidebarWidth(width,{rail=false,detail=1}={}){
  const shell=$('app');
  sidebarToggleState(!rail||shell.classList.contains('sidebar-peek'));
  shell.classList.toggle('sidebar-rail',rail);shell.classList.toggle('sidebar-fading',!rail&&detail<1);
  if(width==null){shell.classList.remove('sidebar-sized');shell.style.removeProperty('--sidebar-width');}
  else{shell.classList.add('sidebar-sized');shell.style.setProperty('--sidebar-width',width+'px');}
  if(!rail&&detail<1)shell.style.setProperty('--sidebar-detail',detail.toFixed(3));else shell.style.removeProperty('--sidebar-detail');
  if(!rail)endSidebarPeek();
}
function setPaneWidth(panel,width,natural){
  if(width>natural+.5){panel.style.setProperty('--pane-width',width+'px');panel.setAttribute('data-pane-sized','');}
  else{panel.removeAttribute('data-pane-sized');panel.style.removeProperty('--pane-width');}
}
function layoutPanes(){
  if(paneLayoutMotion)return;
  const shell=$('app'),header=$('bot-details').closest('.conversation-header');if(window.__KINDRED_MOBILE_PLATFORM==='ios'){header.style.removeProperty('right');setSidebarWidth(null);for(const id of ['details-panel','computer-panel'])setPaneWidth($(id),0,0);return;}if(paneDrag||shell.hidden||!shell.clientWidth)return;
  const panels=[$('details-panel'),$('computer-panel')];
  for(const panel of panels)panel.classList.remove('pane-overlay');
  if(!wideLayout.matches){header.style.removeProperty('right');setSidebarWidth(null);for(const panel of panels)setPaneWidth(panel,0,0);updateSeparators();return;}
  const total=shell.clientWidth,pane=openRightPane(),natural=pane?naturalPaneWidth(pane):0,rail=railWidth();
  let reserved=pane&&getComputedStyle(pane).position!=='absolute'?natural:0;
  // On the smallest tablet windows there is no side-by-side solution, even
  // with the avatar rail. Keep the normal-size pane as a temporary overlay.
  const overlay=reserved>0&&total-paneLimits.chat-reserved<rail;
  if(overlay){pane.classList.add('pane-overlay');reserved=0;}
  const available=Math.min(paneLimits.sidebarMax,total-paneLimits.chat-reserved);
  let sidebar;
  if(paneSizes.rail){sidebar=rail;setSidebarWidth(sidebar,{rail:true});}
  else{
    setSidebarWidth(null);
    const baseline=parseFloat(getComputedStyle(shell).getPropertyValue('--sidebar-default-width'));
    const wanted=paneSizes.sidebar||baseline;
    if(available<paneLimits.sidebar){sidebar=rail;setSidebarWidth(sidebar,{rail:true});}
    else{
      sidebar=clampWidth(wanted,paneLimits.sidebar,available);
      if(paneSizes.sidebar||sidebar!==baseline)setSidebarWidth(sidebar);
    }
  }
  for(const panel of panels){
    const saved=paneSizes[panel.id==='details-panel'?'details':'computer'];
    if(panel===pane&&saved&&!overlay)setPaneWidth(panel,clampWidth(saved,natural,total-sidebar-paneLimits.chat),natural);
    else if(panel===pane||panel.hidden)setPaneWidth(panel,0,0);
  }
  // On windows too narrow for two readable panes, center the identity in the
  // portion of the chat that the fallback overlay leaves visible.
  header.style.right=overlay?pane.getBoundingClientRect().width+'px':'0px';
  const library=document.querySelector('.artifact-studio');
  if(library){if(paneSizes.library)library.style.setProperty('--artifact-library-width',clampWidth(paneSizes.library,paneLimits.library,Math.min(paneLimits.libraryMax,library.clientWidth-paneLimits.chat))+'px');else library.style.removeProperty('--artifact-library-width');}
  updateSeparators();
}
// Each separator describes the pane it resizes. `direction` is +1 when dragging
// right widens it. Limits are measured once per gesture, so pointer moves only write.
const paneSpecs={
  sidebar:{label:'Resize sidebar',controls:'sidebar',direction:1,
    measure(){const shell=$('app'),rail=railWidth(),total=shell.clientWidth,available=Math.min(paneLimits.sidebarMax,total-paneLimits.chat-inFlowWidth(openRightPane()));return {start:shell.querySelector('.sidebar').getBoundingClientRect().width,rail,min:rail,max:available<paneLimits.sidebar?rail:available};},
    preview(raw,limits){
      if(raw<paneLimits.collapse||limits.max<paneLimits.sidebar){setSidebarWidth(limits.rail,{rail:true});return limits.rail;}
      const width=Math.round(Math.min(raw,limits.max));setSidebarWidth(width,{detail:Math.min(1,(width-paneLimits.collapse)/(paneLimits.sidebar-paneLimits.collapse))});return width;
    },
    commit(raw,limits){
      // Between the rail and the smallest readable sidebar, settle to the nearer one.
      const width=Math.min(raw,limits.max),rail=width<paneLimits.collapse||width<paneLimits.sidebar&&width<(paneLimits.collapse+paneLimits.sidebar)/2;
      if(rail)paneSizes.rail=true;else{paneSizes.rail=false;paneSizes.sidebar=Math.round(Math.max(width,paneLimits.sidebar));}
    },
    step(limits,delta){const current=$('app').classList.contains('sidebar-rail')?limits.rail:limits.start;if(current<=limits.rail)return delta>0?paneLimits.sidebar:limits.rail;const next=current+delta;return next<paneLimits.sidebar?limits.rail:Math.min(next,limits.max);},
    toggle(){if(paneSizes.rail)paneSizes.rail=false;else paneSizes.rail=true;},
    reset(){delete paneSizes.rail;delete paneSizes.sidebar;},
    value(){const shell=$('app'),width=Math.round(parseFloat(shell.style.getPropertyValue('--sidebar-width'))||shell.querySelector('.sidebar').getBoundingClientRect().width);return {now:width,text:shell.classList.contains('sidebar-rail')?'Collapsed to avatars':width+' pixels wide'};}},
  details:{label:'Resize details panel',controls:'details-panel',direction:-1,panel:()=>$('details-panel')},
  computer:{label:'Resize computer panel',controls:'computer-panel',direction:-1,panel:()=>$('computer-panel')},
  library:{label:'Resize artifact library',direction:1,
    measure(){const root=document.querySelector('.artifact-studio'),library=root.querySelector('.artifact-studio-library');return {start:library.getBoundingClientRect().width,min:paneLimits.library,max:Math.max(paneLimits.library,Math.min(paneLimits.libraryMax,root.clientWidth-paneLimits.chat)),root};},
    preview(raw,limits){const width=clampWidth(raw,limits.min,limits.max);limits.root.style.setProperty('--artifact-library-width',width+'px');return width;},
    commit(raw,limits){const width=clampWidth(raw,limits.min,limits.max);paneSizes.library=width===paneLimits.libraryDefault?null:width;},
    reset(){delete paneSizes.library;},
    value(){const root=document.querySelector('.artifact-studio'),width=Math.round(parseFloat(root?.style.getPropertyValue('--artifact-library-width'))||root?.querySelector('.artifact-studio-library').getBoundingClientRect().width||0);return {now:width,text:width+' pixels wide'};}},
};
for(const kind of ['details','computer'])Object.assign(paneSpecs[kind],{
  measure(){const panel=this.panel(),total=$('app').clientWidth,natural=naturalPaneWidth(panel);return {start:panel.getBoundingClientRect().width,min:natural,max:Math.max(natural,total-$('app').querySelector('.sidebar').getBoundingClientRect().width-paneLimits.chat),panel};},
  preview(raw,limits){const width=clampWidth(raw,limits.min,limits.max);setPaneWidth(limits.panel,width,limits.min);if(kind==='computer')refitComputer();return width;},
  commit(raw,limits){const width=clampWidth(raw,limits.min,limits.max);paneSizes[kind]=width>limits.min+.5?width:null;},
  reset(){delete paneSizes[kind];},
  value(){const panel=this.panel(),width=Math.round(panel.hasAttribute('data-pane-sized')&&parseFloat(panel.style.getPropertyValue('--pane-width'))||panel.getBoundingClientRect().width);return {now:width,text:width+' pixels wide'};},
});
function updateSeparators(){
  for(const handle of document.querySelectorAll('.pane-resizer')){
    const spec=paneSpecs[handle.dataset.pane],box=handle.parentElement;if(!spec||!box.getClientRects().length)continue;
    const {now,text}=spec.value();handle.setAttribute('aria-valuenow',String(now));handle.setAttribute('aria-valuetext',text);
    if(handle===document.activeElement||handle.classList.contains('is-dragging')||handle.matches(':hover')){const limits=spec.measure();handle.setAttribute('aria-valuemin',String(Math.round(limits.min)));handle.setAttribute('aria-valuemax',String(Math.round(limits.max)));}
  }
}
function settlePanes(){
  // A short width glide for keyboard, double-click and snap changes; never during a drag.
  clearTimeout(paneSettle);const shell=$('app');
  if(!motionAllowed()){shell.classList.remove('pane-settling');return;}
  shell.classList.add('pane-settling');paneSettle=setTimeout(()=>{shell.classList.remove('pane-settling');refitComputer();updateSeparators();},200);
}
function commitPane(spec,apply){apply();savePaneSizes();settlePanes();layoutPanes();refitComputer();}
function paneSeparator(kind){
  const spec=paneSpecs[kind],handle=node('div','pane-resizer');
  handle.dataset.pane=kind;handle.tabIndex=0;handle.setAttribute('role','separator');handle.setAttribute('aria-orientation','vertical');
  handle.setAttribute('aria-label',spec.label);if(spec.controls)handle.setAttribute('aria-controls',spec.controls);
  handle.title=spec.label+' · Double-click to reset';
  handle.addEventListener('pointerdown',event=>beginPaneDrag(event,kind,handle));
  handle.addEventListener('dblclick',()=>commitPane(spec,()=>spec.reset()));
  handle.addEventListener('focus',updateSeparators);
  handle.addEventListener('keydown',event=>{
    if(!wideLayout.matches)return;
    const grow=event.key==='ArrowRight'?1:event.key==='ArrowLeft'?-1:0,limits=spec.measure();
    let target=null;
    if(grow){const delta=grow*spec.direction*(event.shiftKey?paneLimits.step*4:paneLimits.step);target=spec.step?spec.step(limits,delta):limits.start+delta;}
    else if(event.key==='Home')target=limits.min;
    else if(event.key==='End')target=limits.max;
    else if(event.key==='Enter'){event.preventDefault();commitPane(spec,()=>spec.toggle?spec.toggle():spec.reset());return;}
    else return;
    event.preventDefault();commitPane(spec,()=>spec.commit(target,limits));
  });
  return handle;
}
function beginPaneDrag(event,kind,handle){
  if(event.button!==0||!event.isPrimary||!wideLayout.matches||paneDrag)return;
  event.preventDefault();finishComputerTransition();
  const spec=paneSpecs[kind],limits=spec.measure(),origin=event.clientX,root=document.documentElement;
  let raw=limits.start,frame=0,ended=false;
  clearTimeout(paneSettle);$('app').classList.remove('pane-settling');
  handle.setPointerCapture(event.pointerId);
  // Remote screens and artifact frames never see the gesture, even outside capture.
  const shield=node('div','pane-resize-shield');shield.setAttribute('aria-hidden','true');document.body.append(shield);
  root.classList.add('pane-resizing');handle.classList.add('is-dragging');hideRailTooltip();hidePinPreview();
  paneDrag={kind};
  const move=e=>{
    if(e.pointerId!==event.pointerId)return;raw=limits.start+(e.clientX-origin)*spec.direction;
    if(!frame)frame=requestAnimationFrame(()=>{frame=0;const width=spec.preview(raw,limits);handle.setAttribute('aria-valuenow',String(width));});
  };
  const end=e=>{
    if(ended||e.pointerId!==undefined&&e.pointerId!==event.pointerId)return;
    if(e.type==='keydown'&&e.key!=='Escape')return;
    ended=true;cancelAnimationFrame(frame);
    handle.removeEventListener('pointermove',move);for(const type of ['pointerup','pointercancel','lostpointercapture'])handle.removeEventListener(type,end);document.removeEventListener('keydown',end,true);
    if(handle.hasPointerCapture(event.pointerId))handle.releasePointerCapture(event.pointerId);
    shield.remove();root.classList.remove('pane-resizing');handle.classList.remove('is-dragging');paneDrag=null;
    if(e.type==='keydown'){e.preventDefault();e.stopPropagation();layoutPanes();return;}
    if(e.type==='pointercancel'){layoutPanes();return;}
    spec.commit(raw,limits);savePaneSizes();
    if(kind==='sidebar'&&raw>=paneLimits.collapse&&raw<paneLimits.sidebar)settlePanes();
    layoutPanes();refitComputer();
  };
  handle.addEventListener('pointermove',move);for(const type of ['pointerup','pointercancel','lostpointercapture'])handle.addEventListener(type,end);document.addEventListener('keydown',end,true);
}
// The rail keeps names reachable: hover or keyboard focus shows a label beside it.
let railTip=null,railTipTimer=0;
function hideRailTooltip(){clearTimeout(railTipTimer);railTip?.remove();railTip=null;}
function railControl(target){
  const shell=$('app');if(!shell.classList.contains('sidebar-rail')||shell.classList.contains('sidebar-peek'))return null;
  const control=target?.closest?.('.sidebar button,.sidebar summary,.sidebar .search');
  if(!control||control.closest('.pinned-entry,.new-menu,.pane-resizer'))return null;
  return control;
}
function railLabel(control){
  if(control.matches('.search'))return 'Search';
  if(control.id==='identity-button')return $('identity-name').textContent||'Account';
  if(control.dataset.railLabel)return control.dataset.railLabel;
  const label=(control.getAttribute('aria-label')||control.textContent||control.title||'').trim(),presence=control.querySelector(':scope>.character.has-presence')?.title;
  return presence?label+' · '+presence:label;
}
function showRailTooltip(control,delay){
  hideRailTooltip();
  railTipTimer=setTimeout(()=>{
    if(!control.isConnected||!railControl(control))return;
    const label=railLabel(control);if(!label)return;
    railTip=node('div','rail-tooltip',label);railTip.setAttribute('aria-hidden','true');document.body.append(railTip);
    const bounds=control.getBoundingClientRect(),edge=$('app').querySelector('.sidebar').getBoundingClientRect().right;
    railTip.style.left=edge+8+'px';railTip.style.top=Math.max(8+railTip.offsetHeight/2,Math.min(innerHeight-8-railTip.offsetHeight/2,bounds.top+bounds.height/2))+'px';
  },delay);
}
function sidebarToggleState(expanded){
  const toggle=$('sidebar-toggle');
  toggle.setAttribute('aria-expanded',String(expanded));
  toggle.setAttribute('aria-label',expanded?'Collapse sidebar':'Expand sidebar');
}
function startSidebarPeek(){
  const shell=$('app');if(!shell.classList.contains('sidebar-rail')||shell.classList.contains('sidebar-peek'))return;
  hideRailTooltip();shell.style.setProperty('--sidebar-peek-width',Math.max(paneLimits.sidebar,Math.min(paneSizes.sidebar||280,paneLimits.sidebarMax))+'px');shell.classList.add('sidebar-peek');sidebarToggleState(true);
}
function endSidebarPeek(){
  const shell=$('app');if(!shell.classList.contains('sidebar-peek'))return;
  shell.classList.remove('sidebar-peek');sidebarToggleState(!shell.classList.contains('sidebar-rail'));
  // The rail has no visible query, so a filtered list would be unexplained there.
  if($('search').value){$('search').value='';renderSidebar();}
}
function initPaneResizing(){
  const shell=$('app'),sidebar=shell.querySelector('.sidebar');
  $('sidebar-toggle').onclick=()=>{
    if(shell.classList.contains('sidebar-rail')&&!paneSizes.rail){
      if(shell.classList.contains('sidebar-peek'))endSidebarPeek();else startSidebarPeek();
      return;
    }
    commitPane(paneSpecs.sidebar,()=>paneSpecs.sidebar.toggle());
  };
  sidebar.append(paneSeparator('sidebar'));$('details-panel').append(paneSeparator('details'));
  const computer=$('computer-panel'),computerHandle=paneSeparator('computer');computer.append(computerHandle);
  // The compact computer pane scrolls; keep its edge handle in view.
  computer.addEventListener('scroll',()=>{computerHandle.style.top=computer.scrollTop+'px';},{passive:true});
  const observer=new MutationObserver(()=>{
    const signature=['details-panel','computer-panel'].map(id=>{const panel=$(id);return [panel.hidden,panel.inert,panel.classList.contains('expanded')].join();}).join('|')+shell.hidden+!!document.querySelector('.artifact-studio');
    if(signature!==paneSignature){paneSignature=signature;hideRailTooltip();layoutPanes();}
  });
  for(const id of ['details-panel','computer-panel'])observer.observe($(id),{attributes:true,attributeFilter:['hidden','class']});
  observer.observe(shell,{childList:true,attributes:true,attributeFilter:['hidden']});
  window.addEventListener('resize',()=>{hideRailTooltip();layoutPanes();});
  // WebKit can dispatch window resize before the shell has its final layout.
  new ResizeObserver(()=>layoutPanes()).observe(shell);
  wideLayout.addEventListener('change',layoutPanes);
  document.addEventListener('fullscreenchange',layoutPanes);
  sidebar.addEventListener('pointerover',e=>{if(e.pointerType==='touch')return;const control=railControl(e.target);if(control&&control!==railControl(e.relatedTarget))showRailTooltip(control,120);});
  sidebar.addEventListener('pointerout',e=>{if(railControl(e.target)!==railControl(e.relatedTarget))hideRailTooltip();});
  sidebar.addEventListener('focusin',e=>{const control=railControl(e.target);let visible=true;try{visible=e.target.matches(':focus-visible');}catch{}if(control&&visible)showRailTooltip(control,0);});
  sidebar.addEventListener('focusout',e=>{hideRailTooltip();if(!sidebar.contains(e.relatedTarget))endSidebarPeek();});
  sidebar.addEventListener('pointerdown',hideRailTooltip);
  sidebar.addEventListener('click',e=>{if(e.target.closest('.bot-link,.pinned-bot'))endSidebarPeek();});
  $('bots').addEventListener('scroll',()=>{hideRailTooltip();hidePinPreview();},{passive:true});
  // Search needs room: from the rail it opens the full sidebar over the chat.
  $('search').addEventListener('focus',startSidebarPeek);
  $('search').addEventListener('keydown',e=>{if(e.key==='Escape'&&shell.classList.contains('sidebar-peek')){e.preventDefault();endSidebarPeek();$('search').blur();}});
  layoutPanes();
}
function mountLibraryResizer(library){
  const handle=paneSeparator('library');library.append(handle);
  queueMicrotask(layoutPanes);
  return ()=>handle.remove();
}
function avatarMenu(bot) {
  const wrap=node('div','avatar-menu');
  wrap.dataset.botId=bot.id;
  const trigger=button('',()=>{const open=!wrap.classList.contains('menu-open');closeAvatarMenus();wrap.classList.toggle('menu-open',open);trigger.setAttribute('aria-expanded',String(open));},'avatar-customize');
  trigger.setAttribute('aria-expanded','false');
  trigger.title="Edit avatar";
  trigger.setAttribute('aria-label','Customize '+bot.name);trigger.append(character(portrait(bot),82));
  const menu=node('div','avatar-popover');
  menu.append(node('strong','','Customize'));
  const shapeChoices=node('div','shape-options quick-shapes');
  shapeChoices.setAttribute('role','group');shapeChoices.setAttribute('aria-label','Shape');
  const choose=async patch=>{wrap.classList.add('menu-open');trigger.setAttribute('aria-expanded','true');await saveAvatarChoice(bot,patch);};
  for(const shape of shapes) {
    const b=button('',()=>choose({avatarPatch:{body:shape}}),'shape-option');
    b.onclick=()=>perform(()=>choose({avatarPatch:{body:shape}}));
    b.title=shape;b.setAttribute('aria-label',shape);b.dataset.shape=shape;shapeChoices.append(b);
  }
  const swatches=node('div','quick-colors');
  swatches.setAttribute('role','group');swatches.setAttribute('aria-label','Color');
  for(const [name,color] of colors) {
    const b=button('',()=>choose({avatarPatch:{palette:palettes.find(p=>p.label===name).id,custom_color:null}}),'color-option');
    b.onclick=()=>perform(()=>choose({avatarPatch:{palette:palettes.find(p=>p.label===name).id,custom_color:null}}));
    b.dataset.color=color;b.dataset.palette=palettes.find(p=>p.label===name).id;
    b.style.backgroundColor=color;b.title=name;b.setAttribute('aria-label',name);swatches.append(b);
  }
  const more=button('Custom color…',()=>{closeAvatarMenus();pickAvatar(portrait(bot),p=>perform(()=>choose({avatar:p.avatar,shape:p.shape,eyes:p.eyes,color:p.color})));},'outline-button');
  wrap.updateProfile=updated=>{
    bot=updated;const p=portrait(bot);
    more.setAttribute('aria-pressed',String(!!avatarAppearance(p).custom_color));
    trigger.setAttribute('aria-label','Customize '+bot.name);const preview=replaceCharacter(trigger,p,82);preview.dataset.avatarPreview='true';setActivity(preview,'idle');
    for(const b of shapeChoices.children) {
      const selected=b.dataset.shape===avatarAppearance(p).body;b.classList.toggle('selected',selected);b.setAttribute('aria-pressed',String(selected));
      b.replaceChildren(character({...selectAppearance(p,{body:b.dataset.shape}),name:'',animated:false},44));
    }
    for(const b of swatches.children) {
      const selected=b.dataset.palette===avatarAppearance(p).palette;b.classList.toggle('selected',selected);b.setAttribute('aria-pressed',String(selected));
    }
  };
  wrap.updateProfile(bot);
  menu.append(shapeChoices,swatches,more);
  wrap.append(trigger,menu);return wrap;
}
function routineAssignee(id) {
  const bot=state.bots.find(b=>b.id===id),row=node('span','routine-assignee muted small');
  if(bot){const avatar=buddy(bot,22);avatar.setAttribute('aria-hidden','true');row.append(avatar);}
  row.append(node('span','',bot?.name||'Assigned bot'));
  return row;
}
const routineFlights=createRoutineFlights({
  scope:()=>state.token,
  failed:error=>notice(error,true),
  post:(r,signal)=>api('/routines/'+r.id+(r.recover?'/recover':'/run'),'POST',{}, {signal}),
  read:signal=>api('/routines','GET',undefined,{signal}),
  changed:()=>{for(const row of document.querySelectorAll('[data-routine-id]'))row.updateFlight?.();},
});
function routineIdentity(r){return JSON.stringify([state.token,r.bot_id,r.id]);}
function routinePending(r){return pendingDetailRoutines.has(routineIdentity(r));}
function routineIncidentCard(incident,run){
  const card=node('div','routine-incident-content'),count=incident.failures||1;
  const unclassified='This routine did not classify its result. Review task details and retry the check; no successful all-clear was recorded.';
  const reason=incident.error===unclassified?'The check ended without a result.':incident.error;
  const detail=(count>1?count+' consecutive failed checks. ':'')+(incident.auto_paused?'Paused to prevent more failed checks. ':'')+(reason||'The check did not complete.');
  // The card needs the routine's name even when the reason has its own compact notice.
  const notice=labelledStatusNotice(incident.name,detail),status=node('span','routine-outcome',incident.enabled?'Failed':'Paused');
  status.prepend(icon('alertCircle',14));notice.querySelector('.chat-status-label').append(status);
  const mark=node('span','routine-mark');mark.append(icon('alarm',22));card.append(mark,notice);
  const actions=node('div','routine-incident-actions');
  if(run)actions.append(button('Details',()=>{const r=state.routines.find(r=>r.id===incident.routine_id);if(r)routineReview(r);},'subtle-button'));
  const idle=incident.enabled?'Retry check':'Resume routine';
  const retry=button(idle,async()=>{
    const current=state.routines.find(r=>r.id===incident.routine_id);
    if(!current)throw new Error('This routine is no longer available.');
    await routineFlights.run({...current,recover:true});await refresh(true);
  },'routine-retry',incident.enabled?'refresh':'play');
  const update=()=>{
    const r=state.routines.find(r=>r.id===incident.routine_id),flight=r&&routineFlights.view(r);
    retry.disabled=!r||!!flight?.blocked||routinePending(r);
    retry.setAttribute('aria-busy',String(!!flight?.blocked));
    routineText(retry.querySelector('span'),flight?.blocked?flight.label:idle);
  };
  // Restore the authoritative flight state after the button helper clears
  // its transient busy state. A queued retry is still in progress.
  const submit=retry.onclick;
  retry.onclick=async()=>{await submit();update();};
  card.updateFlight=update;card.dataset.routineId=incident.routine_id;update();actions.append(retry);
  card.append(actions);return card;
}
function routineReview(r){
  const d=modal(r.name,'text-dialog routine-review-dialog'),flight=routineFlights.view(r);
  d.append(node('p','',routineScheduleLabel(r)));
  if(r.provider_inbox)d.append(node('p','muted',(r.provider_inbox.name||'Connected inbox')+' · scheduled AI review'));
  if(r.next_run&&r.enabled)d.append(node('p','muted','Next: '+new Date(r.next_run*1000).toLocaleString(undefined,{timeZone:r.schedule?.timezone||botTimezone(),timeZoneName:'short'})));
  const incident=r.incident;
  if(incident?.failures&&!incident.active)d.append(node('p','',incident.failures+' failed '+(incident.failures===1?'check':'checks')+(incident.auto_paused?' · Paused automatically':'')));
  if(flight.error||r.monitor?.error||incident?.error&&!incident.active)d.append(node('p','run-error',flight.error||r.monitor?.error||incident.error));
  else if(flight.label)d.append(node('p','muted',flight.label));
  d.append(node('p','',r.prompt||r.monitor?.instructions||''));
  const actions=node('div','dialog-actions');
  if(r.trigger!=='activity'){const run=button(incident?.failures?(r.enabled?'Retry check':'Resume routine'):'Run now',async()=>{if(await routineFlights.run({...r,recover:!!incident?.failures})){d.close();await refresh(true);}},'primary','play');run.disabled=flight.blocked;actions.append(run);}
  actions.append(button('Edit routine',()=>{d.close();editRoutine(r);},'subtle-button'));d.append(actions);
}
function scheduledRoutineCard(r,showBot=false,tag='div'){
  const row=node(tag,'routine-card'+(tag==='li'?' bot-detail-routine':'')),copy=node('div','routine-copy');
  row.dataset.routineId=r.id;row.dataset.botId=r.bot_id;
  const name=button('',()=>routineReview(r),'routine-name');name.dataset.routineAction='review';
  const cadence=node('span','muted small'),status=node('span','muted small routine-flight-status'),error=node('span','run-error small routine-flight-error');
  copy.append(name,cadence,error);
  if(showBot){row.classList.add('routine-card-assigned');const bot=state.bots.find(b=>b.id===r.bot_id),avatar=node('span','routine-avatar');avatar.title=bot?.name||'Assigned bot';avatar.setAttribute('role','img');avatar.setAttribute('aria-label',avatar.title);if(bot)avatar.append(buddy(bot,38));row.append(avatar);}
  const actions=node('div','row-actions routine-compact-actions');
  const review=button('Review',()=>routineReview(r),'subtle-button routine-review');review.dataset.routineAction='review';
  const menu=iconButton('more','Routine options',()=>{
    const current=state.routines.find(value=>value.id===r.id)||r,flight=routineFlights.view(current),items=[];
    if(current.trigger!=='activity'&&!flight.blocked)items.push(['Run now',()=>routineFlights.run(current),'play']);
    items.push(['Details',()=>routineReview(current),'info'],['Edit routine',()=>editRoutine(current),'edit'],[current.enabled?'Pause':'Resume',()=>changeDetailRoutine(current,'toggle'),current.enabled?'pause':'play'],['Delete routine',()=>changeDetailRoutine(current,'delete'),'trash']);
    const bounds=menu.getBoundingClientRect();showConversationMenu(current.name,menu,bounds.right-220,bounds.bottom+6,items);
  });menu.dataset.routineAction='options';menu.setAttribute('aria-haspopup','menu');
  actions.append(status,review,menu);row.append(copy,actions);
  row.updateFlight=()=>{const flight=routineFlights.view(r),pending=routinePending(r),issue=!!(flight.error||r.monitor?.error||r.incident?.failures&&!r.incident?.active);
    const label=flight.blocked?flight.label:!r.enabled?'Paused':issue?'Needs attention':r.last_run?.status==='completed'?'Checked':'';
    routineText(status,label);status.hidden=issue&&!flight.blocked||!label;review.hidden=!issue||flight.blocked;
    // Detailed provider errors belong in Review; action failures remain visible on their row.
    error.textContent=routineActionErrors.get(routineIdentity(r))||'';error.hidden=!error.textContent;
    menu.disabled=review.disabled=name.disabled=pending;row.setAttribute('aria-busy',String(pending||flight.blocked));};
  row.updateRoutine=value=>{r=value;row.classList.toggle('is-disabled',!r.enabled);row.classList.toggle('is-paused',!r.enabled);routineText(name,r.name);routineText(cadence,routineScheduleLabel(r));menu.setAttribute('aria-label','Options for '+r.name);row.updateFlight();};
  row.updateRoutine(r);return row;
}
function routineText(element,text){if(element.textContent!==text)element.textContent=text;}
function retainRoutineCard(rows,r,showBot=false){const row=rows.get(r.id);if(row?.updateRoutine&&row.dataset.botId===r.bot_id){row.updateRoutine(r);return row;}return scheduledRoutineCard(r,showBot);}
function routineFocus(root){const focused=root.contains(document.activeElement)?document.activeElement:null,scroll=root.scrollTop,selection=getSelection();
  const selected=selection&&!selection.isCollapsed&&root.contains(selection.anchorNode)&&root.contains(selection.focusNode)?[selection.anchorNode,selection.anchorOffset,selection.focusNode,selection.focusOffset]:null;
  return ()=>{root.scrollTop=scroll;if(focused?.isConnected)focused.focus({preventScroll:true});if(selected&&selected[0].isConnected&&selected[2].isConnected)selection.setBaseAndExtent(...selected);};
}

function renderComputerRoutines() {
  const root=$('computer-routines'),routines=state.routines.filter(r=>r.bot_id===screenBotId());
  const key=JSON.stringify([screenBotId(),routines]);if(root.dataset.key===key)return;root.dataset.key=key;
  const rows=new Map([...root.querySelectorAll('.routine-card[data-routine-id]')].map(row=>[row.dataset.routineId,row])),restore=routineFocus(root);
  const head=node('div','section-toolbar');head.append(node('h3','','Routines'),iconButton('plus','Create routine',()=>editRoutine()));root.replaceChildren(head);
  for(const r of routines) {
    if(r.trigger!=='activity'){root.append(retainRoutineCard(rows,r));continue;}
    const row=node('div','routine-card'),copy=node('div','routine-copy');row.classList.toggle('is-disabled',!r.enabled);
    copy.append(button(r.name,()=>openActivityRoutine(r),'routine-name'),node('span','muted small',(r.enabled?'':'Paused · ')+'Constant'));
    if(r.monitor.error)copy.append(node('span','run-error small',r.monitor.error));
    const actions=node('div','row-actions');
    actions.append(button('Details',()=>openSettings('routines')),button(r.enabled?'Pause':'Resume',async()=>{if(r.enabled)await api('/inbox-monitors/'+r.id+'/pause','POST',{});else await api('/inbox-monitors','POST',inboxWatchInput(r.monitor,{enabled:true}));await refresh();renderComputerRoutines();}));
    row.append(copy,actions);root.append(row);
  }
  restore();
}
async function openAppDetails(app) {
  const d=modal(app.name||app.id,'app-detail-dialog');
  const head=d.querySelector('header');head.prepend(button('Marketplace',()=>{d.close();if(!$('marketplace-dialog')?.open)return openMarketplace();},'subtle-button','back'));
  const content=node('div','app-detail-content');d.append(content);
  async function render() {
    try{const [status,detail]=await Promise.all([api('/composio'),app.description?Promise.resolve(app):api('/marketplace/'+encodeURIComponent(app.id))]);
      if(!d.isConnected)return;
      app={...detail,accounts:appAccounts(status.apps.find(a=>a.id===app.id)||{accounts:[]})};
      content.replaceChildren();
      const hero=node('div','app-detail-hero');hero.append(appLogo(app),node('h2','',app.name||app.id));
      content.append(hero,node('p','app-full-description',app.description||'The provider has not supplied a description.'));
      const heading=node('h3','account-section-label','Accounts'),rows=node('div','account-list');content.append(heading,rows);
      for(const account of app.accounts) {
        const row=node('div','account-row');row.dataset.accountId=account.id;
        const top=node('div','account-row-top'),options=node('div','account-options');options.hidden=true;
        const name=button(account.name||'default',()=>renameAccount(app,account),'account-name','edit');name.setAttribute('aria-label','Rename '+(account.name||'default'));
        top.append(name,node('span','account-status '+(account.status==='ACTIVE'?'connected':''),account.status==='ACTIVE'?'Connected':account.status==='INITIATED'?'Needs auth':account.status.toLowerCase()));
        if(account.status==='INITIATED')top.append(button('Authenticate',()=>onboardApp(app,account),'subtle-button account-auth'));
        else if(account.status!=='ACTIVE')top.append(button('Reconnect',()=>repairChatConnection(app,account),'subtle-button account-auth','refresh'));
        top.append(iconButton('more','Options for '+(account.name||'default'),()=>{options.hidden=!options.hidden;}));
        const actions=node('div','account-actions'),feedback=node('p','account-feedback small');feedback.hidden=true;feedback.setAttribute('role','status');feedback.setAttribute('aria-live','polite');
        const runAccountAction=async(action)=>{
          if(row.dataset.busy==='true')return;
          row.dataset.busy='true';row.setAttribute('aria-busy','true');
          const controls=[...row.querySelectorAll('button')];controls.forEach(b=>b.disabled=true);
          feedback.hidden=false;feedback.classList.remove('run-error');feedback.textContent='Working…';
          try{await action();}catch(e){feedback.classList.add('run-error');feedback.textContent=e.message||'Could not update this connection. Try again.';}
          finally{delete row.dataset.busy;row.removeAttribute('aria-busy');controls.forEach(b=>b.disabled=false);}
        };
        options.append(node('p','muted small',account.permission==='read'?'Read-only access':'Read and write · follows bot approvals'),actions,feedback);
        actions.append(button('Check connection',()=>runAccountAction(async()=>{await api('/composio/'+app.id+'/check','POST',{account_id:account.id});connectionsChanged();}),'subtle-button','refresh'));
        if(['gmail','googlecalendar','googledrive'].includes(app.id)&&account.status==='ACTIVE')actions.append(button('Test API',()=>runAccountAction(async()=>{const result=await api('/composio/'+app.id+'/test','POST',{account_id:account.id});feedback.textContent=result.message;}),'subtle-button'));
        actions.append(button('Disconnect',()=>confirmDisconnectAccount(app,account,render),'subtle-button danger-text'));
        row.append(top,options);rows.append(row);
      }
      rows.append(button('Add another account',()=>onboardApp(app),'add-account','plus'));
      if(Number.isFinite(app.tools_count))content.append(node('p','muted small app-tool-count',app.tools_count+' available tools'));
      const connected=app.accounts.filter(a=>a.status==='ACTIVE');
      if(connected.length)content.append(connectionTools(app,connected));
    }catch(e){content.replaceChildren(node('p','run-error',e.message),button('Try again',render,'outline-button'));}
  }
  d.addEventListener('connections-changed',()=>perform(render));
  content.append(node('p','muted','Loading app…'));await render();
}
function confirmDisconnectAccount(app,account,reload) {
  const d=modal('Disconnect account?','text-dialog disconnect-account-dialog');
  const feedback=node('p','small');feedback.hidden=true;feedback.setAttribute('role','status');feedback.setAttribute('aria-live','polite');
  const actions=node('div','disconnect-account-actions');let busy=false;
  const cancel=button('Cancel',()=>d.close(),'subtle-button');
  const confirm=button('Disconnect account',async()=>{
    if(busy)return;busy=true;confirm.disabled=true;cancel.disabled=true;
    const close=d.querySelector('header button[aria-label="Close"]');if(close)close.disabled=true;
    feedback.hidden=false;feedback.className='small muted';feedback.textContent='Disconnecting…';
    try{await api('/composio/'+app.id+'/disconnect','POST',{account_id:account.id});d.close();await reload();connectionsChanged();}
    catch(e){feedback.className='small run-error';feedback.textContent=e.message||'Could not disconnect. Try again.';}
    finally{busy=false;confirm.disabled=false;cancel.disabled=false;if(close)close.disabled=false;}
  },'danger-button');
  d.addEventListener('cancel',e=>{if(busy)e.preventDefault();});
  actions.append(cancel,confirm);d.append(node('p','', 'Disconnect “'+(account.name||'default')+'” from '+(app.name||app.id)+'?'),feedback,actions);cancel.focus();
}
function renameAccount(app,account) {
  const d=modal('Rename account','rename-account-dialog'),form=node('form');
  const name=field('Account name',account.name||'default','input',{required:true,maxLength:80});
  const save=node('button','primary','Save');save.type='submit';form.append(name.label,save);d.append(form);
  form.onsubmit=e=>{e.preventDefault();if(!form.reportValidity())return;perform(async()=>{await api('/composio/'+app.id+'/rename','POST',{account_id:account.id,name:name.input.value.trim()});d.close();connectionsChanged();},save);};name.input.focus();name.input.select();
}
function connectionTools(app,accounts){
  const details=node('details','connection-tools');details.append(node('summary','','Explore available tools'));
  const choice=select(accounts.map(a=>[a.id,a.name||'default']),accounts[0].id);choice.setAttribute('aria-label','Tools for account');
  if(accounts.length>1)details.append(choice);
  const search=field('Search tools','','input',{type:'search',placeholder:'Find an action…'}),list=node('div','connector-tool-list');details.append(search.label,list);
  let generation=0,timer;
  async function load(){const ticket=++generation;list.replaceChildren(node('p','muted','Loading tools…'));try{const data=await api('/marketplace/'+encodeURIComponent(app.id)+'/tools?account_id='+encodeURIComponent(choice.value)+'&search='+encodeURIComponent(search.input.value));if(ticket!==generation||!details.isConnected)return;list.replaceChildren();for(const tool of data.items){const row=node('details','connector-tool');row.append(node('summary','',tool.name||tool.slug),node('p','',tool.description||''),node('span','muted small',tool.requires_approval?'Uses bot approval setting':'Read-only'));list.append(row);}if(!data.items.length)list.append(node('p','muted','No matching tools available for this connection.'));if(data.next_cursor)list.append(node('p','muted small','Showing the first results. Refine your search to find a specific tool.'));}catch(e){if(ticket===generation)list.replaceChildren(node('p','run-error',e.message),button('Try again',load,'outline-button'));}}
  details.ontoggle=()=>{if(details.open&&!list.children.length)perform(load);};choice.onchange=()=>perform(load);search.input.oninput=()=>{++generation;clearTimeout(timer);timer=setTimeout(load,250);};return details;
}

function validateTeaching(form, inputs) {
  for(const input of inputs){
    input.setCustomValidity(input.value.trim()?'':'Describe this part of the lesson before continuing.');
    input.addEventListener('input',()=>input.setCustomValidity(''),{once:true});
  }
  return form.reportValidity();
}
async function resumeTeaching(t) {
  if(state.teaching!==t)return;
  if(!state.desktopControlRequested||!state.status.takeover)await toggleControl();
  await waitForDesktop();
  if(state.teaching!==t)return;
  if(!state.desktopControlRequested||!state.status.takeover)throw new Error('Take control before resuming.');
  t.paused=false;renderTeaching();
}
async function startTeaching() {
  const d=modal('Teach a task','teach-dialog'),form=node('form');
  const name=field('Skill name','','input',{required:true,maxLength:100,placeholder:'Prepare the weekly report'});
  const goal=field('What should your bot learn?','','textarea',{required:true,rows:3,maxLength:2000,placeholder:'Describe the outcome and when to use this skill.'});
  const start=node('button','primary','Start teaching');
  form.append(name.label,goal.label,node('p','muted small','Demonstrate on the computer, then use Add step to explain what to do and why. Your reviewed instructions become a reusable skill and /command, shared by bots in this profile. Clicks and screenshots help you review; they are not replayed or saved. Typed text is omitted. Pause before signing in or showing sensitive information.'),start);d.append(form);
  form.onsubmit=e=>{e.preventDefault();if(!validateTeaching(form,[name.input,goal.input]))return;perform(async()=>{
    const status=await api('/status');state.status=status;state.statusEpoch=(state.statusEpoch||0)+1;
    if(state.allRuns.some(r=>r.bot_id===screenBotId()&&active(r)))throw new Error('Stop the current task before teaching.');
    if(!state.status.takeover||!state.desktopControlRequested){state.startingTeaching=true;try{await toggleControl();}finally{state.startingTeaching=false;}if(!state.status.takeover||!state.desktopControlRequested)return;}
    await waitForDesktop();
    state.teaching={botId:screenBotId(),name:name.input.value.trim(),goal:goal.input.value.trim(),steps:[],pending:[],paused:false};
    d.close();renderScreenPicker();renderTeaching();updateDesktopState();
  },start);};
}
function renderTeaching() {
  const bar=$('teaching-bar'),t=state.teaching;bar.hidden=!t;bar.replaceChildren();if(!t)return;
  const label=node('span','teaching-status',(t.paused?'Paused':'Recording')+' · '+t.steps.length+(t.steps.length===1?' step':' steps'));label.setAttribute('role','status');
  bar.append(label,button(t.paused?'Resume':'Pause',async()=>{if(t.paused)await resumeTeaching(t);else{t.paused=true;renderTeaching();}}),button('Add step',()=>addTeachingStep(),'outline-button','plus'),button('Finish',reviewTeaching,'primary'),iconButton('trash','Discard lesson',()=>discardTeaching()));
}
function recordTeaching(action) {
  const t=state.teaching;if(!t||t.paused||!state.desktopConnected||!state.status.takeover||t.botId!==screenBotId())return;
  if(t.pending.length>=150){t.paused=true;renderTeaching();notice('Add a step before continuing the demonstration.');return;}
  if(action==='Typed text (omitted)'&&t.pending.at(-1)===action)return;
  if(action.startsWith('Scroll')&&t.pending.at(-1)===action)return;
  t.pending.push(action);
}
let teachingPointer=null;
$('desktop').addEventListener('pointerdown',e=>{if(e.target.tagName!=='CANVAS')return;teachingPointer={x:e.clientX,y:e.clientY,button:e.button};},true);
$('desktop').addEventListener('pointerup',e=>{
  if(e.target.tagName!=='CANVAS'||!teachingPointer)return;
  const c=e.target,b=c.getBoundingClientRect(),p=teachingPointer;teachingPointer=null;
  const point=(x,y)=>Math.round((x-b.x)*c.width/b.width)+', '+Math.round((y-b.y)*c.height/b.height);
  const dragged=Math.hypot(p.x-e.clientX,p.y-e.clientY)>8;
  recordTeaching(dragged?'Drag from ('+point(p.x,p.y)+') to ('+point(e.clientX,e.clientY)+')':(p.button===2?'Right-click':'Click')+' at ('+point(e.clientX,e.clientY)+')');
},true);
$('desktop').addEventListener('wheel',e=>recordTeaching('Scroll '+(e.deltaY>0?'down':'up')), {capture:true,passive:true});
$('desktop').addEventListener('keydown',e=>{
  if(e.key.length===1&&!e.ctrlKey&&!e.metaKey&&!e.altKey){recordTeaching('Typed text (omitted)');return;}
  if(['Shift','Control','Alt','Meta','CapsLock','Dead','Process','Unidentified'].includes(e.key))return;
  // A printable shortcut is identified by its physical key; typed content is never stored.
  const key=e.key.length===1?e.code:e.key;
  recordTeaching('Key '+[e.ctrlKey?'Ctrl':'',e.metaKey?'Meta':'',e.altKey?'Alt':'',e.shiftKey?'Shift':'',key].filter(Boolean).join('+'));
},true);
function teachingSnapshot() {
  const canvas=$('desktop').querySelector('.desktop-canvas canvas');if(!canvas)return '';
  try {const thumb=document.createElement('canvas');thumb.width=480;thumb.height=Math.round(480*canvas.height/canvas.width);thumb.getContext('2d').drawImage(canvas,0,0,thumb.width,thumb.height);return thumb.toDataURL('image/jpeg',.65);}catch{return '';}
}
function addTeachingStep(finishing=false) {
  const t=state.teaching;if(!t)return;
  if(t.steps.length>=40)throw new Error('This lesson has 40 steps. Finish it before starting another.');
  const wasPaused=t.paused;t.paused=true;renderTeaching();
  const d=modal('Describe this step','teach-dialog'),form=node('form');
  const note=field('What did you do, and why?','','textarea',{required:true,rows:4,maxLength:3000,placeholder:'For example: Open Reports and choose the current week. Use the week’s date, not a fixed value.'});
  const snapshot=teachingSnapshot();if(snapshot){const img=node('img','teaching-snapshot');img.src=snapshot;img.alt='Current screen, kept only for this review';form.append(img);}
  const save=node('button','primary','Add step');form.append(note.label,save);d.append(form);
  form.onsubmit=e=>{e.preventDefault();if(state.teaching!==t||!validateTeaching(form,[note.input]))return;t.steps.push({note:note.input.value.trim(),actions:[...t.pending],snapshot});t.pending=[];d.close();if(finishing)reviewTeaching();else{t.paused=wasPaused;renderTeaching();updateDesktopState();}};
  note.input.focus();
}
function reviewTeaching() {
  const t=state.teaching;if(!t)return;t.paused=true;renderTeaching();
  if(t.pending.length||!t.steps.length){addTeachingStep(true);return;}
  const d=modal('Review your lesson','teach-review'),form=node('form');
  const name=field('Skill name',t.name,'input',{required:true,maxLength:100});
  const goal=field('When to use this skill',t.goal,'textarea',{required:true,rows:2,maxLength:2000});
  form.append(name.label,goal.label,node('p','muted small','These are the instructions your bots will reuse, including in future chats. Name the controls, inputs and checks they need; use changing dates or values instead of copying this demonstration’s examples. Screenshots and recorded actions are discarded when saved.'));
  const inputs=[];
  for(const [i,step] of t.steps.entries()) {
    const row=node('section','teaching-step');
    if(step.snapshot){const img=node('img','teaching-snapshot');img.src=step.snapshot;img.alt='Step '+(i+1)+' reference';row.append(img);}
    const instruction=field('Step '+(i+1),step.note,'textarea',{required:true,rows:3,maxLength:3000});inputs.push(instruction.input);instruction.input.oninput=()=>step.note=instruction.input.value;
    row.append(instruction.label);
    if(step.actions.length){const log=node('details');log.append(node('summary','muted small','Recorded actions ('+step.actions.length+')'),node('pre','teaching-log',step.actions.join('\n')));row.append(log);}
    form.append(row);
  }
  const outcome=field('How should the bot verify success?',t.outcome||'','textarea',{required:true,rows:2,maxLength:2000,placeholder:'Describe the result to check.'});
  name.input.oninput=()=>t.name=name.input.value;goal.input.oninput=()=>t.goal=goal.input.value;outcome.input.oninput=()=>t.outcome=outcome.input.value;
  const save=node('button','primary','Save skill & return control');
  form.append(outcome.label,save,button('Keep teaching',async()=>{await resumeTeaching(t);d.close();}),button('Discard lesson',()=>discardTeaching(d),'danger-text'));
  d.append(form);form.onsubmit=e=>{e.preventDefault();if(!validateTeaching(form,[name.input,goal.input,...inputs,outcome.input]))return;perform(async()=>{
    const body='When to use: '+goal.input.value.trim()+'\n\nProcedure:\n'+inputs.map((input,i)=>(i+1)+'. '+input.value.trim()).join('\n\n')+'\n\nVerify success: '+outcome.input.value.trim()+'\n\nUse the current interface and verify each result. Ask the user to sign in when needed. Follow the workspace approval policy for external actions.';
    if(new TextEncoder().encode(body).length>48000)throw new Error('Shorten this lesson to fit the 48 KB skill limit.');
    const existing=await api('/skills');if(existing.some(s=>s.name===name.input.value.trim())&&!confirm('Replace the existing skill with this name?'))return;
    // Description is byte-bounded like the API, including multi-byte names/goals.
    let description='';for(const char of goal.input.value.trim()){if(new TextEncoder().encode(description+char).length>600)break;description+=char;}
    const saved=await api('/skills','POST',{name:name.input.value.trim(),body,description});
    commandsUI?.invalidate();
    state.teaching=null;renderTeaching();renderScreenPicker();d.close();
    try{if(state.status.takeover)await toggleControl();notice('Skill saved as /'+saved.command+'. Ask your bot to use it, or find it in Settings → Skills.');}catch(e){notice('Skill saved as /'+saved.command+'. Return computer control when ready: '+e.message);}
    updateDesktopState();
  },save);};
}
window.addEventListener('beforeunload',e=>{if(state.teaching){e.preventDefault();e.returnValue='';}});

// Close modals without waiting for animation. A compositor animation can leave a
// transparent modal intercepting input when WebKit's animation never finishes.
// Let the dialog's own unsaved-change and in-flight guards handle cancel first.
document.addEventListener('cancel',e=>{if(e.target instanceof HTMLDialogElement){const dialog=e.target;setTimeout(()=>{if(!e.defaultPrevented&&dialog.open)dialog.close();},0);}},true);

function waitForDesktop() {
  if(state.desktopConnected)return Promise.resolve();
  const rfb=state.rfb;if(!rfb)return Promise.reject(new Error('Open the live computer before teaching.'));
  return new Promise((resolve,reject)=>{
    const cleanup=()=>{clearTimeout(timer);rfb.removeEventListener('connect',connected);rfb.removeEventListener('disconnect',disconnected);};
    const connected=()=>{cleanup();resolve();};
    const disconnected=()=>{cleanup();reject(new Error('The computer disconnected. Reconnect before teaching.'));};
    const timer=setTimeout(()=>{cleanup();reject(new Error('The computer is still connecting. Try teaching again once connected.'));},15000);
    rfb.addEventListener('connect',connected);rfb.addEventListener('disconnect',disconnected);
  });
}

function discardTeaching(dialog) {
  if(!confirm('Discard this unsaved lesson?'))return;
  state.teaching=null;dialog?.close();renderTeaching();renderScreenPicker();updateDesktopState();notice('Lesson discarded. You still have computer control.');
}

const avatarQueues=new Map();
function queueAvatarWrite(id,write){const next=(avatarQueues.get(id)||Promise.resolve()).catch(()=>{}).then(write);avatarQueues.set(id,next);return next;}
function saveAvatarChoice(bot,patch){
  const previous=avatarQueues.get(bot.id)||Promise.resolve();
  const next=previous.catch(()=>{}).then(async()=>{const current=state.bots.find(b=>b.id===bot.id)||bot;state.botWriteEpoch=(state.botWriteEpoch||0)+1;const updated=await api('/bots/'+bot.id,'PUT',{...current,preserve_text:true,profile:patch.avatarPatch?selectAppearance(profile(current),patch.avatarPatch):{...profile(current),...patch}});state.botWriteEpoch++;state.bots=state.bots.map(b=>b.id===bot.id?updated:b);if(state.bot?.id===bot.id)state.bot=updated;renderSidebar();renderHeader();state.panelKey='';if(state.view==='details')renderDetails();await renderChat(true,'cached');});
  avatarQueues.set(bot.id,next);return next;
}
document.addEventListener('pointerdown',e=>{if(!e.target.closest('.avatar-menu'))closeAvatarMenus();});
document.addEventListener('keydown',e=>{if(e.key==='Escape'){closeAvatarMenus();$('new-menu').hidden=true;}});
const chatScroll={view:null,follow:true,direction:0,touch:null,gestureUntil:0,anchor:null,top:0,rendering:false,frame:0,layout:null,send:null,disclosure:null,disclosureSummary:null,disclosureFrame:0};
// Width changes can clamp scrollTop and dispatch a scroll event before the
// resize observer runs. Preserve reading intent through the entire pane motion;
// browser layout corrections must never be mistaken for a person's scroll.
// A send and a pane transition can overlap. Each settles independently.
function beginChatLayoutChange(slot='layout'){
  finishComposerReadingMotion();
  if(!chatScroll.follow)captureChatAnchor();
  const layout={view:chatScroll.view};chatScroll[slot]=layout;
  return ()=>{
    if(chatScroll[slot]!==layout)return;
    restoreChatPosition();
    requestAnimationFrame(()=>requestAnimationFrame(()=>{
      if(chatScroll[slot]!==layout)return;
      restoreChatPosition();chatScroll[slot]=null;
    }));
  };
}
function captureChatAnchor(){
  const area=$('content'),top=area.getBoundingClientRect().top;
  const visible=[...area.querySelectorAll(':scope > [data-message]:not([data-task-commentary-block]), :scope > [data-run], :scope > [data-task-commentary-block] > [data-message]')].filter(n=>n.getBoundingClientRect().bottom>top+1).slice(0,3);
  chatScroll.top=area.scrollTop;
  const anchors=visible.map(n=>({key:n.dataset.message,run:n.dataset.run,members:n.dataset.scrollMessages?.split(' '),offset:n.getBoundingClientRect().top-top}));
  chatScroll.anchor=anchors.length?{...anchors[0],backups:anchors.slice(1)}:null;
}
function chatLatestTop(area){
  const motion=composerReadingMotion;
  const spare=motion?motion.reserved-motion.visiblePadding:0;
  return Math.max(0,area.scrollHeight-area.clientHeight-spare);
}
function restoreChatPosition(){
  if(composerReadingMotion&&!chatScroll.follow)return;
  const area=$('content');
  // Let native wheel/touch scrolling finish. Writing scrollTop during WebKit's
  // eased gesture cancels it, even when a resize just wants the old anchor.
  if(!chatScroll.follow&&performance.now()<chatScroll.gestureUntil)return;
  if(chatScroll.follow){
    const summary=chatScroll.disclosureSummary;
    const ceiling=summary?.isConnected?area.scrollTop+summary.getBoundingClientRect().top-area.getBoundingClientRect().top-8:Infinity;
    const top=Math.min(chatLatestTop(area),ceiling);
    const glide=pendingLatestGlide&&performance.now()<pendingLatestGlide.until&&top-area.scrollTop>8?pendingLatestGlide:null;
    if(Math.abs(area.scrollTop-top)>.5)area.scrollTop=top;
    if(glide){pendingLatestGlide=null;glideToLatest(glide.distance);}
  }
  else {
    const a=chatScroll.anchor;
    let target,matched;
    // Page boundaries can split or merge receipt stacks. Their first message is
    // not a stable identity; retain any surviving member, then a nearby row.
    for(const candidate of a?[a,...(a.backups||[])]:[]){
      const members=new Set(candidate.members||[candidate.key]);
      const candidates=[...area.querySelectorAll(':scope > [data-message], :scope > [data-run], :scope > [data-task-commentary-block] > [data-message]')].filter(n=>n.getClientRects().length);
      target=(candidate.key&&candidates.find(n=>n.dataset.message===candidate.key))||candidates.find(n=>candidate.key
        ?members.has(n.dataset.message)||n.dataset.scrollMessages?.split(' ').some(id=>members.has(id))
        :n.dataset.run===candidate.run);
      if(target){matched=candidate;break;}
    }
    const top=target?area.scrollTop+target.getBoundingClientRect().top-area.getBoundingClientRect().top-matched.offset:chatScroll.top;
    if(Math.abs(area.scrollTop-top)>.5)area.scrollTop=top;
  }
  chatScroll.top=area.scrollTop;updateJumpLatest();
}
// Fit on explicit open. Keep the same email visible through draft revisions
// and composer resizes until a reading gesture takes over.
let openChatEmail=null;
function chatEmailTail(){
  // A queued message grows the composer, but doesn't advance the transcript.
  return chatHistory.get(chatScroll.view)?.messages.findLast(m=>!pendingQueueMessage(m))?.seq;
}
function revealChatEmail(card,content,before){
  if(!$('content').contains(card)||chatOpening)return;
  finishComposerReadingMotion();
  openChatEmail={id:card.dataset.connectorArtifact,view:chatScroll.view,before,tail:chatEmailTail()};
  fitChatEmail(card,content);
}
// A refit may resize an observed chat row. Do that outside ResizeObserver's
// delivery phase and let a simultaneous composer animation finish first.
function scheduleChatEmailFit(){
  const email=openChatEmail;
  if(!email||email.frame)return;
  email.frame=requestAnimationFrame(()=>{
    if(openChatEmail!==email)return;
    email.frame=0;
    if(composerReadingMotion)return scheduleChatEmailFit();
    const {id,view,tail}=email;
    // A following chat moves on with new replies, leaving the review open.
    if(view!==chatScroll.view||chatScroll.follow&&tail!==chatEmailTail()){openChatEmail=null;return;}
    const card=$('content').querySelector(':is(.email-review-open,.email-notice.connector-feedback-open)[data-connector-artifact="'+CSS.escape(id)+'"]');
    if(!card||card.classList.contains('connector-editing')||!card.getClientRects().length){openChatEmail=null;return;}
    fitChatEmail(card,card.querySelector('.connector-artifact-content'));
  });
}
function fitChatEmail(card,content){
  const area=$('content'),composer=$('composer-area'),before=openChatEmail.before;
  const bounds=area.getBoundingClientRect(),padding=getComputedStyle(area);
  const top=bounds.top+(parseFloat(padding.scrollPaddingTop)||0);
  const bottom=composer.hidden?bounds.bottom:Math.min(bounds.bottom,composer.getBoundingClientRect().top);
  // Keep the usual bottom margin without moving a summary that already fits.
  const edge=Math.min(bottom-1,Math.max(before.bottom,bounds.bottom-(parseFloat(padding.scrollPaddingBottom)||0)));
  let box=card.getBoundingClientRect();
  const gap=()=>area.scrollHeight-area.clientHeight-area.scrollTop;
  // A following chat keeps the bottom of this row fixed. Reserve room for
  // the controls and scroll only the contents of an oversized email.
  const fixed=chatScroll.follow&&area.scrollTop>0&&before.top>=top;
  const available=(fixed?Math.min(edge,box.bottom-gap()):edge)-top;
  if(!content.hidden&&(box.height>available||content.style.maxHeight)){
    const surrounding=box.height-content.getBoundingClientRect().height;
    const maxHeight=Math.max(80,Math.floor(available-surrounding))+'px';
    if(content.style.maxHeight!==maxHeight){
      content.style.maxHeight=maxHeight;
      box=card.getBoundingClientRect();
    }
  }
  // When a keyboard leaves too little space for the full review, keep
  // the feedback field and its actions reachable above the composer.
  const feedback=card.querySelector('.connector-feedback-form');
  const limit=(feedback||card).getBoundingClientRect().top-top,remaining=gap();
  if(chatScroll.follow&&remaining<=limit+1&&box.bottom-remaining<=edge+1){
    area.scrollTop+=remaining;chatScroll.top=area.scrollTop;
  }else{
    chatScroll.follow=false;chatScroll.disclosure=null;chatScroll.disclosureSummary=null;
    const delta=Math.min(limit,Math.max(0,box.bottom-edge));
    if(Math.abs(delta)>.5)area.scrollTop+=delta;
    // Anchor this draft, even if other expanded emails share the viewport.
    const row=card.closest('[data-message]');
    if(row?.parentElement===area){
      chatScroll.top=area.scrollTop;
      chatScroll.anchor={key:row.dataset.message,offset:row.getBoundingClientRect().top-bounds.top};
    }else captureChatAnchor();
  }
  updateJumpLatest();
}
function settleChatDisclosure(){
  cancelAnimationFrame(chatScroll.disclosureFrame);
  const summary=chatScroll.disclosureSummary,disclosure=chatScroll.disclosure;
  if(!summary)return;
  const step=()=>{
    chatScroll.disclosureFrame=0;
    if(chatScroll.disclosureSummary!==summary)return;
    // Follow only this interaction's finite effects, including rapid reversals.
    // A capped reader must become a normal anchored reader before later polling.
    if(disclosure?.isConnected&&disclosure.getAnimations({subtree:true}).some(a=>a.playState==='running'&&Number.isFinite(a.effect?.getComputedTiming().endTime))){
      chatScroll.disclosureFrame=requestAnimationFrame(step);return;
    }
    restoreChatPosition();
    chatScroll.disclosure=null;chatScroll.disclosureSummary=null;
    const area=$('content');
    if(area.scrollHeight-area.scrollTop-area.clientHeight>1){chatScroll.follow=false;captureChatAnchor();}
  };
  chatScroll.disclosureFrame=requestAnimationFrame(step);
}
function scheduleChatPosition(){
  if(chatScroll.frame)return;
  chatScroll.frame=requestAnimationFrame(()=>{chatScroll.frame=0;restoreChatPosition();chatScroll.rendering=false;});
}
const chatResize=new ResizeObserver(()=>{
  // ResizeObserver runs before paint. Deferring this correction exposes a frame
  // at the wrong position whenever images or message disclosures settle.
  restoreChatPosition();
  scheduleChatEmailFit();
});
function beginChatRender(view){
  const focused=document.activeElement;
  // Retained connector editors keep their own focus; only restore named message actions.
  messageActionFocus=chatScroll.view===view && focused?.dataset.messageFocus && focused.closest('[data-message]') ? {seq:focused.closest('[data-message]').dataset.message,control:focused.dataset.messageFocus}:null;
  questionFocus=focused?.closest('.question-card') && chatScroll.view===view?{id:focused.closest('.question-card').dataset.questionId,target:focused.dataset.questionFocus,start:focused.selectionStart,end:focused.selectionEnd}:null;
  if(chatScroll.view!==view){
    finishComposerReadingMotion(false);
    // An equally tall draft does not trigger either resize observer on a chat
    // switch. Start the next edit with this conversation's composer geometry.
    composerResizeMotion.resetForChat();composerSpace.untrackedGrowth=0;
    const composer=$('composer-area');
    if(composerSpace.height===(composer.hidden?0:composer.getBoundingClientRect().height+24))composerSpace.chat=composerChatId();
    chatScroll.direction=0;chatScroll.touch=null;chatScroll.gestureUntil=0;
    chatScroll.layout=null;chatScroll.send=null;chatScroll.disclosure=null;chatScroll.disclosureSummary=null;
    const saved=chatHistory.get(view)?.scroll;
    chatScroll.view=view;chatScroll.follow=saved?.follow??true;chatScroll.anchor=saved?.anchor??null;chatScroll.top=saved?.top??0;
  }
  else if(!chatScroll.follow&&!chatOpening)captureChatAnchor();
  cancelAnimationFrame(chatScroll.frame);chatScroll.frame=0;
  chatScroll.rendering=true;chatResize.disconnect();
}
function endChatRender(){
  syncQuotedHighlight();
  const id=currentConversationId(),entry=chatHistory.get(id);
  if(state.renderedChatId===id){
    if(entry)entry.ready=true;
    // Reveal the committed rows before positioning them. A background WebView
    // can drop the next animation frame, which is only a layout correction.
    if(chatOpening?.id===id&&!chatOpening.failed)clearConversationOpening();
  }
  const boundary=unreadBoundaries.get(currentConversationId()),divider=$('content').querySelector('.unread-divider');
  // Chats open at the latest message, like other chat apps. The "New" divider
  // stays as a marker for scrolling back; it no longer pulls the view up to it.
  if(boundary&&!boundary.positioned&&divider)boundary.positioned=true;
  scheduleReadReceipt();
  chatResize.observe($('content'));
  for(const child of $('content').children)chatResize.observe(child);
  restoreChatPosition();
  // A refresh must preserve reading intent, even a few pixels from the end.
  // Only an explicit return or a downward scroll can resume following.
  chatScroll.rendering=false;
  scheduleChatPosition();
  requestAnimationFrame(loadVisibleHistoryEdge);
  if(messageActionFocus){const group=$('content').querySelector('[data-message="'+messageActionFocus.seq+'"]');(group?.querySelector('[data-message-focus="'+messageActionFocus.control+'"]')||group)?.focus({preventScroll:true});messageActionFocus=null;}
  positionMessageMenu();
  if(questionFocus){const card=[...$('content').querySelectorAll('.question-card')].find(c=>c.dataset.questionId===questionFocus.id),control=card&&[...card.querySelectorAll('[data-question-focus]')].find(n=>n.dataset.questionFocus===questionFocus.target);(control||card)?.focus({preventScroll:true});if(control?.tagName==='TEXTAREA'&&questionFocus.start!==null)control.setSelectionRange(questionFocus.start,questionFocus.end);questionFocus=null;}
}
function followChatLatest(){
  openChatEmail=null;
  finishComposerReadingMotion();composerSpace.untrackedGrowth=0;
  cancelQuotedNavigation();
  chatScroll.disclosure=null;chatScroll.disclosureSummary=null;
  chatScroll.follow=true;chatScroll.direction=0;chatScroll.gestureUntil=0;chatScroll.anchor=null;
  const entry=chatHistory.get(currentConversationId());if(entry)entry.wantLatest=true;
  scheduleChatPosition();
}
$('content').addEventListener('scroll',()=>{
  if(chatOpening||chatScroll.rendering)return;
  if(performance.now()<chatScroll.gestureUntil)chatScroll.gestureUntil=performance.now()+150;
  if(chatScroll.layout?.view===chatScroll.view){restoreChatPosition();return;}
  const area=$('content');
  // Measuring a collapsed disclosure can temporarily clamp scrollTop before
  // its height animation is attached. That browser adjustment is not a user
  // scroll; keep following the finite animation until a real gesture cancels it.
  if(chatScroll.follow&&chatScroll.disclosure?.getAnimations({subtree:true}).some(a=>a.playState==='running'&&Number.isFinite(a.effect?.getComputedTiming().endTime))){restoreChatPosition();return;}
  if(Math.abs(area.scrollTop-chatScroll.top)<1)return;
  // A queued layout scroll may precede the frame that settles the first reply.
  // Reading gestures already cancelled that frame and released follow.
  if(chatScroll.follow&&(chatScroll.send?.view===chatScroll.view||chatScroll.frame||composerReadingMotion)){restoreChatPosition();return;}
  finishComposerReadingMotion(false);
  cancelAnimationFrame(chatScroll.frame);chatScroll.frame=0;
  const entry=chatHistory.get(currentConversationId());
  // WebKit eases a wheel gesture through small initial steps. An upward step
  // inside the near-bottom threshold must not re-enable following and let a
  // pane resize (or the next refresh) pull the reader back to the end.
  const towardLatest=chatScroll.direction>0 || chatScroll.direction===0&&area.scrollTop>chatScroll.top;
  chatScroll.follow=!entry?.hasAfter && area.scrollHeight-area.scrollTop-area.clientHeight<80 && (chatScroll.follow||towardLatest);
  captureChatAnchor();
  if(entry?.loaded && !entry.error){
    if(area.scrollTop<180 && entry.hasBefore)void perform(()=>loadHistoryPage('older',true));
    else if(area.scrollHeight-area.scrollTop-area.clientHeight<180 && entry.hasAfter)void perform(()=>loadHistoryPage('newer',true));
  }
},{passive:true});
// A tap (including one to dismiss the keyboard) is not a scroll. Nor is
// scrolling within an email or a feedback field a move into chat history.
function scrollsInsideMessage(target,area,direction){
  for(let n=target;n&&n!==area;n=n.parentElement){
    if(!n.clientHeight||n.scrollHeight<=n.clientHeight)continue;
    const style=getComputedStyle(n);
    if(!['auto','scroll'].includes(style.overflowY))continue;
    if(style.overscrollBehaviorY==='contain'||style.overscrollBehaviorY==='none')return true;
    if(direction<0?n.scrollTop>0:n.scrollTop+n.clientHeight<n.scrollHeight)return true;
  }
  return false;
}
function readingGesture(e){
  if(chatOpening||e.defaultPrevented)return;
  const area=e.currentTarget;
  let direction=0;
  if(e.type==='touchstart'){
    chatScroll.touch=e.touches?.length===1?e.touches[0]:null;
    return;
  }
  if(e.type==='touchmove'){
    const last=chatScroll.touch,point=e.touches?.length===1?e.touches[0]:null;
    if(!last||!point||point.identifier!==last.identifier){chatScroll.touch=null;return;}
    const dy=last.clientY-point.clientY;
    if(Math.abs(dy)<4)return;
    chatScroll.touch=point;
    if(Math.abs(dy)<Math.abs(last.clientX-point.clientX))return;
    direction=Math.sign(dy);
  }else if(e.type==='wheel'){
    if(!e.deltaY||e.ctrlKey||e.shiftKey||Math.abs(e.deltaX)>Math.abs(e.deltaY))return;
    direction=Math.sign(e.deltaY);
  }else if(e.type==='keydown'){
    if(!['ArrowUp','ArrowDown','PageUp','PageDown','Home','End',' '].includes(e.key)||e.target.closest('input,textarea,select,[contenteditable=true]'))return;
    if(e.key===' '&&e.target.closest('summary,button'))return;
    direction=['ArrowUp','PageUp','Home'].includes(e.key)||e.key===' '&&e.shiftKey?-1:1;
  }else{
    // Only a scrollbar press is a possible drag of the transcript.
    if(e.pointerType==='touch'||e.target!==area)return;
    const x=e.clientX-area.getBoundingClientRect().left-area.clientLeft;
    if(x>=0&&x<area.clientWidth)return;
  }
  if(direction){
    if(scrollsInsideMessage(e.target,area,direction))return;
    if(chatScroll.follow&&!chatScroll.disclosureSummary&&
      (direction<0?area.scrollTop<=0:chatLatestTop(area)-area.scrollTop<1)){
      requestAnimationFrame(loadVisibleHistoryEdge);
      return;
    }
  }
  if(e.type!=='pointerdown'||!e.target.closest('.email-review-open'))openChatEmail=null;
  finishComposerReadingMotion(false);
  // At a clamped edge a wheel/key gesture may produce no scroll event.
  if(e.type==='wheel'||e.type==='touchmove'||e.type==='keydown')requestAnimationFrame(()=>{
    loadVisibleHistoryEdge();
    const area=$('content');
    if(chatScroll.direction>0&&!chatHistory.get(currentConversationId())?.hasAfter&&area.scrollHeight-area.scrollTop-area.clientHeight<80){
      chatScroll.follow=true;chatScroll.anchor=null;
    }
  });
  // ScrollTop can also increase when a narrowing pane reflows text. Preserve
  // the gesture's direction rather than mistaking that layout shift for a
  // deliberate return to latest. Pointer dragging still uses scroll deltas.
  chatScroll.direction=direction;
  chatScroll.gestureUntil=direction?performance.now()+150:0;
  chatScroll.layout=null;chatScroll.send=null;chatScroll.disclosure=null;chatScroll.disclosureSummary=null;chatScroll.follow=false;chatScroll.rendering=false;captureChatAnchor();
  cancelAnimationFrame(chatScroll.frame);chatScroll.frame=0;
}
for(const name of ['wheel','touchstart','touchmove','pointerdown','keydown'])$('content').addEventListener(name,readingGesture,{passive:true});
for(const name of ['touchend','touchcancel'])$('content').addEventListener(name,()=>{chatScroll.touch=null;},{passive:true});
// Capture the position before a disclosure changes layout. Pointer/keyboard
// focus is a reading gesture above, but expanding at the bottom should keep
// following. ResizeObserver then moves the viewport with each animation frame;
// wheel/touch input can still cancel it immediately.
$('content').addEventListener('click',e=>{
  if(chatOpening||!e.target.closest('summary,button[aria-expanded]'))return;
  if(e.target.closest('.message-expand')){chatScroll.disclosure=null;chatScroll.disclosureSummary=null;chatScroll.follow=false;captureChatAnchor();return;}
  const area=$('content');
  const receipt=e.target.closest('.activity-receipt');
  if(receipt){
    // Opening a carousel page is a reading action. Pin its actual header,
    // rather than pulling it upward to keep the expanded history at bottom.
    chatScroll.follow=false;chatScroll.disclosure=null;chatScroll.disclosureSummary=null;
    chatScroll.anchor={key:receipt.dataset.message,offset:receipt.getBoundingClientRect().top-area.getBoundingClientRect().top};
    chatScroll.top=area.scrollTop;return;
  }
  const continuing=chatScroll.follow&&chatScroll.disclosureSummary===e.target.closest('summary,button[aria-expanded]');
  chatScroll.follow=continuing||!chatHistory.get(currentConversationId())?.hasAfter&&area.scrollHeight-area.scrollTop-area.clientHeight<80;
  chatScroll.disclosure=chatScroll.follow?e.target.closest('[data-message],[data-run]'):null;
  chatScroll.disclosureSummary=chatScroll.follow?e.target.closest('summary,button[aria-expanded]'):null;
  if(chatScroll.follow)chatScroll.anchor=null;else captureChatAnchor();
  settleChatDisclosure();
},true);

const jumpLatest=iconButton('arrow-down','Latest messages',async()=>{const area=$('content');pendingLatestGlide={distance:area.scrollHeight-area.clientHeight-area.scrollTop,until:performance.now()+1500};followChatLatest();await renderChat(true);if(!window.__KINDRED_MOBILE)$('prompt').focus({preventScroll:true});});
// The jump itself stays exact and instant. Rows that land in view settle in
// from a dim state in the same frame as the jump (restoreChatPosition), so
// the move reads as a transition rather than a cut. Opacity alone: a moving
// transform would extend the scroll container's overflow, so the follow
// position and the jump control would both read the page as not at bottom.
var pendingLatestGlide=null;
function glideToLatest(distance){
  const area=$('content');
  if(chatMotionReduced()||!(distance>8)||!area)return;
  const view=area.getBoundingClientRect();
  const groups=[...area.children].filter(group=>{const r=group.getBoundingClientRect();return r.height&&r.bottom>view.top&&r.top<view.bottom;});
  const motions=groups.map(group=>trackMotion(group.animate([{opacity:.3},{opacity:1}],{duration:220,easing:'cubic-bezier(.2,.8,.2,1)'}),220));
  const stop=()=>{for(const motion of motions)motion.finish();};
  for(const type of ['wheel','touchstart','pointerdown','keydown'])area.addEventListener(type,stop,{once:true,passive:true});
}
jumpLatest.className='jump-latest';jumpLatest.hidden=true;
// Keep the current editor/keyboard geometry through the press. Blurring the
// composer here can move the button between pointerdown and click on WebKit.
jumpLatest.addEventListener('pointerdown',event=>{if(event.button===0)event.preventDefault();});
const jumpLatestCount=node('span','jump-latest-count');jumpLatestCount.hidden=true;jumpLatestCount.setAttribute('aria-hidden','true');jumpLatest.append(jumpLatestCount);$('composer-area').append(jumpLatest);
function updateJumpLatest(){
  const area=$('content'),entry=chatHistory.get(currentConversationId()),gap=chatLatestTop(area)-area.scrollTop;
  if(!entry?.hasAfter&&gap<6&&!chatOpening&&!document.hidden)entry?.latestUnread?.clear();
  const count=entry?.latestUnread?.size||0,label=count?`${count} new ${count===1?'message':'messages'}. Go to latest messages`:'Latest messages';
  const hidden=!entry?.hasAfter&&gap<40&&!count;
  if(jumpLatest.hidden!==hidden)jumpLatest.hidden=hidden;
  // Avoid repeated attribute mutations on every scroll (also observed by UIKit).
  if(jumpLatest.getAttribute('aria-label')!==label){jumpLatest.setAttribute('aria-label',label);jumpLatest.title=label;}
  const text=count>99?'99+':count?String(count):'';
  if(jumpLatestCount.textContent!==text)jumpLatestCount.textContent=text;
  if(jumpLatestCount.hidden!==!count)jumpLatestCount.hidden=!count;
}
$('content').addEventListener('scroll',updateJumpLatest,{passive:true});new MutationObserver(updateJumpLatest).observe($('content'),{childList:true,subtree:true});

const pendingFiles=new Map(),pendingPreviewUrls=new WeakMap(),pendingFileSources=new WeakMap(),pendingFileRows=new WeakMap(),uploadPreviewCache=new Map();
let pendingFilesToken=state.token;
function pendingAttachmentsReady(){return !(pendingFiles.get(composerChatId())||[]).some(file=>file.loading||file.error||!file.id);}
function releasePendingPreview(file){const url=pendingPreviewUrls.get(file);if(url){URL.revokeObjectURL(url);pendingPreviewUrls.delete(file);}}
function uploadPreview(file){
  const key=state.token+'|'+(file.shared?'shared':'private')+'|'+file.id;
  if(!uploadPreviewCache.has(key)){
    const token=state.token,promise=fetch('/api/'+(file.shared?'server-uploads/':'uploads/')+encodeURIComponent(file.id),{headers:{Authorization:'Bearer '+token},cache:'no-store'}).then(async response=>{if(!response.ok)throw new Error('Image unavailable');const blob=await response.blob();if(blob.size>8*1024*1024)throw new Error('Image too large');if(state.token!==token)throw new Error('Connection changed');return new Blob([blob],{type:file.mime||'application/octet-stream'});});
    uploadPreviewCache.set(key,promise);promise.catch(()=>uploadPreviewCache.delete(key));if(uploadPreviewCache.size>16)uploadPreviewCache.delete(uploadPreviewCache.keys().next().value);
  }
  return uploadPreviewCache.get(key);
}
function imageUpload(file){return /^image\/(png|jpeg|gif|webp)$/.test(file.mime||'');}
function fillUploadImage(image,file){void uploadPreview(file).then(blob=>{if(!image.isConnected)return;const url=URL.createObjectURL(blob);screenshotUrls.add(url);image.src=url;image.onerror=()=>{URL.revokeObjectURL(url);screenshotUrls.delete(url);image.remove();};}).catch(()=>image.remove());}

const filePicker=node('input');filePicker.type='file';filePicker.multiple=true;filePicker.hidden=true;document.body.append(filePicker);
const fileChips=node('div','composer-files');fileChips.hidden=true;$('composer').prepend(fileChips);
const composerMenu=node('div','composer-menu');composerMenu.hidden=true;composerMenu.id='composer-menu';composerMenu.setAttribute('role','menu');$('composer-area').append(composerMenu);
const attachAction=button('Attach files',()=>{closeComposerMenu();filePicker.click();},'composer-menu-item','paperclip');
const teachAction=button('Teach a task',async()=>{closeComposerMenu();await openComputer();if(state.teaching)await reviewTeaching();else await startTeaching();},'composer-menu-item','record');
for(const item of [attachAction,teachAction])item.setAttribute('role','menuitem');
composerMenu.append(attachAction,teachAction);
$('composer-actions').setAttribute('aria-haspopup','menu');$('composer-actions').setAttribute('aria-controls',composerMenu.id);
function composerChatId(){return state.chat?.id || (state.bot?`dm-${state.bot.id}`:'');}
function closeComposerMenu(){composerMenu.hidden=true;$('composer-actions').setAttribute('aria-expanded','false');}
function positionComposerMenu(){
  if(composerMenu.hidden)return;
  const area=$('composer-area').getBoundingClientRect(),trigger=$('composer-actions').getBoundingClientRect();
  const left=Math.max(8,Math.min(trigger.left,window.innerWidth-composerMenu.offsetWidth-8));
  composerMenu.style.left=(left-area.left)+'px';
  composerMenu.style.bottom=(area.bottom-trigger.top+6)+'px';
}
new ResizeObserver(positionComposerMenu).observe($('composer-area'));
window.addEventListener('resize',positionComposerMenu);
function toggleComposerMenu(){
  if(!composerMenu.hidden){closeComposerMenu();return;}
  teachAction.hidden=!!state.chat?.shared;composerMenu.hidden=false;positionComposerMenu();$('composer-actions').setAttribute('aria-expanded','true');attachAction.focus({preventScroll:true});
}
document.addEventListener('pointerdown',e=>{if(!e.target.closest('#composer-menu,#composer-actions'))closeComposerMenu();});
composerMenu.addEventListener('keydown',e=>{
  if(e.key==='Escape'){closeComposerMenu();$('composer-actions').focus({preventScroll:true});}
  if(['ArrowDown','ArrowUp'].includes(e.key)){e.preventDefault();const items=[attachAction,teachAction],index=items.indexOf(document.activeElement);items[(index+(e.key==='ArrowDown'?1:-1)+items.length)%items.length].focus({preventScroll:true});}
});
function resetPendingFilesAccount(){
  if(pendingFilesToken!==state.token){
    for(const files of pendingFiles.values())for(const file of files){releasePendingPreview(file);pendingFileSources.delete(file);}
    pendingFiles.clear();pendingFilesToken=state.token;
  }
}
function renderPendingFiles(){
  resetPendingFilesAccount();
  if(questionComposerMode()){fileChips.hidden=true;$('composer').classList.remove('has-files');syncQuestionComposer();return;}
  const files=pendingFiles.get(composerChatId())||[],key=JSON.stringify(files);
  $('composer').dataset.attachmentsBlocked=String(!pendingAttachmentsReady());
  const focused=fileChips.contains(document.activeElement)?document.activeElement.dataset.attachmentFocus:null;
  if(fileChips.dataset.key!==key){stopComposerMotion();fileChips.dataset.key=key;}
  fileChips.hidden=!files.length;
  $('composer').classList.toggle('has-files',files.length>0);resizeComposer();
  const rows=[];
  for(const [index,file] of files.entries()){
    let row=pendingFileRows.get(file);
    if(!row||row.token!==state.token||row.chatId!==composerChatId()){
      const token=state.token,chatId=composerChatId(),current=()=>state.token===token&&composerChatId()===chatId&&pendingFiles.get(chatId)?.includes(file);
      const preview=pendingPreviewUrls.get(file),isImage=!!preview||imageUpload(file),chip=node('div','composer-file composer-file-row'+(isImage?' composer-file-image':'')),visual=node('span','composer-file-visual');chip.title=file.name;
      if(preview||imageUpload(file)){
        const image=node('img','composer-file-preview');image.alt='';
        if(preview)image.src=preview;else fillUploadImage(image,file);visual.append(image);
      }else visual.append(icon('paperclip',18));
      const copy=node('span','composer-file-copy'),name=node('span','composer-file-name',file.name),status=node('span','composer-file-status');
      name.title=file.name;status.setAttribute('role','status');copy.append(name,status);
      const retry=button('Retry',()=>{if(current())return uploadPendingFile(file);},'composer-file-retry');
      const open=iconButton('search','Preview '+file.name,()=>{if(current())return previewPendingFile(file,open);});open.classList.add('composer-file-open');open.replaceChildren();
      const remove=iconButton('close','Remove '+file.name,async()=>{
        if(!current())return;
        const currentFiles=pendingFiles.get(chatId),position=currentFiles.indexOf(file);if(position<0)return;
        // Remove locally first. A late upload can finish, but can never reattach itself.
        currentFiles.splice(position,1);releasePendingPreview(file);pendingFileSources.delete(file);renderPendingFiles();persistConversation();
        if(composerChatId()===chatId)(fileChips.querySelectorAll('.composer-file-remove')[Math.min(position,currentFiles.length-1)]||$('prompt')).focus({preventScroll:true});
        if(file.id&&state.token===token)await api((file.shared?'/server-uploads/':'/uploads/')+encodeURIComponent(file.id),'DELETE');
      });remove.classList.add('composer-file-remove');chip.append(visual,copy,retry,open,remove);
      row={chip,status,retry,open,remove,token,chatId};pendingFileRows.set(file,row);
    }
    const {chip,status,retry,open,remove}=row;chip.dataset.attachmentState=file.loading?'uploading':file.error?'failed':'ready';
    status.textContent=file.loading?'Uploading…':file.error?'Upload interrupted':'';status.hidden=!file.loading&&!file.error;
    status.title=file.error||'';retry.hidden=!file.error;retry.disabled=!pendingFileSources.has(file);retry.dataset.attachmentFocus=index+':retry';
    open.hidden=!!file.loading||!!file.error||!(/\.(docx|xlsx|pdf|html?|jsx|md|txt|csv|json)$/i.test(file.name)||pendingPreviewUrls.has(file)||imageUpload(file));open.dataset.attachmentFocus=index+':preview';remove.dataset.attachmentFocus=index+':remove';rows.push(chip);
  }
  // Preserve controls across upload completion, including pointer-down/up in WebKit.
  for(const child of [...fileChips.children])if(!rows.includes(child))child.remove();
  for(const [index,row] of rows.entries())if(fileChips.children[index]!==row)fileChips.insertBefore(row,fileChips.children[index]||null);
  if(focused&&!fileChips.contains(document.activeElement)){const target=[...fileChips.querySelectorAll('[data-attachment-focus]')].find(n=>n.dataset.attachmentFocus===focused&&!n.hidden)||fileChips.querySelector('.composer-file-remove');target?.focus({preventScroll:true});}
  dictationUI?.render();
}
async function previewPendingFile(file,origin){
  const token=state.token,source=pendingFileSources.get(file),getBlob=async()=>{
    if(state.token!==token)throw new Error('Connection changed');
    return source?.file||uploadPreview(file);
  };
  if(imageUpload(file)||pendingPreviewUrls.has(file)){
    const blob=await getBlob();if(state.token!==token)return;
    const url=URL.createObjectURL(blob),dialog=modal(file.name,'screenshot-dialog'),full=node('img');full.src=url;full.alt=file.name;dialog.append(full);dialog.addEventListener('close',()=>URL.revokeObjectURL(url),{once:true});return;
  }
  const {openDocumentPreview}=await import('./document-preview.js');
  if(state.token!==token)return;
  await openDocumentPreview({card:origin,name:file.name,extension:file.name.split('.').pop().toLowerCase(),getBlob,download:async()=>{const blob=await getBlob();if(state.token!==token)return;const url=URL.createObjectURL(blob),link=node('a');link.href=url;link.download=file.name;link.click();setTimeout(()=>URL.revokeObjectURL(url),10000);},renderMarkdown:markdown,artifactPreview});
}
async function uploadPendingFile(file){
  const source=pendingFileSources.get(file);if(!source||source.inflight)return;
  const {chatId,token,shared}=source;
  const valid=()=>state.token===token&&pendingFiles.get(chatId)?.includes(file)&&pendingFileSources.get(file)===source;
  if(!valid())return;
  source.inflight=true;file.loading=true;delete file.error;renderPendingFiles();
  try{
    const bytes=new Uint8Array(await source.file.arrayBuffer());let binary='';
    for(let offset=0;offset<bytes.length;offset+=32768)binary+=String.fromCharCode(...bytes.subarray(offset,offset+32768));
    if(!valid())return;
    const uploaded=await api(shared?'/server-uploads':'/uploads','POST',{chat_id:chatId,name:source.file.name,data:btoa(binary)});
    if(!valid()){
      if(state.token===token&&uploaded.id)void api((shared?'/server-uploads/':'/uploads/')+encodeURIComponent(uploaded.id),'DELETE').catch(()=>{});
      return;
    }
    Object.assign(file,uploaded,{loading:false,shared});pendingFileSources.delete(file);persistConversation();
  }catch(error){if(valid()){file.loading=false;file.error=String(error?.message||'Upload interrupted');}}
  finally{source.inflight=false;if(state.token===token)renderPendingFiles();}
}
function attachmentDestination(){return {answer:!!questionComposerMode(),chatId:composerChatId(),token:state.token,shared:!!state.chat?.shared};}
function transferFiles(data){const files=[...(data?.files||[])];return files.length?files:[...(data?.items||[])].filter(i=>i.kind==='file').map(i=>i.getAsFile()).filter(Boolean);}
function nativeAttachment(value){const bytes=Uint8Array.from(atob(value.data),c=>c.charCodeAt(0)),extension=value.name?.split('.').pop().toLowerCase(),type=value.mime||({png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',gif:'image/gif',webp:'image/webp'})[extension]||'';return new File([bytes],value.name||'Screenshot.png',{type});}
async function clipboardImages(){
  // Some webviews expose an image only through the OS clipboard, not ClipboardEvent.files.
  if(window.__KINDRED_NATIVE_ATTACHMENTS){const value=await window.__TAURI__.core.invoke('read_clipboard_image');if(value)return [nativeAttachment(value)];}
  if(navigator.clipboard?.read){const items=await navigator.clipboard.read(),files=[];for(const item of items){const type=item.types.find(t=>/^image\/(png|jpeg|webp|gif)$/.test(t));if(type)files.push(new File([await item.getType(type)],'Screenshot.'+({['image/jpeg']:'jpg'}[type]||type.split('/')[1]),{type}));}if(files.length)return files;}
  return [];
}
let fileDragDepth=0,nativeFileDrag=false,nativeDropFinished=0;
const isFileDrag=e=>[...(e.dataTransfer?.types||[])].some(t=>t.toLowerCase()==='files')||[...(e.dataTransfer?.items||[])].some(i=>i.kind==='file')||!!e.dataTransfer?.files?.length;
const clearFileDrag=()=>{fileDragDepth=0;$('composer').classList.remove('file-drag-over');};
document.addEventListener('dragover',e=>{if(isFileDrag(e))e.preventDefault();});
document.addEventListener('drop',e=>{if(isFileDrag(e))e.preventDefault();clearFileDrag();});
const chatDrop=$('content').closest('.conversation');
chatDrop.addEventListener('dragenter',e=>{if(window.__KINDRED_NATIVE_ATTACHMENTS||!isFileDrag(e)||document.querySelector('dialog[open]')||!composerChatId())return;e.preventDefault();fileDragDepth++;$('composer').classList.add('file-drag-over');});
chatDrop.addEventListener('dragover',e=>{if(isFileDrag(e)){e.preventDefault();e.dataTransfer.dropEffect='copy';}});
chatDrop.addEventListener('dragleave',e=>{if(!window.__KINDRED_NATIVE_ATTACHMENTS&&isFileDrag(e)&&--fileDragDepth<=0)clearFileDrag();});
chatDrop.addEventListener('drop',e=>{if(!isFileDrag(e))return;e.preventDefault();clearFileDrag();if(document.querySelector('dialog[open]')||nativeFileDrag||performance.now()<nativeDropFinished)return;const files=transferFiles(e.dataTransfer);void perform(()=>queueFiles(files));});
window.addEventListener('kindred-native-file-drop',e=>{
 if(!window.__KINDRED_NATIVE_ATTACHMENTS)return;
 const d=e.detail||{},hit=Number.isFinite(d.x)&&Number.isFinite(d.y)?document.elementFromPoint(d.x,d.y):null,accepted=hit?.closest('.conversation')&&!$('composer-area').hidden&&!document.querySelector('dialog[open]')&&composerChatId();
 if(d.kind==='leave'||!accepted){nativeFileDrag=false;clearFileDrag();return;}
 if(d.kind==='over'){nativeFileDrag=true;$('composer').classList.add('file-drag-over');return;}
 if(d.kind==='drop'&&questionComposerMode()){nativeFileDrag=false;clearFileDrag();notice("Attachments can't be added to a question response.",true);return;}
 if(d.kind==='drop'){nativeFileDrag=false;nativeDropFinished=performance.now()+250;clearFileDrag();const destination=attachmentDestination();void perform(async()=>{const files=await window.__TAURI__.core.invoke('read_dropped_files',{ticket:d.ticket});await queueFiles(files.map(nativeAttachment),destination);});}
});
window.addEventListener('blur',clearFileDrag);
document.addEventListener('keydown',e=>{if(e.key==='Escape')clearFileDrag();});
filePicker.addEventListener('change',()=>{const chosen=[...filePicker.files];filePicker.value='';void perform(()=>queueFiles(chosen));});
async function queueFiles(chosen,destination=attachmentDestination()){

  if(!chosen.length)return;
  if(destination.answer||(destination.chatId===composerChatId()&&questionComposerMode()))throw new Error("Attachments can't be added to a question response.");
  const {chatId,token,shared}=destination;
  if(token!==state.token)throw new Error('The account changed before the attachment was ready.');
  if(!chatId)throw new Error('Choose a conversation first.');
  if(pendingFilesToken!==token)renderPendingFiles();
  const files=pendingFiles.get(chatId)||[];
  if(files.length+chosen.length>5)throw new Error('Attach up to five files per message.');
  if(chosen.some(f=>f.size>8*1024*1024))throw new Error('Files are limited to 8 MB each.');
  const retainedBytes=[...pendingFiles.values()].flat().reduce((sum,file)=>sum+(pendingFileSources.get(file)?.file.size||0),0);
  if(retainedBytes+chosen.reduce((sum,file)=>sum+file.size,0)>64*1024*1024)throw new Error('Finish or remove interrupted attachments in your other conversations before adding more.');
  const placeholders=chosen.map(file=>({name:file.name,size:file.size,mime:file.type,loading:true}));files.push(...placeholders);pendingFiles.set(chatId,files);
  for(let i=0;i<chosen.length;i++){
    pendingFileSources.set(placeholders[i],{file:chosen[i],chatId,token,shared,inflight:false});
    if(/^image\/(png|jpeg|gif|webp)$/.test(chosen[i].type))pendingPreviewUrls.set(placeholders[i],URL.createObjectURL(chosen[i]));
  }
  renderPendingFiles();
  for(const placeholder of placeholders)await uploadPendingFile(placeholder);
}
function fileLinks(files, expanded=false){
  const row=node('div','message-files'),media=files.filter(chatMediaType),token=state.token;
  if(!expanded&&media.length===files.length)row.classList.add('message-images');
  let shown=0;
  for(const file of files){
    if(chatMediaType(file)){
      if(!expanded&&++shown>3){
        if(shown===4){const more=button('+'+(media.length-3),()=>{const dialog=modal('Attached media','attachment-gallery');dialog.append(fileLinks(media,true));},'uploaded-image-open message-images-more');more.setAttribute('aria-label','View all '+media.length+' attached media');row.append(more);}
        continue;
      }
      const tile=chatMedia(file,{scope:file.shared?'server-upload':'upload',getBlob:async()=>{if(state.token!==token)throw new Error('Connection changed');return uploadPreview(file);},notice,icon});tile.classList.add('message-file-image');tile.querySelector('.chat-media-open').classList.add('uploaded-image-open');tile.querySelector('figcaption').hidden=true;row.append(tile);continue;
    }
    row.append(button(file.name,async()=>{
      if(state.token!==token)throw new Error('Connection changed');
      const response=await fetch('/api/'+(file.shared?'server-uploads/':'uploads/')+encodeURIComponent(file.id),{headers:{Authorization:'Bearer '+token},cache:'no-store'});
      if(!response.ok)throw new Error('This file could not be downloaded.');
      const blob=await response.blob();if(state.token!==token)throw new Error('Connection changed');
      const url=URL.createObjectURL(blob),a=node('a');a.href=url;a.download=file.name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),10000);
    },'message-file','paperclip'));
  }
  return row;
}

// Call-owned work stays out of the task list; its reviews still carry the
// minimal run identity needed by the same approval and takeover controls.
function requestRun(request) {
  return state.allRuns.find(r=>r.id===request.run_id)||request.voice_run||null;
}
function pendingHumanTask(botId=screenBotId()) {
  return state.userTasks.find(t=>t.bot_id===botId && t.status==='pending' && requestRun(t)?.status==='awaiting_user');
}
function humanRequestChat(task) {
  const run=requestRun(task),chat=state.chats.find(c=>c.id===run?.chat_id);
  return chat&&!chat.bot_only&&!chat.archived?chat.id:'dm-'+task.bot_id;
}
function pendingHumanRequests() {
  return state.userTasks.filter(t=>t.status==='pending'&&requestRun(t)?.status==='awaiting_user');
}
async function openHumanRequest(task) {
  const id=humanRequestChat(task),chat=state.chats.find(c=>c.id===id),bot=state.bots.find(b=>b.id===task.bot_id);
  if(id.startsWith('dm-')&&bot)await chooseBot(bot);else if(chat)await chooseChat(chat);else throw new Error('This request is no longer available in this profile.');
  followChatLatest();await renderChat(true);focusRequest('user_action',task.id);
}
function focusRequest(kind,id) {
  const attribute={user_action:'data-user-task',approval:'data-approval',question:'data-question-id',secret_request:'data-secret-request'}[kind];
  if(typeof attribute!=='string')return false;
  const card=[...document.querySelectorAll('['+attribute+']')].find(n=>n.getAttribute(attribute)===id);
  if(!card)return false;
  card.classList.add('notification-target');card.tabIndex=-1;
  card.scrollIntoView({block:'center',behavior:'auto'});
  // During a sign-in check, Enter must not start a manual takeover.
  if(kind==='user_action'&&card.dataset.control==='checking'){card.focus({preventScroll:true});return true;}
  const field=kind==='secret_request'&&card.querySelector('input:not(:disabled):not([type="hidden"])');
  const retry=kind==='user_action'&&websiteLogins.retryable(card.dataset.control)&&card.querySelector('.task-card-actions .notice-primary:not(:disabled)');
  (field||retry||card.querySelector('input:not(:disabled),button:not(:disabled),a[href]')||card).focus({preventScroll:true});
  return true;
}
async function finishHumanTask(task, outcome='done') {
  if(state.teaching)throw new Error('Finish or discard the lesson before returning control.');
  const skipping=outcome==='skipped';
  if(!skipping&&task.bot_id!==screenBotId())throw new Error('Open this bot’s computer before returning its subtask.');
  state.statusEpoch=(state.statusEpoch||0)+1;
  const result=await api('/user-tasks/'+encodeURIComponent(task.id)+'/complete','POST',{bot_id:task.bot_id,run_id:task.run_id,outcome});
  // A skip belongs to the request, even when another bot's screen is selected.
  // Only release a local control session for the bot whose step just ended.
  const releaseControl=task.bot_id===screenBotId()&&(!skipping||state.desktopControlRequested);
  if(releaseControl){
    setComputerExpanded(false);
    state.desktopControlRequested=false;
    disconnectDesktop();
  }
  await refresh(true);
  if(releaseControl&&task.bot_id===screenBotId()&&!$('computer-panel').hidden&&!$('computer-panel').inert&&!state.desktopControlRequested)
    await connectDesktop({wake:!skipping});
  return result;
}
function humanControl(task) {
  const selected=screenBotId()===task.bot_id&&(!state.status.screen_bot_id||state.status.screen_bot_id===task.bot_id);
  if(selected&&state.status.takeover&&state.desktopControlRequested&&pendingHumanTask(task.bot_id)?.id===task.id)return 'local';
  return (selected&&state.status.takeover)||state.status.control_pauses?.some(p=>p.bot_id===task.bot_id)?'paused':'idle';
}
async function openHumanComputer(task, takeOver=false) {
  if(state.teaching)throw new Error('Finish or discard the lesson before opening another subtask.');
  const bot=state.bots.find(b=>b.id===task.bot_id);
  if(!bot)throw new Error('This bot is no longer available.');
  if(takeOver&&task.authentication?.method==='signin'){
    // The read-only check briefly holds the screen lease. A click during
    // that check should wait for it instead of racing /takeover.
    const pending=websiteLogins.checking(task);
    if(pending){
      const token=state.token,chat=currentConversationId();
      await pending;
      if(token!==state.token||chat!==currentConversationId()||document.hidden||
          pendingHumanTask(task.bot_id)?.id!==task.id||humanControl(task)!=='idle')return;
    }
  }
  const controlling=takeOver&&humanControl(task)==='local';
  if(controlling&&state.desktopConnected&&!$('computer-panel').hidden){setComputerExpanded(true);return;}
  state.screenBotId=task.bot_id;
  await openComputer(controlling,true);
  if(takeOver&&screenBotId()===task.bot_id&&!(state.status.takeover&&state.desktopControlRequested))await toggleControl();
}
const humanInstructionsOpen=new Set();
function taskCards(run) {
  const block=node('div','task-cards');
  const receipts=state.details.get(run.id)?.approvals;
  const approvals=receipts || state.approvals.filter(a=>a.run_id===run.id);
  for(const a of approvals)if(!a.args?.artifact_id&&!a.message_seq&&!((a.status||'pending')==='pending'&&simpleApproval(a))){const card=approvalCard(a,run);card.dataset.approval=a.id;card.dataset.taskReviewRun=run.id;card.dataset.taskReviewPending=String((a.status||'pending')==='pending');block.append(card);}
  for(const t of state.userTasks.filter(t=>t.run_id===run.id).reverse()) {
    const box=node('section','task-card human-task');box.dataset.userTask=t.id;
    const pending=t.status==='pending'&&run.status==='awaiting_user';
    const done=t.status==='resumed';box.dataset.status=pending?'pending':t.status;box.dataset.taskReviewPending=String(pending);
    const bot=state.bots.find(b=>b.id===t.bot_id)?.name||'Your bot';
    const auth=t.authentication,codeMethod=['sms','email','authenticator'].includes(auth?.method);
    const label=auth?(codeMethod?'Verification code for ':auth.method==='signin'?'Sign in to ':'Verify sign-in to ')+auth.service:t.title||'Help with this step';
    box.setAttribute('aria-label',bot+' · Computer · '+label);
    const header=node('div','human-task-head'),tile=node('span','human-task-icon'),copy=node('div','human-task-copy');
    tile.classList.add('request-symbol');tile.append(icon(auth?'lock':'computer',20));
    const meta=node('div','human-task-meta'),status=node('span','task-badge',done?(t.outcome==='skipped'?'Skipped':'Done'):t.status==='ready'?'Resuming':'Expired');
    meta.append(node('span','human-task-bot',bot),node('span','','Computer'),status);
    const title=node('div','task-card-title');title.append(node('strong','',label));
    copy.append(meta,title);header.append(tile,copy);
    const instructions=node('p','task-instructions',t.instructions);box.append(header,instructions);
    if((t.instructions||'').length>200||(t.instructions||'').split('\n').length>3){
      const more=node('details','human-task-details'),summary=node('summary','');more.append(summary);box.append(more);
      const paint=open=>{more.open=open;instructions.classList.toggle('is-clamped',!open);summary.textContent=open?'Show less':'Show full instructions';summary.setAttribute('aria-expanded',String(open));};
      paint(humanInstructionsOpen.has(t.id));let motion=null;
      // Unfold from the clamped excerpt to the full text, so the following
      // chat moves smoothly; the choice survives refreshes of the card.
      summary.onclick=e=>{
        e.preventDefault();const open=!more.open,from=instructions.getBoundingClientRect().height;
        motion?.cancel();motion=null;
        open?humanInstructionsOpen.add(t.id):humanInstructionsOpen.delete(t.id);
        instructions.classList.remove('is-clamped');const full=instructions.getBoundingClientRect().height;paint(open);const to=instructions.getBoundingClientRect().height;
        if(chatMotionReduced()||!instructions.isConnected)return;
        instructions.classList.remove('is-clamped');instructions.style.overflow='hidden';
        motion=instructions.animate([{height:from+'px'},{height:(open?full:to)+'px'}],{duration:240,easing:'cubic-bezier(.2,.8,.2,1)'});
        motion.onfinish=motion.oncancel=()=>{instructions.style.overflow='';instructions.classList.toggle('is-clamped',!more.open);motion=null;};
      };
    }
    const codeKey='verification:'+t.id;
    if(!pending)privateDrafts.delete(codeKey);
    let codeEntry=null;
    if(auth?.destination)box.append(node('p','human-task-destination',auth.destination));
    if(pending&&codeMethod){
      const form=node('form','verification-code-form'),input=document.createElement('input');
      const expected=Number.isInteger(auth.code_length)&&auth.code_length>=4&&auth.code_length<=16?auth.code_length:null;
      input.inputMode=auth.method==='authenticator'?'numeric':'text';
      input.pattern=expected?`[A-Za-z0-9]{${expected}}`:'[A-Za-z0-9]{4,16}';
      input.setAttribute('aria-label',`${expected?expected+'-character ':''}Verification code for ${auth.service}`);
      rememberPrivateField(codeKey,input,'code');
      const entry=codeSlotEntry(input,expected,true,expected===6);
      const submit=document.createElement('button');submit.type='submit';submit.className='notice-primary';submit.textContent='Submit code';
      const feedback=node('p','human-task-feedback');feedback.setAttribute('role','status');
      form.append(entry,node('p','human-task-note',(expected===6?'Six digits send automatically to the computer. ':'The code goes directly to the computer. ')+bot+' will check the sign-in.'),feedback);
      codeEntry={form,submit};
      form.onsubmit=e=>{e.preventDefault();if(humanControl(t)!=='idle'||submit.disabled||!form.reportValidity())return;
        void perform(()=>privateAction(codeKey,async()=>{
          const token=state.token,body={bot_id:t.bot_id,run_id:t.run_id,code:input.value};
          clearPrivateEntry(codeKey);
          try{await api('/user-tasks/'+encodeURIComponent(t.id)+'/code','POST',body);}
          finally{delete body.code;}
          if(token!==state.token)return;
          feedback.textContent='Code submitted. Verifying sign-in…';
          await refresh(true);
        }),submit);
      };
    }

    const actions=node('div','task-card-actions');
    if(!pending){
      actions.append(button('Open computer',()=>openHumanComputer(t),'outline-button','computer'));
      box.append(actions);
    }else{
      const handoff=action=>privateAction(codeKey,()=>{if(codeEntry)clearPrivateEntry(codeKey);return action();});
      // Keep the input and its selection in place across ordinary status polls.
      // Manual control disables automated entry, even from another device.
      box.syncHumanControl=()=>{
        const control=humanControl(t),local=control==='local';
        const canSave=auth?.method==='signin'&&typeof websiteLoginAvailable==='function'&&websiteLoginAvailable();
        const login=control==='idle'&&canSave&&typeof openWebsiteLogin==='function';
        if(!login&&auth?.method==='signin'&&typeof websiteLogins!=='undefined')websiteLogins.clearHint(t,box);
        const hint=login&&websiteLogins.cardHint(t,box);
        const mode=login?(hint||'signin'):control;
        if(box.dataset.control===mode)return;
        box.dataset.control=mode;
        status.textContent=local?'You’re in control':control==='paused'?'Manual control':'Waiting for you';
        actions.replaceChildren();
        box.querySelectorAll('.login-hint').forEach(note=>note.remove());
        if(hint&&hint!=='checking'){
          const note=node('p','human-task-note login-hint',websiteLogins.hintText(hint));
          note.setAttribute('role','status');box.append(note);
        }
        if(canSave&&(local||(hint&&!['checking','verification','new_password','attempted'].includes(hint)))){
          const save=node('div','human-task-note login-hint login-save');
          save.append(node('span','','Take over doesn’t save logins.'),
            button('Save login',()=>websiteLogins.saveFor(t),'subtle-button','key'));
          box.append(save);
        }else if(auth?.method==='signin'&&!canSave&&state.status?.login_vault){
          box.append(node('p','human-task-note login-hint','Open Kindred in the desktop app or over HTTPS to use saved logins.'));
        }
        if(codeEntry&&control==='idle'){
          box.append(codeEntry.form);codeEntry.form.append(actions);actions.append(codeEntry.submit);
        }else{
          if(codeEntry){codeEntry.form.remove();resetPrivateCard(codeEntry.form);privateDrafts.delete(codeKey);}
          box.append(actions);
        }
        if(hint==='checking')status.textContent='Checking sign-in…';
        const retryFirst=hint&&websiteLogins.retryable(hint);
        if(login&&(!hint||retryFirst))actions.append(button(retryFirst?'Check again':'Sign in',()=>handoff(()=>openWebsiteLogin(t)),'notice-primary',retryFirst?'refresh':'lock'));
        if(local)actions.append(button('Done & resume',()=>handoff(()=>{
          if(humanControl(t)!=='local')throw new Error('You no longer control this computer.');
          return finishHumanTask(t);
        }),'notice-primary','check'));
        actions.append(button(local?'Open computer':'Take over',()=>handoff(()=>openHumanComputer(t,true)),(actions.childElementCount||hint==='checking')?'outline-button':'notice-primary',local?'computer':'pointer'));
        if(hint&&!retryFirst&&hint!=='checking'&&hint!=='attempted')
          actions.append(button('Check again',()=>handoff(()=>openWebsiteLogin(t)),'outline-button','refresh'));
        actions.append(button('Skip this step',()=>handoff(()=>finishHumanTask(t,'skipped')),'subtle-button'));
        syncPrivateControls(box,codeKey);
      };
      box.syncHumanControl();
    }
    block.append(decisionReceipt(box,{key:'human:'+t.id,title:t.title||'Computer',outcome:done?(t.outcome==='skipped'?'Skipped':'Completed'):'Expired',terminal:done||t.status==='expired',compact:true}));
  }
  return block;
}
function instructionApprovalCard(a,run){
  const card=node('section','approval-card instruction-review');card.setAttribute('aria-label','Review instruction change');
  if(a.status==='pending')card.append(requestSymbol('edit'),node('span','request-kicker','Approval needed'));
  const target=a.args.bot_name||state.bots.find(b=>b.id===a.args.bot_id)?.name||'teammate';
  card.append(node('h3','','Update '+target+'’s instructions'),node('p','muted small',a.status==='pending'?'Your one-time approval is required, including with Full access. Applies to future tasks.':a.status==='approved'?'Approved for this change. Updated instructions apply to future tasks.':'This instruction change was not approved.'));
  const changes=compactChanges(a.args.expected_instructions||'',a.args.instructions||'');animateWorkflowDetails(changes);card.append(changes);
  if(a.status==='pending'){const actions=node('div','row-actions');for(const[label,approved]of[['Allow',true],['Decline',false]])actions.append(button(label,async()=>{await submitApprovalDecision(a.id,{approved});},approved?'primary small-button':'outline-button'));card.append(actions);}else {
    const receipt=node('p','instruction-decision '+(a.status==='approved'?'approved':'muted'));
    if(a.status==='approved')receipt.append(icon('check',16));
    receipt.append(node('span','',a.status==='approved'?'Allowed for this change':a.status==='denied'?'Declined':a.status));
    card.append(receipt);
  }
  return decisionReceipt(card,{key:'approval:'+a.id,title:'Update '+target+'’s instructions',outcome:a.status==='approved'?'Approved':a.status==='denied'?'Denied':a.status==='cancelled'?'Cancelled':'Expired',terminal:a.status!=='pending',compact:true});
}
function chatEditApprovalCard(a,run){
  const card=node('section','approval-card instruction-review chat-edit-review'),before=a.args.before||{},after=a.args.after||{};
  card.setAttribute('aria-label','Review chat changes');
  if(a.status==='pending')card.append(requestSymbol('edit'),node('span','request-kicker','Approval needed'));
  card.append(node('h3','','Update '+(a.args.chat_name||'chat')));
  for(const[key,label]of[['name','Name'],['description','Description']]){
    if(before[key]===after[key])continue;
    const section=node('div','chat-edit-field'),comparison=node('div','chat-edit-comparison');
    for(const[caption,value]of[['Current',before[key]],['Proposed',after[key]]]){const column=node('div');column.append(node('span','muted small',caption),node('p','',value||'No description'));comparison.append(column);}
    section.append(node('strong','',label),comparison);card.append(section);
  }
  const names=new Map((a.args.people||[]).map(p=>[p.id,p.name]));
  const added=(after.members||[]).filter(id=>!(before.members||[]).includes(id)),removed=(before.members||[]).filter(id=>!(after.members||[]).includes(id));
  for(const[label,ids]of[['Add members',added],['Remove members',removed]])if(ids.length){const section=node('div','chat-edit-field');section.append(node('strong','',label),node('p','',ids.map(id=>names.get(id)||id).join(', ')));card.append(section);}
  if(added.length)card.append(node('p','muted small','Added members can read the existing shared conversation.'));
  if(a.status==='pending'){
    const actions=node('div','row-actions');for(const[label,approved]of[['Allow changes',true],['Decline',false]])actions.append(button(label,async()=>{await submitApprovalDecision(a.id,{approved});},approved?'primary small-button':'outline-button'));card.append(actions);
  }
  return decisionReceipt(card,{key:'approval:'+a.id,title:'Update '+(a.args.chat_name||'chat'),outcome:a.status==='approved'?'Allowed':a.status==='denied'?'Declined':a.status==='cancelled'?'Cancelled':'Expired',terminal:a.status!=='pending'});
}
const pendingApprovalDecisions=new Map();
function submitApprovalDecision(id,decision){
  if(pendingApprovalDecisions.has(id))return pendingApprovalDecisions.get(id);
  const operation=(async()=>{await api('/approvals/'+id,'POST',decision);await refresh(true);})();
  pendingApprovalDecisions.set(id,operation);
  operation.finally(()=>pendingApprovalDecisions.delete(id)).catch(()=>{});
  return operation;
}
function approvalCard(a,run) {
  // The pending-only approval feed omits status; conversation receipts include it.
  // Normalize before specialized renderers decide whether to show actions.
  a={...a,status:a.status||'pending'};
  if(a.connector_artifact)return connectorMessage({seq:'approval-'+a.id,connector_artifact:a.connector_artifact},run.chat_id);
  if(a.args?.artifact_id){
    const box=node('div','connector-artifact connector-request connector-approval');box.dataset.approval=a.id;
    box.append(node('strong','connector-request-title','Action review unavailable'),node('p','muted','Reload the conversation to review this action.'),button('Reload',()=>refresh(true),'outline-button'));
    return box;
  }
  if(a.tool==='chat_update')return chatEditApprovalCard(a,run);
  if(a.tool==='bot_instructions_update')return instructionApprovalCard(a,run);
  if(['claude_connector','codex_connector','connector_execute','connector_configure'].includes(a.tool))return connectorApprovalCard(a,run);
  const box=node('div','task-card approval');box.dataset.approval=a.id;
  const status=a.status||'pending',pending=status==='pending';
  const title=node('div','task-card-title');
  if(pending)title.append(requestSymbol('lock'));
  title.append(node('strong','',pending?'Permission needed':'Task permission'),node('span','task-badge '+(status==='approved'?'done':''),status==='approved'?'Allowed once':status==='denied'?'Declined':status==='expired'?'Expired':status==='cancelled'?'Cancelled':'Needs your okay'));
  const labels={inbox_monitor_save:'Save an inbox routine',guest_exec:'Run a command',computer_open_url:'Open a page',computer_browser_task:'Use the browser',computer_click:'Click on the computer',computer_type:'Enter text',computer_key:'Press a key',computer_scroll:'Scroll',routine_create:'Create a routine',routine_update:'Update a routine',routine_control:'Manage a routine',share_file:'Share a file in chat'};
  const action=(a.tool==='claude_connector'||a.tool==='codex_connector')?(a.args.tool_name||'Connected app action').split('__').pop():a.tool==='connector_execute'?(a.args.tool_slug||'Connected app action').toLowerCase().replaceAll('_',' '):labels[a.tool]||a.tool.replaceAll('_',' ');
  const connectorTool=a.tool==='claude_connector'||a.tool==='codex_connector',connectorSource=connectorSourceLabel(a.args.source||(a.tool==='claude_connector'?'claude':a.tool==='codex_connector'?'codex':''));
  const caption=connectorTool?`Uses ${a.args.connection?.replace(/^claude.ai /,'')||'a connector'} · via this workspace’s ${connectorSource} account. ${a.args.approval_reason||''}`:a.tool==='connector_execute'?`Uses ${a.args.toolkit} · ${a.args.account_name||a.args.account_id||'connected account'} · via Kindred`:a.tool==='routine_create'?(a.args.trigger==='activity'?'Creates a Constant inbox routine':'Creates a scheduled task'):a.tool==='inbox_monitor_save'?'Saves a Constant inbox routine':`Runs on ${state.bots.find(b=>b.id===run.bot_id)?.name||'your bot'}’s computer`;
  let browserWhere='',detailsArgs=a.args;
  box.append(title,node('p','task-description',action));
  if(a.tool==='computer_browser_task') {
    const selected=a.args.action||{};
    const secretField=/password|secret|token|api[ _-]?key|one.time.code|\bpin\b|passcode|cvv|cvc|security.?code|card.?number|\bssn\b|social.?security/i;
    const sensitive=secretField.test(String(selected.label||'')+' '+(selected.value_key||''));
    const rawValue=String(a.args.value??'');
    const redact=(entry,key='')=>{
      if(secretField.test(key)||(sensitive&&/^(value|text|input)$/i.test(key)))return '••••';
      if(typeof entry==='string')return sensitive&&rawValue?entry.split(rawValue).join('••••'):entry;
      if(Array.isArray(entry))return entry.map(item=>redact(item));
      if(entry&&typeof entry==='object')return Object.fromEntries(Object.entries(entry).map(([name,item])=>[name,redact(item,name)]));
      return entry;
    };
    detailsArgs=redact(a.args);
    const field=String(redact(selected.label||'')).replace(/\s+\[control \d+\]$/,'');
    const value=sensitive?'••••':String(a.args.value??'');
    const description=selected.kind==='fill'?`Enter “${value}” in ${field.match(/^Fill “(.+?)”/)?.[1]||'the selected field'}`:field||'Use the selected browser action';
    box.append(node('p','task-description browser-task-action',description));
    try {browserWhere=`On ${new URL(a.args.origin).host} · `;}catch {browserWhere='On the requested site · ';}
    if(a.args.goal)box.append(node('p','task-description browser-task-goal',`Part of: ${String(redact(a.args.goal))}`));
  }
  box.append(node('p','muted small',browserWhere+caption));
  const details=node('details','task-details');details.append(node('summary','','Show the details'),node('pre','',JSON.stringify(detailsArgs,null,2)));box.append(details);
  if(pending){const actions=node('div','task-card-actions');for(const [label,approved]of [['Allow once',true],['Decline',false]])actions.append(button(label,async()=>{await submitApprovalDecision(a.id,{approved});},approved?'primary small-button':'outline-button'));box.append(actions);}
  return decisionReceipt(box,{key:'approval:'+a.id,title:action,outcome:status==='approved'?'Approved':status==='denied'?'Denied':status==='cancelled'?'Cancelled':'Expired',terminal:!pending,compact:true});
}
function connectorLogo(brand,className='connector-logo') {
  const box=node('span',className),mark=connectorMark(brand.key);
  box.setAttribute('aria-hidden','true');
  if(mark){
    box.dataset.brand=brand.key;
    box.append(mark);
  }else if(brand.name.startsWith('All '))box.append(icon('link',23));
  else box.textContent=brand.name.slice(0,2).toUpperCase();
  return box;
}
// Only marketplace metadata can provide a remote fallback. Chat activity,
// approvals and composer links always render from the local catalog.
function appLogo(app,className='app-monogram'){
  const brand=connectorBrand(app.id,'',app.name);
  const logo=connectorLogo({...brand,name:app.name||brand.name},className);
  if(!logo.dataset.brand&&app.logo){
    try{
      const url=new URL(app.logo);
      if(url.protocol==='https:'&&!url.username&&!url.password){
        const image=node('img');
        image.alt='';image.referrerPolicy='no-referrer';image.loading='lazy';
        const fallback=logo.textContent;
        image.onerror=()=>{logo.textContent=fallback;};
        image.src=url.href;
        logo.replaceChildren(image);
      }
    }catch{}
  }
  return logo;
}
function connectorHeading(name,source,tool='',connector='') {
  const brand=connectorBrand(name,tool,connector),row=node('div','connector-heading'),heading=node('strong','',source?`${brand.name} (via ${source})`:brand.name);heading.setAttribute('role','heading');heading.setAttribute('aria-level','4');row.append(connectorLogo(brand),heading);return row;
}
function connectorSourceLabel(source='') {
  const key=String(source).toLowerCase();
  return key==='claude-account'||key==='claude-code'||key==='claude'?'Claude':key==='codex'||key==='codex-app'||key==='codex-account'?'Codex':key==='kindred'?'Kindred':source||'Provider';
}
function connectorActivityLabel(body) {
  const args=body.args||{};
  if(body.tool==='claude_connector'||body.tool==='codex_connector')return `${connectorBrand(args.connection,args.tool_name).name} (via ${connectorSourceLabel(args.source||(body.tool==='claude_connector'?'claude':'codex'))})`;
  if(body.tool==='connector_execute'&&args.toolkit)return `${connectorBrand(args.toolkit,args.tool_slug).name} (via Kindred)`;
  if(body.tool==='connector_configure')return 'Connector settings';
  return '';
}
function connectorApprovalCard(a,run) {
  const box=node('div','connector-artifact connector-request approval connector-approval');box.dataset.approval=a.id;box.setAttribute('role','group');box.setAttribute('aria-label','Connector permission request');
  const args=a.args||{},status=a.status||'pending',pending=status==='pending',config=a.tool==='connector_configure',preference=config&&args.request==='source_preference';
  box.classList.toggle('connector-request-pending',pending);
  if(preference&&pending)box.append(requestSymbol('settings'));
  const service=connectorBrand(args.toolkit||args.connection||'',args.tool_slug||args.tool_name||'').name;
  const heading=preference?'Connector preference':config&&args.connector_key==='*'?'Connector permissions':service+(config?' permissions':' approval');
  const title=node('div','task-card-title connector-artifact-header');title.append(node('span','connector-eyebrow',heading),node('span','task-badge '+(status==='approved'?'done':''),status==='approved'?'Approved':status==='denied'?'Denied':status==='expired'?'Expired':status==='cancelled'?'Cancelled':'Needs your okay'));box.append(title);
  const bot=state.bots.find(b=>b.id===run.bot_id)?.name||'This bot';
  let choices=[];
  if(preference){
    const names=(args.duplicates||[]).map(d=>connectorBrand(d.name||d.service).name);
    box.append(node('strong','',args.source?`Prefer ${args.source==='ask'?'asking each time':['provider','claude','codex'].includes(args.source)?'provider connections':'Kindred connections'}?`:'Which connections should I prefer?'),node('p','task-description',names.length?`${names.join(', ')} ${names.length===1?'is':'are'} connected through multiple sources. Which source should ${bot} use by default?`:`Save a connection preference for ${bot}.`),node('p','muted small','You can still name another source in a message. This preference is saved for this bot and does not grant permission. A denied choice never falls back to another source.'));
    const logos=node('div','connector-duplicates');for(const d of args.duplicates||[]){const sources=(d.sources||[d.source||'provider','kindred']).map(connectorSourceLabel).join(' + ');logos.append(connectorHeading(d.name||d.service,sources));}box.append(logos);
    choices=args.source?[['Save preference',true,args.source],['Deny',false,'']]:[['Prefer provider',true,'provider'],['Prefer Kindred',true,'kindred'],['Ask when needed',true,'ask']];
  }else if(config&&args.request==='email_sending'){
    const name=args.connection||args.toolkit;
    box.append(connectorHeading(name,connectorSourceLabel(args.origin||'kindred')),node('p','task-description',`Let ${bot} send emails without asking each time?`),node('p','muted small','Applies only to supported email send/reply actions through this specific account. Other connector permissions stay as they are. You can revoke this under the bot’s Connectors settings or ask the bot to require approval again.'));
    choices=args.forced?[['Allow once',true,''],['Keep asking',false,'']]:[['Allow email sending',true,''],['Keep asking',false,'']];
  }else if(config){
    const all=args.connector_key==='*';
    const source=connectorSourceLabel(args.source||args.origin),sourceNoun=source==='Kindred'?'Kindred':'provider';
    box.append(connectorHeading(all?'All connectors':args.connection,source),node('p','task-description',all?`Let ${bot} use all connectors from this ${sourceNoun} account?`:`Always allow ${bot} to use ${args.connection}?`),node('p','muted small',all?`One confirmation covers all current and future connectors on this ${sourceNoun} account, for this bot. Includes actions that read or change connected content. You can revoke access in the bot’s settings.`:'Allows future actions, including changes, through this entire connection for this bot. You can revoke access in the bot’s settings.'));
    if(all){const names=node('p','connector-scope small',(args.connections||[]).map(c=>c.display_name).join(' · '));box.append(names);}
    choices=[['Yes (always allow)',true,'always_allow'],['Deny',false,'']];
  }else{
    const source=connectorSourceLabel(args.source||(a.tool==='claude_connector'?'claude':a.tool==='codex_connector'?'codex':a.tool==='connector_execute'?'kindred':'')),claude=source==='Claude',connection=claude?args.connection:args.toolkit||args.connection,tool=claude?args.tool_name:args.tool_slug||args.tool_name;
    box.append(connectorHeading(connection,source,tool));
    const leaf=(tool||'Use connected app').split('__').pop(),friendly={searchConfluenceUsingCql:'Search Confluence',searchJiraIssuesUsingJql:'Search Jira',getAccessibleAtlassianResources:'Find your Atlassian sites',atlassianUserInfo:'Read your Atlassian profile',getConfluenceSpaces:'List Confluence spaces',getConfluencePage:'Read a Confluence page'};
    const action=friendly[leaf]||leaf.replace(/([a-z0-9])([A-Z])/g,'$1 $2').replaceAll('_',' ').replace(/\s+/g,' ').trim();
    box.append(node('p','task-description',action.charAt(0).toUpperCase()+action.slice(1)),node('p','muted small',args.forced?`${source} or this connector requires your approval for this specific action.`:`Allow this action once, or always allow ${bot} to use the entire ${connection?.replace(/^claude.ai /,'')||'selected'} connection, including changes.`));
    if(!claude)box.append(node('p','muted small',`Account: ${args.account_name||args.account_id||'Connected account'}`));
    choices=args.forced?[['Allow',true,''],['Deny',false,'']]:[['Allow',true,''],['Always allow',true,'always_allow'],['Deny',false,'']];
    const details=node('details','task-details');details.append(node('summary','','Action details'),node('pre','',JSON.stringify(claude?args.input:args.arguments,null,2)));box.append(details);
  }
  if(pending){const actions=node('div','task-card-actions connector-card-actions');for(const [label,approved,choice] of choices)actions.append(button(label,async()=>{await submitApprovalDecision(a.id,{approved,choice});},approved?(choice==='always_allow'&&!config?'outline-button':'primary small-button connector-request-allow'):'subtle-button'));box.append(actions);}
  return decisionReceipt(box,{key:'approval:'+a.id,title:box.querySelector('.task-description')?.textContent||heading,outcome:status==='approved'?'Allowed':status==='denied'?'Declined':status==='cancelled'?'Cancelled':'Expired',terminal:!pending});
}
const expandedBotConnectors=new Set();
function botConnectorPreferences(bot) {
  const root=node('details','bot-connector-preferences'),heading=node('summary','bot-connectors-heading');heading.append(node('h3','','Connectors'));
  root.open=expandedBotConnectors.has(bot.id);
  root.ontoggle=()=>{if(root.isConnected)root.open?expandedBotConnectors.add(bot.id):expandedBotConnectors.delete(bot.id);};
  const content=node('div');root.append(heading,content);let provider=bot.provider,revision=0;
  const refresh=iconButton('refresh','Refresh connectors',async()=>{try{let result;if(['claude-code','codex'].includes(provider))result=await accountApi(provider,'connectors',bot.profile?.provider_account_id);if(result?.warning)notice(connectorRefreshMessage(result.warning,connectorSourceLabel(provider)),true);await load();}catch(e){await load();throw new Error(connectorRefreshMessage(e,connectorSourceLabel(provider)));}});heading.append(refresh);refresh.hidden=!['claude-code','codex'].includes(provider);
  refresh.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();});
  async function render(value){
    content.replaceChildren();const claude=provider==='claude-code';refresh.hidden=!['claude-code','codex'].includes(provider);
    {
      const label=node('label','','Preferred source'),chosen=value.preferred_source==='unconfigured'?'':value.preferred_source,normalized=['claude','codex'].includes(chosen)?'provider':chosen;
      const input=select([['','Choose when duplicates appear'],['provider','Prefer provider'],['kindred','Prefer Kindred'],['ask','Ask when needed']],normalized);label.append(input);content.append(label);
      input.onchange=()=>{if(input.value)void perform(async()=>{try{await save({source:input.value});}catch(e){input.value=normalized;throw e;}},input);};
    }
    async function savePermission(origin,account,connector,allow){return save({request:'permission',origin,account_key:account,connector_key:connector,always_allow:allow});}
    function permissionRow(name,source,account,connector,allowed,status='',emailPolicy=null,persistence=true,execution=true){
      const group=node('div','connector-permission-group'),row=node('div','connector-setting-row'),info=node('div'),meta=node('div','connector-connection-meta');info.append(connectorHeading(name,source));if(connector==='*')info.querySelector('strong').textContent=name;if(status)meta.append(node('span','connector-connection-state',status));
      meta.append(node('span','connector-permission-state',persistence?(allowed?'Always allowed':'Ask before acting'):'Per-call approval'));info.append(meta);
      const toggle=switchField(`Always allow ${name} via ${source}`,persistence&&allowed);toggle.label.classList.add('connector-permission-toggle');toggle.input.disabled=!persistence;toggle.input.onchange=()=>void perform(async()=>{try{await savePermission(source==='Claude'?'claude-account':source==='Codex'?'codex-account':'kindred',account,connector,toggle.input.checked);}catch(e){toggle.input.checked=allowed;throw e;}},toggle.input);row.append(info,toggle.label);group.append(row);content.append(group);
      if(!persistence&&!execution)group.append(node('p','muted small connector-connection-error','No callable tools. Refresh or reconnect.'));
      if(emailPolicy!==null){const label=node('label','connector-email-policy','Email sending'),policy=select([['inherit','Ask before sending (default)'],['ask','Ask before sending'],['allow','Allow without asking']],emailPolicy);policy.setAttribute('aria-label',`Email sending via ${name} (${source})`);if(!persistence)policy.querySelector('option[value="allow"]').disabled=true;label.append(policy);group.append(label);
        policy.onchange=()=>void perform(async()=>{try{const origin=source==='Claude'?'claude-account':source==='Codex'?'codex-account':'kindred';if(policy.value==='inherit'){await save({request:'email_sending_reset',origin,account_key:account,connector_key:connector});}else{await save({request:'email_sending',origin,account_key:account,connector_key:connector,connection:name,toolkit:source==='Kindred'?connector:undefined,always_allow:policy.value==='allow'});}}catch(e){policy.value=emailPolicy;throw e;}},policy);
      }
    }
    const providerConnections=value.provider_connections||[...(value.claude_connections||[]).map(c=>({...c,source:c.source||'claude'})),...(value.codex_connections||[]).map(c=>({...c,source:c.source||'codex'}))];
    const seenProvider=new Set(),providerRows=providerConnections.filter(c=>{const k=[c.source||c.origin,c.connector_key,c.name,c.display_name].join('|');if(seenProvider.has(k))return false;seenProvider.add(k);return true;});
    if(value.provider_account_key&&value.provider_source&&value.provider_permission_persistence_available!==false)permissionRow(`All ${connectorSourceLabel(value.provider_source)} connectors`,connectorSourceLabel(value.provider_source),value.provider_account_key,'*',value.provider_all_allowed,'Current + future');
    else if(value.claude_account_key)permissionRow('All Claude connectors','Claude',value.claude_account_key,'*',value.claude_all_allowed,'Current + future');
    for(const c of providerRows){const source=connectorSourceLabel(c.source||c.origin);permissionRow(c.display_name||c.name,source,c.account_key||value.provider_account_key,c.connector_key,c.always_allow,c.status==='needs-auth'?`Reconnect in ${source}`:c.execution_available===false?'Unavailable':(c.status==='connected'?'Connected':c.status)||'Connected',c.email_sending??null,c.permission_persistence_available!==false,c.execution_available!==false);}
    let accounts=0;
    for(const app of value.apps||[])for(const account of app.accounts||[]){accounts++;permissionRow(app.name||app.id,'Kindred',account.id,app.id,account.always_allow,`${account.name||'Connected account'} · ${account.permission==='read'?'Read only':account.status}`,account.email_sending??null);}
    if(!providerConnections.length&&!accounts)content.append(node('p','muted small','No Kindred connectors are connected yet.'),button('Manage connections',()=>openSettings('connections'),'outline-button','link'));
    if(value.duplicates?.length)content.append(node('p','muted small','Available through multiple sources: '+value.duplicates.map(d=>d.name).join(', ')));
  }
  async function load(){const ticket=++revision;try{const value=await api('/bots/'+bot.id+'/connectors');if(ticket===revision)await render(value);}catch(e){if(ticket===revision)content.replaceChildren(node('p','run-error',e.message));}}
  async function save(value){const ticket=++revision;const result=await api('/bots/'+bot.id+'/connectors','PUT',value);if(ticket===revision)await render(result);}
  root.setProvider=(next,saved)=>{if(next!==provider){provider=next;refresh.hidden=!['claude-code','codex'].includes(provider);revision++;content.replaceChildren();if(!saved){content.append(node('p','muted small','Saving provider…'));return;}}if(saved)void load();};
  void load();return root;
}
// Release only this manual control session, keeping the request and bot
// paused while the owner checks the newly visible password step.
$('sign-in-subtask').onclick=()=>perform(async()=>{
  const task=pendingHumanTask(),token=state.token;
  if(task?.authentication?.method!=='signin'||humanControl(task)!=='local'||!websiteLoginAvailable())return;
  const pause=pausedScreens().find(p=>p.bot_id===task.bot_id);
  if(!pause?.control_id)throw Error('Wait for the computer to finish connecting.');
  await returnScreenControl(pause);
  if(state.token!==token||screenBotId()!==task.bot_id||pendingHumanTask()?.id!==task.id||humanControl(task)!=='idle')return;
  openWebsiteLogin(task);
},$('sign-in-subtask'));
$('done-subtask').onclick=()=>perform(async()=>{const task=pendingHumanTask();if(task)await finishHumanTask(task);},$('done-subtask'));

// Persistent image attachments use authenticated fetches; tokens never enter URLs.
const screenshotCache = new Map(), screenshotUrls = new Set();
async function screenshotBlob(id) {
  if (!/^[a-f0-9-]{36}$/i.test(id)) throw new Error("Invalid screenshot attachment");
  if (!screenshotCache.has(id)) {
    const token=state.token;
    const request=fetch('/api/attachments/'+id,{headers:{Authorization:'Bearer '+token},cache:'no-store'})
      .then(async response=>{
        if(!response.ok)throw new Error('Screenshot unavailable. Try again.');
        const blob=await response.blob();
        if(blob.type!=='image/png'||blob.size>5*1024*1024)throw new Error('Invalid screenshot response');
        if(state.token!==token)throw new Error('Connection changed');
        return blob;
      }).catch(error=>{screenshotCache.delete(id);throw error;});
    screenshotCache.set(id,request);
    if(screenshotCache.size>24)screenshotCache.delete(screenshotCache.keys().next().value);
  }
  return screenshotCache.get(id);
}
function releaseScreenshotUrls(keepVisible=false) {
  collectChatMedia();
  const visible=keepVisible?new Set([...document.querySelectorAll('img[src],a[href]')].map(n=>n.src||n.href)):new Set();
  for(const url of screenshotUrls)if(!visible.has(url)){URL.revokeObjectURL(url);screenshotUrls.delete(url);}
}
function renderAttachments(target, attachments) {
  const token=state.token;
  const getBlob=async (id,options={})=>{
    if(state.token!==token)throw new Error('Connection changed');
    const response=await fetch('/api/deliverables/'+encodeURIComponent(id),{headers:{Authorization:'Bearer '+token},cache:'no-store',signal:options.signal});
    if(!response.ok)throw new Error('This file could not be downloaded. Try again.');
    const blob=await responseFileBlob(response,options);if(state.token!==token)throw new Error('Connection changed');return blob;
  };
  const delivery=nativeFileDelivery(()=>state.token===token),nativeSave=delivery.nativeSave;
  for(let index=0;index<attachments.length;index++) {
    const attachment=attachments[index];
    if(attachment.kind!=='file'||chatMediaType(attachment)){
      let end=index+1;while(end<attachments.length&&(attachments[end].kind!=='file'||chatMediaType(attachments[end])))end++;
      const holder=end-index>1?node('div','chat-media-grid'+((end-index)%2?' has-lead':'')):target;
      for(let at=index;at<end;at++){
        const file=attachments[at];
        if(file.kind==='file')holder.append(chatMedia(file,{scope:'deliverable',getBlob,nativeSave,notice,icon}));
        else holder.append(chatMedia({...file,name:file.title||'Screenshot',mime:'image/png'}, {scope:'screenshot',getBlob:async id=>{if(state.token!==token)throw new Error('Connection changed');return screenshotBlob(id);},notice,icon}));
      }
      if(holder!==target)target.append(holder);index=end-1;continue;
    }
    let end=index+1;while(end<attachments.length&&attachments[end].kind==='file'&&!chatMediaType(attachments[end]))end++;
    if(end-index>3){
      const stack=node('details','document-stack compact-file-stack'),summary=node('summary','document-stack-summary'),body=node('div','document-stack-body chat-disclosure-body');
      summary.append(...fileStackSummary(attachments.slice(index,end)),icon('chevron',16));stack.append(summary,body);
      for(let at=index;at<end;at++)renderAttachments(body,[attachments[at]]);
      body.inert=true;animateChatDisclosure(stack,body,true);target.append(stack);index=end-1;continue;
    }
    target.append(fileCard(attachment,{getBlob,getPagePreview:async(id,signal)=>{
      if(state.token!==token)throw new Error('Connection changed');
      const response=await fetch('/api/deliverables/'+encodeURIComponent(id)+'/preview',{headers:{Authorization:'Bearer '+token},cache:'no-store',signal});
      if(!response.ok||!response.headers.get('Content-Type')?.startsWith('application/pdf'))throw new Error('Page preview unavailable');const blob=await response.blob();if(state.token!==token)throw new Error('Connection changed');if(blob.size>32*1024*1024)throw new Error('Preview exceeds limit');return blob;
    },...delivery,downloadScope:token,notice,renderMarkdown:markdown}));
  }
}

const nativeInvoke=(command,args={})=>window.__TAURI__.core.invoke(command,args).catch(error=>{throw new Error(typeof error==="string"?error:error?.message||"Desktop command failed");});
async function copyText(text) {
  try {if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(text);return;}}catch{}
  // Older webviews can still copy from a user-initiated action without the
  // asynchronous Clipboard API. Keep the editor selection and keyboard focus.
  const focused=document.activeElement,selection=getSelection(),ranges=[];
  for(let i=0;i<(selection?.rangeCount||0);i++)ranges.push(selection.getRangeAt(i).cloneRange());
  const input=node('textarea','clipboard-copy');input.value=text;input.readOnly=true;
  (focused?.closest('dialog[open]')||document.querySelector('dialog[open]')||document.body).append(input);
  try {input.select();if(!document.execCommand('copy'))throw new Error('Could not copy. Select the text and copy it manually.');}
  finally {input.remove();focused?.focus({preventScroll:true});selection?.removeAllRanges();for(const range of ranges)selection?.addRange(range);}
}
function chatArtifactOptions(){
  return {api,markdown,review:documentReview?.host,openInLibrary:id=>visitArtifact(id,true),baseUrl:state.status.public_url||location.origin};
}
function visitArtifact(id,fromChat){
  if(!leaveDocumentReview())return;
  if(fromChat)artifactChatReturn={id,chat:currentConversationId(),scroll:$('content').scrollTop};
  history.pushState({},'', '/artifacts/'+encodeURIComponent(id));syncArtifactRoute();
}
document.addEventListener('click',event=>{
  const artifactLink=event.target.closest?.('a.workspace-artifact-link');
  if(artifactLink&&!event.defaultPrevented&&event.button===0&&!event.ctrlKey&&!event.metaKey&&!event.shiftKey&&!event.altKey){
    const id=artifactLink.closest('[data-workspace-artifact]')?.dataset.workspaceArtifact;
    if(id){event.preventDefault();visitArtifact(id,!!artifactLink.closest('#content'));return;}
  }
  if(!window.__KINDRED_EXTERNAL_LINKS||event.defaultPrevented||event.button!==0)return;
  const link=event.target.closest?.('a[href]');if(!link||link.hasAttribute('download'))return;
  let url;try{url=new URL(link.href);}catch{return;}
  if(!['https:','http:'].includes(url.protocol)||(url.origin===location.origin&&link.target!=='_blank'&&!(artifactLink&&(event.ctrlKey||event.metaKey))))return;
  // WKWebView may route a normal external click through its navigation policy
  // instead of its popup callback. Explicit IPC keeps sign-in outside the app.
  event.preventDefault();void perform(()=>nativeInvoke('open_external_url',{url:url.href}));
});
function initDesktopChrome() {
  const isMac=window.__KINDRED_DESKTOP?.platform==='macos'||(!window.__KINDRED_DESKTOP&&/Mac/.test(navigator.platform));
  $('search-trigger').append(node('span','','Search chats'),node('kbd','',isMac?'⌘ K':'Ctrl K'));
  $('search-trigger').title='Search ('+(isMac?'⌘ K':'Ctrl K')+')';
  $('search-trigger').setAttribute('aria-keyshortcuts',isMac?'Meta+K':'Control+K');
  if(!window.__KINDRED_DESKTOP)return;
  if(window.__KINDRED_NATIVE_FRAME)return;
  const mac=window.__KINDRED_DESKTOP.platform==='macos',linux=window.__KINDRED_DESKTOP.platform==='linux';
  if(linux){
    document.documentElement.classList.add('linux-desktop');

  }
  document.documentElement.classList.add('native-desktop');
  if(mac)document.documentElement.classList.add('mac-desktop');
  if(mac&&window.__KINDRED_MAC_OVERLAY)document.documentElement.classList.add('mac-overlay');
  const bar=node('header','desktop-titlebar'+(mac?' macos':''));bar.setAttribute('aria-label','Window title bar');
  const title=node('span','desktop-window-title','Kindred'),controls=node('div','window-controls');
  let windowStateRevision=0;
  async function action(name) {
    const revision=++windowStateRevision;
    const maximized=await nativeInvoke('window_action',{action:name});
    if(revision!==windowStateRevision)return;
    const max=controls.querySelector('[data-window-action="maximize"]');
    if(max){max.title=maximized?'Restore window':'Maximize window';max.setAttribute('aria-label',max.title);max.classList.toggle('maximized',maximized);}
  }
  const specs=mac&&window.__KINDRED_MAC_OVERLAY?[]:mac?[['close','Close window'],['minimize','Minimize window'],['fullscreen','Toggle full screen']]:[['minimize','Minimize window'],['maximize','Maximize window'],['close','Close window']];
  for(const [name,label] of specs) {
    const control=button('',()=>action(name),'window-control window-'+name);control.dataset.windowAction=name;control.title=label;control.setAttribute('aria-label',label);
    const mark=node('span','window-symbol',name==='close'?'×':name==='minimize'?'−':name==='fullscreen'?'+':'□');control.append(mark);controls.append(control);
  }
  if(!linux)bar.append(title);
  bar.append(controls);document.body.prepend(bar);
  const chatDrag=node('div','chat-window-drag');chatDrag.setAttribute('aria-hidden','true');
  $('bot-details').closest('.conversation-header').append(chatDrag);
  const computerDrag=node('div','computer-window-drag');computerDrag.setAttribute('aria-hidden','true');
  $('computer-panel').querySelector('.panel-header').firstElementChild.after(computerDrag);
  // Delegate so headers mounted after startup (such as Artifacts) also work.
  // An enlarged file preview covers the chat header, so its own header must drag too.
  const dragSelector=mac||linux?'.desktop-titlebar,.sidebar-chrome,.sidebar-top,.conversation-header,.artifact-workbench-header,.artifact-library-brand-row,.document-review-header':'.desktop-titlebar,.conversation-header,.artifact-workbench-header,.artifact-library-brand-row,.document-review-header';
  const computerDragSelector='#computer-panel.expanded > .panel-header';
  const draggable=event=>{
    if(event.target.closest?.('button,a,input,textarea,select,label,[contenteditable],[role="button"],[role="link"]'))return false;
    if(event.target.closest?.(dragSelector+','+computerDragSelector))return true;
    // Include the sidebar's top padding, without making the library list draggable.
    const sidebar=event.target.closest?.('.artifact-studio-library');
    return event.target===sidebar&&event.clientY<sidebar.querySelector('.artifact-library-brand-row').getBoundingClientRect().bottom;
  };
  document.addEventListener('mousedown',event=>{if(event.button===0&&event.detail===1&&draggable(event))void nativeInvoke('window_action',{action:'drag'}).catch(()=>{});});
  document.addEventListener('dblclick',event=>{if(event.button===0&&draggable(event))void action('maximize');});
  const readWindowState=()=>void action('state').catch(()=>{});
  window.addEventListener('resize',readWindowState);
  window.addEventListener('focus',readWindowState);
  readWindowState();
}
async function enableNotifications() {
  if(window.__KINDRED_DESKTOP){await nativeInvoke('start_desktop',{token:state.token});return;}
  if(!('Notification' in window)){notice('This browser does not support notifications. Use the desktop app.');return;}
  const permission=await Notification.requestPermission();
  if(permission!=='granted')notice('Notifications are blocked in your browser settings.');
  else {await pollBrowserNotifications();notice('Notifications enabled on this device.');}
}
function desktopNotificationControl() {
  const root=node('div','desktop-notification-control'),status=node('p','muted small settings-device-status');
  status.setAttribute('role','status');status.hidden=true;
  const setStatus=text=>{status.textContent=text;status.hidden=!text;};
  let tested=false,notchEnabled=false,notchToggle=null;
  const describe=async()=>{
    try {
      const value=await nativeInvoke('notification_status');
      if(value.notch?.supported&&window.__KINDRED_DESKTOP?.platform==='macos'&&!notchToggle){
        notchEnabled=value.notch.enabled===true;
        notchToggle=settingSwitch('Notch notifications',notchEnabled);
        notchToggle.label.dataset.devicePreference='true';
        // Clients before the working-bots wings report no "activity" field.
        const wings=typeof value.notch.activity==='boolean'?settingSwitch('Show working bots beside the notch',value.notch.activity):null;
        const showWings=()=>{if(wings)wings.label.hidden=!notchToggle.input.checked;};
        notchToggle.input.onchange=async()=>{
          const enabled=notchToggle.input.checked;notchToggle.input.disabled=true;showWings();
          try{await nativeInvoke('set_notch_notifications',{enabled});notchEnabled=enabled;}
          catch(e){notchToggle.input.checked=notchEnabled;showWings();notice(e.message||String(e),true);}
          finally{notchToggle.input.disabled=false;}
        };
        root.append(notchToggle.label);
        if(wings){
          wings.label.dataset.devicePreference='true';
          wings.input.onchange=async()=>{
            const activity=wings.input.checked;wings.input.disabled=true;
            try{await nativeInvoke('set_notch_notifications',{enabled:notchToggle.input.checked,activity});}
            catch(e){wings.input.checked=!activity;notice(e.message||String(e),true);}
            finally{wings.input.disabled=false;}
          };
          root.append(wings.label);showWings();
        }
      }

      if(window.__KINDRED_DESKTOP?.platform==='macos'&&!value.notch?.supported&&!root.querySelector('.notch-update-required'))root.append(node('p','muted small notch-update-required','Notch notifications require Mac client 0.51.0 or newer. Desktop app on this device: '+(installedClientVersion()||'Unknown')+'. Update the client to enable them.'));
      if(!tested)setStatus(value.error||(!value.enabled?'Sign in to enable notifications.':''));
    } catch(e) {if(!tested)setStatus('Could not check desktop notifications: '+(e.message||String(e))); }
  };
  const test=button('Test notification',async()=>{
    tested=true;test.disabled=true;setStatus('Sending…');
    try {
      await nativeInvoke('test_notification');
      setStatus(notchEnabled?'Notch test sent.':'Test sent to the system.');
    } catch(e) {setStatus('Test notification failed: '+(e.message||String(e)));}
    finally {test.disabled=false;}
  },'subtle-button');
  test.setAttribute('aria-label','Test notification');
  root.append(settingRow('Desktop notifications',test),status);void describe();return root;
}
let browserNotificationCursor=null,browserNotificationBusy=false;
let browserSoundContext,browserSoundBuffer,browserSoundLast=-Infinity,browserSoundCursor=0,browserSoundToken=null;
function unlockBrowserNotificationSound(){
  if(window.__KINDRED_DESKTOP)return;
  const Audio=window.AudioContext||window.webkitAudioContext;if(!Audio)return;
  try{if(!browserSoundContext||browserSoundContext.state==='closed'){browserSoundContext=new Audio();browserSoundBuffer=null;}if(browserSoundContext.state!=='running')void browserSoundContext.resume().catch(()=>{});}catch{}
}
window.addEventListener('pointerdown',unlockBrowserNotificationSound,{passive:true});
window.addEventListener('keydown',unlockBrowserNotificationSound,{passive:true});
window.addEventListener('focus',unlockBrowserNotificationSound);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)unlockBrowserNotificationSound();});
async function playBrowserNotificationSound(current,id){
  if(browserSoundToken!==state.token){browserSoundToken=state.token;browserSoundCursor=0;}
  if(id<=browserSoundCursor)return;
  if(window.__KINDRED_DESKTOP||!browserSoundContext||!current())return;
  try{
    if(browserSoundContext.state!=='running')await browserSoundContext.resume();
    if(browserSoundContext.state!=='running'||!current())return;
    browserSoundBuffer ||= fetch('/audio/kindred-pop.wav').then(async r=>{if(!r.ok)throw Error('Sound unavailable');return browserSoundContext.decodeAudioData(await r.arrayBuffer());}).catch(e=>{browserSoundBuffer=null;throw e;});
    const buffer=await browserSoundBuffer,now=performance.now();
    if(!current()||id<=browserSoundCursor||browserSoundContext.state!=='running')return;
    browserSoundCursor=id;
    if(now-browserSoundLast<750)return;
    browserSoundLast=now;const source=browserSoundContext.createBufferSource();source.buffer=buffer;source.connect(browserSoundContext.destination);source.onended=()=>source.disconnect();source.start();
  }catch{/* Browser autoplay or sound failure must not discard the notification. */}
}
async function pollBrowserNotifications() {
  if(window.__KINDRED_DESKTOP||!state.token||browserNotificationBusy||('Notification' in window&&Notification.permission==='denied'))return;
  browserNotificationBusy=true;browserNotificationPolled=Date.now();
  try {
    const token=state.token;
    const data=await api('/notifications'+(browserNotificationCursor===null?'':'?after='+browserNotificationCursor));
    if(token!==state.token)return;
    for(const item of data.items||[]) {
      const eligible=()=>token===state.token&&(!('Notification' in window)||Notification.permission!=='denied')&&state.general.notifications!=='none'&&state.bots.find(b=>b.id===item.bot_id)?.profile?.notifications!==false;
      if(!eligible()){browserNotificationCursor=item.id;continue;}
      if(!('Notification' in window)||Notification.permission!=='granted'){
        void playBrowserNotificationSound(eligible,item.id);browserNotificationCursor=item.id;continue;
      }
      let portrait;
      const portraitRequest=new AbortController(),portraitTimer=setTimeout(()=>portraitRequest.abort(),3000);
      try{
        const response=await fetch('/api/bots/'+encodeURIComponent(item.bot_id)+'/avatar.png',{headers:{Authorization:'Bearer '+token},redirect:'error',signal:portraitRequest.signal});
        if(response.ok){const blob=await response.blob();if(blob.type==='image/png'&&blob.size<=32768)portrait=URL.createObjectURL(blob);}
      }catch{/* A portrait failure must not discard the message. */}finally{clearTimeout(portraitTimer);}
      if(token!==state.token){if(portrait)URL.revokeObjectURL(portrait);return;}
      if(!eligible()){if(portrait)URL.revokeObjectURL(portrait);browserNotificationCursor=item.id;continue;}
      void playBrowserNotificationSound(eligible,item.id);
      let n;try{n=new Notification(item.title,{body:item.body,tag:'kindred-'+item.id,icon:portrait||'/brand-icon.png',silent:true});}catch(error){if(portrait)URL.revokeObjectURL(portrait);throw error;}
      browserNotificationCursor=item.id;
      if(portrait){n.onclose=()=>URL.revokeObjectURL(portrait);setTimeout(()=>URL.revokeObjectURL(portrait),60000);}
      n.onclick=()=>{if(token!==state.token){n.close();return;}window.focus();n.close();void openNotificationChat(item);};
    }
    browserNotificationCursor=data.cursor;
  } catch { /* Retry on the next poll after a temporary connection failure. */ }
  finally {browserNotificationBusy=false;}
}
let browserNotificationPolled=0;
setInterval(()=>{if(liveConnected&&Date.now()-browserNotificationPolled<20000)return;void pollBrowserNotifications();},4000);
let notificationNavigation=0;
async function openNotificationChat(item){
  const token=state.token,visit=++notificationNavigation,from=currentConversationId();
  const current=()=>token===state.token&&visit===notificationNavigation;
  return perform(async()=>{
    // Resolve stale native hints before changing the selected chat or its draft.
    const event=String(item.id??item.event_id??'');
    const target=/^[0-9]{1,32}$/.test(event)?await api('/notification-target/'+event):item;
    if(!current()||from!==currentConversationId())return;
    if(target.unavailable){notice('This notification is no longer available in this profile.',true);return;}
    // Native focus often starts a read of the previous conversation first.
    // Cancel only that snapshot. Never abort a pending send or approval.
    if(state.refreshing){
      const pending=state.refreshing;
      state.refreshController?.abort('foreground-refresh');
      await pending;
      if(!current()||from!==currentConversationId())return;
    }
    const destination=()=>{
      const chat=state.chats.find(c=>c.id===target.chat_id&&!c.archived&&!c.bot_only);
      const dm=target.chat_id?.startsWith('dm-');
      const bot=state.bots.find(b=>(dm?'dm-'+b.id===target.chat_id:b.id===target.bot_id)&&!profile(b).archived);
      if(chat&&!dm)return {id:chat.id,open:()=>chooseChat(chat)};
      if(bot)return {id:'dm-'+bot.id,open:()=>chooseBot(bot)};
    };
    let next=destination();
    if(!next){
      await refresh(true);
      if(!current()||from!==currentConversationId())return;
      next=destination();
      if(!next){notice('This conversation is no longer available in this profile.',true);return;}
    }
    await next.open();
    if(!current()||currentConversationId()!==next.id)return;
    // Reselecting the current conversation only renders its cache.
    if(from===next.id)await refresh(true);
    if(!current()||currentConversationId()!==next.id)return;
    if(target.request_id){
      if(target.status!=='pending'){
        const message=target.status==='resumed'&&target.outcome==='done'?'This request was already completed.':target.status==='resumed'&&target.outcome==='skipped'?'This step was skipped.':target.status==='ready'?'Already done · '+(state.bots.find(b=>b.id===target.bot_id)?.name||'Your bot')+' is continuing.':target.status==='cancelled'?'This request was cancelled.':target.status==='expired'?'This request expired.':'This request is no longer waiting for you.';
        notice(message);return;
      }
      followChatLatest();await renderChat(true);if(!current()||currentConversationId()!==next.id)return;
      if(!focusRequest(target.request_kind,target.request_id))notice('This request is no longer available. Check the latest messages in this chat.',true);
    }
  });
}
function recoverNotificationOpen(){
  if(!window.__KINDRED_DESKTOP||!state.token||pageSuspended)return;
  const token=state.token,visit=notificationNavigation;
  void window.__TAURI__?.core?.invoke('take_notification_open').then(item=>{
    if(item&&state.token===token&&visit===notificationNavigation)void openNotificationChat(item);
  }).catch(()=>{});
}
if(window.__KINDRED_DESKTOP&&window.__TAURI__?.event?.listen){
  void window.__TAURI__.event.listen('kindred-notification-open',event=>{
    // During restoration the native pending copy is the only reliable handoff.
    if(pageSuspended||!state.token||!state.restoredReload)return;
    window.__TAURI__.core?.invoke('take_notification_open').catch(()=>{});
    void openNotificationChat(event.payload);
  });
  window.addEventListener('pageshow',event=>{if(event.persisted)recoverNotificationOpen();});
}
// macOS notch: tell the native surface which bots are working so it can show
// them beside the camera while Kindred is in the background. Only a name,
// avatar and short label are shown; the run and chat are kept for "open".
// State lives on the function so early sidebar renders never meet a TDZ.
function syncNotchActivity(){
  if(window.__KINDRED_DESKTOP?.platform!=='macos'||!window.__TAURI__?.core)return;
  clearTimeout(syncNotchActivity.timer);
  syncNotchActivity.timer=setTimeout(()=>{
    const waiting={awaiting_user:'Waiting for you',awaiting_approval:'Needs your approval',cancelling:'Stopping'},items=[],seen=new Set();
    const runs=state.token?state.allRuns.filter(r=>active(r)&&visibleActivityRun(r)):[];
    for(const run of runs.sort((a,b)=>(a.progress_started||a.created||0)-(b.progress_started||b.created||0))){
      const bot=state.bots.find(b=>b.id===run.bot_id);
      if(!bot||seen.has(bot.id)||profile(bot).archived)continue;
      seen.add(bot.id);
      const label=waiting[run.status]||String(run.task_title||run.prompt||'').replace(/\s+/g,' ').trim().slice(0,90)||'Working';
      items.push({id:run.id,bot_id:bot.id,chat_id:run.chat_id||'',name:bot.name||'Bot',avatar:portrait(bot),label,started:run.progress_started||run.created||0});
    }
    const reducedMotion=state.general.reduced_motion===true,key=JSON.stringify([items,reducedMotion]),now=Date.now();
    // Resend each minute: the notch drops work this window stops reporting.
    if(key===syncNotchActivity.key&&now-(syncNotchActivity.sent||0)<60000)return;
    syncNotchActivity.key=key;syncNotchActivity.sent=now;
    // Older desktop clients do not have this command; the notch simply stays quiet.
    window.__TAURI__.core.invoke('set_notch_activity',{items,reducedMotion}).catch(()=>{});
  },250);
}
if(window.__KINDRED_DESKTOP?.platform==='macos')setInterval(syncNotchActivity,60000);
// Message actions live beside the bubble; their menu survives history refreshes.
const reactionChoices=[['👍','Thumbs up'],['❤️','Heart'],['😂','Laugh'],['🎉','Celebrate'],['👀','Eyes'],['🙏','Thanks'],['✅','Check'],['🤔','Thinking'],['😮','Surprised'],['😢','Sad'],['🔥','Fire'],['💯','Hundred'],['👎','Thumbs down'],['🙌','Raised hands'],['✨','Sparkles'],['💡','Idea']];
const reactionPending=new Set();
let messageActionFocus=null,messageMenu=null,messageMenuContext=null;
const replyPreview=node('div','composer-reply');replyPreview.hidden=true;replyPreview.id='composer-reply';$('composer').prepend(replyPreview);
function plainMessage(text){return markdown(text||'').textContent.replace(/\s+/g,' ').trim();}
let composerMotion=[],composerGhost=null,composerReplyChat=null,composerTransition=null;
function stopComposerMotion(){
  const transition=composerTransition;composerTransition=null;transition?.cancel();
  for(const animation of composerMotion)animation.cancel();composerMotion=[];
  composerGhost?.remove();composerGhost=null;$('composer').classList.remove('is-morphing');
}
function changeComposerReply(update,animate){
  const form=$('composer'),parts=[$('prompt'),$('composer-actions'),$('composer-hint'),$('send')];
  const before=form.getBoundingClientRect(),paintHeight=form.querySelector('.composer-resize-surface')?.getBoundingClientRect().height||before.height,positions=parts.map(n=>n.getBoundingClientRect());
  const quoteBounds=replyPreview.getBoundingClientRect(),quoteOpacity=getComputedStyle(replyPreview).opacity;
  const outgoing=!replyPreview.hidden?replyPreview.cloneNode(true):null;
  stopComposerMotion();update();resizeComposer();
  if(!animate||!composerMotionAllowed())return;
  const desktop=!document.documentElement.hasAttribute('data-mobile')&&window.__KINDRED_MOBILE_PLATFORM!=='ios';
  const after=form.getBoundingClientRect(),duration=desktop?240:320,easing='cubic-bezier(.22,1,.36,1)';
  const play=(n,frames,ms=duration)=>{const a=n.animate(frames,{duration:ms,easing,fill:'forwards'});composerMotion.push(a);return a;};
  if(Math.abs(before.height-after.height)<1)return;
  form.classList.add('is-morphing');
  const surface=desktop&&form.querySelector('.composer-resize-surface');
  const resize=surface?play(surface,[{transform:`scaleY(${paintHeight/surface.offsetHeight})`},{transform:'none'}]):play(form,[{height:before.height+'px'},{height:after.height+'px'}]);
  for(let i=0;i<parts.length;i++){
    const end=parts[i].getBoundingClientRect(),dx=positions[i].left-end.left,
      dy=(positions[i].top-before.bottom)-(end.top-form.getBoundingClientRect().bottom);
    play(parts[i],[{transform:`translate(${dx}px,${dy}px)`},{transform:'translate(0,0)'}]);
  }
  if(!replyPreview.hidden)play(replyPreview,[{opacity:outgoing?quoteOpacity:0,transform:'translateY(7px)'},{opacity:1,transform:'translateY(0)'}]);
  else if(outgoing){
    outgoing.removeAttribute('id');outgoing.removeAttribute('aria-label');outgoing.setAttribute('aria-hidden','true');outgoing.inert=true;
    outgoing.classList.add('composer-reply-ghost');
    outgoing.style.cssText=`left:${quoteBounds.left-before.left-1}px;width:${quoteBounds.width}px;bottom:${before.bottom-quoteBounds.bottom-1}px`;
    form.append(outgoing);composerGhost=outgoing;
    play(outgoing,[{opacity:quoteOpacity,transform:'translateY(0)'},{opacity:0,transform:'translateY(5px)'}],150);
  }
  composerTransition=trackMotion(resize,duration,()=>stopComposerMotion());
}
// Content edits and viewport changes need their natural dimensions immediately.
$('prompt').addEventListener('input',stopComposerMotion);
window.addEventListener('resize',stopComposerMotion);
function renderReplyDraft(){
  if(questionComposerMode()){replyPreview.hidden=true;$('composer').classList.remove('is-replying');replyPreview.dataset.key='';syncQuestionComposer();return;}
  const chatId=composerChatId(),quote=state.replyDrafts.get(chatId);
  if(quote)$('prompt').setAttribute('data-placeholder','Reply…');
  else $('prompt').setAttribute('data-placeholder','Message '+(state.chat?.name||state.bot?.name||'your bot'));
  const key=JSON.stringify([chatId,quote]);if(replyPreview.dataset.key===key)return;replyPreview.dataset.key=key;
  const animate=composerReplyChat===chatId;composerReplyChat=chatId;
  changeComposerReply(()=>{
  $('composer').classList.toggle('is-replying',!!quote);
  replyPreview.replaceChildren();replyPreview.hidden=!quote;if(!quote)return;
  const name=quote.sender==='user'?'you':state.chat?.participants?.find(p=>p.id===quote.sender)?.name||state.bots.find(b=>b.id===quote.sender)?.name||'this message';
  const excerpt=node('span','composer-reply-text',quote.excerpt?'“'+quote.text+'”':quote.text);excerpt.title=quote.excerpt||quote.text;
  replyPreview.classList.toggle('is-passage',!!quote.excerpt);
  replyPreview.setAttribute('aria-label',(quote.excerpt?'Replying to a passage from ':'Replying to ')+name);replyPreview.append(icon('reply',15),excerpt,iconButton('close','Cancel reply',()=>{state.replyDrafts.delete(composerChatId());renderReplyDraft();$('prompt').focus({preventScroll:true});}));
  },animate);
}
function startMessageReply(chatId,message,passage=''){
  if(composerChatId()!==chatId)return;
  if(questionComposerMode())leaveQuestionComposer();
  const draft={seq:message.seq,sender:message.sender,text:(passage||plainMessage(message.text)).slice(0,500)};
  if(passage)draft.excerpt=passage;
  state.replyDrafts.set(chatId,draft);
  closeMessageMenu();hideSelectionReply();getSelection()?.removeAllRanges();renderReplyDraft();$('prompt').focus({preventScroll:true});
}
// Selecting part of a message offers a reply to just that passage: a small
// button above the selection, and the same choice on right-click.
const PASSAGE_LIMIT=2000;
let selectionReply=null,selectionReplyTarget=null,selectionPointerDown=false,selectionFrame=0;
function selectedPassage(){
  const selection=getSelection();if(!selection?.rangeCount||selection.isCollapsed)return null;
  const range=selection.getRangeAt(0),element=n=>n?.nodeType===1?n:n?.parentElement;
  const start=element(range.startContainer),text=start?.closest('.message-text-content')||start?.closest('.message-bubble');
  const group=text?.closest('.message-group[data-message]');
  if(!group||!$('content').contains(group)||!text.contains(range.endContainer)||start.closest('.message-quote,.message-reactions'))return null;
  if(!group.querySelector('[data-message-action="reply"]'))return null;
  const chatId=composerChatId(),message=conversationHistory(chatId).messages?.find(m=>String(m.seq)===group.dataset.message);
  if(!message||currentConversationId()!==chatId)return null;
  let passage=selection.toString().replace(/[ \t]+\n/g,'\n').replace(/\n{3,}/g,'\n\n').trim();if(!passage)return null;
  if(passage.length>PASSAGE_LIMIT)passage=passage.slice(0,PASSAGE_LIMIT-1).trimEnd()+'…';
  return {chatId,message,passage,range,group};
}
function hideSelectionReply(){selectionReplyTarget=null;if(selectionReply){selectionReply.classList.remove('visible');selectionReply.hidden=true;}}
function syncSelectionReply(){
  const found=!selectionPointerDown&&matchMedia('(hover:hover) and (pointer:fine)').matches?selectedPassage():null;
  if(!found){hideSelectionReply();return;}
  selectionReplyTarget=found;
  if(!selectionReply){
    selectionReply=button('',()=>{const target=selectionReplyTarget;if(target)startMessageReply(target.chatId,target.message,target.passage);},'selection-reply');
    selectionReply.append(icon('reply',14),node('span','','Reply'));selectionReply.setAttribute('aria-label','Reply to selection');
    // Keep the text selected while the button is pressed.
    selectionReply.addEventListener('pointerdown',e=>e.preventDefault());
    document.body.append(selectionReply);
  }
  const box=found.range.getBoundingClientRect(),area=$('content').getBoundingClientRect();
  if(box.bottom<area.top||box.top>area.bottom){hideSelectionReply();return;}
  selectionReply.hidden=false;
  const width=selectionReply.offsetWidth,height=selectionReply.offsetHeight;
  const top=box.top-height-8>=area.top+4?box.top-height-8:Math.min(box.bottom+8,area.bottom-height-4);
  selectionReply.style.left=Math.max(8,Math.min(innerWidth-width-8,box.left+box.width/2-width/2))+'px';
  selectionReply.style.top=Math.max(8,top)+'px';
  requestAnimationFrame(()=>selectionReply?.classList.toggle('visible',!selectionReply.hidden));
}
function scheduleSelectionReply(){if(!selectionFrame)selectionFrame=requestAnimationFrame(()=>{selectionFrame=0;syncSelectionReply();});}
document.addEventListener('selectionchange',scheduleSelectionReply);
$('content').addEventListener('pointerdown',e=>{if(e.button===0){selectionPointerDown=true;hideSelectionReply();}});
document.addEventListener('pointerup',()=>{if(selectionPointerDown){selectionPointerDown=false;scheduleSelectionReply();}});
document.addEventListener('pointercancel',()=>{selectionPointerDown=false;});
$('content').addEventListener('scroll',scheduleSelectionReply,{passive:true});window.addEventListener('resize',scheduleSelectionReply);
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&selectionReplyTarget)hideSelectionReply();});
$('content').addEventListener('contextmenu',e=>{
  const found=selectedPassage();if(!found||e.target.closest?.('.message-group')!==found.group||e.target.closest('a,img,video,input,textarea'))return;
  e.preventDefault();hideSelectionReply();
  showConversationMenu('Selection actions',found.group,e.clientX,e.clientY,[
    ['Reply to selection',()=>startMessageReply(found.chatId,found.message,found.passage),'reply'],
    ['Copy',()=>copyText(found.passage),'copy'],
  ]);
});
// Find a quoted passage in rendered text, ignoring whitespace and formatting.
function passageRange(root,passage){
  const wanted=String(passage||'').replace(/…$/,'').replace(/\s+/g,'');if(!root||!wanted)return null;
  const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT),map=[];let flat='';
  for(let n=walker.nextNode();n;n=walker.nextNode())for(let i=0;i<n.data.length;i++)if(!/\s/.test(n.data[i])){flat+=n.data[i];map.push([n,i]);}
  const at=flat.indexOf(wanted);if(at<0)return null;
  const range=document.createRange(),[startNode,startOffset]=map[at],[endNode,endOffset]=map[at+wanted.length-1];
  range.setStart(startNode,startOffset);range.setEnd(endNode,endOffset+1);return range;
}
let passageHighlightTimer;
function highlightPassage(target,passage){
  if(!passage||!globalThis.Highlight||!CSS.highlights)return;
  const range=passageRange(target.querySelector('.message-text-content')||target.querySelector('.message-bubble'),passage);if(!range)return;
  clearTimeout(passageHighlightTimer);CSS.highlights.set('kindred-passage',new Highlight(range));
  const box=range.getBoundingClientRect(),area=$('content').getBoundingClientRect();
  if(box.top<area.top+40||box.bottom>area.bottom-40)$('content').scrollTop+=box.top+box.height/2-(area.top+area.height/2);
  passageHighlightTimer=setTimeout(()=>CSS.highlights.delete('kindred-passage'),2400);
}
function messageActions(chatId,message){
  let copyResetTimer;
  const actions=node('div','message-actions');actions.setAttribute('role','toolbar');actions.setAttribute('aria-label','Message actions');
  const react=iconButton('smile','React to message',()=>openMessageMenu(chatId,message,'react')),
    reply=iconButton('reply','Reply to message',()=>startMessageReply(chatId,message)),
    copy=iconButton('copy','Copy message',async()=>{
      await copyText(message.text);clearTimeout(copyResetTimer);copy.replaceChildren(icon('check'));copy.title='Copied';copy.setAttribute('aria-label','Copied');
      copyResetTimer=setTimeout(()=>{if(copy.isConnected){copy.replaceChildren(icon('copy'));copy.title='Copy message';copy.setAttribute('aria-label','Copy message');}},1600);
    });
  for(const [control,name] of [[react,'react'],[reply,'reply'],[copy,'copy']]){control.dataset.messageFocus=name;control.dataset.messageAction=name;}
  for(const control of [react]){control.setAttribute('aria-haspopup','menu');control.setAttribute('aria-expanded',String(messageMenuContext?.chatId===chatId&&messageMenuContext.seq===message.seq&&messageMenuContext.kind===control.dataset.messageAction));}
  const created=new Date(Number(message.created)*1000);
  if(Number.isFinite(created.getTime())){
    const timestamp=node('time','message-action-time',clock(message.created));timestamp.dateTime=created.toISOString();
    timestamp.title=created.toLocaleString(undefined,{timeZone:botTimezone(),dateStyle:'full',timeStyle:'long'});timestamp.setAttribute('aria-label',timestamp.title);
    actions.append(timestamp);
  }
  actions.append(react,reply,copy);
  return actions;
}
// Pin the toolbar to the bubble's top inner corner. A bubble narrower than the
// toolbar keeps it flush with the bubble's outer edge, over the empty side.
function placeMessageActions(group){
  const row=group?.querySelector(':scope>.message-row.has-message-actions'),anchor=row?.querySelector(':scope>.message-actions-anchor');
  const pill=anchor?.firstElementChild,bubble=row?.querySelector(':scope>.message-bubble,:scope>.question-card');
  if(!pill||!bubble||getComputedStyle(pill).position!=='absolute')return;
  const a=anchor.getBoundingClientRect(),b=bubble.getBoundingClientRect(),width=pill.offsetWidth,inset=12;
  const user=row.classList.contains('user')&&window.KindredChatLayout.get()==='dock';
  let left=user?b.left+inset:b.right-inset-width;
  if(width+inset*2>b.width)left=user?b.right-width:b.left;
  pill.style.right='auto';pill.style.left=Math.round(left-a.left)+'px';
}
$('content').addEventListener('pointerover',e=>placeMessageActions(e.target.closest?.('.message-group')));
$('content').addEventListener('focusin',e=>placeMessageActions(e.target.closest?.('.message-group')));
function closeMessageMenu(restore=false){
  const old=messageMenuContext;messageMenu?.remove();messageMenu=null;messageMenuContext=null;
  for(const n of document.querySelectorAll('.message-menu-open'))n.classList.remove('message-menu-open');
  for(const n of document.querySelectorAll('.message-actions [aria-expanded]'))n.setAttribute('aria-expanded','false');
  if(restore&&old)setTimeout(()=>{if(composerChatId()===old.chatId)$('content').querySelector('[data-message="'+old.seq+'"] [data-message-action="'+old.kind+'"]')?.focus({preventScroll:true});},0);
}
function positionMessageMenu(){
  if(!messageMenuContext)return;
  const {chatId,seq,kind}=messageMenuContext;
  const group=$('content').querySelector('[data-message="'+seq+'"]'),anchor=group?.querySelector('[data-message-action="'+kind+'"]');
  if(composerChatId()!==chatId||!anchor){closeMessageMenu();return;}
  group.classList.add('message-menu-open');anchor.setAttribute('aria-expanded','true');
  const r=anchor.getBoundingClientRect(),bounds=messageMenu.getBoundingClientRect();
  messageMenu.style.left=Math.max(8,Math.min(r.left,innerWidth-bounds.width-8))+'px';
  messageMenu.style.top=Math.max(8,r.bottom+bounds.height+8<=innerHeight?r.bottom+7:r.top-bounds.height-7)+'px';
}
function openMessageMenu(chatId,message,kind){
  if(messageMenuContext?.seq===message.seq&&messageMenuContext.kind===kind){closeMessageMenu();return;}
  closeMessageMenu();messageMenuContext={chatId,seq:message.seq,kind};
  messageMenu=node('div','message-action-menu '+(kind==='react'?'emoji-menu':''));messageMenu.setAttribute('role','menu');messageMenu.setAttribute('aria-label',kind==='react'?'Choose a reaction':'Message options');
  if(kind==='react')for(const [emoji,label] of reactionChoices){
    const item=button(emoji,async()=>{await setMessageReaction(chatId,message.seq,emoji);closeMessageMenu(true);},'emoji-choice');
    item.title=label;item.setAttribute('aria-label',label);item.setAttribute('role','menuitemradio');item.setAttribute('aria-checked',String(message.reactions?.some(r=>r.user&&r.emoji===emoji)||false));messageMenu.append(item);
  }
  messageMenu.addEventListener('keydown',e=>{
    if(e.key==='Escape'){e.preventDefault();e.stopPropagation();closeMessageMenu(true);return;}
    const items=[...messageMenu.querySelectorAll('button')],at=items.indexOf(document.activeElement),step=kind==='react'?4:1;
    let next;if(e.key==='Home')next=0;else if(e.key==='End')next=items.length-1;else if(e.key==='ArrowRight')next=at+1;else if(e.key==='ArrowLeft')next=at-1;else if(e.key==='ArrowDown')next=at+step;else if(e.key==='ArrowUp')next=at-step;
    if(next!==undefined){e.preventDefault();items[(next+items.length)%items.length].focus();}
    if(e.key==='Tab')closeMessageMenu(true);
  });
  messageMenu.classList.toggle('keyboard-open',lastMenuInput==='keyboard');
  document.body.append(messageMenu);positionMessageMenu();messageMenu.querySelector('button')?.focus({preventScroll:true});
}
async function setMessageReaction(chatId,seq,emoji){
  const key=chatId+':'+seq;if(reactionPending.has(key))return;reactionPending.add(key);
  const entry=chatHistory.get(chatId),message=entry?.messages.find(m=>m.seq===seq),mine=message?.reactions?.find(r=>r.user)?.emoji;
  const selected=mine===emoji?null:emoji;
  try{
    await api('/chats/'+chatId+'/messages/'+seq+'/reaction','PUT',{emoji:selected});
    if(message){message.reactions=(message.reactions||[]).filter(r=>!r.user);if(selected)message.reactions.push({user:true,emoji:selected});}
    state.chatKey='';if(currentConversationId()===chatId)await renderChat(true,'cached');
  }finally{reactionPending.delete(key);}
}
function messageReactions(chatId,message){
  const badges=node('div','message-reactions'),groups=new Map();
  for(const r of message.reactions){if(!groups.has(r.emoji))groups.set(r.emoji,[]);groups.get(r.emoji).push(r);}
  for(const [emoji,people] of groups){
    const mine=people.some(r=>r.user),names=people.map(r=>r.user?'You':r.name||state.bots.find(b=>b.id===r.bot_id)?.name||'Bot');
    const badge=button('',()=>setMessageReaction(chatId,message.seq,emoji),'reaction-badge'+(mine?' own-reaction':''));badge.append(node('span','',emoji));if(people.length>1)badge.append(node('span','reaction-count',people.length));
    badge.title=names.join(', ')+' reacted '+emoji;badge.setAttribute('aria-label',(mine?'Remove your':'React with')+' '+emoji+' · '+badge.title);badge.setAttribute('aria-pressed',String(mine));badge.dataset.messageFocus='reaction-'+reactionChoices.findIndex(r=>r[0]===emoji);badges.append(badge);
  }
  return badges;
}
function quotedMessage(chatId,quote){
  const jump=button('',()=>jumpToMessage(chatId,quote.seq,quote.excerpt),'message-quote'+(quote.excerpt?' is-passage':''));jump.setAttribute('aria-label',(quote.excerpt?'View passage from ':'View message from ')+quote.author);
  const content=node('span','message-quote-content');content.append(node('strong','',quote.author),node('span','',quote.excerpt?'“'+quote.excerpt+'”':plainMessage(quote.text)));
  jump.append(icon('reply',15),content);return jump;
}
function syncQuotedHighlight(){
  const area=$('content'),value=quoteHighlight;
  const target=value&&value.token===state.token&&value.chatId===currentConversationId()
    ?area.querySelector('[data-message="'+CSS.escape(String(value.seq))+'"]'):null;
  for(const row of area.querySelectorAll('.quoted-highlight'))if(row!==target)row.classList.remove('quoted-highlight');
  target?.classList.add('quoted-highlight');
}
function cancelQuotedNavigation(){
  quoteNavigation++;quoteRequest?.abort();quoteRequest=null;clearTimeout(quoteHighlightTimer);quoteHighlight=null;syncQuotedHighlight();
}
async function jumpToMessage(chatId,seq,passage=''){
  closeMessageMenu();if(currentConversationId()!==chatId)return;
  cancelQuotedNavigation();
  const revision=quoteNavigation,token=state.token,entry=conversationHistory(chatId),request=new AbortController();quoteRequest=request;
  const current=()=>revision===quoteNavigation&&token===state.token&&currentConversationId()===chatId&&chatHistory.get(chatId)===entry;
  const find=()=>$('content').querySelector('[data-message="'+CSS.escape(String(seq))+'"]');
  let target=find();
  if(!target){
    // Serialize against polling/paging; a late response must not replace the
    // window chosen by a newer quote, a different chat, or Latest messages.
    if(entry.pending)try{await entry.pending;}catch{/* The explicit jump can retry independently of a failed poll. */}
    if(!current())return;
    const pending=(async()=>{
      const data=await messagePage(entry,{before:seq,inclusive:true},request.signal);
      if(!current())return;
      if(!data.messages.some(message=>String(message.seq)===String(seq)))return;
      // Near the beginning of a chat, the preceding page may contain only
      // one or two rows. Fill the remaining window before painting so an
      // immediate edge load does not reflow the destination a second time.
      if(data.messages.length<CHAT_PAGE_SIZE&&data.page?.has_after){
        const newer=await messagePage(entry,{after:data.messages.at(-1).seq,limit:CHAT_PAGE_SIZE-data.messages.length},request.signal);
        if(!current())return;
        data.messages=[...new Map([...data.messages,...newer.messages].map(message=>[message.seq,message])).values()];
        data.page={...data.page,has_after:!!newer.page?.has_after};
      }
      chatScroll.follow=false;chatScroll.anchor=null;acceptHistoryPage(entry,data);state.chatKey='';
      await renderChat(true,'page',request.signal);
    })();
    entry.pending=pending;
    try{await pending;}catch(error){if(current())throw error;return;}
    finally{if(entry.pending===pending)entry.pending=null;}
    if(!current())return;
    target=find();
  }
  if(!target){notice('The original message is unavailable.',true);return;}
  revealActivityItem(target);
  const progressKey=target.closest('[data-task-commentary]')?.dataset.taskCommentary||target.closest('[data-task-commentary-block]')?.dataset.taskCommentaryBlock||target.closest('[data-progress-group]')?.dataset.progressGroup;
  if(progressKey){
    const group=$('content').querySelector('[data-progress-group="'+CSS.escape(progressKey)+'"]');
    if(group){
      (entry.progressOpen??=new Set()).add(progressKey);entry.progressClosed?.delete(progressKey);
      cancelProgressCompletion(group);group.querySelector('.summary-progress-disclosure')?.revealDisclosure?.();
      setTaskCommentaryExpanded(progressKey,true,false);
    }
  }
  const drawer=target.closest('.task-connector-drawer');if(drawer){(entry.taskConnectorOpen??=new Set()).add(drawer.dataset.taskConnectorDrawer);drawer.revealDisclosure?.();}
  const recovery=target.closest('.task-recovery-history')||target.querySelector('.task-recovery-history');if(recovery)recovery.open=true;
  const folded=target.closest('.failure-stack-earlier');if(folded)folded.open=true;
  const stack=target.matches('.connector-stack-group')?target.querySelector('.connector-stack'):target.closest('.connector-stack');
  if(stack){stack.revealDisclosure();conversationHistory(chatId).openConnectorStacks?.add(stack.dataset.connectorStack);}
  const call=target.querySelector('.connector-call');if(call){call.revealDisclosure();conversationHistory(chatId).openConnectorCalls?.add(target.querySelector('[data-connector-artifact]')?.dataset.connectorArtifact);}
  chatScroll.follow=false;target.scrollIntoView({block:'center',behavior:'instant'});target.focus({preventScroll:true});captureChatAnchor();
  // The destination is reader-owned state. Loading the adjacent page can
  // replace its row; retain the cue by message identity until its timer ends.
  const highlight={chatId,seq,token};quoteHighlight=highlight;syncQuotedHighlight();
  quoteHighlightTimer=setTimeout(()=>{if(quoteHighlight===highlight){quoteHighlight=null;syncQuotedHighlight();}},1600);
  highlightPassage(target,passage);
}
document.addEventListener('pointerdown',e=>{if(!e.target.closest('.message-action-menu,.message-actions'))closeMessageMenu();});
$('content').addEventListener('scroll',()=>positionMessageMenu());window.addEventListener('resize',()=>positionMessageMenu());
initDesktopChrome();
initPaneResizing();

new MutationObserver(()=>{if(questionComposerMode()||$('composer').dataset.attachmentsBlocked==='true')syncQuestionComposer();}).observe($('send'),{attributes:true,attributeFilter:['disabled']});
dictationUI=createDictationUI({openSettings:()=>void openSettingsSection('.dictation-settings'),editor:$("prompt"),send:$("send"),composer:$("composer"),api,nativeInvoke,chatId:composerChatId,hasFiles:()=>!!pendingFiles.get(composerChatId())?.length,filesReady:()=>!!questionComposerMode()||pendingAttachmentsReady(),notice,icon,openrouterConfigured:()=>state.connections?.openrouter_configured===true,accountId:()=>{try{return JSON.parse(sessionStorage.getItem('kindred-signin-identity')||'{}').profileId||window.__KINDRED_INITIAL_PROFILE||'legacy';}catch{return 'legacy';}}});
voiceUI=createVoiceUI({api,composer:$("composer"),editor:$("prompt"),send:$("send"),bot:()=>state.bot,chatId:composerChatId,icon,avatar:b=>character(b.profile,36),notice,openSettings:page=>page==='voice'?openSettingsSection('.voice-settings'):openSettings(page),cancelDictation:()=>dictationUI.cancel(),microphone:()=>dictationUI.microphone(),onEnded:()=>void refresh(true)});
$("composer").addEventListener("kindred-voice-layout",()=>updateComposerLayout());

function workflowOptions(chatId,panel){return {
 onReady:animateWorkflowDetails,
 onRespond:async input=>{const saved=await api('/chats/'+encodeURIComponent(chatId)+'/panels/'+encodeURIComponent(panel.id)+'/respond','POST',input);void perform(()=>refresh());return saved;},
 avatar:(id,name)=>{const b=state.bots.find(b=>b.id===id);return b?buddy(b,22):node('span','workflow-initial',name.slice(0,1));},
 onChat:async id=>{const c=state.chats.find(c=>c.id===id);if(c)await chooseChat(c);else notice('This conversation is no longer available.');},
 onMonitor:()=>openSettings('routines'),
 fileCard:file=>{const holder=node('div');renderAttachments(holder,[file]);return holder;}
};}

function animateWorkflowDetails(root){for(const details of root.querySelectorAll('.workflow-details')){const body=node('div','chat-disclosure-body');for(const child of [...details.children])if(child.tagName!=='SUMMARY')body.append(child);details.append(body);animateChatDisclosure(details,body);}}

async function decisionsConnection() {
  const row=accountCard({name:'OpenAI API',kind:'api'}),root=row.body;
  row.card.dataset.provider='openai-api';row.card.classList.add('decisions-connection');
  root.append(node('p','muted small','API key for Live Voice and Decisions browser tasks.'));
  const status=node('p','muted small');status.setAttribute('role','status');
  const key=field('API key','','input',{type:'password',autocomplete:'off',placeholder:'Paste your OpenAI API key'}),actions=node('div','row-actions');
  key.input.spellcheck=false;key.input.autocapitalize='off';
  const paint=result=>{
    const serverKey=result.source==='environment';
    row.status(result.configured,serverKey?'Server key':result.configured?'Key saved':'Not set up');
    status.textContent=result.last_error?'Last browser task failed: '+result.last_error:'';
    key.input.placeholder=serverKey?'Paste your own key to use it instead':result.configured?'Saved · paste a replacement key':'Paste your OpenAI API key';
    remove.hidden=!result.configured||serverKey;
  };
  const save=button('Save key',async()=>{
    if(!key.input.value.trim()){status.textContent='Paste your API key first.';return;}
    const value=key.input.value;key.input.value='';save.disabled=true;remove.disabled=true;
    try{paint(await api('/connections/decisions','POST',{key:value}));void voiceUI.init();}
    catch(e){status.textContent=e.message;}
    finally{save.disabled=false;remove.disabled=false;}
  },'outline-button');
  const remove=button('Disconnect',async()=>{
    if(!confirm('Remove the OpenAI API key? Voice calls and Decisions browser tasks will stop using it.'))return;
    save.disabled=true;remove.disabled=true;
    try{paint(await api('/connections/decisions','DELETE'));void voiceUI.init();}catch(e){status.textContent=e.message;}
    finally{save.disabled=false;remove.disabled=false;}
  },'subtle-button');remove.hidden=true;
  actions.append(save,remove,button('Usage',()=>openProviderUsage({id:'openai-api',name:'OpenAI API',kind:'api'})));root.append(status,key.label,actions);
  try{paint(await api('/connections/decisions'));}catch(e){row.status(false,'Unavailable');status.textContent=e.message;}
  return row.card;
}

installMobileNavigation({
 inputAvailabilityChanged:updateDesktopState,
 route:()=>({key:currentConversationId()+'|'+screenBotId(),target:$('app').hidden||document.querySelector('.artifact-studio')||!$('details-panel').hidden?'none':!$('computer-panel').hidden?(document.documentElement.dataset.iosComputer==='overlay'||$('computer-panel').classList.contains('expanded')?'bot-chat':'none'):document.documentElement.dataset.iosLayout==='compact'&&!$('app').classList.contains('sidebar-open')&&state.bot?'chat-list':'none'}),
 back:target=>{saveDraft();captureChatAnchor();if(target==='bot-chat'){leaveControlPane();state.desktopNavigationHidden=true;state.desktopNavigationBot=screenBotId();state.desktopNavigationExpanded=$('computer-panel').classList.contains('expanded');$('computer-panel').hidden=true;$('computer-panel').inert=true;renderControlNotice(true);}else $('app').classList.add('sidebar-open');},
 resized:()=>{
   computerPasteRevision++;
   // Keep the pre-resize message anchor; measuring after reflow loses its offset.
   // End a held pointer at its last validated position before refitting. Do not
   // send a new press or replay the interrupted click after the geometry changes.
   const rfb=state.rfb,keyboard=rfb?._keyboard;
   // Cancel a deferred AltGr modifier before releasing held keys; flushing that
   // pending sequence would synthesize a new Control press during the resize.
   if(keyboard?._altGrArmed){keyboard._altGrArmed=false;clearTimeout(keyboard._altGrTimeout);}
   keyboard?._allKeysUp();if(rfb?._mouseMoveTimer!=null){clearTimeout(rfb._mouseMoveTimer);rfb._mouseMoveTimer=null;}
   if(rfb?._mouseButtonMask&&rfb._mousePos){
     const prior=state.desktopInputTransform,current=rfb._display,viewport=current?._viewportLoc;
     let {x,y}=rfb._mousePos;
     if(prior?.rfb===rfb&&viewport&&current.scale>0){x=(x/prior.scale+prior.x-(viewport.x||0))*current.scale;y=(y/prior.scale+prior.y-(viewport.y||0))*current.scale;}
     rfb._handleMouseButton(x,y,0);
   }
   finishComputerTransition();refitComputer();restoreChatPosition();resizeComposer();
 },
 computerGeometryValid:()=>{
   const canvas=$('desktop').querySelector('canvas:not(.desktop-glass)');if(!canvas||$('computer-panel').hidden||!state.desktopConnected)return true;
   const display=state.rfb?._display,rect=canvas.getBoundingClientRect(),viewport=display?._viewportLoc;
   // noVNC maps client offsets through this scale and viewport, rather than
   // backing-store pixels (which can differ with device pixel ratio).
   const valid=!!viewport&&Number.isFinite(display.scale)&&display.scale>0&&rect.width>0&&rect.height>0&&Math.abs(rect.width-display.scale*viewport.w)<1&&Math.abs(rect.height-display.scale*viewport.h)<1;
   if(valid)state.desktopInputTransform={rfb:state.rfb,scale:display.scale,x:viewport.x||0,y:viewport.y||0};
   return valid;
 }
});

// Search destinations reuse the exact-message reader, including its stale-request
// guards. Drafts and conversation anchors remain owned by chooseBot/chooseChat.
let searchReturnContext=null;
const searchReturn=button('Back to results',()=>{
  if(searchReturnContext?.token!==state.token)return;
  navigationSearch.resume();
},'navigation-search-return');
searchReturn.hidden=true;document.querySelector('.conversation-history').prepend(searchReturn);
function syncSearchReturn(){
  const valid=searchReturnContext?.token===state.token&&searchReturnContext?.chatId===currentConversationId();
  searchReturn.hidden=!valid;
  if(searchReturnContext?.token!==state.token)searchReturnContext=null;
}
async function openMessageSearchResult(match,token){
  if(token!==state.token)return;
  const bot=match.chat_id.startsWith('dm-')?state.bots.find(b=>'dm-'+b.id===match.chat_id):null;
  const chat=state.chats.find(c=>c.id===match.chat_id);
  if(bot)await chooseBot(bot);else if(chat)await chooseChat(chat);else{notice('This conversation is no longer available.');return;}
  if(token!==state.token||currentConversationId()!==match.chat_id)return;
  await jumpToMessage(match.chat_id,match.seq);
  if(token!==state.token||currentConversationId()!==match.chat_id)return;
  searchReturnContext={token,chatId:match.chat_id};syncSearchReturn();
}
async function searchConversationMessages(query,{signal}){
  const token=state.token;
  const local=api('/messages/search?q='+encodeURIComponent(query),'GET',undefined,{signal});
  const requests=[local];
  if(state.chats.some(c=>c.shared&&!c.archived))requests.push(api('/server-chats/search?q='+encodeURIComponent(query),'GET',undefined,{signal}));
  const results=await Promise.allSettled(requests);
  if(token!==state.token||signal.aborted)return [];
  const failures=results.filter(result=>result.status==='rejected'),sources=results.filter(result=>result.status==='fulfilled').map(result=>result.value);
  const denied=failures.find(result=>[401,403].includes(result.reason?.status));
  if(denied||!sources.length)throw (denied||failures[0]).reason;
  const combined=sources.flatMap(source=>source.matches||[]).sort((a,b)=>b.created-a.created||b.seq-a.seq),matches=combined.slice(0,32);
  const items=matches.flatMap(match=>{
    const bot=state.bots.find(b=>'dm-'+b.id===match.chat_id),chat=state.chats.find(c=>c.id===match.chat_id);
    if(bot?profile(bot).archived:!chat||chat.archived)return [];
    const title=bot?.name||channelTitle(chat),sender=match.sender==='user'||match.sender===chat?.me?'You':state.bots.find(b=>b.id===match.sender)?.name||chat?.participants?.find(p=>p.id===match.sender)?.name||title;
    return [{id:'message:'+match.chat_id+':'+match.seq,title,subtitle:(sender===title?'':sender+' · ')+new Date(match.created*1000).toLocaleString(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}),excerpt:match.excerpt,group:'Recent messages',bot,chat,run:()=>openMessageSearchResult(match,token)}];
  });
  return {items,status:failures.length?'Some messages could not be searched. Showing the available results.':(combined.length>32||sources.some(source=>source.limited))?'Showing recent matches. Add a more specific phrase to narrow the results.':items.length?'': 'No matching recent messages.'};
}

// The same preview carries the current task and pending decision into
// search and Details, even when the sidebar is collapsed to its rail.
function conversationSummary(kind,id){
  const row=document.querySelector('.sidebar [data-sidebar-kind="'+kind+'"][data-sidebar-id="'+CSS.escape(id)+'"] .bot-preview');
  if(!row)return {};
  return {text:(row.querySelector('.sidebar-activity-label')||row).textContent.trim(),tone:row.dataset.tone};
}
function searchConversations(){
  const conversations=[];
  for(const bot of state.bots){
    const {archived,label,description}=profile(bot);if(archived)continue;
    const {text,tone}=conversationSummary('bots',bot.id);
    conversations.push({id:'bot:'+bot.id,title:bot.name,label,subtitle:text||description||'Open conversation',tone,keywords:description,group:'Conversations',bot,run:()=>chooseBot(bot)});
  }
  for(const chat of state.chats){
    if(chat.archived||chat.id.startsWith('dm-'))continue;
    const members=chat.shared?(chat.participants||[]).map(p=>p.name):(chat.members||[]).map(id=>state.bots.find(b=>b.id===id)?.name||'Bot');
    const {text,tone}=conversationSummary('chats',chat.id);
    conversations.push({id:'chat:'+chat.id,title:channelTitle(chat),subtitle:text||members.join(', '),tone,keywords:members,group:'Conversations',chat,run:()=>chooseChat(chat)});
  }
  return conversations;
}
// Fetch the index once on the first debounced query. A slow catalog must
// never hold up message matches or reappear in another account's search.
let searchCatalog=null;
function clearSearchCatalog(){searchCatalog?.request.abort();searchCatalog=null;}
function loadSearchCatalog(){
  const token=state.token;
  if(!token||searchCatalog?.token===token)return;
  clearSearchCatalog();
  const catalog=searchCatalog={token,request:new AbortController(),items:[]};
  void api('/workspace-artifacts','GET',undefined,{signal:catalog.request.signal}).then(items=>{
    if(catalog!==searchCatalog||token!==state.token||!Array.isArray(items))return;
    const open=id=>{if(token===state.token)visitArtifact(id,false);};
    catalog.items=items.filter(item=>item?.id&&!item.archived).map(item=>artifactSearchItem(item,open));
    navigationSearch.refresh();
  }).catch(()=>{/* Conversations, actions and messages remain available offline. */});
}
navigationSearch=createNavigationSearch({shortcut:false,search:(query,options)=>{
  loadSearchCatalog();return searchConversationMessages(query,options);
 },
 getItems:()=>[
  ...searchConversations(),
  ...(searchCatalog&&searchCatalog.token===state.token?searchCatalog.items:[]),
  {id:'new-bot',title:'New bot',group:'Actions',iconName:'plus',run:()=>newBot()},
  {id:'new-chat',title:'New chat',group:'Actions',iconName:'chat',run:()=>editChat()},
  ...[['general','General'],['connections','Connections'],['bot-computer','Bot Computer'],['routines','Routines'],['skills','Skills']].map(([id,title])=>({id:'settings:'+id,title:'Settings: '+title,group:'Actions',iconName:'settings',run:()=>openSettings(id)})),
  {id:'marketplace',title:'Marketplace',group:'Actions',iconName:'marketplace',run:()=>openMarketplace()},
  {id:'artifacts',title:'Artifacts',group:'Actions',iconName:'folder',run:()=>openArtifactWorkspace()},
 ],
 // One fresh stack per hit. Moving cached nodes would strip the avatars
 // from earlier results in the same conversation.
 renderIcon:item=>{
   if(item.bot){
     const avatar=character({...portrait(item.bot),animated:false},34);
     avatar.dataset.avatarPreview='true';return avatar;
   }
   return item.chat?participantStack(item.chat):item.renderIcon?.()||icon(item.iconName||'search',19);
 },
 onOpen:()=>{clearSearchCatalog();closeIdentityMenu();$('new-menu').hidden=true;},onError:error=>notice(error.message),
});
navigationSearch.element.addEventListener('close',()=>{if(!navigationSearch.isOpen)clearSearchCatalog();});
$('search-trigger').onclick=()=>navigationSearch.open();
// Installed iOS adapters keep their native toolbar and invoke #ios-search.
// Capture before their old handler attempts to focus the hidden filter input.
if(window.__KINDRED_MOBILE_PLATFORM==='ios'){
 document.addEventListener('click',event=>{
  if(!event.target.closest?.('#ios-search'))return;
  event.preventDefault();event.stopImmediatePropagation();
  if(navigationSearch.isOpen)void navigationSearch.close();else if(!document.querySelector('dialog[open]'))navigationSearch.open();
 },true);
 window.__KINDRED_NAVIGATION_SEARCH={close:()=>navigationSearch.close()};
}


function botLibraryFile(item){return item.kind==='attachment'&&item.file.kind!=='file'?{...item.file,name:item.file.title||'Screenshot.png',mime:'image/png'}:item.file;}
function botLibraryReader(item){
 const token=state.token,file=botLibraryFile(item);
 return async(signal,onProgress)=>{
  if(state.token!==token)throw Error('Connection changed');
  const route=item.kind==='upload'?(file.shared?'/server-uploads/':'/uploads/'):item.file.kind==='file'?'/deliverables/':'/attachments/';
  const response=await fetch('/api'+route+encodeURIComponent(file.id),{headers:{Authorization:'Bearer '+token},cache:'no-store',signal});
  if(!response.ok)throw Error('This file is unavailable. Try again.');
  const blob=await responseFileBlob(response,{signal,onProgress});if(state.token!==token)throw Error('Connection changed');
  if(blob.size>8*1024*1024)throw Error('File exceeds the chat preview limit.');
  return new Blob([blob],{type:file.mime||blob.type});
 };
}
function botLibraryDownload(item){
 const token=state.token,file=botLibraryFile(item),reader=botLibraryReader(item);
 // Only deliverables have native receipt endpoints. Uploads/screenshots retain
 // browser delivery, never borrowing a receipt from a different file namespace.
 const native=item.kind==='attachment'&&item.file.kind==='file'?nativeFileDelivery(()=>state.token===token):{};
 return fileDownload(file,{getBlob:(_id,options={})=>reader(options.signal,options.onProgress),...native,downloadScope:native.nativeSave?token:token+':'+item.kind,notice});
}
async function downloadBotLibraryItem(item){
 if(item.kind==='artifact')return;
 if(item.kind==='attachment'&&item.file.kind==='file'&&window.__KINDRED_FILE_DELIVERY){await nativeInvoke('save_chat_file',{id:item.file.id});return;}
 const blob=await botLibraryReader(item)(),url=URL.createObjectURL(blob),link=node('a');
 link.href=url;link.download=botLibraryFile(item).name||'Screenshot.png';document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),10000);
}
async function botLibraryPreview(item,signal){if(item.kind==='artifact')return null;const file=botLibraryFile(item),type=chatMediaType(file);return type&&!type.video?botLibraryReader(item)(signal):null;}
async function openBotLibraryItem(item,origin){
 if(item.kind==='artifact'){visitArtifact(item.file.id,false);return;}
 const file=botLibraryFile(item),name=file.name||file.title||'File',type=chatMediaType(file),getBlob=botLibraryReader(item),download=()=>perform(()=>downloadBotLibraryItem(item));
 if(type){openChatMedia({name,type,getBlob,download,icon,origin});return;}
 const extension=name.split('.').pop().toLowerCase();
 if(!['docx','xlsx','pdf','html','htm','jsx','md','txt','csv','json'].includes(extension)){await download();return;}
 const token=state.token,getPagePreview=item.kind==='attachment'&&item.file.kind==='file'?async(signal)=>{
  if(state.token!==token)throw Error('Connection changed');
  const response=await fetch('/api/deliverables/'+encodeURIComponent(file.id)+'/preview',{headers:{Authorization:'Bearer '+token},cache:'no-store',signal});
  if(!response.ok||!response.headers.get('Content-Type')?.startsWith('application/pdf'))throw Error('Page preview unavailable');
  const blob=await response.blob();if(state.token!==token)throw Error('Connection changed');if(blob.size>32*1024*1024)throw Error('Preview exceeds limit');return blob;
 }:null;
 const {openDocumentPreview}=await import('./document-preview.js');
 const delivery=botLibraryDownload(item);
 await openDocumentPreview({card:origin,name,extension,getBlob,getPagePreview,download,createDownloadButton:delivery?()=>delivery.createButton():undefined,renderMarkdown:markdown,artifactPreview});
}

if(window.__KINDRED_DESKTOP&&!window.__KINDRED_MOBILE&&!window.__KINDRED_MOBILE_PLATFORM){
 documentReview=createDocumentReview({mount:document.querySelector('.conversation'),icon,notice,
  getContext:()=>({key:state.token+':'+currentConversationId(),enabled:!!state.token&&!$('app').hidden&&!document.querySelector('.conversation').inert&&!document.querySelector('.artifact-studio')}),
  prepare:()=>{finishComputerTransition();for(const panel of rightPanes()){panel.hidden=true;panel.inert=true;}layoutPanes();},
  beginLayout:beginChatLayoutChange,motionAllowed,returnFocus:()=>$('prompt').focus({preventScroll:true})
 });
 computerPopout=createComputerPopout({mount:$('app'),bounds:document.querySelector('.conversation-history'),composer:$('composer-area'),header:document.querySelector('.conversation-header'),sourcePanel:$('computer-panel'),icon,connect:connectComputerPopout,
  getContext:()=>{const bot=state.bots.find(b=>b.id===screenBotId());return {scope:state.token,bot,available:!!state.token&&!!bot&&!profile(bot).archived&&!profilesUI.signedOut()&&chatScreenBots().some(b=>b.id===bot.id),visible:!$('app').hidden&&!document.querySelector('.conversation').inert&&!document.querySelector('.artifact-studio')&&!pageSuspended,normalOpen:!$('computer-panel').hidden&&!$('computer-panel').inert,disabled:!!state.teaching};},
  onDetach:()=>$('computer-close').click(),onOpen:()=>perform(()=>openComputer(false,true)),returnFocus:()=>$('bot-details').focus({preventScroll:true})
 });
}
botCenter=createBotCenter({
 detailsPanel:$('details-panel'),computerPanel:$('computer-panel'),detailsContent:$('details-content'),
 getContext:()=>({bot:state.chat&&!state.chat.id.startsWith('dm-')?null:state.bot,summary:state.bot?conversationSummary('bots',state.bot.id):null,chatId:currentConversationId(),scope:state.token,tab:!$('computer-panel').hidden&&!$('computer-panel').inert?'computer':state.view==='library'?'library':'details',enabled:!!state.bot&&!['settings','artifacts'].includes(state.view)}),
 createAvatar:bot=>avatarMenu(bot),icon,
 onNavigate:tab=>tab==='computer'?perform(()=>{state.screenBotId=state.bot.id;return openComputer();}):openDetails(tab),
 onSettings:()=>openDetails('settings'),onClose:panel=>$(panel.id==='computer-panel'?'computer-close':'details-close').click(),
 readPage:(chatId,query,signal)=>api('/chats/'+encodeURIComponent(chatId)+'?'+new URLSearchParams(query),'GET',undefined,{signal}),
 seedItems:({chatId})=>[...libraryItems(chatHistory.get(chatId)?.messages||[]),...[...state.details.values()].filter(d=>d.run?.chat_id===chatId).flatMap(d=>(d.attachments||[]).map(file=>({key:'attachment:'+file.id,kind:'attachment',file,created:Number(file.created||d.run.created)||0,sender:d.run.bot_id})))],
 onOpenItem:(item,origin)=>perform(()=>openBotLibraryItem(item,origin)),onDownloadItem:item=>perform(()=>downloadBotLibraryItem(item)),createDownloadButton:(item,announcement)=>{const delivery=botLibraryDownload(item);delivery.watch(announcement);return delivery.createButton();},getPreview:botLibraryPreview,
});
for(const panel of [$('details-panel'),$('computer-panel')])followCharacterPointer(panel,()=>panel.querySelector('.bot-center-avatar .avatar-customize .character'));
syncBotCenter();

function closeAvatarMenus(){for(const menu of document.querySelectorAll('.avatar-menu.menu-open')){menu.classList.remove('menu-open');menu.querySelector('.avatar-customize')?.setAttribute('aria-expanded','false');}}
document.addEventListener('pointerdown',event=>{if(!event.target.closest('.avatar-menu'))closeAvatarMenus();});

window.addEventListener('kindred-message-style-before-change',()=>captureChatAnchor());
window.addEventListener('kindred-message-style-change',()=>{restoreChatPosition();requestAnimationFrame(restoreChatPosition);});
