// The title and collaboration row share a leading edge. CSS handles truncation
// and text scaling, so progress updates never have to measure text or move it.
export function createNametagStatus({heading,onStop}) {
  let shell,row,label,stop,current=null,lastChat='',pendingKey='';
  const desktop=()=>!document.documentElement.hasAttribute('data-kindred-ios')&&!document.documentElement.hasAttribute('data-mobile')&&matchMedia('(min-width:761px)').matches;
  function mount(){
    if(shell)return;
    shell=document.createElement('div');shell.className='nametag-shell';
    heading.before(shell);shell.append(heading);
    row=document.createElement('div');row.className='nametag-status';row.tabIndex=0;row.hidden=true;
    label=document.createElement('span');label.className='nametag-status-label';label.setAttribute('role','status');
    stop=document.createElement('button');stop.className='nametag-status-stop';stop.type='button';
    stop.setAttribute('aria-label','Interrupt collaboration');
    stop.innerHTML='<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg>';
    stop.onclick=async()=>{
      const work=current;if(!work||stop.disabled||pendingKey)return;pendingKey=work.runIds.slice().sort().join(',');stop.disabled=true;
      try{await onStop(work);}finally{pendingKey='';if(stop)stop.disabled=!!current?.stopping;}
    };
    row.append(label,stop);shell.append(row);
  }
  function update(work,chat){
    current=work;lastChat=chat;
    if(!desktop()){
      if(shell){
        shell.before(heading);shell.remove();shell=null;row=null;label=null;stop=null;
        document.documentElement.removeAttribute('data-nametag-status');
      }
      return;
    }
    mount();
    row.hidden=!work;
    if(!work&&row.contains(document.activeElement))heading.focus({preventScroll:true});
    label.textContent=work?.label||'';row.title=work?.label||'';
    stop.disabled=!!work?.stopping||!!pendingKey;stop.setAttribute('aria-label',work?'Interrupt '+work.label:'Interrupt collaboration');
    shell.classList.toggle('has-status',!!work);
    document.documentElement.toggleAttribute('data-nametag-status',!!work);
  }
  addEventListener('resize',()=>update(current,lastChat));
  return {update};
}
