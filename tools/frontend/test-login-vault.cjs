// Synthetic data only. Run directly with node, without an app or server.
const assert=require('node:assert/strict');
const {createCipheriv,pbkdf2Sync,randomBytes,randomUUID,webcrypto}=require('node:crypto');
const fs=require('node:fs'),path=require('node:path');
globalThis.crypto??=webcrypto;

const passphrase='example vault phrase 🦦',scope=randomUUID();
const empty={scope,revision:0,envelope:null};
const item={id:randomUUID(),bot:'alpha',origin:'https://example.test:9443',username:'name@example.test',password:'  Fictitious ✨  '};
const entries=[item,{...item,id:randomUUID(),bot:'bravo'},{...item,id:randomUUID(),username:''}];

// Independent v1 producer also lets us test decrypt-time schema validation.
function fixture(plaintext){
  const salt=randomBytes(16),iv=randomBytes(12);
  const key=pbkdf2Sync(passphrase,salt,600000,32,'sha256');
  const cipher=createCipheriv('aes-256-gcm',key,iv);
  cipher.setAAD(Buffer.from(JSON.stringify(['kindred-login-vault',1,scope,7])));
  const ciphertext=Buffer.concat([cipher.update(plaintext),cipher.final(),cipher.getAuthTag()]);
  return {scope,revision:7,envelope:{v:1,salt:salt.toString('base64'),iv:iv.toString('base64'),ciphertext:ciphertext.toString('base64')}};
}

(async()=>{
  const source=fs.readFileSync(path.join(__dirname,'../../ui/login-vault.js'),'base64');
  const {unlockVault,sealVault,loginGrant,websiteAccounts,sharedLogin}=await import('data:text/javascript;base64,'+source);
  for(const bad of ['x'.repeat(13),'🌈'.repeat(7),' '.repeat(14),'x'.repeat(1025),'x'.repeat(14)+'\uD800'])
    await assert.rejects(unlockVault(empty,bad),/passphrase/);

  const unlocked=await unlockVault(empty,passphrase);
  assert.deepEqual(unlocked.entries,[]);
  assert.equal(unlocked.key.extractable,false);
  assert.deepEqual(unlocked.key.algorithm,{name:'AES-GCM',length:256});
  await assert.rejects(crypto.subtle.exportKey('raw',unlocked.key));

  const envelope=await sealVault(empty,unlocked,entries);
  assert.deepEqual(Object.keys(envelope).sort(),['ciphertext','iv','salt','v']);
  assert.equal(Buffer.from(envelope.salt,'base64').length,16);
  assert.equal(Buffer.from(envelope.iv,'base64').length,12);
  assert.notEqual((await sealVault(empty,unlocked,entries)).iv,envelope.iv);
  const record={scope,revision:1,envelope};
  const reopened=await unlockVault(record,passphrase);
  assert.deepEqual(reopened.entries,entries);
  assert.equal(websiteAccounts(reopened.entries,item.origin).length,3,'Legacy accounts remain available across bots');
  assert.equal(websiteAccounts(reopened.entries,'https://example.test').length,0,'A different port is a different website');
  assert.equal(loginGrant(record,reopened,item,'bravo'),null,'No automatic grant for an ambiguous site');
  const shared={...item,bot:sharedLogin};
  const single={scope,revision:1,envelope:await sealVault(empty,unlocked,[shared])};
  const owner=await unlockVault(single,passphrase);
  const grant=loginGrant(single,owner,shared,'bravo'),site={origin:item.origin,username:true};
  assert.deepEqual(await grant(single,'bravo',site),shared);
  assert.equal(await grant(single,'alpha',site),null,'A temporary authorization names one bot');
  assert.equal(await grant({...single,revision:2},'bravo',site),null);
  assert.equal(await grant({...single,scope:randomUUID()},'bravo',site),null);
  assert.equal(await grant(single,'bravo',{...site,username:false}),null);
  assert.equal(await grant(single,'bravo',{...site,origin:'https://elsewhere.test'}),null);
  assert.deepEqual((await unlockVault(fixture(JSON.stringify(entries)),passphrase)).entries,entries);
  const denied=e=>e.message==='Couldn’t unlock saved logins. Check your vault passphrase or reload the vault.'&&!e.cause;
  await assert.rejects(unlockVault(record,'totally wrong secret'),denied);
  await assert.rejects(unlockVault({...record,revision:2},passphrase),denied);
  await assert.rejects(unlockVault({...record,scope:randomUUID()},passphrase),denied);
  const corrupt=Buffer.from(envelope.ciphertext,'base64');
  corrupt[corrupt.length-1]^=1;
  for(const bad of [{v:2},{extra:true},{salt:envelope.salt.slice(0,-1)},{iv:'\n'+envelope.iv},
    {ciphertext:corrupt.toString('base64')},{ciphertext:Buffer.alloc(512*1024+1).toString('base64')}])
    await assert.rejects(unlockVault({...record,envelope:{...envelope,...bad}},passphrase),denied);
  await assert.rejects(unlockVault(fixture('invalid secret text'),passphrase),denied);
  await assert.rejects(unlockVault(fixture(JSON.stringify([{...item,extra:true}])),passphrase),denied);

  for(const bad of [{id:'no'},{bot:''},{password:''},{username:null},{code:'000000'},{password:'two\nlines'},
    {password:'é'.repeat(4097)},{username:'é'.repeat(257)},...['http://example.test','https://user@example.test',
      'https://EXAMPLE.test','https://example.test:443','https://example.test/','https://example.test#x'].map(origin=>({origin}))])
    await assert.rejects(sealVault(record,reopened,[{...item,...bad}]),/Check the website/);
  for(const dupe of [{...item,username:'other'},{...item,id:randomUUID()}])
    await assert.rejects(sealVault(record,reopened,[item,dupe]),/already saved/);
  const many=Array.from({length:64},(_,i)=>({...item,id:randomUUID(),username:String(i),password:'x'.repeat(8192)}));
  await assert.rejects(sealVault(record,reopened,many),/full/);
  const large={scope,revision:2,envelope:await sealVault(record,reopened,many.slice(1))};
  assert.deepEqual((await unlockVault(large,passphrase)).entries,many.slice(1));

  // Rotation uses a fresh salt without resetting the server's revision.
  const rotate={...record,envelope:null},nextPassphrase='different test phrase';
  const next=await unlockVault(rotate,nextPassphrase);
  const rotated={scope,revision:2,envelope:await sealVault(rotate,next,entries)};
  assert.notEqual(rotated.envelope.salt,envelope.salt);
  assert.deepEqual((await unlockVault(rotated,nextPassphrase)).entries,entries);
  await assert.rejects(unlockVault(rotated,passphrase),denied);
  for(const other of [rotate,rotated,{...record,scope:randomUUID()}])
    await assert.rejects(sealVault(other,reopened,entries),/vault has changed/);
  console.log('Login vault encryption, scope, tampering, entry validation, bounds and passphrase rotation passed.');
})().catch(e=>{console.error(e.message);process.exitCode=1;});
