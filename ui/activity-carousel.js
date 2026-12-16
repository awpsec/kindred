// A projection over retained transcript rows, not a second transcript. Keeping
// the original parents is essential for Gather, selections and embedded frames.
const el=(tag,cls,text)=>{const n=document.createElement(tag);n.className=cls;if(text)n.textContent=text;return n;};
function symbol(d){
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('width','16');svg.setAttribute('height','16');
  svg.setAttribute('fill','none');svg.setAttribute('stroke','currentColor');svg.setAttribute('stroke-width','1.7');
  svg.setAttribute('stroke-linecap','round');svg.setAttribute('stroke-linejoin','round');svg.setAttribute('aria-hidden','true');
  const path=document.createElementNS(svg.namespaceURI,'path');path.setAttribute('d',d);svg.append(path);return svg;
}
export const activityArrow=direction=>symbol(direction<0?'m14 6-6 6 6 6':'m10 6 6 6-6 6');
const keyOf=n=>n.dataset.activityKey||(n.dataset.progressGroup?'job:'+n.dataset.progressGroup:n.dataset.message);
const eligible=n=>n.matches('.task-gather,.artifact-update-message,.collaboration-link,.activity-reminder-message');
const open=n=>!!n.querySelector('details[open]:not(.is-collapsing)');
// An update picker is a disclosure, not a second transcript. Only project a
// receipt's own title and timestamp, never its comments, links or controls.
const glyphs={
  artifact:'M6 3h8l4 4v14H6z M14 3v5h4 M9 12h6 M9 16h4',
  task:'M4 6l2 2 4-5 M13 6h7 M4 16l2 2 4-5 M13 16h7',
  reminder:'M5 15v-5a7 7 0 0 1 14 0v5l2 2H3z M10 20a2.5 2.5 0 0 0 4 0',
  chat:'M4 4h16v13H9l-5 4z M8 9h8 M8 13h5',
  check:'M5 12l5 5 9-10'
};
const updateClock=new Intl.DateTimeFormat(undefined,{hour:'numeric',minute:'2-digit'});
const updateDate=new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'medium'});
function optionFor({row,key},model,existing,index){
  const button=existing||el('button','activity-option');
  const [kind,selector,fallback]=row.matches('.artifact-update-message')?['artifact','.artifact-update-title','Artifact']
    :row.matches('.task-gather')?['task','.summary-progress-name','Job']
    :row.matches('.activity-reminder-message')?['reminder','.activity-reminder-title','Reminder']
    :['chat',':scope > span','Conversation'];
  const title=row.querySelector(selector)?.textContent.trim()||fallback;
  button.type='button';button.dataset.activityOption=key;
  button.setAttribute('aria-current',String(key===model.selected));
  const name=kind==='artifact'?'Updated '+title:title;
  button.replaceChildren(symbol(glyphs[kind]),el('span','activity-option-name',name));
  const date=new Date(Number(row.dataset.activityCreated)*1000);
  let label=name+', update '+(model.keys.length-index)+' of '+model.keys.length;
  if(date.getTime()>0){
    const time=el('time','',updateClock.format(date));time.dateTime=date.toISOString();time.title=updateDate.format(date);
    button.append(time);label+=', '+time.title;
  }
  button.setAttribute('aria-label',label);
  button.append(symbol(glyphs.check));button.onclick=()=>model.select(key);
  return button;
}

let nextHistoryId=0;
function createPager(model){
  const pager=el('nav','activity-pager'),toggle=el('button','activity-toggle'),count=el('span','activity-count'),latest=el('button','activity-new');
  const history=el('div','activity-history'),head=el('div','activity-history-head'),position=el('span','activity-position'),options=el('div','activity-options');
  pager.setAttribute('aria-label','Conversation updates');
  history.id='activity-history-'+(++nextHistoryId);history.setAttribute('role','group');history.setAttribute('aria-label','Conversation updates');
  head.append('Conversation updates',position);history.append(head,options);history.hidden=true;
  toggle.type=latest.type='button';toggle.setAttribute('aria-controls',history.id);toggle.setAttribute('aria-expanded','false');
  toggle.append(count,activityArrow(1));pager.append(toggle,latest);
  toggle.onclick=()=>model.disclose(history.hidden);
  latest.onclick=()=>model.select(model.keys.at(-1));
  pager._activityModel=history._activityModel=model;
  Object.assign(model,{pager,toggle,count,latest,history,position,options});
  // Left/right retain the original page shortcuts. Up/down browse the names
  // without changing the visible receipt until the user confirms a choice.
  pager.onkeydown=history.onkeydown=e=>{
    if(e.defaultPrevented||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey)return;
    const {keys,selected}=model;
    if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
      e.preventDefault();
      const index=keys.indexOf(selected)+(e.key==='ArrowLeft'?-1:1);
      if(keys[index])model.select(keys[index]);
    }else if(e.key==='Escape'&&!history.hidden){
      e.preventDefault();e.stopPropagation();model.disclose(false);toggle.focus({preventScroll:true});
    }else if(['ArrowUp','ArrowDown','Home','End'].includes(e.key)){
      e.preventDefault();
      if(history.hidden)model.disclose(true);
      const current=e.target.closest('.activity-option');
      const target=e.key==='Home'?options.firstChild:e.key==='End'?options.lastChild
        :current?(e.key==='ArrowUp'?current.previousElementSibling:current.nextElementSibling)
        :options.querySelector('[aria-current="true"]');
      target?.focus();
    }
  };
}
function showHistory(model,expanded){
  const {history,toggle,position,options,items,selected,keys}=model;
  history.hidden=!expanded;toggle.setAttribute('aria-expanded',String(expanded));
  position.textContent=(keys.indexOf(selected)+1)+' of '+keys.length;
  // Do not populate long lists while collapsed.
  if(!expanded){options.replaceChildren();return;}
  const previous=new Map([...options.children].map(n=>[n.dataset.activityOption,n]));
  options.replaceChildren(...items.slice().reverse().map((item,i)=>optionFor(item,model,previous.get(item.key),i)));
}
function alignOption(model,option){
  const {options}=model,box=option.getBoundingClientRect(),bounds=options.getBoundingClientRect();
  if(box.bottom>bounds.bottom)options.scrollTop+=box.bottom-bounds.bottom;
  else if(box.top<bounds.top)options.scrollTop-=bounds.top-box.top;
}

