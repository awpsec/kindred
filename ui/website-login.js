import {unlockVault, sealVault, loginGrant, sharedLogin, websiteAccounts, newPassphrase} from './login-vault.js';

// Only display Kindred-owned explanations. The guest never supplies copy.
const guidance={
  not_focused:['Focus the sign-in page','Bring the HTTPS sign-in tab to the front on the bot’s computer, then check again.'],
  browser_unavailable:['Browser unavailable','Open the site in the bot’s Kindred browser. If it’s already open, save your work and reopen the browser, then check again.'],
  no_computer:['Computer unavailable','This bot doesn’t have an active computer for sign-in.'],
  busy:['Computer in use','Wait for the computer to become available, then check again.'],
  loading:['Page still loading','Wait for the sign-in form to finish loading, then check again.'],
  navigation:['Page changed','The browser changed pages during the check. Let the page settle, then check again.'],
  identifier:['Check the sign-in page','Kindred couldn’t verify that this email field starts a sign-in. Open the login page on the computer, then choose Sign in.'],
  verification:['Verification step','This page asks for verification. Complete that step on the computer.'],
  new_password:['Password setup','Create or change the password on the computer. Saved logins are for existing accounts.'],
  embedded:['Embedded page','Kindred can’t verify a sign-in inside an embedded page. Continue on the computer.'],
  multiple:['More than one possible sign-in','Kindred can’t tell which fields to use. Continue on the computer.'],
  filled:['Password already filled','Review the existing sign-in on the computer. Kindred won’t replace the password.'],
  no_password:['No password field','If the page asks you to choose an account or approve access, take over to complete that step.'],
  unsupported:['Manual sign-in needed','Kindred can’t fill in this page’s sign-in form. Sign in on the computer.'],
  attempted:['Check the previous sign-in','Kindred already tried this sign-in. Check the computer before continuing.'],
  unavailable:['Couldn’t check the page','Check your connection and try again, or continue on the computer.']
};
const reasonFor=result=>typeof result?.reason==='string'&&Object.hasOwn(guidance,result.reason)?result.reason:'unavailable';
const taskPath=task=>'/user-tasks/'+encodeURIComponent(task.id)+'/login';
// A pasted sign-in URL is never sent anywhere. Show the exact site the
// entry will be bound to, discarding any path, query and fragment.
function websiteOrigin(value){
  const text=value.trim();
  if(!text||/[\s\\]/u.test(text)||text.startsWith('/')||/^https?:(?!\/\/[^/])/i.test(text))return '';
  try{
    const url=new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(text)?text:'https://'+text);
    if(url.protocol==='https:'&&!url.username&&!url.password&&url.origin.length<=512)return url.origin;
  }catch{}
  return '';
}

// A bot often names the site it is stuck on. Use it only to fill in the visible
// website field, and only when the request names a single site.
const notSites=/\.(?:conf|cfg|ini|json|md|txt|pdf|csv|docx?|xlsx?|pptx?|zip|tar|gz|js|ts|py|sh|rs|log|ya?ml|toml|html?|xml|png|jpe?g|gif|svg|exe|local|internal)$/i;
function namedWebsite(task){
  const found=new Set(),text=[task?.title,task?.instructions].filter(Boolean).join(' ');
  for(const [match] of text.matchAll(/(?<![@\w.\/-])(?:https:\/\/)?(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,24}(?::\d{2,5})?(?![\w@-])/gi)){
    if(notSites.test(match))continue;
    const origin=websiteOrigin(match);
    if(origin)found.add(origin);
  }
  return found.size===1?[...found][0]:'';
}

// The key that keeps this vault open on the owner's own device. It sits beside
// the device's saved session, never goes to the server, and can't be used
// without signing in to the profile that holds the encrypted list.
const deviceKeys={
  name:scope=>'kindred-vault-key:'+scope,
  read(record){
    try{
      const saved=JSON.parse(localStorage.getItem(this.name(record.scope))||'null');
      return typeof saved?.key==='string'&&saved.salt===record.envelope?.salt?saved:null;
    }catch{return null;}
  },
  write(scope,key){try{localStorage.setItem(this.name(scope),JSON.stringify(key));return true;}catch{return false;}},
  forget(scope){try{localStorage.removeItem(this.name(scope));}catch{}}
};

const ownerOf=task=>({bot_id:task.bot_id,run_id:task.run_id});

