import {character, setActivity} from './characters.js';

// One black silhouette grows out of the camera housing, Tuneful-style:
//  - wings: ears beside the notch while bots work (avatar left, live bars right)
//  - card:  a message blooms downward from the ears, with a short preview
//  - panel: hovering the wings lists what each working bot is doing
// The stage is centered on the notch and keeps its coordinates while the
// native window resizes, so the shape never jumps between states.
const root=document.documentElement,stage=document.querySelector('#alert'),avatarBox=document.querySelector('#avatar'),ear=document.querySelector('#ear'),count=document.querySelector('#count');
const card=document.querySelector('#card'),panel=document.querySelector('#panel'),announce=document.querySelector('#announce');
const invoke=(action,id,mode)=>window.__TAURI__.core.invoke('notch_action',{action,id:id||null,mode:mode||null});
const EAR=40,SIDE=92,ROW=40,ROWS=3,PAD=100,SWELL=3;
const systemMotion=matchMedia('(prefers-reduced-motion: reduce)');
// Reduce Motion (system or account) replaces morphs with short dissolves.
const motion=()=>!systemMotion.matches&&root.dataset.motion!=='off';
// WebKit may stop firing animation events in a background window; never wait forever.
const settle=(animation,limit)=>Promise.race([animation?.finished.catch(()=>{}),new Promise(r=>setTimeout(r,limit))]);
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
// A short phrase beside the name, and the server's own prefix removed from the preview.
const KIND={question:['asked you something'],user_action:['needs you'],approval:['needs your approval',/^Approval requested:\s*/i,'Wants to use '],reminder:['reminder',/^Reminder:\s*/i,'']};
function describe(next){
  let preview=String(next.preview||'').trim(),[phrase='',prefix,lead='']=KIND[next.kind]||[];
  if(next.kind==='run_finished'&&/^Needs help:\s*/i.test(preview)){phrase='needs help';prefix=/^Needs help:\s*/i;}
  if(prefix&&prefix.test(preview))preview=lead+preview.replace(prefix,'');
  return {phrase:phrase||(preview?'':'sent you a message.'),preview};
}

let layout={top:32,notched:true,bridge_width:176},G=null;
let view='hidden',alert=null,activity=[],timer=null,leaveTimer=null,hoverTimer=null,clockTimer=null;
let pointer=false,focused=false,closing=false,revision=0,pending=false,again=false;
let shape={hw:0,h:0,r:0},shapeRun=null,avatarRun=null,avatarAt=null,avatarKey='',rowsKey='';
const engaged=()=>pointer||focused;

// WAAPI has no spring easing. Sample a damped spring (response, damping ratio)
// so arrivals settle like AppKit/SwiftUI surfaces, with a little overshoot.
function spring(response,damping){
  const w=2*Math.PI/response,decay=damping*w,wd=w*Math.sqrt(1-damping*damping);
  return {duration:Math.log(400)/decay*1000,at:t=>{const s=t*Math.log(400)/decay;return t>=1?1:1-Math.exp(-decay*s)*(Math.cos(wd*s)+decay/wd*Math.sin(wd*s));}};
}
const ease={duration:300,at:t=>t<.5?4*t*t*t:1-Math.pow(-2*t+2,3)/2};
const quick={duration:220,at:t=>1-Math.pow(1-t,3)};
const mix=(a,b,p)=>a+(b-a)*p,round=v=>Math.round(v*100)/100;

