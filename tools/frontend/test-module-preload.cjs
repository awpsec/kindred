// index.html preloads every statically imported module so the browser fetches the
// whole graph in one parallel wave instead of five dependent round trips. This
// keeps that list in step with the real imports.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const ui=path.resolve(__dirname,'../../ui');
const imports=file=>{const source=fs.readFileSync(path.join(ui,file),'utf8'),out=[];
 for(const m of source.matchAll(/(?:^|[;\n}])\s*import\s+(?:[^'"]*?from\s*)?['"](\.\/[^'"]+)['"]/g))out.push(path.posix.normalize(path.posix.join(path.posix.dirname(file),m[1])));
 for(const m of source.matchAll(/export\s+[^'"]*?from\s*['"](\.\/[^'"]+)['"]/g))out.push(path.posix.normalize(path.posix.join(path.posix.dirname(file),m[1])));
 return out;};
const html=fs.readFileSync(path.join(ui,'index.html'),'utf8');
const seen=new Set(),queue=['app.js'];
while(queue.length){const file=queue.shift();for(const next of imports(file))if(!seen.has(next)){seen.add(next);queue.push(next);}}
const preloaded=new Set([...html.matchAll(/<link rel="modulepreload" href="\/([^"]+)"/g)].map(m=>m[1]));
const missing=[...seen].filter(f=>!preloaded.has(f)),stale=[...preloaded].filter(f=>!seen.has(f));
assert.deepEqual(missing,[],'Add these static imports to index.html modulepreload: '+missing.join(', '));
assert.deepEqual(stale,[],'Remove modulepreload links that app.js no longer imports: '+stale.join(', '));
for(const f of seen)assert(fs.existsSync(path.join(ui,f)),f+' must exist');
console.log(JSON.stringify({passed:true,modules:seen.size}));
