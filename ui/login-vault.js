// Version 1 encrypts the entire login list, including account and site names.
// Only the encrypted envelope is portable. An unlock stays in the owner dialog.
const encoder=new TextEncoder();
const MAX_BYTES=512*1024, VERSION=1;
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const binding=Symbol('vault binding');
// Keep v1 readable on older devices. Older per-bot IDs disambiguate legacy
// duplicates. New clients select by exact origin inside this profile.
export const sharedLogin='*';
export const websiteAccounts=(entries,origin)=>entries.filter(e=>e.origin===origin);

function base64(bytes){
  let raw='';
  for(let i=0;i<bytes.length;i+=16384)raw+=String.fromCharCode(...bytes.subarray(i,i+16384));
  return btoa(raw);
}

function decode(value,min,max=min){
  if(typeof value!=='string'||value.length>4*Math.ceil(max/3))throw Error('Invalid vault data.');
  const raw=atob(value);
  if(raw.length<min||raw.length>max||btoa(raw)!==value)throw Error('Invalid vault data.');
  return Uint8Array.from(raw,c=>c.charCodeAt(0));
}

function validText(value,max){
  // TextEncoder replaces lone surrogates, which would make distinct inputs equal.
  if(typeof value!=='string'||value.length>max||/[\u0000-\u001f\u007f-\u009f\ud800-\udfff]/u.test(value))return false;
  const bytes=encoder.encode(value);
  bytes.fill(0);
  return bytes.length<=max;
}

function exactFields(value,fields){
  return value!==null&&typeof value==='object'&&!Array.isArray(value)
    &&Object.keys(value).length===fields.length&&fields.every(k=>Object.hasOwn(value,k));
}

function validOrigin(origin){
  if(typeof origin!=='string'||origin.length>512||!origin.startsWith('https://'))return false;
  try{return new URL(origin).origin===origin;}catch{return false;}
}

function validateEntries(entries){
  if(!Array.isArray(entries)||entries.length>512)throw Error('The vault can hold up to 512 logins.');
  const ids=new Set(),accounts=new Set();
  for(const item of entries){
    if(!exactFields(item,['id','bot','origin','username','password'])||
       typeof item.id!=='string'||!uuid.test(item.id)||!validText(item.bot,128)||!item.bot.trim()||
       !validOrigin(item.origin)||!validText(item.username,512)||!validText(item.password,8192)||!item.password)
      throw Error('Check the website, username and password for this login.');
    const account=JSON.stringify([item.bot,item.origin,item.username]);
    if(ids.has(item.id.toLowerCase())||accounts.has(account))throw Error('This account is already saved for this website.');
    ids.add(item.id.toLowerCase());
    accounts.add(account);
  }
}

function algorithm(scope,revision,iv){
  if(typeof scope!=='string'||!uuid.test(scope)||!Number.isSafeInteger(revision)||revision<1)
    throw Error('Invalid vault version. Reload the vault.');
  const additionalData=encoder.encode(JSON.stringify(['kindred-login-vault',VERSION,scope,revision]));
  return {name:'AES-GCM',iv,additionalData,tagLength:128};
}

const importKey=raw=>crypto.subtle.importKey('raw',raw,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);

async function deriveKey(passphrase,salt){
  const bytes=encoder.encode(passphrase);
  let material;
  try{material=await crypto.subtle.importKey('raw',bytes,'PBKDF2',false,['deriveBits']);}
  finally{bytes.fill(0);}
  return new Uint8Array(await crypto.subtle.deriveBits(
    {name:'PBKDF2',hash:'SHA-256',iterations:600000,salt},material,256
  ));
}

// About 119 random bits, in characters that can't be mistaken for each other.
export function newPassphrase(){
  const letters='abcdefghjkmnpqrstuvwxyz23456789';
  const picks=[];
  while(picks.length<24){
    // Reject the one value past the end so every character stays equally likely.
    for(const value of crypto.getRandomValues(new Uint8Array(48)))
      if((value&31)<31&&picks.length<24)picks.push(letters[value&31]);
  }
  return picks.join('').match(/.{4}/g).join('-');
}