function geometry(){
  const top=Math.max(12,+layout.top||32),bridge=Math.max(120,+layout.bridge_width||176),notched=!!layout.notched;
  const W=bridge+2*PAD,c=W/2,hw=Math.min(bridge/2+SIDE,c-8);
  root.style.setProperty('--top',top+'px');root.style.setProperty('--stage-w',W+'px');root.style.setProperty('--stage-h',(top+ROW*ROWS+30)+'px');
  root.dataset.notched=String(notched);
  return {top,bridge,notched,c,hw,
    collapsed:notched?{hw:bridge/2,h:top,r:10}:{hw:44,h:.5,r:0},
    wings:notched?{hw:bridge/2+EAR,h:top,r:10}:{hw:76,h:top+28,r:16},
    card:{hw,h:top+80,r:22},
    panel:n=>({hw,h:top+12+ROW*Math.max(1,Math.min(ROWS,n))+8,r:22}),
    earAvatar:notched?{x:c-bridge/2-EAR/2+1,y:top/2,s:20}:{x:c-76+20,y:top+14,s:20},
    earRight:notched?{x:c+bridge/2+EAR/2-1,y:top/2}:{x:c+76-22,y:top+14},
    cardAvatar:{x:c-hw+16+17,y:top+40,s:34},
    cardBox:{x:c-hw+16+34+12,y:top+8,w:2*hw-16-34-12-18,h:62},
    panelBox:{x:c-hw+10,y:top+10,w:2*hw-20}};
}
function path({hw,h,r}){
  const c=G.c,l=c-hw,right=c+hw;h=Math.max(h,.5);
  const s=Math.max(0,Math.min(8,hw,h/2));r=Math.max(0,Math.min(r,h-s,hw));
  const v=[l-s,l,s,h-r,h,l+r,right-r,right,right+s].map(round);
  return `path("M ${v[0]} 0 Q ${v[1]} 0 ${v[1]} ${v[2]} L ${v[1]} ${v[3]} Q ${v[1]} ${round(h)} ${v[5]} ${round(h)} L ${v[6]} ${round(h)} Q ${v[7]} ${round(h)} ${v[7]} ${v[3]} L ${v[7]} ${v[2]} Q ${v[7]} 0 ${v[8]} 0 Z")`;
}
// The shape animation can be interrupted at any frame; read where it is now.
function currentShape(){
  if(!shapeRun||shapeRun.animation.playState!=='running')return shape;
  const t=Math.min(1,(performance.now()-shapeRun.start)/shapeRun.duration);
  const p=shapeRun.curve.at(t),{from,to}=shapeRun;return {hw:mix(from.hw,to.hw,p),h:mix(from.h,to.h,p),r:mix(from.r,to.r,p)};
}
function morph(to,curve=ease){
  const from=currentShape();shapeRun?.animation.cancel();shapeRun=null;shape=to;stage.style.clipPath=path(to);
  if(!motion())return Promise.resolve();
  const steps=Math.max(14,Math.round(curve.duration/16));
  const frames=Array.from({length:steps+1},(_,i)=>{const p=curve.at(i/steps);return {offset:i/steps,clipPath:path({hw:mix(from.hw,to.hw,p),h:mix(from.h,to.h,p),r:mix(from.r,to.r,p)})};});
  const animation=stage.animate(frames,{duration:curve.duration,easing:'linear'});animation.finished.catch(()=>{});
  shapeRun={animation,from,to,curve,start:performance.now(),duration:curve.duration};
  return settle(animation,curve.duration+80);
}
const swollen=spec=>pointer&&!closing&&view==='card'?{hw:spec.hw+SWELL,h:spec.h+SWELL*.67,r:spec.r}:spec;
const targetShape=()=>view==='card'?swollen(G.card):view==='panel'?G.panel(activity.length):view==='wings'?G.wings:G.collapsed;