export function prepareActivityCarousels(area){
  // The presentation nodes may be inside a retained artifact row, or after
  // a job and its comments. Detach both before transcript reconciliation.
  const focus=document.activeElement;
  const model=area.contains(focus)&&focus.closest('.activity-pager,.activity-history')?._activityModel;
  if(model)model.focused=true;
  // Capture a nested list's scroll position before detaching its parent.
  for(const node of [...area.querySelectorAll('.activity-pager,.activity-history')].reverse()){
    if(!node._activityModel)continue;
    if(node.matches('.activity-history'))node._activityModel.scrollTop=node._activityModel.options.scrollTop;
    node.remove();
  }
  return ()=>{
    if(!model)return;
    model.focused=false;
    if(!model.pager.isConnected)return;
    const active=focus.isConnected&&!focus.hidden?focus:model.toggle;
    active.focus({preventScroll:true});if(active.dataset.activityOption)alignOption(model,active);
  };
}
export function revealActivityItem(target){
  for(let n=target;n;n=n.parentElement)if(n._revealActivity){n._revealActivity();return;}
}
export function syncActivityCarousels(area,entry,{motion=()=>false,animate=false,following=()=>true,onNavigate=()=>{}}={}){
  entry.activityCarousels??=new Map();
  const groups=[];let group=null;
  for(const row of area.children){
    // Clear the previous projection without changing disclosure-owned hidden.
    delete row.dataset.activityHidden;delete row.dataset.activityItem;delete row._revealActivity;
    if(eligible(row)){
      if(!group){group=[];groups.push(group);}
      group.push({key:keyOf(row),row,rows:[row]});
    }else{
      const owner=row.dataset.taskCommentaryBlock||row.dataset.taskCommentary;
      const item=owner&&group?.find(i=>i.row.dataset.progressGroup===owner);
      if(item){item.rows.push(row);continue;}
      group=null;
    }
  }
  // A human request or ordinary message can interrupt a job's history. Hide
  // its later owned rows with that page too, without moving them across the
  // interruption or including the pending request in the carousel.
  const tails=new Map(groups.map(items=>[items,items.at(-1).rows.at(-1)]));
  const owners=new Map(groups.flatMap(items=>items.filter(i=>i.row.dataset.progressGroup).map(i=>[i.row.dataset.progressGroup,i])));
  for(const row of area.children){
    const item=owners.get(row.dataset.taskCommentaryBlock||row.dataset.taskCommentary);
    if(item&&!item.rows.includes(row))item.rows.push(row);
  }
  const prior=[...entry.activityCarousels.values()],next=new Map(),claimed=new Set();
  for(const items of groups){
    // A page boundary may prepend the beginning of a run. Match surviving
    // identity, never a numeric page index that can now mean another receipt.
    const keys=items.map(i=>i.key),saved=prior.find(s=>!claimed.has(s)&&keys.includes(s.selected))||prior.find(s=>!claimed.has(s)&&s.keys.some(k=>keys.includes(k)));
    const model=saved||{keys:[],selected:keys.at(-1),seen:new Set(keys)};
    claimed.add(model);
    const previous=items.find(i=>i.key===model.selected);
    // Older history is not a new arrival. Count only newly appended receipts,
    // retaining any already-unread live arrivals across cached renders.
    const oldKeys=new Set(model.keys),lastKnown=Math.max(-1,...keys.map((key,index)=>oldKeys.has(key)?index:-1));
    keys.forEach((key,index)=>{if(!oldKeys.has(key)&&(!animate||index<=lastKnown))model.seen.add(key);});
    const fresh=keys.filter(k=>!oldKeys.has(k)&&!model.seen.has(k));
    const selection=document.getSelection(),readerOwnsPage=model.focused||model.history?.hidden===false||previous?.rows.some(row=>row.contains(document.activeElement)||(!selection?.isCollapsed&&(row.contains(selection?.anchorNode)||row.contains(selection?.focusNode))));
    const wasLatest=model.selected===model.keys.at(-1);
    if(!keys.includes(model.selected))model.selected=keys.at(-1);
    else if(animate&&following()&&wasLatest&&fresh.length&&!readerOwnsPage&&!open(previous?.row||items[0].row))model.selected=keys.at(-1);
    model.keys=keys;model.items=items;next.set(keys[0],model);
    for(const item of items){
      item.row.classList.add('activity-receipt');
      const heading=item.row.querySelector('.summary-progress-heading');
      if(heading){
        // The back arrow replaces (rather than supplements) the old chevron.
        const chevron=heading.querySelector('.summary-progress-chevron');
        if(chevron&&!chevron.querySelector('svg')){chevron.replaceChildren(activityArrow(-1));chevron.dataset.activityBack='true';}
      }
    }
    const paint=(navigation=false,direction=1)=>{
      const index=keys.indexOf(model.selected),current=items[index];
      for(const item of items)for(const row of item.rows){row.dataset.activityHidden=String(item!==current);row.dataset.activityItem=item.key;row._revealActivity=()=>select(item.key,false);}
      if(index===items.length-1)keys.forEach(k=>model.seen.add(k));else model.seen.add(model.selected);
      if(items.length>1){
        if(!model.pager)createPager(model);
        const {pager,history,options,count,latest}=model;
        count.setAttribute('aria-live',navigation?'polite':'off');count.setAttribute('aria-atomic','true');
        count.textContent=index===keys.length-1?keys.length+' updates':(index+1)+' of '+keys.length;
        const unseen=keys.filter(k=>!model.seen.has(k)).length;
        latest.textContent=unseen+' new '+(unseen===1?'update':'updates');latest.hidden=!unseen;
        const slot=current.row.querySelector('.activity-pager-slot');
        if(slot){slot.append(pager);current.row.append(history);}
        else{tails.get(items).after(pager);pager.append(history);}
        if(!history.hidden){showHistory(model,true);options.scrollTop=model.scrollTop||0;}
      }else if(model.pager)showHistory(model,false);
      if(navigation&&motion()){
        for(const row of current.rows){
          if(!row.getClientRects().length)continue;
          row._activityMotion?.cancel();
          const animation=row.animate([{opacity:.25,transform:`translateY(${direction*3}px)`},{opacity:1,transform:'none'}],{duration:200,easing:'cubic-bezier(.22,1,.36,1)'});
          row._activityMotion=animation;animation.onfinish=()=>{animation.cancel();delete row._activityMotion;};
        }
      }
    };
    const select=(key,user=true)=>{
      if(model.pager&&(user||key!==model.selected))showHistory(model,false);
      if(key!==model.selected){
        const previous=items.find(i=>i.key===model.selected),offset=previous.row.getBoundingClientRect().top-area.getBoundingClientRect().top;
        const direction=keys.indexOf(key)>keys.indexOf(model.selected)?1:-1;
        previous.rows.forEach(row=>row._activityMotion?.cancel());
        model.selected=key;paint(user,direction);
        if(user)onNavigate(items.find(i=>i.key===key).row,offset);
      }
      if(user)model.toggle.focus({preventScroll:true});
    };
    model.select=select;
    model.disclose=expanded=>{
      showHistory(model,expanded);
      if(!expanded)return;
      const {history,toggle,options}=model;
      alignOption(model,options.querySelector('[aria-current="true"]'));
      // Make room above the composer for the newly opened list, keeping
      // the trigger in view even when a job has a long commentary section.
      const bounds=area.getBoundingClientRect(),composer=document.getElementById('composer-area');
      const bottom=composer&&!composer.hidden?Math.min(bounds.bottom,composer.getBoundingClientRect().top):bounds.bottom;
      const overflow=Math.min(history.getBoundingClientRect().bottom-bottom+8,toggle.getBoundingClientRect().top-bounds.top-8);
      if(overflow>0){
        const row=items.find(i=>i.key===model.selected).row;
        onNavigate(row,row.getBoundingClientRect().top-bounds.top-overflow);
      }
      if(motion())history.animate([{opacity:0,transform:'translateY(-3px)'},{opacity:1,transform:'none'}],{duration:170,easing:'cubic-bezier(.22,1,.36,1)'});
    };
    paint(animate&&fresh.length>0&&model.selected===keys.at(-1));
  }
  entry.activityCarousels=next;
}