// Decrypted entries live in a single owner dialog, never the app state,
// chat, private drafts, storage or an input on a bot-authored card.
export function createWebsiteLogins({state,api,node,button,iconButton,icon,modal,notice,refresh,takeOver,ownDevice,copyText}) {
  let active,grant,grantTimer;
  function revoke(){
    clearTimeout(grantTimer);grant=null;
  }
  // An explicit, short-lived approval is local to this owner and one exact
  // bot + HTTPS origin. A nonmatching page never receives an account.
  function remember(bot,origin,taskId,read){
    revoke();
    if(!read)return;
    grant={bot,origin,taskId,read,token:state.token,until:Date.now()+120000};
    grantTimer=setTimeout(revoke,120000);
  }
  const permitted=(g,task)=>!!g&&grant===g&&g.token===state.token&&g.bot===task.bot_id&&
    g.taskId!==task.id&&Date.now()<g.until&&!document.hidden;
  const available=()=>state.status.login_vault===true && window.isSecureContext && !!window.crypto?.subtle;
  const lock=()=>{revoke();active?.lock();checks.clear();};
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden)lock();
    else for(const card of document.querySelectorAll('.human-task[data-status="pending"]'))card.syncHumanControl?.();
  });
  const name=id=>state.bots.find(b=>b.id===id)?.name||'Unavailable bot';
  const tile=symbol=>{const box=node('span','vault-icon');box.append(icon(symbol,19));return box;};
  // Check a visible card, with bounded retries for a transient response.
  // No vault read, approval or submission is ever retried here.
  const temporary=new Set(['busy','loading','navigation','not_focused','browser_unavailable','no_password']);
  const delays=[1500,4000];
  const retryable=reason=>temporary.has(reason)||reason==='unavailable';
  const checks=new Map();
  function syncCard(task){
    for(const card of document.querySelectorAll('.human-task[data-status="pending"]')){
      if(card.dataset.userTask===task.id)card.syncHumanControl?.();
    }
  }
  function updateHint(task,reason){
    if(!state.status.login_check)return;
    checks.set(task.id,{reason});
    syncCard(task);
  }
  function cardHint(task,box){
    if(!state.status.login_check||!window.IntersectionObserver)return null;
    const entry=checks.get(task.id);
    if(entry&&!entry.retry)return entry.reason;
    // Keep the existing buttons in place while rechecking in the background.
    const reason=entry?.reason||'checking';
    if(!box.loginObserver){
      const observer=box.loginObserver=new IntersectionObserver(async entries=>{
        if(!box.isConnected||document.hidden||box.dataset.control!==reason){
          observer.disconnect();delete box.loginObserver;return;
        }
        if(!entries.some(e=>e.isIntersecting))return;
        observer.disconnect();delete box.loginObserver;
        if(checks.get(task.id)!==entry)return;
        const token=state.token,attempt=entry?.retry||0,check={reason};
        checks.set(task.id,check);
        check.pending=api(taskPath(task),'POST',{...ownerOf(task),action:'check'},
          {redirect:'error',timeoutMs:10000}).catch(()=>null);
        const result=await check.pending;
        if(token!==state.token||checks.get(task.id)!==check)return;
        delete check.pending;
        check.reason=result?.status==='available'?null:reasonFor(result);
        syncCard(task);
        if(!check.reason&&permitted(grant,task)&&box.isConnected&&!active?.open){
          open(task,null,grant);
        }
        if(temporary.has(check.reason)&&attempt<delays.length){
          setTimeout(()=>{
            if(token!==state.token||checks.get(task.id)!==check||document.hidden||active?.open)return;
            check.retry=attempt+1;
            syncCard(task); // The observer waits for a visible, idle card.
          },delays[attempt]);
        }
      });
      observer.observe(box);
    }
    return reason;
  }
  function clearHint(task,box){
    box.loginObserver?.disconnect();delete box.loginObserver;
    checks.delete(task.id);
  }
  function settingsRow(){
    const row=button('',()=>open(),'vault-settings');
    const label=node('span','vault-label');
    label.append(node('strong','','Saved logins'),node('span','','Manage encrypted website logins for your bots'));
    row.append(tile('key'),label,icon('chevron',16));
    return row;
  }

  function open(task=null,saveFor=null,automatic=null){
    if(!available()||active?.open||document.hidden)return;
    if(!task)revoke();
    // An explicit inspection supersedes a delayed availability check.
    const previous=task&&checks.get(task.id);
    if(previous)checks.set(task.id,{reason:previous.reason});
    const token=state.token,dialog=modal(task?'Website sign-in':'Saved logins','vault-dialog');
    active=dialog;
    dialog.taskId=task?.id;
    const head=dialog.querySelector('h2'),body=node('div','vault-body'),feedback=node('p','vault-feedback');
    feedback.setAttribute('role','alert');
    dialog.append(body,feedback);
    let record,unlocked,site,busy=false,timer,expiry,correction,allowReuse=false;
    // Held only until the vault it belongs to is saved or opened.
    let pendingKey,recovery;
    const current=()=>active===dialog&&dialog.open&&token===state.token&&!document.hidden&&Date.now()<expiry;
    // close fires asynchronously in Chromium. Clear private data before
    // the document can be frozen in the back-forward cache.
    const close=()=>{cleanup();dialog.close();};
    dialog.lock=close;
    dialog.querySelector('.dialog-header button').onclick=close;
    dialog.addEventListener('cancel',cleanup,{once:true});
    const resetTimer=()=>{
      if(expiry&&Date.now()>=expiry){close();return;}
      clearTimeout(timer);expiry=Date.now()+120000;timer=setTimeout(close,120000);
    };
    resetTimer();
    for(const e of ['keydown','pointerdown','input'])dialog.addEventListener(e,resetTimer,true);
    function wipe(){
      for(const input of body.querySelectorAll('input'))input.value='';
      body.replaceChildren();
      feedback.textContent='';
    }
    function cleanup(){
      clearTimeout(timer);wipe();unlocked=record=site=pendingKey=recovery=null;
      if(active===dialog)active=null;
    }
    dialog.addEventListener('close',cleanup,{once:true});
    const copy=text=>node('p','vault-note',text);
    const actions=(...children)=>{const row=node('div','vault-actions');row.append(...children);return row;};
    function heading(title,detail,symbol='key'){
      const row=node('div','vault-intro'),label=node('div','vault-label');
      const main=node('strong','',title);
      main.dir='ltr';
      label.append(main,node('span','',detail));row.append(tile(symbol),label);return row;
    }
    function show(title,...children){
      wipe();head.textContent=title;dialog.setAttribute('aria-label',title);
      if(task&&site){
        const headingRow=heading(site.origin,'On '+name(task.bot_id)+'’s computer',site.step==='docmost'?'book':'lock');
        const badge=headingRow.querySelector('.vault-icon');
        badge.classList.add('vault-site-icon');
        if(site.icon){const img=node('img');img.alt='';img.src=site.icon;badge.replaceChildren(img);}
        body.append(headingRow);
      }
      body.append(...children);
      dialog.scrollTop=0;
      queueMicrotask(()=>{if(current()&&!busy)(body.querySelector('input:not([type="checkbox"]),button')||head).focus({preventScroll:true});});
    }
    async function run(work){
      if(busy||!current())return;
      busy=true;body.inert=true;dialog.setAttribute('aria-busy','true');feedback.textContent='';
      const before=body.firstChild;
      try{await work();}
      catch(error){
        if(current()){
          feedback.textContent=error.message||'That didn’t work. Please try again.';
          feedback.scrollIntoView({block:'nearest'});
        }
      }finally{
        busy=false;body.inert=false;dialog.removeAttribute('aria-busy');
        if(current()&&body.firstChild!==before)(body.querySelector('[data-preferred]')||body.querySelector('input:not([type="checkbox"]),button'))?.focus({preventScroll:true});
      }
    }
    function form(label,submit,secondary){
      const form=node('form','vault-form'),primary=node('button','notice-primary',label);
      primary.type='submit';form.autocomplete='off';
      form.onsubmit=e=>{e.preventDefault();if(form.reportValidity())void run(submit);};
      form.append(actions(secondary||button('Cancel',close),primary));
      return {form,primary};
    }
    function input(label,type='text',options={}){
      const field=node('label','vault-field'),control=node('input');
      Object.assign(control,{type,autocomplete:'off',autocapitalize:'off',spellcheck:false,required:true,...options});
      control.setAttribute('autocorrect','off');control.setAttribute('writingsuggestions','false');
      field.append(node('span','',label),control);
      return {field,control};
    }
    // On the owner's own device a new vault gets a strong passphrase by itself.
    // It is shown once, after the first login is safely stored.
    function automaticPassphrase(){
      const group=node('div','vault-passphrase');
      let own=null;
      group.append(button('Choose my own vault passphrase',()=>{own=passphrase(true);group.replaceChildren(own.group);own.group.querySelector('input').focus();},'subtle-button vault-own'));
      return {group,unlock:async (source,websitePassword)=>{
        if(own)return own.unlock(source,websitePassword);
        const generated=newPassphrase();
        const result=await unlockVault(source,generated,{keep:key=>{pendingKey=key;}});
        recovery=generated;
        return result;
      }};
    }
    const newVault=()=>ownDevice()?automaticPassphrase():passphrase(true);
    function keepUnlocked(){
      if(pendingKey&&record){deviceKeys.write(record.scope,pendingKey);}
      pendingKey=null;
    }
    function showRecovery(done){
      const phrase=recovery,code=node('code','vault-recovery',phrase);recovery=null;
      code.dir='ltr';
      show('Login saved',copy('This device stays unlocked, so you won’t be asked for a passphrase here. On another device you’ll need this one:'),code,
        copy('Keep it in your password manager. Kindred can’t recover it, but you can set a new one from this device in Settings.'),
        actions(button('Copy passphrase',()=>run(async()=>{await copyText(phrase);notice('Vault passphrase copied.');}),'outline-button','copy'),button('Done',done,'notice-primary')));
    }
    function passphrase(create){
      const password=input(create?'New vault passphrase':'Vault passphrase','password',{maxLength:1024});
      const group=node('div','vault-passphrase');group.append(password.field);
      const repeat=create&&input('Confirm vault passphrase','password',{maxLength:1024});
      if(create)group.append(repeat.field,copy('Use at least 14 characters. Keep this passphrase safe. Kindred can’t recover it.'));
      let stay=null;
      if(ownDevice()){
        const label=node('label','vault-check');stay=node('input');stay.type='checkbox';stay.checked=true;
        label.append(stay,node('span','','Keep unlocked on this device'));group.append(label);
      }
      return {group,unlock:async (source,websitePassword)=>{
        if(websitePassword&&password.control.value===websitePassword)
          throw Error('Use a vault passphrase that’s different from the website password.');
        if(create&&password.control.value!==repeat.control.value)throw Error('Vault passphrases don’t match.');
        const result=unlockVault(source,password.control.value,stay?.checked?{keep:key=>{pendingKey=key;}}:{});
        password.control.value='';if(create)repeat.control.value='';
        return result;
      }};
    }
    async function save(entries,key=unlocked,source=record){
      const {scope,revision}=source;
      const envelope=await sealVault(source,key,entries);
      if(!current())return;
      let next;
      try{next=await api('/login-vault','POST',{scope,revision,envelope});}
      catch(error){throw Error(error.status===409?'Saved logins changed elsewhere. Close and reopen to refresh.':'Couldn’t confirm the save. Reopen saved logins to check.');}
      if(!current())return;
      if(next.scope!==scope||next.revision!==revision+1)throw Error('Reopen saved logins to check this change.');
      record={scope,revision:next.revision,envelope};
      key.entries=entries;unlocked=key;
      // A changed passphrase retires the key this device kept.
      if(pendingKey)keepUnlocked();else if(!deviceKeys.read(record))deviceKeys.forget(scope);
    }
    function unlock(change=false){
      const create=change||!record.envelope;
      const pw=passphrase(create);
      const {form:entry}=form(change?'Change passphrase':create?'Create vault':'Unlock',async()=>{
        const source=change?{...record,envelope:null}:record;
        const key=await pw.unlock(source);
        if(!current())return;
        if(create)await save(change?unlocked.entries:[],key,source);
        else{unlocked=key;keepUnlocked();}
        if(!current())return;
        if(task)await matches();
        else if(saveFor)edit();
        else manage();
      },change?button('Back',manage):task?button('Enter manually',()=>manual()):null);
      entry.prepend(pw.group);
      if(task){
        entry.querySelector('[type=submit]').textContent='Unlock & sign in';
        pw.group.after(reuseOption());
      }
      const intro=create?'Your device encrypts the vault. Your bots can use saved logins without seeing your passwords.':
        task?'All bots share this vault. One matching login signs you in automatically. If several match, choose one.':
        saveFor?'Add a login for all your bots. This won’t submit anything to the website.':
        'Unlock to manage your website logins. Only you can approve a sign-in.';
      show(change?'Change passphrase':create?'Create a login vault':'Unlock saved logins',copy(intro),entry);
      if(!task&&!saveFor&&!create)body.append(button('Forgot passphrase?',reset,'subtle-button vault-forgot'));
    }
    function reset(){
      const confirm=input('Type DELETE to confirm','text',{pattern:'DELETE'});
      const {form:entry,primary}=form('Delete all logins',async()=>{
        const {scope,revision}=record;
        try{await api('/login-vault','POST',{scope,revision,envelope:null});}
        catch{throw Error('Couldn’t confirm deletion. Reopen saved logins to check.');}
        deviceKeys.forget(scope);
        if(current()){close();notice('Saved logins deleted.');}
      },button('Back',()=>unlock()));
      primary.classList.add('vault-destructive');
      entry.prepend(confirm.field);
      show('Reset saved logins?',copy('There’s no passphrase recovery. Resetting permanently deletes every saved login for this workspace across devices. It won’t sign your bots out of websites.'),entry);
    }
    function accountLabel(item,others){
      const duplicate=others.some(e=>e!==item&&e.username===item.username&&e.origin===item.origin);
      const label=item.username||'Password only';
      return duplicate&&item.bot!==sharedLogin?label+' · Added for '+name(item.bot):label;
    }
    function manage(){
      const list=node('div','vault-list');
      for(const item of [...unlocked.entries].sort((a,b)=>a.origin.localeCompare(b.origin)||a.username.localeCompare(b.username))){
        const row=heading(new URL(item.origin).host,accountLabel(item,unlocked.entries));
        const description=(item.username||'password')+' on '+item.origin;
        row.append(iconButton('edit','Edit '+description,()=>edit(item)),iconButton('trash','Delete '+description,()=>remove(item)));
        list.append(row);
      }
      if(!list.childElementCount)list.append(heading('No saved logins','Add one here or save it the next time a bot asks you to sign in.'));
      show('Saved logins',copy('All your bots can use these logins on the exact website shown. Only you can open the vault.'),list,
        actions(button('Change passphrase',()=>unlock(true)),deviceKeys.read(record)?button('Lock',forgetDevice,'outline-button','lock'):button('Lock',close,'outline-button','lock'),button('Add login',()=>edit(),'notice-primary','plus')));
    }
    function forgetDevice(){
      show('Lock on this device?',copy('You’ll need your vault passphrase to use saved logins here again. If you don’t have it, choose Change passphrase first.'),
        actions(button('Cancel',manage),button('Change passphrase',()=>unlock(true),'outline-button'),button('Lock',()=>{deviceKeys.forget(record.scope);close();notice('Saved logins locked on this device.');},'notice-primary','lock')));
    }
    function remove(item){
      show('Delete login?',heading(item.origin,accountLabel(item,unlocked.entries)),
        copy('This removes the saved login on all your devices. It won’t sign the bot out of the website.'),
        actions(button('Cancel',manage),button('Delete login',()=>run(async()=>{
          await save(unlocked.entries.filter(e=>e!==item));if(current())manage();
        }),'notice-primary vault-destructive')));
    }
    function edit(item){
      const siteInput=input('Website','text',{placeholder:'https://example.com',inputMode:'url',maxLength:2048});
      const destination=copy('');
      destination.setAttribute('role','status');
      destination.dir='ltr';
      siteInput.control.oninput=()=>{
        feedback.textContent='';
        const origin=websiteOrigin(siteInput.control.value);
        destination.textContent=origin&&origin!==siteInput.control.value.trim()?'Only for '+origin:'';
      };
      siteInput.control.onblur=()=>{
        const origin=websiteOrigin(siteInput.control.value);
        if(origin){siteInput.control.value=origin;destination.textContent='';}
      };
      if(saveFor&&!item){
        // Start from the site the bot names, then prefer the one its browser has open.
        const fill=origin=>{siteInput.control.value=origin;siteInput.control.oninput();};
        const named=saveFor.origin||namedWebsite(saveFor);
        if(named)fill(named);
        if(!saveFor.origin&&saveFor.id)void openWebsite(saveFor).then(origin=>{
          // Never swap the site under a login the owner has started typing.
          if(named&&(user.control.value||password.control.value))return;
          if(origin&&current()&&siteInput.control.isConnected&&siteInput.control.value===named)fill(origin);
        });
      }
      const create=saveFor&&!record.envelope?newVault():null;
      const user=input('Username or email','text',{required:false,placeholder:'Optional for password-only forms',maxLength:512});
      const password=input(item?'New password':'Password','password',{maxLength:8192,required:!item,placeholder:item?'Leave blank to keep the current password':''});
      if(item)user.control.value=item.username;
      else if(siteInput.control.value)user.control.dataset.preferred='true';
      const {form:editor}=form(item?'Save changes':'Save login',async()=>{
        const origin=item?.origin||websiteOrigin(siteInput.control.value);
        if(!origin)throw Error('Enter the exact HTTPS website, such as https://login.example.com.');
        const next={id:item?.id||crypto.randomUUID(),bot:item?.bot||sharedLogin,origin,
          username:user.control.value.trim(),password:password.control.value||item?.password};
        const key=create?await create.unlock(record,next.password):unlocked;
        if(!current())return;
        if(key.entries.some(e=>e!==item&&e.origin===origin&&e.username===next.username&&item?.username!==next.username))
          throw Error('This account is already saved for this website.');
        await save(item?key.entries.map(e=>e===item?next:e):[...key.entries,next],key);
        if(!current())return;
        if(saveFor&&recovery)showRecovery(close);
        else if(saveFor){close();notice('Login saved. Nothing was sent to the website.');}
        else manage();
      },button('Cancel',saveFor?close:manage));
      const fields=item?[heading(item.origin,'All bots in this profile')]:[
        copy('Available to all bots in this profile. Saving won’t sign you in.'),siteInput.field,destination];
      editor.prepend(...fields,user.field,password.field,...(create?[create.group]:[]));
      show(item?'Edit login':saveFor?'Save login':'Add login',editor);
    }
    async function openWebsite(request){
      const result=await api(taskPath(request),'POST',{...ownerOf(request),action:'inspect'},{redirect:'error'}).catch(()=>null);
      return typeof result?.origin==='string'&&websiteOrigin(result.origin)===result.origin?result.origin:'';
    }
    const path=task&&taskPath(task);
    const owner=task&&ownerOf(task);
    function fallback(title,message,retry=false,reason,origin=''){
      if(!current())return;
      unlocked=null;site=null;
      const preferCheck=retry&&retryable(reason);
      const options=[];
      const check=retry&&button('Check again',()=>run(checkSite),preferCheck?'notice-primary':'outline-button','refresh');

      if(retry&&!['verification','new_password'].includes(reason)){
        options.unshift(button('Save login',()=>{close();open(null,{...task,origin});},'subtle-button','key'));
      }
      const manualControl=button('Take over',async()=>{
        if(!current())return;
        close();await takeOver(task);
      },preferCheck?'outline-button':'notice-primary','pointer');
      if(preferCheck)options.push(manualControl,check);
      else{if(check)options.push(check);options.push(manualControl);}
      show(title,copy(message),actions(...options));
      if(preferCheck)check.dataset.preferred='true';
    }
    function reuseOption(){
      const label=node('label','vault-check'),enabled=node('input');
      enabled.type='checkbox';enabled.checked=allowReuse;
      enabled.onchange=()=>{allowReuse=enabled.checked;};
      label.append(enabled,node('span','','Allow '+name(task.bot_id)+' to sign in here automatically for 2 minutes while Kindred is visible.'));
      return label;
    }
    async function matches(){
      const forSite=websiteAccounts(unlocked.entries,site.origin);
      // A password step already has its username. The computer still refuses
      // the login if that page names a different account.
      const accounts=site.username?forSite.filter(e=>e.username):forSite;
      if(!accounts.length){
        if(!forSite.length)manual('No saved login matches this website.');
        else manual('Your saved login has no username. This page needs both a username and password.');
        return;
      }
      if(forSite.length===1)return deliver(accounts[0],true);
      allowReuse=false;
      const list=node('div','vault-choices');
      for(const item of accounts){
        const choice=button('',()=>run(()=>deliver(item,true)),'vault-choice');
        choice.append(icon('key',16),node('span','',accountLabel(item,accounts)),icon('chevron',15));
        list.append(choice);
      }
      show('Choose an account',list,actions(button('Enter manually',()=>manual())));
    }
    function manual(message='',previous=null,saveDefault=false){
      const docmost=site.step==='docmost';
      const user=input(docmost?'Email':'Username or email',docmost?'email':'text',{maxLength:512});
      const password=input('Password','password',{maxLength:8192});
      if(previous){user.control.value=previous.username;user.control.readOnly=!!previous.fixed;password.control.dataset.preferred='true';}
      const rememberField=node('label','vault-check'),check=node('input'),extra=node('div');
      check.type='checkbox';check.checked=!!record&&(saveDefault||!!unlocked);
      rememberField.append(check,node('span','','Save for all bots after sign-in'));
      let pw;
      const {form:entry,primary}=form('Sign in',async()=>{
        const item={id:crypto.randomUUID(),bot:sharedLogin,origin:site.origin,
          username:site.username?user.control.value.trim():'',password:password.control.value};
        if(site.username&&!item.username)throw Error('Enter a username or email.');
        if(check.checked){
          const key=unlocked||await pw.unlock(record,item.password);
          if(!current())return;
          unlocked=key;
          const matches=key.entries.filter(e=>e.origin===item.origin&&e.username===item.username);
          if(matches.length){
            const existing=matches.find(e=>e.id===previous?.id);
            if(!existing)throw Error('Already saved. Use your saved login or uncheck Save to sign in once.');
            item.id=existing.id;item.bot=existing.bot;
          }
        }
        await deliver(item,false,check.checked);
      });
      check.onchange=()=>{
        primary.textContent=check.checked?'Sign in & save':'Sign in';
        extra.replaceChildren();pw=null;
        if(check.checked&&!unlocked){
          pw=record.envelope?passphrase(false):newVault();extra.append(pw.group);
        }
        if(check.checked)extra.append(reuseOption());
      };
      check.onchange();
      const fields=site.username?[user.field,password.field]:[password.field];
      if(record)fields.push(rememberField,extra);
      if(site.step==='identifier')fields.push(copy('Kindred checks the website again after sending your username.'));
      entry.prepend(...fields);
      const content=[];
      if(message)content.push(copy(message));
      if(record?.envelope&&!unlocked&&!correction)content.push(button('Use saved login',()=>unlock(),'outline-button vault-use','key'));
      show(docmost?'Sign in to Docmost':'Sign in to '+new URL(site.origin).hostname,...content,entry);
      if(previous)feedback.textContent='The site didn’t accept that login. Check your email and password and try again.';
    }
    function signingIn(){
      const status=node('div','vault-signing');
      status.setAttribute('role','status');
      status.append(icon('refresh',18),node('span','','Checking your login…'));
      show('Signing in',status);
    }
    async function deliver(item,saved,saveAfter=false){
      if(!current()||item.origin!==site.origin||site.username&&!item.username)return;
      const payload={...owner,action:'submit',stamp:site.stamp,origin:item.origin,username:item.username,password:item.password};
      if(saved)payload.vault={scope:record.scope,revision:record.revision};
      if(correction)payload.correction=correction;
      signingIn();
      // The task can disappear from the next chat snapshot before this
      // response arrives. The dialog now owns completion or explicit close.
      dialog.submitting=true;
      let result;
      try{
        result=await api(path,'POST',payload,{redirect:'error',timeoutMs:100000});
        if(token!==state.token)return;
        if(result.status==='verification'||result.status==='declined'){
          revoke();updateHint(task,'attempted');
          if(!current())return;
          if(result.status==='verification')fallback('Verification required','Finish the verification step on the computer, then choose Done & resume.');
          else if((site.step==='docmost'||typeof result.stamp==='string'&&/^[a-f0-9]{64}$/.test(result.stamp))&&typeof result.correction==='string'&&/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(result.correction)){
            correction=result.correction;
            // Other sites may answer with a new copy of the form, or stay on
            // the password step for the username they already have.
            const fixed=!!result.stamp&&site.username&&result.username===false;
            if(result.stamp){site.stamp=result.stamp;delete site.step;}
            manual('',{id:item.id,username:item.username,fixed},saved||saveAfter);
          }else fallback('Sign-in declined','The site didn’t accept this login. Check the account on the computer.');
          return;
        }
        if(result.status!=='ready')throw Error();
      }catch(error){
        if(token!==state.token)return;
        revoke();
        if(error.status===412&&!correction){
          updateHint(task,'navigation');
          fallback('Page changed','The login wasn’t sent. Check the current page before choosing an account again.',true,'navigation');
          return;
        }
        updateHint(task,'attempted');
        fallback('Check the computer','Kindred couldn’t confirm submission. Check the computer before trying again.');
        return;
      }finally{dialog.submitting=false;delete payload.password;delete payload.username;}
      if(!current())return;
      dialog.taskId=null;
      const finish=async()=>{
        if(!current())return;
        if(saveAfter){
          const entries=unlocked.entries.filter(e=>e.id!==item.id);
          try{await save([...entries,item]);}
          catch(error){
            if(current())show('Login wasn’t saved',copy('Sign-in worked. '+error.message),actions(button('Close',close)));
            return;
          }
        }
        if(!current())return;
        if(allowReuse&&unlocked&&(saved||saveAfter))remember(task.bot_id,site.origin,task.id,loginGrant(record,unlocked,item,task.bot_id));
        if(saveAfter&&recovery){showRecovery(close);return;}
        close();notice(saveAfter?(result.verified===true?'Signed in and saved.':'Login submitted and saved. Your bot will check the result.'):result.verified===true?'Signed in.':'Login submitted. Your bot will check the result.');
      };
      // A login the site declined never gets here, so nothing wrong is saved.
      await finish();
      if(token===state.token)await refresh();
    }
    async function checkSite(allowRetry=false){
      if(!current())return;
      unlocked=record=site=null;correction=null;
      show(task?'Website sign-in':'Saved logins',copy(task?'Checking the website on '+name(task.bot_id)+'’s computer…':'Opening saved logins…'));
      if(task){
        if(previous?.pending){await previous.pending;if(!current())return;}
        // A successful card check can race a navigation or a screen handoff.
        // Retry only the opening, read-only inspection. Manual rechecks and
        // anything after an approval always require another explicit action.
        const inspect=()=>api(path,'POST',{...owner,action:'inspect'},{redirect:'error'}).catch(()=>null);
        const started=Date.now();
        let result=await inspect();
        if(!current())return;
        if(allowRetry&&result?.status==='unavailable'&&temporary.has(result.reason)&&Date.now()-started<6000){
          const status=copy('Checking the sign-in page once more…');
          status.setAttribute('role','status');
          show(guidance[result.reason][0],status);
          await new Promise(resolve=>setTimeout(resolve,delays[0]));
          if(!current())return;
          result=await inspect();
          if(!current())return;
        }
        if(result?.status==='unavailable'){
          const reason=reasonFor(result);
          updateHint(task,reason);
          fallback(...guidance[reason],reason!=='attempted',reason,websiteOrigin(typeof result?.origin==='string'?result.origin:''));
          return;
        }
        let url;
        try{url=new URL(result?.origin);}catch{}
        if(!url||url.protocol!=='https:'||url.origin!==result.origin||
            (result.step!==undefined&&(!['identifier','docmost'].includes(result.step)||result.username!==true))||
            typeof result.stamp!=='string'||!/^[a-f0-9]{64}$/.test(result.stamp)||typeof result.username!=='boolean'){
          updateHint(task,'unavailable');fallback(...guidance.unavailable,true,'unavailable');return;
        }
        updateHint(task,null);
        site=result;
        if(typeof site.icon!=='string'||site.icon.length>12000||!/^data:image\/png;base64,[A-Za-z0-9+/]+=*$/.test(site.icon))delete site.icon;
        if(automatic&&(!permitted(automatic,task)||automatic.origin!==site.origin)){close();return;}
      }
      try{record=await api('/login-vault');}
      catch{
        if(!current())return;
        if(task){manual('Saved logins are unavailable. You can still sign in once.');return;}
        show('Saved logins',copy('Couldn’t open saved logins. Close and reopen to try again.'));return;
      }
      if(!current())return;
      if(automatic){
        const item=await automatic.read(record,task.bot_id,site);
        if(!current())return;
        if(!permitted(automatic,task)||!item){revoke();close();return;}
        automatic.taskId=task.id;
        return deliver(item,true);
      }
      const kept=record.envelope&&ownDevice()&&deviceKeys.read(record);
      if(kept){
        const key=await unlockVault(record,'',{key:kept}).catch(()=>null);
        if(!current())return;
        if(key){
          unlocked=key;
          if(task)return matches();
          if(saveFor)edit();else manage();
          return;
        }
        deviceKeys.forget(record.scope);
      }
      if(saveFor&&!record.envelope)edit();
      else if(task&&!record.envelope)manual();
      else unlock();
    }
    void run(()=>checkSite(!previous?.reason));
  }
  function reconcile(tasks){
    const pending=id=>tasks.some(t=>t.id===id&&t.status==='pending');
    if(active?.taskId&&!active.submitting&&!pending(active.taskId))lock();
    for(const id of checks.keys())if(!pending(id))checks.delete(id);
  }
  return {available,lock,settingsRow,open,reconcile,cardHint,clearHint,retryable,saveFor:request=>open(null,request),
    checking:task=>checks.get(task.id)?.pending,hintText:reason=>guidance[reason]?.[1]};
}
