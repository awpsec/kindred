import {unlockVault, sealVault} from './login-vault.js';

// Only display Kindred-owned explanations. The guest never supplies copy.
const guidance={
  not_focused:['Focus the sign-in page','Bring the HTTPS sign-in tab to the front on the bot’s computer, then check again.'],
  browser_unavailable:['Browser unavailable','Kindred couldn’t reach this bot’s browser. Check that the site is open in the bot’s usual browser.'],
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
  unsupported:['Manual sign-in needed','This page doesn’t support private password entry. Sign in on the computer.'],
  attempted:['Check the previous sign-in','Kindred already tried this sign-in. Check the computer before continuing.'],
  unavailable:['Couldn’t check the page','Check your connection and try again, or continue on the computer.']
};
const reasonFor=result=>typeof result?.reason==='string'&&Object.hasOwn(guidance,result.reason)?result.reason:'unavailable';
const taskPath=task=>'/user-tasks/'+encodeURIComponent(task.id)+'/login';
const ownerOf=task=>({bot_id:task.bot_id,run_id:task.run_id});

// Decrypted entries live in a single owner dialog, never the app state,
// chat, private drafts, storage or an input on a bot-authored card.
export function createWebsiteLogins({state,api,node,button,iconButton,icon,select,modal,notice,refresh,takeOver}) {
  let active;
  const available=()=>state.status.login_vault===true && window.isSecureContext && !!window.crypto?.subtle;
  const lock=()=>{active?.lock();checks.clear();};
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden)lock();
    else for(const card of document.querySelectorAll('.human-task[data-status="pending"]'))card.syncHumanControl?.();
  });
  const name=id=>state.bots.find(b=>b.id===id)?.name||'Unavailable bot';
  const tile=symbol=>{const box=node('span','vault-icon');box.append(icon(symbol,19));return box;};
  // Check a visible, pending sign-in card once. Only a reason is retained,
  // never a website, a stamp, a vault record or any account information.
  const checks=new Map();
  function updateHint(task,reason){
    if(!state.status.login_check)return;
    checks.set(task.id,{reason});
    for(const card of document.querySelectorAll('.human-task[data-status="pending"]')){
      if(card.dataset.userTask===task.id)card.syncHumanControl?.();
    }
  }
  function cardHint(task,box){
    if(!state.status.login_check||!window.IntersectionObserver)return null;
    const entry=checks.get(task.id);
    if(entry)return entry.reason;
    if(!box.loginObserver){
      const observer=box.loginObserver=new IntersectionObserver(async entries=>{
        if(!box.isConnected||document.hidden||box.dataset.control!=='checking'){
          observer.disconnect();delete box.loginObserver;return;
        }
        if(!entries.some(e=>e.isIntersecting))return;
        observer.disconnect();delete box.loginObserver;
        if(checks.has(task.id))return;
        const token=state.token,check={reason:'checking'};
        checks.set(task.id,check);
        check.pending=api(taskPath(task),'POST',{...ownerOf(task),action:'check'},
          {redirect:'error',timeoutMs:10000}).catch(()=>null);
        const result=await check.pending;
        if(token!==state.token||checks.get(task.id)!==check)return;
        updateHint(task,result?.status==='available'?null:reasonFor(result));
      });
      observer.observe(box);
    }
    return 'checking';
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

  function open(task=null){
    if(!available()||active?.open||document.hidden)return;
    const token=state.token,dialog=modal(task?'Website sign-in':'Saved logins','vault-dialog');
    active=dialog;
    dialog.taskId=task?.id;
    const head=dialog.querySelector('h2'),body=node('div','vault-body'),feedback=node('p','vault-feedback');
    feedback.setAttribute('role','alert');
    dialog.append(body,feedback);
    let record,unlocked,site,busy=false,timer,expiry;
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
      clearTimeout(timer);wipe();unlocked=record=site=null;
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
      if(task&&site)body.append(heading(site.origin,'On '+name(task.bot_id)+'’s computer','lock'));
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
        if(current()&&body.firstChild!==before)body.querySelector('input:not([type="checkbox"]),button')?.focus({preventScroll:true});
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
    function passphrase(create){
      const password=input(create?'New vault passphrase':'Vault passphrase','password',{maxLength:1024});
      const group=node('div','vault-passphrase');group.append(password.field);
      const repeat=create&&input('Confirm vault passphrase','password',{maxLength:1024});
      if(create)group.append(repeat.field,copy('Use at least 14 characters. Keep this passphrase safe. Kindred can’t recover it.'));
      return {group,unlock:async (source,websitePassword)=>{
        if(websitePassword&&password.control.value===websitePassword)
          throw Error('Use a vault passphrase that’s different from the website password.');
        if(create&&password.control.value!==repeat.control.value)throw Error('Vault passphrases don’t match.');
        const result=unlockVault(source,password.control.value);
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
    }
    function unlock(change=false){
      const create=change||!record.envelope;
      const pw=passphrase(create);
      const {form:entry}=form(change?'Change passphrase':create?'Create vault':'Unlock',async()=>{
        const source=change?{...record,envelope:null}:record;
        const key=await pw.unlock(source);
        if(!current())return;
        if(create)await save(change?unlocked.entries:[],key,source);
        else unlocked=key;
        if(current())task?matches():manage();
      },change?button('Back',manage):task?button('Enter manually',manual):null);
      entry.prepend(pw.group);
      const intro=create?'Your vault is encrypted on this device. You’ll approve each sign-in.':
        task?'Unlock to see matching logins. You’ll choose which account to use.':'Unlock to manage your website logins. Only you can approve a sign-in.';
      show(change?'Change passphrase':create?'Create a login vault':'Unlock saved logins',copy(intro),entry);
      if(!task&&!create)body.append(button('Forgot passphrase?',reset,'subtle-button vault-forgot'));
    }
    function reset(){
      const confirm=input('Type DELETE to confirm','text',{pattern:'DELETE'});
      const {form:entry,primary}=form('Delete all logins',async()=>{
        const {scope,revision}=record;
        try{await api('/login-vault','POST',{scope,revision,envelope:null});}
        catch{throw Error('Couldn’t confirm deletion. Reopen saved logins to check.');}
        if(current()){close();notice('Saved logins deleted.');}
      },button('Back',()=>unlock()));
      primary.classList.add('vault-destructive');
      entry.prepend(confirm.field);
      show('Reset saved logins?',copy('There’s no passphrase recovery. Resetting permanently deletes every saved login for this workspace across devices. It won’t sign your bots out of websites.'),entry);
    }
    function manage(){
      const list=node('div','vault-list');
      for(const item of [...unlocked.entries].sort((a,b)=>a.origin.localeCompare(b.origin)||a.username.localeCompare(b.username))){
        const row=heading(new URL(item.origin).host,(item.username||'Password only')+' · '+name(item.bot));
        const description=(item.username||'password')+' on '+item.origin;
        row.append(iconButton('edit','Edit '+description,()=>edit(item)),iconButton('trash','Delete '+description,()=>remove(item)));
        list.append(row);
      }
      if(!list.childElementCount)list.append(heading('No saved logins','Add one here or save it the next time a bot asks you to sign in.'));
      show('Saved logins',copy('Each login is limited to one bot and website. You approve every use.'),list,
        actions(button('Change passphrase',()=>unlock(true)),button('Lock',close,'outline-button','lock'),button('Add login',()=>edit(),'notice-primary','plus')));
    }
    function remove(item){
      show('Delete login?',heading(item.origin,(item.username||'Password only')+' · '+name(item.bot)),
        copy('This removes the saved login on all your devices. It won’t sign the bot out of the website.'),
        actions(button('Cancel',manage),button('Delete login',()=>run(async()=>{
          await save(unlocked.entries.filter(e=>e!==item));if(current())manage();
        }),'notice-primary vault-destructive')));
    }
    function edit(item){
      const bots=state.bots.filter(b=>!b.profile?.archived&&!b.profile?.deleted);
      if(!item&&!bots.length){feedback.textContent='Add a bot before saving a login.';return;}
      const bot=select(bots.map(b=>[b.id,b.name]),state.bot?.id||bots[0]?.id);
      if(!bot.value&&bots.length)bot.selectedIndex=0;
      const botLabel=node('label','vault-field','Bot');botLabel.append(bot);
      const siteInput=input('Website','text',{placeholder:'https://example.com',inputMode:'url',maxLength:512});
      const user=input('Username or email','text',{required:false,placeholder:'Optional for password-only forms',maxLength:512});
      const password=input(item?'New password':'Password','password',{maxLength:8192,required:!item,placeholder:item?'Leave blank to keep the current password':''});
      if(item)user.control.value=item.username;
      const {form:editor}=form(item?'Save changes':'Save login',async()=>{
        let origin=item?.origin;
        if(!item){
          const text=siteInput.control.value.trim();
          let url;
          try{url=new URL(text.includes('://')?text:'https://'+text);}catch{}
          if(!url||url.protocol!=='https:'||url.username||url.password||url.href!==url.origin+'/')
            throw Error('Enter the exact HTTPS website without a path, such as https://login.example.com.');
          origin=url.origin;
        }
        const next={id:item?.id||crypto.randomUUID(),bot:item?.bot||bot.value,origin,
          username:user.control.value.trim(),password:password.control.value||item?.password};
        await save(item?unlocked.entries.map(e=>e===item?next:e):[...unlocked.entries,next]);
        if(current())manage();
      },button('Cancel',manage));
      editor.prepend(...(item?[heading(item.origin,name(item.bot))]:[botLabel,siteInput.field]),user.field,password.field);
      show(item?'Edit login':'Add login',editor);
    }
    const path=task&&taskPath(task);
    const owner=task&&ownerOf(task);
    function fallback(title,message,retry=false){
      if(!current())return;
      unlocked=null;site=null;
      const options=retry?[button('Check again',()=>run(checkSite),'outline-button','refresh')]:[];
      show(title,copy(message),actions(...options,button('Take over',async()=>{
        if(!current())return;
        close();await takeOver(task);
      },'notice-primary','pointer')));
    }
    function matches(){
      const accounts=unlocked.entries.filter(e=>e.bot===task.bot_id&&e.origin===site.origin&&!!e.username===site.username);
      if(!accounts.length){manual('No saved login matches this bot and website.');return;}
      const list=node('div','vault-choices');
      const {form:entry}=form('Sign in',()=>{
        const selected=accounts.find((_,i)=>list.children[i].querySelector('input').checked);
        if(!selected)throw Error('Choose an account.');
        return deliver(selected,true);
      },button('Enter manually',()=>manual()));
      for(const item of accounts){
        const label=node('label','vault-choice'),radio=node('input');
        radio.type='radio';radio.name='login-choice';radio.required=true;radio.checked=accounts.length===1;
        label.append(radio,node('span','',item.username||'Saved password'));list.append(label);
      }
      entry.prepend(list,copy('Approve this sign-in only. Your bot can use the signed-in account.'));
      show('Use a saved login',entry);
    }
    function manual(message=''){
      const docmost=site.step==='docmost';
      const user=input(docmost?'Email':'Username or email',docmost?'email':'text',{maxLength:512});
      const password=input('Password','password',{maxLength:8192});
      const remember=node('label','vault-check'),check=node('input'),extra=node('div');
      check.type='checkbox';
      remember.append(check,node('span','','Save for '+name(task.bot_id)+' in my vault'));
      let pw;
      const {form:entry,primary}=form('Sign in',async()=>{
        const item={id:crypto.randomUUID(),bot:task.bot_id,origin:site.origin,
          username:site.username?user.control.value.trim():'',password:password.control.value};
        if(site.username&&!item.username)throw Error('Enter a username or email.');
        if(check.checked){
          const key=unlocked||await pw.unlock(record,item.password);
          if(!current())return;
          if(key.entries.some(e=>e.bot===item.bot&&e.origin===item.origin&&e.username===item.username))
            throw Error('This account is already saved. Edit it in Settings or uncheck Save to sign in once.');
          await save([...key.entries,item],key);
          if(!current())return;
        }
        await deliver(item,check.checked);
      });
      check.onchange=()=>{
        primary.textContent=check.checked?'Save & sign in':'Sign in';
        extra.replaceChildren();pw=null;
        if(check.checked&&!unlocked){
          pw=passphrase(!record.envelope);
          extra.append(pw.group);
        }
      };
      const fields=site.username?[user.field,password.field]:[password.field];
      if(record)fields.push(remember,extra);
      if(site.step==='identifier')fields.push(copy('Kindred sends your username first and checks the site again before sending the password.'));
      fields.push(copy('Your bot can use the signed-in account. Your password stays out of chat.'));
      entry.prepend(...fields);
      const content=[];
      if(message)content.push(copy(message));
      if(record?.envelope&&!unlocked)content.push(button('Use saved login',()=>unlock(),'outline-button vault-use','key'));
      show(docmost?'Sign in to Docmost':'Sign in',...content,entry);
    }
    async function deliver(item,saved){
      if(!current()||item.bot!==task.bot_id||item.origin!==site.origin||!!item.username!==site.username)return;
      const payload={...owner,action:'submit',stamp:site.stamp,origin:item.origin,username:item.username,password:item.password};
      if(saved)payload.vault={scope:record.scope,revision:record.revision};
      show('Signing in',copy('Sending your login to the browser…'));
      unlocked=null;
      try{
        const result=await api(path,'POST',payload,{redirect:'error'});
        if(result.status==='verification'||result.status==='declined'){
          if(token!==state.token)return;
          updateHint(task,'attempted');
          if(result.status==='verification')fallback('Verification required','Finish the verification step on the computer, then choose Done & resume.');
          else fallback('Sign-in declined','The site didn’t accept this login. Check the account on the computer. You can edit saved logins in Settings.');
          return;
        }
        if(result.status!=='ready')throw Error();
      }catch(error){
        if(token!==state.token)return;
        if(error.status===412){
          updateHint(task,'navigation');
          fallback('Page changed','The login wasn’t sent. Check the current page before choosing an account again.',true);
          return;
        }
        updateHint(task,'attempted');
        fallback('Check the computer','Kindred couldn’t confirm submission. Check the computer before trying again.');
        return;
      }finally{delete payload.password;delete payload.username;}
      if(token!==state.token)return;
      if(current()){close();notice('Login submitted. Your bot will check the result.');}
      await refresh();
    }
    async function checkSite(){
      if(!current())return;
      unlocked=record=site=null;
      show(task?'Website sign-in':'Saved logins',copy(task?'Checking the website on '+name(task.bot_id)+'’s computer…':'Opening saved logins…'));
      if(task){
        let result;
        try{result=await api(path,'POST',{...owner,action:'inspect'},{redirect:'error'});}
        catch{/* Only fixed local messages are shown on transport failures. */}
        if(!current())return;
        if(result?.status==='unavailable'){
          const reason=reasonFor(result);
          updateHint(task,reason);
          fallback(...guidance[reason],reason!=='attempted');
          return;
        }
        let url;
        try{url=new URL(result?.origin);}catch{}
        if(!url||url.protocol!=='https:'||url.origin!==result.origin||
            (result.step!==undefined&&(!['identifier','docmost'].includes(result.step)||result.username!==true))||
            typeof result.stamp!=='string'||!/^[a-f0-9]{64}$/.test(result.stamp)||typeof result.username!=='boolean'){
          fallback(...guidance.unavailable,true);return;
        }
        updateHint(task,null);
        site=result;
      }
      try{record=await api('/login-vault');}
      catch{
        if(!current())return;
        if(task){manual('Saved logins are unavailable. You can still sign in once.');return;}
        show('Saved logins',copy('Couldn’t open saved logins. Close and reopen to try again.'));return;
      }
      if(!current())return;
      if(task&&(!record.envelope||site.step))manual();else unlock();
    }
    void run(checkSite);
  }
  function reconcile(tasks){
    const pending=id=>tasks.some(t=>t.id===id&&t.status==='pending');
    if(active?.taskId&&!pending(active.taskId))lock();
    for(const id of checks.keys())if(!pending(id))checks.delete(id);
  }
  return {available,lock,settingsRow,open,reconcile,cardHint,clearHint,
    checking:task=>checks.get(task.id)?.pending,hintText:reason=>guidance[reason]?.[1]};
}