// `device.keep` receives the derived key only when the owner's own device may
// stay unlocked. `device.key` is that same value, read back later.
export async function unlockVault(record,passphrase,device={}){
  if(!globalThis.crypto?.subtle)throw Error('Open Kindred over HTTPS or in the desktop app to use saved logins.');
  if(device.key&&(!record?.envelope||record.envelope.salt!==device.key.salt))
    throw Error('The vault has changed. Unlock it again.');
  if(device.key)passphrase='';
  if(!validText(passphrase,1024))throw Error('Use a single-line vault passphrase of up to 1,024 UTF-8 bytes.');
  if(!device.key&&record?.envelope===null&&(!passphrase.trim()||[...passphrase].length<14))
    throw Error('Use at least 14 characters for your vault passphrase.');
  let plaintext,raw;
  try{
    const {scope,revision,envelope}=record;
    const create=envelope===null;
    if(!Number.isSafeInteger(revision)||revision<0||typeof scope!=='string'||!uuid.test(scope)||
       (!create&&(!exactFields(envelope,['v','salt','iv','ciphertext'])||envelope.v!==VERSION)))
      throw Error('Invalid vault data.');
    const saltBytes=create?crypto.getRandomValues(new Uint8Array(16)):decode(envelope.salt,16);
    const params=create?null:algorithm(scope,revision,decode(envelope.iv,12));
    const ciphertext=create?null:decode(envelope.ciphertext,16,MAX_BYTES);
    raw=device.key?decode(device.key.key,32):await deriveKey(passphrase,saltBytes);
    const key=await importKey(raw);
    let entries=[];
    if(!create){
      plaintext=new Uint8Array(await crypto.subtle.decrypt(params,key,ciphertext));
      entries=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(plaintext));
      validateEntries(entries);
    }
    const salt=base64(saltBytes),unlocked={key,salt,entries};
    Object.defineProperty(unlocked,binding,{value:{scope,salt,key,createdAt:create?revision:null}});
    device.keep?.({salt,key:base64(raw)});
    return unlocked;
  }catch{
    // Crypto and parse errors must never surface input or decrypted fragments.
    throw Error('Couldn’t unlock saved logins. Check your vault passphrase or reload the vault.');
  }finally{plaintext?.fill(0);raw?.fill(0);}
}

export async function sealVault(record,unlocked,entries){
  const bound=unlocked?.[binding];
  if(!bound||bound.key!==unlocked.key||bound.salt!==unlocked.salt||bound.scope!==record?.scope||
     !Number.isSafeInteger(record.revision)||record.revision<0||
     (record.envelope===null?bound.createdAt!==record.revision:
       record.envelope?.v!==VERSION||record.envelope.salt!==bound.salt))
    throw Error('The vault has changed. Unlock it again.');
  validateEntries(entries);
  const plaintext=encoder.encode(JSON.stringify(entries));
  try{
    if(plaintext.length+16>MAX_BYTES)throw Error('The vault is full. Remove a saved login and try again.');
    // The server commits a successful write at the next revision. Every attempt,
    // including a retry after a conflict, gets a new 96-bit IV.
    const iv=crypto.getRandomValues(new Uint8Array(12));
    const params=algorithm(record.scope,record.revision+1,iv);
    const encrypted=await crypto.subtle.encrypt(params,bound.key,plaintext)
      .catch(()=>{throw Error('Couldn’t encrypt saved logins. Unlock the vault and try again.');});
    return {v:VERSION,salt:bound.salt,iv:base64(iv),ciphertext:base64(new Uint8Array(encrypted))};
  }finally{plaintext.fill(0);}
}

// Only a sole matching account may be approved for reuse. Capture the
// nonexportable key separately so the grant retains no decrypted entries.
export function loginGrant(record,unlocked,item,bot){
  const {scope,revision}=record,{origin,id}=item;
  const matches=websiteAccounts(unlocked.entries,origin);
  if(matches.length!==1||matches[0].id!==id||!record.envelope||
      unlocked[binding]?.scope!==scope||unlocked[binding]?.key!==unlocked.key||
      record.envelope.salt!==unlocked.salt)return null;
  return grantForKey(unlocked.key,scope,revision,bot,origin,id);
}

function grantForKey(key,scope,revision,bot,origin,id){
  return async (record,botId,site)=>{
    if(record?.scope!==scope||record.revision!==revision||!record.envelope||
       botId!==bot||site?.origin!==origin)return null;
    let plaintext;
    try{
      const {iv,ciphertext,v}=record.envelope;
      if(v!==VERSION)return null;
      const params=algorithm(scope,revision,decode(iv,12));
      plaintext=new Uint8Array(await crypto.subtle.decrypt(params,key,decode(ciphertext,16,MAX_BYTES)));
      const entries=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(plaintext));
      validateEntries(entries);
      const matches=websiteAccounts(entries,origin);
      const entry=matches[0];
      return matches.length===1&&entry.id===id&&!!entry.username===site.username?entry:null;
    }catch{return null;}
    finally{plaintext?.fill(0);}
  };
}