// The avatar is one element that travels between the ear and the card.
const placement=a=>`translate(${round(a.x-20)}px,${round(a.y-20)}px) scale(${round(a.s/40)})`;
function moveAvatar(to,curve=ease,visible=true){
  const from=avatarAt||to;avatarRun?.cancel();avatarAt=to;
  avatarBox.style.transform=placement(to);
  const opacity=visible?'1':'0',before=getComputedStyle(avatarBox).opacity;avatarBox.style.opacity=opacity;
  if(!motion())return;
  const steps=Math.max(14,Math.round(curve.duration/16));
  avatarRun=avatarBox.animate(Array.from({length:steps+1},(_,i)=>{const p=curve.at(i/steps);return {offset:i/steps,transform:placement({x:mix(from.x,to.x,p),y:mix(from.y,to.y,p),s:mix(from.s,to.s,p)}),opacity:String(mix(+before,+opacity,Math.min(1,i/steps*2.2)))};}),{duration:curve.duration,easing:'linear'});
  avatarRun.finished.catch(()=>{});
}
function setAvatar(profile,key){
  if(avatarKey===key&&avatarBox.firstChild)return;
  avatarKey=key;const avatar=character({...profile},40);avatarBox.replaceChildren(avatar);setActivity(avatar,'idle');
  root.style.setProperty('--accent',/^#[0-9a-f]{3,8}$/i.test(profile?.color||'')?profile.color:'#a99bff');
}
// Content drops out of / into the notch with a slight blur; dissolves only under Reduce Motion.
function reveal(element,visible,duration=220,delay=0){
  const still=!motion(),style=getComputedStyle(element),keys=still?['opacity']:['opacity','transform','filter'];
  const target=visible?{opacity:'1',transform:'none',filter:'none'}:{opacity:'0',transform:still?'none':'translateY(-3px) scale(.97)',filter:still?'none':'blur(3px)'};
  const from=Object.fromEntries(keys.map(k=>[k,style[k]])),to=Object.fromEntries(keys.map(k=>[k,target[k]]));
  element.getAnimations().forEach(a=>a.cancel());Object.assign(element.style,target);
  // A folded panel must never catch clicks meant for the card beneath it.
  if(element===panel)panel.style.pointerEvents=visible?'auto':'none';
  if(!duration)return Promise.resolve();
  return settle(element.animate([from,to],{duration,delay,fill:'backwards',easing:visible?'cubic-bezier(.2,.8,.2,1)':'cubic-bezier(.4,0,1,1)'}),duration+delay+80);
}
function place(element,box){Object.assign(element.style,{left:box.x+'px',top:box.y+'px',width:box.w+'px',...(box.h?{height:box.h+'px'}:{})});}
function placeEar(){const p=G.earRight;Object.assign(ear.style,{left:(p.x-EAR/2+2)+'px',top:(p.y-10)+'px',width:(EAR-4)+'px'});}

function elapsed(started){
  const s=Math.max(0,Math.floor(Date.now()/1000-(+started||0)));
  return s<60?s+'s':s<3600?Math.floor(s/60)+'m':Math.floor(s/3600)+'h '+Math.floor(s%3600/60)+'m';
}
function renderEar(){
  const queued=view==='card'?(alert?.queued|0):0,working=activity.length;
  ear.dataset.mode=queued?'count':working>1?'both':working?'bars':'none';
  count.textContent=queued?'+'+queued:working>1?String(working):'';
  return ear.dataset.mode!=='none';
}
function renderPanel(){
  place(panel,G.panelBox);
  const key=JSON.stringify(activity.slice(0,ROWS));if(key===rowsKey&&panel.childElementCount)return;rowsKey=key;
  panel.replaceChildren(...activity.slice(0,ROWS).map(bot=>{
    const row=document.createElement('button');row.type='button';row.className='panel-row';row.setAttribute('role','listitem');
    const face=document.createElement('span');face.className='panel-avatar';face.append(character({...bot.avatar,name:bot.name},24));
    const copy=document.createElement('span');copy.className='panel-copy';
    const name=document.createElement('span');name.className='panel-name';name.textContent=bot.name;
    const label=document.createElement('span');label.className='panel-label';label.textContent=bot.label||'Working…';
    const time=document.createElement('span');time.className='panel-time';time.dataset.started=bot.started;time.textContent=elapsed(bot.started);
    const bars=document.createElement('span');bars.className='bars';bars.style.setProperty('--accent',/^#[0-9a-f]{3,8}$/i.test(bot.avatar?.color||'')?bot.avatar.color:'#a99bff');bars.append(...[0,1,2].map(()=>document.createElement('i')));
    copy.append(name,label);row.append(face,copy,bars,time);
    row.setAttribute('aria-label',`${bot.name}: ${bot.label||'working'}, ${elapsed(bot.started)}. Open in Kindred`);
    row.onclick=event=>{event.stopPropagation();void openActivity(bot.id);};
    return row;
  }));
  clearInterval(clockTimer);clockTimer=setInterval(()=>{for(const t of panel.querySelectorAll('.panel-time'))t.textContent=elapsed(t.dataset.started);},1000);
}
function populateCard(next){
  const name=next.avatar?.name||next.title||'Kindred',{phrase:kind,preview}=describe(next);
  document.querySelector('#title').textContent=name;document.querySelector('#kind').textContent=kind;document.querySelector('#preview').textContent=preview;
  stage.setAttribute('aria-label',`${name}${kind?' '+kind:''}${preview?': '+preview:''}. Open Kindred`);
  setAvatar({...next.avatar,name},'alert:'+next.id);
  place(card,G.cardBox);
  return {name,line:`${name}${kind?' '+kind:''}${preview?': '+preview:''}`};
}
// Display geometry changed under an open surface (docking, another screen):
// snap content and silhouette to the new camera housing.
function relayout(){
  placeEar();place(card,G.cardBox);place(panel,G.panelBox);
  if(!closing){avatarRun?.cancel();avatarRun=null;avatarAt=view==='card'?G.cardAvatar:G.earAvatar;avatarBox.style.transform=placement(avatarAt);}
  shapeRun?.animation.cancel();shapeRun=null;shape=targetShape();stage.style.clipPath=path(shape);
}
function showActivityAvatar(){const lead=activity[0];if(lead)setAvatar({...lead.avatar,name:lead.name},'bot:'+lead.id+':'+(lead.avatar?.color||''));}

function hide(){
  stage.hidden=true;shapeRun?.animation.cancel();shapeRun=null;avatarRun?.cancel();avatarRun=null;
  clearInterval(clockTimer);clearTimeout(timer);clearTimeout(hoverTimer);clearTimeout(leaveTimer);
  view='hidden';alert=null;avatarKey='';rowsKey='';avatarAt=null;announce.textContent='';window.__kindredNativeHover=false;
  // A hidden window receives no pointerleave; the next surface must start unheld.
  pointer=focused=false;stage.classList.remove('hovered');
}
const lifetime=next=>String(next.preview||'').length>48?4000:3000;
function arm(){clearTimeout(timer);if(view==='card'&&alert&&!closing&&!engaged())timer=setTimeout(()=>void close().catch(()=>{}),lifetime(alert));}

// Messages bloom from the ears: sprout wings, then open downward while the
// avatar travels from the left ear into the card.
async function enterCard(next,ticket){
  const from=view;alert=next;closing=false;clearTimeout(timer);clearTimeout(hoverTimer);
  const text=populateCard(next);
  if(from==='hidden'){
    stage.hidden=false;shape=G.collapsed;stage.style.clipPath=path(G.collapsed);
    avatarAt={...G.earAvatar,s:G.earAvatar.s*.6};avatarBox.style.transform=placement(avatarAt);avatarBox.style.opacity='0';
    Object.assign(card.style,{opacity:'0'});Object.assign(panel.style,{opacity:'0'});ear.style.opacity='0';view='card';
    await invoke('present',next.id,'card');
    if(ticket!==revision)return;
    if(motion()){
      void morph(G.wings,spring(.3,.86));moveAvatar(G.earAvatar,spring(.3,.86));
      await sleep(150);if(ticket!==revision)return;
      void morph(targetShape(),spring(.46,.8));moveAvatar(G.cardAvatar,spring(.46,.8));
      void reveal(card,true,260,90);if(renderEar())void reveal(ear,true,200,140);
    }else{stage.style.clipPath=path(targetShape());moveAvatar(G.cardAvatar);void reveal(card,true,160);if(renderEar())void reveal(ear,true,160);}
  }else if(from==='card'){
    // Queued alerts exchange content inside the already open shape.
    await reveal(card,false,motion()?120:100);if(ticket!==revision)return;
    populateCard(next);await invoke('present',next.id,'card');if(ticket!==revision)return;
    if(motion()){const base=targetShape();void morph({...base,hw:base.hw+2.5,h:base.h+1.5},{duration:150,at:quick.at});setTimeout(()=>{if(ticket===revision)void morph(targetShape(),quick);},150);}
    moveAvatar(G.cardAvatar,quick);renderEar();void reveal(card,true,motion()?240:140,motion()?60:0);
  }else{
    // Wings or panel: grow the native window first, then open into the card.
    await invoke('present',next.id,'card');if(ticket!==revision)return;
    view='card';void reveal(panel,false,90);
    void morph(targetShape(),spring(.44,.8));moveAvatar(G.cardAvatar,spring(.44,.8));
    renderEar();void reveal(card,true,260,80);
  }
  announce.textContent=text.line;arm();
}
async function enterWings(ticket){
  const from=view;clearTimeout(timer);showActivityAvatar();placeEar();
  if(from==='hidden'){
    stage.hidden=false;shape=G.collapsed;stage.style.clipPath=path(G.collapsed);
    avatarAt={...G.earAvatar,s:12};avatarBox.style.transform=placement(avatarAt);avatarBox.style.opacity='0';
    card.style.opacity='0';panel.style.opacity='0';ear.style.opacity='0';view='wings';renderEar();
    await invoke('present','activity','wings');if(ticket!==revision)return;
    void morph(G.wings,spring(.36,.84));moveAvatar(G.earAvatar,spring(.36,.84));void reveal(ear,true,220,120);
  }else{
    view='wings';renderEar();
    void reveal(card,false,motion()?120:90);void reveal(panel,false,motion()?120:90);
    moveAvatar(G.earAvatar,ease);await morph(G.wings,ease);
    if(ticket!==revision||view!=='wings')return;
    void reveal(ear,true,180);await invoke('mode',null,'wings');
  }
  const lead=activity[0];stage.setAttribute('aria-label',activity.length>1?`${activity.length} bots working. Open Kindred`:`${lead?.name||'A bot'} is working. Open Kindred`);
}
async function openPanel(){
  if(view!=='wings'||!activity.length||closing)return;
  const ticket=revision;await invoke('mode',null,'panel');if(ticket!==revision||view!=='wings')return;
  view='panel';renderPanel();void morph(G.panel(activity.length),spring(.42,.82));void reveal(panel,true,220,70);
}
async function closePanel(){
  if(view!=='panel')return;
  const ticket=revision;view='wings';void reveal(panel,false,110);await morph(G.wings,ease);
  clearInterval(clockTimer);if(ticket===revision&&view==='wings')await invoke('mode',null,'wings');
}
async function collapse(ticket){
  void reveal(card,false,130);void reveal(ear,false,130);void reveal(panel,false,110);
  moveAvatar({...(view==='card'?G.cardAvatar:G.earAvatar),s:8},ease,false);
  if(motion())await morph(G.collapsed,ease);else await reveal(stage,false,140);
  if(ticket!==revision)return false;
  stage.style.opacity='';hide();return true;
}
async function close(action='dismiss',deliberate=false){
  if(view!=='card'||!alert||closing||(action==='dismiss'&&!deliberate&&engaged()))return;
  closing=true;const id=alert.id,ticket=++revision;clearTimeout(timer);
  // Open at once. The click is what brings Kindred forward, and an active
  // Kindred retires notch alerts; the destination must not wait for the fold.
  if(action==='open')void invoke('open',id).catch(()=>{});
  const handoff=action==='dismiss'&&(alert.queued|0)>0;
  if(handoff)await reveal(card,false,motion()?140:120);
  else if(action==='dismiss'&&activity.length){
    // Fold the message back into the ears that are still showing work.
    view='wings';showActivityAvatar();renderEar();void reveal(card,false,130);
    moveAvatar(G.earAvatar,ease);await morph(G.wings,ease);void reveal(ear,true,160);
  }else if(!await collapse(ticket))return;
  if(ticket!==revision)return;
  alert=null;closing=false;
  if(action!=='open')await invoke(action,id);
  if(view==='wings')await invoke('mode',null,'wings');
  await refresh();
}
async function openActivity(id){
  const ticket=++revision;
  void invoke('open_activity',id).catch(()=>{});
  if(view!=='hidden')await collapse(ticket);
  await refresh();
}

async function refresh(){
  if(pending){again=true;return;}pending=true;
  try{
    const next=await invoke('state');
    if(!next||(!next.alert&&!next.activity?.length)){
      activity=[];
      if(view!=='hidden'&&!closing){const ticket=++revision;if(await collapse(ticket))await invoke('hidden');}
      else if(view==='hidden'){alert=null;await invoke('hidden');}
      return;
    }
    // Native code hid the window (Kindred came forward); start again from the notch.
    if(view!=='hidden'&&next.visible===false&&!closing){++revision;hide();}
    const geometryChanged=JSON.stringify(layout)!==JSON.stringify(next.layout);
    layout=next.layout||layout;G=geometry();placeEar();
    root.dataset.motion=next.reduced_motion?'off':'on';
    activity=(next.activity||[]).slice(0,6);
    if(next.alert){
      if(alert?.id===next.alert.id){alert.queued=next.alert.queued|0;renderEar();if(geometryChanged)relayout();return;}
      if(closing)return;
      await enterCard(next.alert,++revision);
    }else if(view==='hidden'||view==='card'){
      if(closing)return;
      await enterWings(++revision);
    }else{
      showActivityAvatar();renderEar();
      if(view==='panel'){const before=rowsKey;renderPanel();if(rowsKey!==before)void morph(G.panel(activity.length),quick);}
      if(geometryChanged)relayout();
    }
  }finally{pending=false;if(again){again=false;void refresh().catch(()=>{});}}
}
// Pointer hover or keyboard focus holds a message and renews the native lease.
// Over working wings, a short hover intent opens the panel.
function engage(){
  stage.classList.toggle('hovered',pointer);
  if(view==='card'&&alert){
    if(engaged()){clearTimeout(timer);void invoke('hold',alert.id).catch(()=>{});}
    else{void invoke('release',alert.id).catch(()=>{});arm();}
    if(!closing&&(!shapeRun||shapeRun.animation.playState!=='running'))void morph(targetShape(),quick);
  }else if(view==='wings'||view==='panel'){
    clearTimeout(hoverTimer);clearTimeout(leaveTimer);
    if(engaged())hoverTimer=setTimeout(()=>void openPanel().catch(()=>{}),140);
    else leaveTimer=setTimeout(()=>void closePanel().catch(()=>{}),260);
  }
}
stage.addEventListener('pointerenter',()=>{pointer=true;engage();});
stage.addEventListener('pointerleave',()=>{pointer=false;engage();});
stage.addEventListener('focus',()=>{focused=stage.matches(':focus-visible');if(focused)engage();});
stage.addEventListener('blur',()=>{if(focused){focused=false;engage();}});
stage.addEventListener('click',()=>{
  if(view==='card')void close('open').catch(()=>{});
  else if(activity[0])void openActivity(activity[0].id).catch(()=>{});
});
document.addEventListener('keydown',e=>{
  if(stage.hidden)return;
  if(e.key==='Escape'){e.preventDefault();pointer=focused=false;stage.classList.remove('hovered');if(view==='card')void close('dismiss',true).catch(()=>{});else void closePanel().catch(()=>{});}
  else if((e.key==='Enter'||e.key===' ')&&document.activeElement===stage){e.preventDefault();stage.click();}
});
systemMotion.addEventListener('change',()=>{if(!motion()){shapeRun?.animation.cancel();shapeRun=null;if(view!=='hidden')stage.style.clipPath=path(targetShape());}});
await window.__TAURI__.event.listen('kindred-notch-changed',()=>void refresh().catch(()=>{}));
G=geometry();
await refresh();
// Refresh screen geometry after docking, moving Kindred or removing a display.
// Native expiry still dismisses a message if WebKit timers stop responding.
setInterval(()=>{if(view!=='hidden'){if(view==='card'&&alert&&engaged()&&!closing)void invoke('hold',alert.id).catch(()=>{});void refresh().catch(()=>{});}},1000);
