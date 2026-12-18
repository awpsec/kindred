import { decisionReceipt } from './decision-receipts.js';
import { emailRecipients } from './email-recipients.js';
// Content comes from connector receipts, never executable model-authored markup.
const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;};
const labels={preparing:'Preparing',pending:'Your review',approved:'Approved · waiting to run',ready:'Approved · waiting to run',executing:'In progress',completed:'Completed',failed:'Check outcome',denied:'Declined',cancelled:'Cancelled',changes_requested:'Changes requested',interrupted:'Interrupted · check outcome'};
// Fixed display verbs are product copy, never a model-authored approval promise.
const actionTitles={getConfluencePage:'Read a Confluence page',updateConfluencePage:'Update a Confluence page',createConfluencePage:'Create a Confluence page',searchConfluenceUsingCql:'Search Confluence',searchJiraIssuesUsingJql:'Search Jira',getJiraIssue:'Read a Jira issue',getConfluenceSpaces:'List Confluence spaces',getAccessibleAtlassianResources:'Find your Atlassian sites',atlassianUserInfo:'Read your Atlassian profile'};
const fieldNames={to:'To',from:'From',cc:'Cc',bcc:'Bcc',subject:'Subject',body:'Message'};
const safeLink=value=>{try{const u=new URL(value);return ['https:','http:'].includes(u.protocol)&&!u.username&&!u.password?u.href:null;}catch{return null;}};
function readable(value){if(value===null||value===undefined)return '';if(typeof value==='string')return value;if(typeof value==='number'||typeof value==='boolean')return String(value);if(Array.isArray(value))return value.map(readable).filter(Boolean).join(', ');return value.name||value.filename||value.file_name||value.displayName||value.value||value.text||JSON.stringify(value);}
function safeRelated(value,includeData=false){if(Array.isArray(value))return value.map(item=>safeRelated(item,includeData));if(!value||typeof value!=='object')return value;return Object.fromEntries(Object.entries(value).filter(([k])=>!/contentBytes|authorization|token|secret|password|credential/i.test(k)&&(includeData||!/^data$/i.test(k))).map(([k,v])=>[k,safeRelated(v,includeData)]));}
function sourceTime(service,key,text){const millis=service==='clickup'&&key==='Due',seconds=service==='stripe'&&key==='Created';if(!(millis||seconds)||! /^-?\d+$/.test(text))return null;const raw=Number(text),value=raw*(millis?1:1000);if(!Number.isSafeInteger(raw)||!Number.isSafeInteger(value))return null;const date=new Date(value);if(!Number.isFinite(date.getTime()))return null;const iso=date.toISOString();return {iso,text:iso.replace('T',' ').replace('.000Z',' UTC').replace('Z',' UTC'),source:`Source timestamp: ${text} (${millis?'milliseconds':'seconds'})`};}
function details(value,service,inline=false,approval=false){
 const box=el('dl','connector-record-fields');
 for(const[k,v]of Object.entries(value||{})){
  if(/token|secret|password|credential|authorization/i.test(k))continue;
  const clean=inline||approval?safeRelated(v,approval):v,nested=inline&&clean&&typeof clean==='object',text=approval&&clean&&typeof clean==='object'?JSON.stringify(clean,null,2):readable(clean);
  if(!approval&&!nested&&!text)continue;
  const label=({CustomerRef:'Customer',TotalAmt:'Total',Balance:'Balance due',CurrencyRef:'Currency',DueDate:'Due date',DocNumber:'Number',...(approval?{cloudId:'Site',pageId:'Page',content:'Proposed content'}:{})}[k]||k.replace(/([a-z])([A-Z])/g,'$1 $2').replaceAll('_',' ')).replace(/\b(id|url|api)\b/gi,w=>w.toUpperCase()).replace(/^./,c=>c.toUpperCase());
  box.append(el('dt','',label));const dd=el('dd');
  const href=/^(url|webUrl|web_url|Open source|Open form|Join meeting)$/i.test(k)?safeLink(text):null;
  if(nested){const more=el('details','connector-field-more'),count=Object.keys(clean).length;more.append(el('summary','',`${count} ${count===1?'field':'fields'}`),details(clean,service,true));dd.append(more);}
  else if(href){const a=el('a','',/^(Open |Join )/.test(k)?k:'Open source');a.href=href;a.target='_blank';a.rel='noopener noreferrer';dd.append(a);}
  else{const time=sourceTime(service,k,text);if(time){const n=el('time','',time.text);n.dateTime=time.iso;n.title=time.source;dd.append(n);}else if(inline&&text.length>600){const more=el('details','connector-field-more');more.append(el('summary','',text.slice(0,180)+'…'),el('pre','',text));dd.append(more);}else dd.textContent=approval&&!text?'(empty)':text;}
  if(approval&&/^(content|body|text|description|notes)$/i.test(k))dd.classList.add('connector-proposed-content');
  if(inline&&/(^id$|id$|_id$)/i.test(k))dd.classList.add('connector-field-id');box.append(dd);
 }
 return box;
}
// Provider aliases ("me", template expressions, account IDs) are not sender
// addresses. Never invent an address when the connector has not supplied one.
export function emailSenderLabel(email,account){
 const address=value=>{
  if(value&&typeof value==='object')return address(value.emailAddress||value.address||value.email);
  if(typeof value!=='string')return '';
  const text=value.trim();
  if(/[\r\n{}]/.test(text))return '';
  return /^(?:[^<>]+<)?[^\s<>@]+@[^\s<>@]+(?:>)?$/.test(text)?text:'';
 };
 return address(email?.from?.text)||address(account)||'Connected account';
}
// Show attachment metadata only. Older servers supply the original envelope
// without a separate list, so never stringify an unknown file or a provider ID.
function emailFiles(email,input){
 if(Array.isArray(email?.attachments))return email.attachments;
 return [input,input?.message].flatMap(source=>['attachments','attachment','attachment_ids','attachmentIds','attachment_id','attachmentId'].flatMap(key=>{
  const value=source?.[key];return Array.isArray(value)?value:value?[value]:[];
 }));
}
function fileDescription(file){
 const size=file?.size??file?.size_bytes??file?.sizeBytes;
 const mime=file?.mimeType||file?.contentType||file?.mime_type;
 const parts=[];
 if(file?.suspected_inline)parts.push('Possible signature');
 else if(file?.isInline||file?.is_inline||file?.disposition==='inline'||file?.contentId)parts.push('Inline');
 if(typeof mime==='string'&&/^[\w.+-]+\/[\w.+-]+$/.test(mime)){
  const type=mime.split('/')[1];
  if(/^[\w-]{2,10}$/.test(type))parts.push(type.toUpperCase());
 }
 if(typeof size==='number'&&Number.isSafeInteger(size)&&size>=0){
  const unit=size<1024?0:size<1048576?1:2;
  parts.push(`${Number((size/1024**unit).toFixed(1))} ${['B','KB','MB'][unit]}`);
 }
 return parts.join(' · ');
}
function attachmentList(files,button,{remove,individual,state}={}){
 const list=el('details','connector-email-attachments');
 const count=files.length,flagged=[];
 const summary=el('summary','',`${count} ${count===1?'attachment':'attachments'}`);
 const glyph=name=>button('',()=>{},'',name).querySelector('svg')||document.createDocumentFragment();
 summary.prepend(glyph('paperclip'));summary.append(glyph('chevron'));summary.dataset.messageFocus='email-files';
 list.append(summary);
 if(state){
  list.open=!!state.filesOpen;
  list.addEventListener('toggle',()=>{if(list.isConnected)state.filesOpen=list.open;});
 }
 const rows=el('ul','email-file-rows');
 files.forEach((file,index)=>{
  const raw=file?.filename||file?.file_name||file?.fileName||file?.name;
  const name=typeof raw==='string'&&raw.trim()?raw:`Attached file ${index+1}`;
  const row=el('li','email-file-row'),label=el('span','email-file-label');
  const title=el('bdi','connector-attachment-chip',name);
  label.append(title);const info=fileDescription(file);
  if(info)label.append(el('span','email-file-info',info));
  if(file?.suspected_inline){row.classList.add('is-flagged');flagged.push(index);}
  row.append(label);
  if(remove&&individual){
   const drop=button('',()=>remove(list,[index]),'icon-button email-file-remove','close');
   drop.dataset.messageFocus=`email-file-${index}`;drop.title=`Remove ${name}`;drop.setAttribute('aria-label',drop.title);row.append(drop);
  }
  rows.append(row);
 });
 list.append(rows);
 if(remove){
  const actions=el('div','email-file-actions');
  if(individual&&flagged.length>1&&flagged.length<count){
   const clean=button('Remove possible signatures',()=>remove(list,flagged),'subtle-button');
   if(count>5){const top=el('div','email-file-actions');top.append(clean);rows.before(top);}
   else actions.append(clean);
  }
  actions.append(button(count===1?'Remove attachment':'Remove all',()=>remove(list),'subtle-button'));
  list.append(actions);
 }
 return list;
}
const emailReviewStates=new Map();
// Keep local editors mounted without exposing receipt payloads in DOM attributes.
const cardSignatures=new WeakMap();
export function connectorCardSignature(root){return cardSignatures.get(root)??root.outerHTML;}
export function connectorCard(card,{heading,button,api,onChange,onDiscuss,botName,sanitizeHtml,onEmailOpen,onEmailSend,inline=false}){
 inline=inline&&!card.email_send&&!['pending','changes_requested'].includes(card.status);
 // Presentation follows the email content; sending authority stays on email_send.
 const emailNotice=card.email_send||(!inline&&card.kind==='email'&&(card.email?.body||card.email?.subject));
 const reviewState=emailNotice?(emailReviewStates.get(card.id)||{open:false,status:card.status}):null;
 const slackReply=card.tool==='slack_reply'&&card.connector==='slack';
 const request=!inline&&!emailNotice,leaf=String(card.tool||'').split('__').at(-1),actionTitle=slackReply?'Send a Slack reply':actionTitles[leaf]||leaf||'Connector action';
 const root=el('section','connector-artifact connector-kind-'+card.kind);if(inline)root.classList.add('connector-inline');if(request){root.classList.add('connector-request');root.classList.toggle('connector-request-write',card.read_only!==true&&card.display_read_only!==true);root.classList.toggle('connector-request-pending',card.status==='pending');root.setAttribute('role','group');}root.dataset.connectorArtifact=card.id;if(card.approval_id)root.dataset.approval=card.approval_id;root.setAttribute('aria-label',request?`Approval request: ${actionTitle}`:`${card.connection||card.connector}: ${card.title}`);cardSignatures.set(root,JSON.stringify([card,botName,inline]));
 const previewMissing=card.email_send&&(card.draft_contract_changed===true||!(['to','cc','bcc'].some(k=>card.email?.[k]?.text?.trim())&&card.email?.body));
 const header=el('header','connector-artifact-header');const brand=heading(card.connection||card.connector,request?'':card.source,card.tool,card.connector);
 if(request){const title=el('h3','connector-request-title',actionTitle),logo=brand.querySelector('.connector-logo');if(logo)header.append(logo);header.append(title);}else header.append(brand);
 // Older successful receipts predate delivery_state. Never turn a draft,
 // approval, or explicit delivery uncertainty into a sent confirmation.
 const delivered=card.email_send&&card.status==='completed'&&(!card.delivery_state||card.delivery_state==='sent');
 let status=labels[card.status]||card.status;
 if(card.email_send){
  if(delivered)status='Email sent';
  else if(card.status==='cancelled')status='Cancelled · Not sent';
  else if(['failed','interrupted','completed'].includes(card.status))status=card.delivery_state==='not_sent'?'Not sent: the call did not dispatch':'Delivery unknown. Check your Sent folder before sending again.';
  else if(['approved','ready','executing'].includes(card.status))status='Sending…';
  else status='Email draft · Not sent';
 }
 const stateLabel=el('span','connector-card-status status-'+card.status,status);stateLabel.setAttribute('role','status');if(inline){const meta=el('div','connector-inline-meta');stateLabel.prepend(document.createTextNode(card.status==='completed'?'✓ ':card.status==='denied'?'✗ ':''));meta.append(stateLabel,document.createTextNode(' · via '+(card.source||'Connector')+' · By '+(botName||'your bot')));root.append(meta);}else{if(request&&card.status==='pending'){stateLabel.classList.add('connector-request-announcement');stateLabel.textContent=root.classList.contains('connector-request-write')?'Approval needed':'Permission request';}header.append(stateLabel);root.append(header);}
 const operation=el('div','connector-operation');operation.append(el('span','connector-call-name',card.tool.split('__').at(-1)),el('span','',`By ${botName||'your bot'}`));if(card.kind!=='email'&&!inline&&!request)root.append(operation);
 const proposed=!slackReply&&!card.records?.length&&card.preview_records?.length&&card.status!=='completed';const shown=card.records?.length?card.records:(proposed?card.preview_records:[]);
 const content=el('div','connector-artifact-content');content.tabIndex=0;content.setAttribute('role','region');content.setAttribute('aria-label','Connector contents');root.append(content);const email=card.email||{},pending=card.status==='pending',retry=card.email_send&&['failed','interrupted'].includes(card.status);
 if(card.kind==='email'&&(email.body||email.subject||email.to||email.attachments?.length)){
  content.append(el('h3','connector-email-subject',email.subject?.text||'(No subject supplied)'));
  const meta=el('dl','connector-email-addresses');for(const key of ['from','to','cc','bcc']){const value=key==='from'?emailSenderLabel(email,card.account):email[key]?.text;if(value){meta.append(el('dt','',fieldNames[key]),el('dd','',value));}}content.append(meta);
  const body=el('div','connector-email-body');const text=email.body?.text||'No message body was supplied by this tool.';
  if(email.body?.format==='html'||email.body?.key?.includes('html')||card.input?.is_html===true||card.input?.body_type==='html'){body.classList.add('is-html');body.append(sanitizeHtml(text));}else body.textContent=text;
  if(email.body||!email.attachments?.length)content.append(body);
  if(card.skipped_inline_images>0)content.append(el('p','muted email-file-note',card.skipped_inline_images===1?'Left out one unused inline image.':`Left out ${card.skipped_inline_images} unused inline images.`));
  if(pending&&card.search_link_review)content.append(el('p','connector-outcome-warning','This saved draft links to a Google search for a web or IP address. Check the link before sending.'));
  const files=emailFiles(email,card.input);
  if(files.length){
   const legacyArrays=[card.input?.attachments,card.input?.attachment_ids,card.input?.message?.attachments].some(a=>Array.isArray(a)&&a.length);
   const canRemove=pending&&(card.can_remove_attachments??legacyArrays)&&!card.read_only&&!card.display_read_only&&!card.remote_draft_preview&&!card.draft_contract_changed;
   if(pending&&card.attachment_review)content.append(el('p','connector-outcome-warning','Check these files for images from earlier signatures.'));
   const remove=async(list,indices)=>{
    try{if(indices)await act('remove_selected_attachments',{indices});else await act('remove_attachments');}
    catch(error){showError(list,error);}
   };
   content.append(attachmentList(files,button,{remove:canRemove?remove:null,individual:card.can_remove_attachments===true&&files.length>1,state:reviewState}));
  }else if(email.has_attachments||card.input?.hasAttachments)content.append(el('p','muted email-file-note','This email has attachments. File details are unavailable.'));
 }else if(request&&slackReply){
  const {channel_id,message_ts,thread_ts,text,...other}=card.input;
  content.append(details({Account:card.account,Channel:channel_id,'Message ID':message_ts,...(thread_ts?{'Thread ID':thread_ts}:{}),...other,text},'slack',false,true));
 }else if(previewMissing){
  content.append(el('h3','','Email preview unavailable'),el('p','muted','Load the complete draft to review its recipients and message before sending.'));
 }else{
  if(!request&&(!inline||shown.length===1&&shown[0].title!==card.title))content.append(el('h3','',shown.length===1?shown[0].title:card.title));
  if(!shown.length||request){content.append(details(card.input,undefined,inline,request));if(!content.querySelector('dd'))content.append(el('p','muted','This tool provides no displayable item fields.'));
  }
 }
 if(shown.length){
  if(proposed)content.append(el('p','connector-proposed-label','Proposed details'));
  const records=el('div','connector-records');let expanded=false;
  const renderRecord=record=>{
   const item=el(shown.length>1?'details':'div','connector-record');if(shown.length>1)item.append(el('summary','',record.title));
   const fill=()=>{if(item.dataset.loaded)return;item.dataset.loaded='true';item.append(details(record.fields,card.connector,inline));
   if(record.email){const meta=el('dl','connector-email-addresses');for(const k of ['from','to','cc','bcc'])if(record.email[k]?.text)meta.append(el('dt','',fieldNames[k]),el('dd','',record.email[k].text));item.append(meta);if(record.email.body){const body=el('div','connector-email-body');if(record.email.body.format==='html'||record.email.body.key.includes('html')){body.classList.add('is-html');body.append(sanitizeHtml(record.email.body.text));}else body.textContent=record.email.body.text;item.append(body);}
    if(record.email.attachments?.length)item.append(attachmentList(record.email.attachments,button));
    else if(record.email.has_attachments)item.append(el('p','muted email-file-note','This email has attachments. File details are unavailable.'));
   }

   if(record.excerpt){const text=el('div','connector-record-excerpt');if(record.excerpt_html)text.append(sanitizeHtml(record.excerpt));else text.textContent=record.excerpt;item.append(text);}
   if(record.table?.rows?.length){const wrap=el('div','connector-table-scroll');wrap.tabIndex=0;wrap.setAttribute('role','region');wrap.setAttribute('aria-label',record.table.range||'Sheet cells');const table=el('table','connector-sheet-grid'),head=el('tr');for(const title of record.table.columns)head.append(el('th','',title));const thead=el('thead');thead.append(head);table.append(thead);const tbody=el('tbody');for(const cells of record.table.rows){const row=el('tr');for(const value of cells)row.append(el('td','',readable(value)));tbody.append(row);}table.append(tbody);wrap.append(table);item.append(wrap);if(record.table.truncated)item.append(el('p','muted small','Preview limited to 20 rows and 8 columns.'));}
   if(record.lines?.length){const table=el('table','connector-invoice-lines');const head=el('tr');for(const name of ['Description','Quantity','Rate','Amount'])head.append(el('th','',name));table.append(head);for(const line of record.lines){const row=el('tr');for(const key of ['description','quantity','rate','amount'])row.append(el('td','',readable(line[key])));table.append(row);}item.append(table);}
   };
   if(shown.length>1)item.addEventListener('toggle',()=>{if(item.open)fill();});else fill();
   return item;
  };
  const renderRecords=()=>records.replaceChildren(...shown.slice(0,expanded?shown.length:5).map(renderRecord));renderRecords();content.append(records);
  if(shown.length>5){const more=button('+'+(shown.length-5)+' more',()=>{expanded=!expanded;renderRecords();more.replaceChildren(el('span','',expanded?'Show fewer':'+'+(shown.length-5)+' more'));more.setAttribute('aria-expanded',String(expanded));},'subtle-button connector-show-more');more.setAttribute('aria-expanded','false');content.append(more);}
 }
 if(request){
  const provenance=el('details','connector-request-details');provenance.append(el('summary','','Request details'));
  const fields={Connection:card.connection||card.connector,Tool:card.tool,Via:card.source||'Connector',By:botName||'your bot',Permission:'This request only'};
  const format=card.input?.contentFormat||card.input?.content_format;if(format)fields.Format=format;
  if(card.created)fields['Requested at']=new Date(card.created*1000).toISOString();
  provenance.append(details(fields));content.append(provenance);
 }
 if(card.draft_contract_changed)content.prepend(el('p','connector-outcome-warning','This draft changed after review. Load the updated preview before sending.'));
 if(card.feedback)content.append(el('p','connector-feedback','Your feedback: '+card.feedback));
 if(!card.email_send&&['failed','interrupted'].includes(card.status))content.append(el('p','connector-outcome-warning',card.read_only===true||card.display_read_only===true?'This lookup did not finish.': 'The final external state is unconfirmed. Check the connected service before retrying a change.'));
 if(card.edited_by_user)content.append(el('p','connector-edit-receipt','Includes your saved edits'));
 const footer=el('footer','connector-card-actions');let sending=false,editorOpen=false,editorOpener=null;
 const syncActionState=()=>{
  const feedback=root.querySelector('.connector-feedback-form');
  for(const b of root.querySelectorAll('button')){
   const reading=feedback&&b.classList.contains('email-review-toggle');
   b.disabled=sending||b.dataset.previewBlocked==='true'||b.dataset.reviewRequested==='true'||
    (editorOpen&&!reading&&!b.closest('.connector-card-editor'))||
    (b.type==='submit'&&!!feedback&&!feedback.querySelector('textarea').value.trim());
  }
 };
 const act=async(action,values={})=>{
  if(sending)return;const restore=request&&(root.contains(document.activeElement)||document.activeElement===document.body);sending=true;for(const b of root.querySelectorAll('button'))b.disabled=true;
  const settleSend=action==='approve'&&card.email_send?onEmailSend?.():null;
  try{const next=await api('/connector-artifacts/'+encodeURIComponent(card.id),'POST',{action,revision:card.revision,...(card.review_digest?{review_digest:card.review_digest}:{}),...values});await onChange(next);
   if(restore&&['approve','deny','changes'].includes(action)&&(document.activeElement===document.body||root.contains(document.activeElement))){const current=document.querySelector('[data-connector-artifact="'+CSS.escape(card.id)+'"]');const target=[current?.querySelector('.decision-receipt-summary'),current?.closest('.connector-call')?.querySelector(':scope > summary'),current?.closest('.connector-stack')?.querySelector(':scope > summary'),current?.querySelector('.connector-card-status')].find(n=>n&&n.getClientRects().length);if(target){if(!target.matches('summary'))target.tabIndex=-1;target.focus({preventScroll:true});}}}catch(error){
   // Keep unsaved editor text when another device changed this revision.
   if(action==='edit')throw error;
   if(/draft changed|no longer pending|no longer waiting/i.test(error.message||'')){
    await onChange();
    const current=document.querySelector('[data-connector-artifact="'+CSS.escape(card.id)+'"]')||root;
    showError(current,new Error('This draft changed. Review the updated version before sending.'));
    return;
   }
   throw error;
  }finally{sending=false;syncActionState();settleSend?.();}
 };
 const showError=(form,error)=>{form.querySelector('[role=alert]')?.remove();const notice=el('p','connector-outcome-warning',error.message||String(error));notice.setAttribute('role','alert');form.append(notice);};
 const clearPanel=()=>{
  if(sending)return;
  const panel=root.querySelector('.connector-card-editor'),restore=panel?.contains(document.activeElement);
  panel?.disposeEmailEditor?.();panel?.remove();editorOpen=false;
  root.classList.remove('connector-editing','connector-feedback-open');syncActionState();
  if(restore&&editorOpener?.isConnected)editorOpener.focus({preventScroll:true});
  editorOpener=null;
 };
 const openEditor=form=>{
  const feedback=form.classList.contains('connector-feedback-form');
  const before=feedback&&emailNotice?root.getBoundingClientRect():null;
  if(form.getAttribute('aria-label')==='Edit email draft')form.classList.add('email-draft-editor');
  editorOpener=root.querySelector('.email-options-panel:popover-open')?root.querySelector('.email-options-toggle'):root.contains(document.activeElement)?document.activeElement:null;
  editorOpen=true;root.classList.add(feedback?'connector-feedback-open':'connector-editing');
  form.addEventListener('keydown',e=>{if(e.key==='Escape'&&!sending){e.preventDefault();clearPanel();}});
  root.append(form);syncActionState();
  // Feedback keeps the original draft readable. Only the direct editor
  // replaces it and locks its disclosure while fields are being changed.
  if(before){
   form.querySelector('textarea').focus({preventScroll:true});
   onEmailOpen?.(root,content,before);
   return;
  }
  if(form.classList.contains('email-draft-editor')){const body=form.querySelector('textarea[name=body]');if(body){const resize=()=>{body.style.height='auto';body.style.height=body.scrollHeight+'px';};body.addEventListener('input',resize);resize();let width=body.clientWidth;let resizeFrame=0;const observer=new ResizeObserver(()=>{if(!form.isConnected){observer.disconnect();return;}if(body.clientWidth!==width){width=body.clientWidth;cancelAnimationFrame(resizeFrame);resizeFrame=requestAnimationFrame(()=>{resizeFrame=0;if(form.isConnected)resize();});}});observer.observe(body);form.disposeEmailEditor=()=>{observer.disconnect();cancelAnimationFrame(resizeFrame);body.removeEventListener('input',resize);};}}form.querySelector('input,textarea,select')?.focus();};
 const editDescriptors=()=>{
  // Email edits are keyed by alias (to, cc, subject…), in compose order.
  const rank=key=>{const i=['to','cc','bcc','subject','body'].indexOf(key);return i<0?5:i;};
  if(card.kind==='email')return Object.entries(email).filter(([,f])=>f?.editable).sort(([a],[b])=>rank(a)-rank(b)).map(([key,f])=>({label:fieldNames[key]||key,key,text:String(f.text??''),type:key==='body'?'textarea':'text',array:f.array===true,encoding:f.encoding,recipients:['to','cc','bcc'].includes(key)}));
  return Object.entries(card.edit_fields||{}).filter(([,f])=>f&&f.text!==undefined&&f.key&&f.editable!==false).map(([key,f])=>({label:f.label||key,key:f.key,text:String(f.text??''),type:f.type||'text',options:Array.isArray(f.options)?f.options:[]}));
 };
 if(pending||retry){
  const approve=button(slackReply?'Allow once':card.email_send?'Send email':'Allow',()=>act('approve'),'primary small-button'+(request?' connector-request-allow':''));if(previewMissing){approve.disabled=true;approve.dataset.previewBlocked='true';}if(!retry)footer.append(approve);
  const descriptors=editDescriptors();
  if(descriptors.length)footer.append(button(retry?'Review to send again':card.kind==='email'?'Edit draft':'Edit fields',()=>{
   clearPanel();const form=el('form','connector-card-editor'),inputs={};form.setAttribute('aria-label',card.kind==='email'?'Edit email draft':'Edit connector fields');
   const recipientFields=descriptors.filter(f=>f.recipients),recipients=recipientFields.length?emailRecipients({fields:recipientFields,api:path=>api(path)}):null;if(recipients)form.append(recipients.element);form.addEventListener('input',()=>form.querySelector('[role=alert]')?.remove());
   for(const field of descriptors){if(field.recipients)continue;const label=el('label',card.kind==='email'?'email-field email-field-'+field.key:'',field.label),type=field.type==='textarea'?'textarea':'input',input=el(type);input.value=field.text;input.maxLength=field.type==='textarea'?100000:8000;input.name=field.key;input.dataset.editLabel=field.label;if(type==='textarea')input.rows=card.kind==='email'?5:10;input.autocomplete='off';input.spellcheck=field.key==='body'||field.key==='subject';label.append(input);form.append(label);inputs[field.label]=input;}
   const controls=el('div','connector-card-actions'),sendable=card.email_send&&pending&&!previewMissing;const save=button(retry?'Request new review':card.kind==='email'?'Save edits':'Save field changes',()=>{},sendable?'outline-button small-button':'primary small-button');save.type='submit';controls.append(button('Close',clearPanel,'subtle-button'),save);
   // Sending from the editor saves exactly what is on screen, then sends that revision.
   if(sendable){const sendNow=button('Send',async()=>{if(sending||!form.reportValidity())return;form.querySelector('[role=alert]')?.remove();const problem=recipients?.validate();if(problem){showError(form,new Error(problem.message));problem.focus();return;}
    const fields={...recipients?.changes(),...Object.fromEntries(descriptors.filter(f=>!f.recipients&&(inputs[f.label].value!==f.text||(card.body_resave_required&&f.key==='body'))).map(f=>[f.key,inputs[f.label].value]))};
    sending=true;for(const b of root.querySelectorAll('button'))b.disabled=true;const path='/connector-artifacts/'+encodeURIComponent(card.id);
    const settleSend=onEmailSend?.();
    try{let current=card;if(Object.keys(fields).length)current=await api(path,'POST',{action:'edit',revision:card.revision,fields});const sent=await api(path,'POST',{action:'approve',revision:current.revision,...(current.review_digest?{review_digest:current.review_digest}:{})});sending=false;clearPanel();await onChange(sent);}
    catch(error){sending=false;syncActionState();showError(form,error);}
    finally{settleSend?.();}
   },'primary small-button email-editor-send');sendNow.dataset.emailAction='send';controls.append(sendNow);}
   form.append(el('p','muted small',sendable?'Send uses the email exactly as shown here. Save keeps it here unsent.':card.kind==='email'?'Saving changes keeps this email here for review. It does not send it.':'Saving changes keeps this action here for review.'),controls);
   const unknown=retry&&card.delivery_state!=='not_sent';let confirmUnknown=null;
   if(unknown){const warning=el('label','email-retry-confirm');confirmUnknown=el('input');confirmUnknown.type='checkbox';confirmUnknown.required=true;warning.append(confirmUnknown,document.createTextNode('This may already have been sent. I checked my Sent folder and want a new review.'));controls.before(warning);}
   form.onsubmit=async e=>{e.preventDefault();if(sending||!form.reportValidity())return;form.querySelector('[role=alert]')?.remove();const problem=recipients?.validate();if(problem){showError(form,new Error(problem.message));problem.focus();return;}
    const fields={...recipients?.changes(),...Object.fromEntries(descriptors.filter(f=>!f.recipients&&(inputs[f.label].value!==f.text||(card.body_resave_required&&f.key==='body'))).map(f=>[f.key,inputs[f.label].value]))};if(!retry&&!Object.keys(fields).length){clearPanel();return;}try{await act(retry?'review_again':'edit',{fields,...(retry?{request_id:emailReviewStates.get(card.id)?.requestId||card.id,confirm_unknown:!unknown||confirmUnknown.checked}:{})});clearPanel();}catch(error){showError(form,error);syncActionState();}};openEditor(form);
  },'outline-button'));
  if(!retry)footer.append(button(request?'Ask for changes…':'Chat about this',()=>{
   clearPanel();
   const form=el('form','connector-card-editor connector-feedback-form');
   form.setAttribute('aria-label','Request changes');
   const label=el('label','','What would you like changed?'),input=el('textarea');
   input.rows=2;input.maxLength=8000;input.required=true;
   input.placeholder=card.email_send?'Ask for a different tone or a shorter draft…':'Describe the change…';
   const note=el('p','connector-feedback-note',card.email_send?'The email will stay unsent.':'This action will stay on hold.');
   note.id='feedback-note-'+card.id;input.setAttribute('aria-describedby',note.id);
   const controls=el('div','connector-card-actions'),send=el('button','primary small-button','Request changes');
   send.type='submit';
   label.append(input);controls.append(note,button('Cancel',clearPanel,'subtle-button'),send);form.append(label,controls);
   input.addEventListener('input',()=>{
    form.querySelector('[role=alert]')?.remove();
    send.disabled=sending||!input.value.trim();
   });
   form.onsubmit=async e=>{
    e.preventDefault();
    if(sending||!input.value.trim()||!form.reportValidity())return;
    form.querySelector('[role=alert]')?.remove();input.readOnly=true;
    form.setAttribute('aria-busy','true');send.textContent='Requesting…';
    try{await act('changes',{feedback:input.value});}
    catch(error){showError(form,error);}
    finally{form.removeAttribute('aria-busy');input.readOnly=false;send.textContent='Request changes';}
   };
   openEditor(form);
  },'outline-button'));
  if(!retry)footer.append(button('Decline',()=>act('deny'),'subtle-button'));
  if(pending&&card.email_send&&!slackReply&&!card.forced&&!previewMissing){const more=el('details','connector-send-policy');more.append(el('summary','','Sending permissions'),el('p','',`Allow ${botName||'this bot'} to send future emails through this same connection without asking. Other connector actions keep their existing permissions.`),button('Approve & allow future emails',()=>act('approve',{choice:'always_allow_email'}),'outline-button'));content.append(more);}
 }else footer.append(button('Chat about this',()=>onDiscuss(card),inline?'subtle-button connector-inline-discuss':'outline-button',inline?'reply':undefined));
 root.append(footer);
 if(emailNotice){
  if(card.review_requested){for(const b of footer.querySelectorAll('button'))if(b.textContent==='Review to send again'){b.disabled=true;b.dataset.reviewRequested='true';}content.append(el('p','muted small','A new review was requested. The earlier email is unchanged.'));}
  const model=reviewState;emailReviewStates.set(card.id,model);
  if(model.status!=='completed'&&card.status==='completed')model.open=false;
  model.status=card.status;
  root.classList.add('email-notice');header.firstChild?.remove();header.prepend(el('strong','email-notice-title',email.subject?.text?.trim()||card.title?.trim()||'(No subject)'));
  content.querySelector('.connector-email-subject')?.remove();
  const preview=el('div','email-notice-preview');header.after(preview);
  const previewText=content.querySelector('.connector-email-body')?.textContent?.replace(/\s+/g,' ').trim()||'';
  const attachmentCount=content.querySelectorAll(':scope > .connector-email-attachments .connector-attachment-chip').length;
  const terminal=card.status==='completed',mounted=document.querySelector('[data-connector-artifact="'+CSS.escape(card.id)+'"]'),settling=terminal&&mounted?.dataset.emailStatus&&mounted.dataset.emailStatus!=='completed';root.classList.toggle('email-terminal',terminal);root.dataset.emailStatus=card.status;
  const glyph=name=>button('',()=>{},'',name).querySelector('svg')||document.createDocumentFragment();
  if(delivered){
   root.classList.add('email-delivered');stateLabel.prepend(glyph('check'));header.prepend(stateLabel);
  }
  if(!terminal){
   const logo=brand.querySelector('.connector-logo')||el('span','connector-logo');
   if(!logo.childNodes.length)logo.append(glyph('envelope'));
   header.prepend(logo);
  }
  const toggle=el('button','icon-button email-review-toggle');toggle.type='button';
  content.id='email-content-'+card.id;toggle.setAttribute('aria-controls',content.id);
  toggle.dataset.messageFocus='email-toggle';content.dataset.messageFocus='email-content';
  toggle.onclick=()=>{model.open=!model.open;paint();};
  const send=[...footer.children].find(b=>b.classList.contains('primary'));
  // A held draft is one card: read it, edit it, discard it or send it here.
  const quick=el('span','email-quick-actions'),draftActions=card.email_send&&pending;
  if(draftActions){
   const byText=text=>[...footer.children].find(b=>b.textContent===text);
   const iconize=(b,name,label)=>{if(!b)return;b.replaceChildren(glyph(name));b.className='icon-button email-icon-action email-action-'+name;b.setAttribute('aria-label',label);b.title=label;quick.append(b);};
   const edit=byText('Edit draft');
   iconize(edit,'edit','Edit draft');edit?.append(el('span','','Edit'));const discard=byText('Decline');iconize(discard,'close','Discard draft');discard?.append(el('span','','Discard'));
   if(edit){const openEditor=edit.onclick;edit.onclick=event=>{model.open=true;paint(false);return openEditor(event);};}
   const discuss=byText('Chat about this');iconize(discuss,'chat','Chat about this');discuss?.append(el('span','','Chat about this'));
   if(send){send.replaceChildren(glyph('send'),el('span','','Send'));send.classList.add('email-send-icon');send.setAttribute('aria-label','Send email');send.title='Send email';quick.prepend(send);}
  }
  const options=el('div','email-options-panel');options.popover='auto';options.id='email-options-'+card.id;options.setAttribute('role','group');options.setAttribute('aria-label','Email options');
  // A menu holding one action is just a hidden button: show it directly.
  const rest=[...footer.children].filter(action=>action!==send&&!quick.contains(action));
  if(rest.length===1)quick.append(rest[0]);else options.append(...rest);
  const more=button('',()=>{
   if(options.matches(':popover-open')){options.hidePopover();return;}
   options.showPopover();
   const rect=more.getBoundingClientRect(),box=options.getBoundingClientRect();
   options.style.left=Math.max(8,Math.min(rect.left,innerWidth-box.width-8))+'px';
   options.style.top=Math.max(8,rect.top-box.height-8>=8?rect.top-box.height-8:Math.min(rect.bottom+8,innerHeight-box.height-8))+'px';
   options.querySelector('button:not(:disabled)')?.focus({preventScroll:true});
  },'icon-button email-options-toggle','more');
  // Associate the trigger with the popover so light-dismiss does not close it
  // before this same button can toggle it. The handler owns the default action.
  more.popoverTargetElement=options;const toggleOptions=more.onclick;more.onclick=event=>{event.preventDefault();toggleOptions();};
  more.setAttribute('aria-controls',options.id);more.setAttribute('aria-label','More email options');more.setAttribute('aria-expanded','false');
  options.addEventListener('toggle',()=>more.setAttribute('aria-expanded',String(options.matches(':popover-open'))));
  options.addEventListener('click',event=>{if(event.target.closest('button'))options.hidePopover();});
  options.addEventListener('keydown',event=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();options.hidePopover();more.focus({preventScroll:true});}});
  const final=el('div','email-review-final');if(options.children.length)final.append(more);root.append(options);
  if(pending&&previewMissing)final.append(button('Load preview',()=>act('changes',{feedback:'Load the full email draft using this same connection, then present it for my review again. Do not send it yet.'}),'outline-button email-load-preview'));
  if(send&&!quick.contains(send))quick.append(send);if(quick.children.length)final.append(quick);footer.replaceChildren(final);footer.classList.add('email-review-footer');
  // Keep visual and keyboard order identical, with Discard away from Send.
  if(draftActions){
   const discard=quick.querySelector('.email-action-close');
   if(final.contains(more))final.append(more);
   if(discard)final.append(discard);
  }
  header.append(toggle);
  // Delegate just the summary to the native button. Its disabled state also
  // protects the editor, and the full message stays selectable while reading.
  for(const area of [header,preview])area.addEventListener('click',event=>{
   if(event.composedPath().some(n=>n instanceof Element&&n.matches('button,a,input,textarea,select,summary')))return;
   toggle.click();
  });
  if(card.retry_unknown){const warning=el('p','connector-outcome-warning','This may already have been sent. Check your Sent folder before sending again.');footer.before(warning);}
  let disclosureMotion=null;
  function paint(animate=true){
   const before=root.isConnected?root.getBoundingClientRect():null;disclosureMotion?.cancel();
   const opening=model.open&&content.hidden;
   if(!model.open)content.style.removeProperty('max-height');
   if(options.matches(':popover-open'))options.hidePopover();
   content.hidden=!model.open;footer.hidden=terminal&&!model.open;
   if(send)send.hidden=!card.email_send&&!model.open;
   root.classList.toggle('email-review-open',model.open);toggle.replaceChildren(glyph(model.open?'chevronUp':'chevronDown'));toggle.setAttribute('aria-label',model.open?'Hide full email':'Show full email');toggle.title=model.open?'Hide full email':'Show full email';toggle.setAttribute('aria-expanded',String(model.open));
   preview.replaceChildren();preview.hidden=model.open||terminal;
   if(!preview.hidden){
    const recipients=['to','cc','bcc'].filter(k=>email[k]?.text?.trim()).map(k=>`${fieldNames[k]} ${email[k].text}`).join(' · ');if(recipients)preview.append(el('p','email-notice-recipient',`${recipients}${attachmentCount?' · '+attachmentCount+' '+(attachmentCount===1?'attachment':'attachments'):''}`));if(previewMissing)preview.append(el('p','muted email-preview-missing','The draft needs to be loaded before you can send it.'));
    if(previewText)preview.append(el('p','email-notice-excerpt',previewText.slice(0,360)+(previewText.length>360?'…':'')));
    if(!recipients&&attachmentCount)preview.append(el('p','email-notice-recipient',`${attachmentCount} ${attachmentCount===1?'attachment':'attachments'}`));
    if(pending&&(card.attachment_review||card.search_link_review)){
     const what=card.attachment_review?(card.search_link_review?'attachments and the Google search link':'attachments'):'the Google search link';
     preview.append(el('p','connector-outcome-warning',`Check ${what} before sending.`));
    }
   }
   if(before&&opening)onEmailOpen?.(root,content,before);
   const after=root.getBoundingClientRect().height;
   // Only the newly revealed content fades; layout is reserved once. Never
   // animate a live editor or the full transcript height while reading a draft.
   if(animate&&before?.height&&before.height!==after&&document.documentElement.dataset.motion!=='off'&&!matchMedia('(prefers-reduced-motion: reduce)').matches)disclosureMotion=(model.open?content:preview).animate([{opacity:0},{opacity:1}],{duration:160,easing:'ease-out'});
  }
  paint();
  if(settling)requestAnimationFrame(()=>{if(root.isConnected&&!document.hidden&&document.documentElement.dataset.motion!=='off'&&!matchMedia('(prefers-reduced-motion: reduce)').matches)root.animate([{opacity:0,transform:'translateY(4px)'},{opacity:1,transform:'none'}],{duration:180,easing:'cubic-bezier(.22,1,.36,1)'});});
  return root;
 }
 if(!inline&&(card.approval_id||card.email_send||['pending','denied','cancelled'].includes(card.status)))return decisionReceipt(root,{key:'connector:'+card.id,title:request?actionTitle:card.title,outcome:status,terminal:['approved','executing','completed','denied','cancelled'].includes(card.status)});return root;
}
