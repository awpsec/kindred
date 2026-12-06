// Keep startup recovery independent of the application's module graph.
(() => {
  let failed=false,finished=false,timer;
  const status=()=>document.getElementById('startup-status');
  const render=()=>{
    const box=status();if(!box||!failed||finished)return;
    box.hidden=false;box.setAttribute('role','alert');
    const title=document.createElement('strong');title.textContent='Kindred couldn’t finish opening.';
    const help=document.createElement('p');help.textContent='Your accounts and workspace data are unchanged. Try again after the server is ready.';
    const retry=document.createElement('button');retry.className='outline-button';retry.textContent='Try again';retry.onclick=()=>location.reload();
    box.replaceChildren(title,help,retry);
    if(window.__KINDRED_DESKTOP){
      const browser=document.createElement('a');browser.className='subtle-button';browser.textContent='Open in browser';browser.href=location.origin;browser.target='_blank';browser.rel='noopener noreferrer';box.append(browser);
    }
  };
  const fail=()=>{if(finished||failed)return;failed=true;clearTimeout(timer);render();};
  const error=event=>{if(event.target?.tagName==='SCRIPT'||event instanceof ErrorEvent)fail();};
  const rejection=()=>fail();
  window.__KINDRED_STARTUP={get failed(){return failed;},fail,finish(){
    if(failed)return false;
    finished=true;clearTimeout(timer);window.removeEventListener('error',error,true);window.removeEventListener('unhandledrejection',rejection);
    delete document.documentElement.dataset.starting;const box=status();if(box)box.hidden=true;return true;
  }};
  window.addEventListener('error',error,true);window.addEventListener('unhandledrejection',rejection);
  document.addEventListener('DOMContentLoaded',render,{once:true});
  timer=setTimeout(fail,30000);
})();

// Start the first workspace reads while the module graph is still downloading.
// app.js takes each response once, only for the same token and within 15 s, and
// any write discards them. Without a known token nothing is requested.
(() => {
  try {
    const token=window.__KINDRED_TOKEN__||(window.__KINDRED_NEW_ACCOUNT?'':sessionStorage.getItem('kindred-token')||(!window.__KINDRED_NATIVE_SESSION_BOOTSTRAP&&localStorage.getItem('kindred-token'))||'');
    if(!token||typeof fetch!=='function')return;
    const started=Date.now(),entries=new Map();
    for(const path of ['/settings','/connections','/status?bot_id=','/bots','/chats','/runs','/approvals','/routines','/activity','/user-tasks','/attention','/questions','/voice/settings','/providers'])
      entries.set(path,fetch('/api'+path,{headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'}}).catch(()=>null));
    window.__KINDRED_PREFETCH={
      take(path,requestToken){if(requestToken!==token||Date.now()-started>15000){entries.clear();return null;}const response=entries.get(path)||null;entries.delete(path);return response;},
      clear(){entries.clear();},
    };
  } catch {}
})();
