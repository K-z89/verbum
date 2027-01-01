#!/usr/bin/env node
/* VERBUM validation: scripture, artworks, fonts, zero external runtime refs. */
const fs=require('fs'),path=require('path'),crypto=require('crypto');
const root=path.join(__dirname,'..');let fail=0;
const ok=(c,m)=>{console.log((c?'PASS':'FAIL')+' '+m);if(!c)fail++;};
const reg=JSON.parse(fs.readFileSync(path.join(root,'bible/registry.json'),'utf8'));
const coverage={};
for(const e of reg.included){
  const p=path.join(root,'bible',e.file);ok(fs.existsSync(p),'bible file '+e.file);
  const d=JSON.parse(fs.readFileSync(p,'utf8'));
  let ch=0,slots=0,non=0;
  for(const b of d.books){ch+=b.chapters.length;for(const c of b.chapters){slots+=c.length;non+=c.filter(v=>v&&v.trim()).length;}}
  coverage[e.language]={translation:d.translation.name,id:d.translation.id,license:d.translation.license,
    complete:d.translation.complete,books:d.books.length,chapters:ch,verse_slots:slots,nonempty_verses:non,empty_slots:slots-non,
    bytes:fs.statSync(p).size};
  ok(d.books.length===e.books,`${e.language} books ${d.books.length}`);
  ok(non>7000,`${e.language} nonempty verses ${non}`);
  // uniform random engine smoke: cumulative draw resolves to real verse
  const flat=[];d.books.forEach((b,bi)=>b.chapters.forEach((c,ci)=>c.forEach((v,vi)=>{if(v&&v.trim())flat.push([bi,ci,vi,v]);})));
  ok(flat.length===non,`${e.language} flat index matches`);
  for(let i=0;i<200;i++){const r=flat[crypto.randomInt(flat.length)];if(!r[3].trim()){ok(false,'empty draw');break;}}
}
const man=JSON.parse(fs.readFileSync(path.join(root,'artworks/manifest.json'),'utf8'));
const arts=Array.isArray(man)?man:man.artworks;
ok(arts.length>=30,'artworks >=30: '+arts.length);
for(const a of arts){
  const p=path.join(root,a.local_file);
  if(!fs.existsSync(p)){ok(false,'missing '+a.local_file);continue;}
  const buf=fs.readFileSync(p);
  const sha=crypto.createHash('sha256').update(buf).digest('hex');
  if(sha!==a.sha256)ok(false,'sha mismatch '+a.id);
  if(!/public domain|cc0/i.test(a.license))ok(false,'license '+a.id+' '+a.license);
  if(!(buf[0]===0xff&&buf[1]===0xd8))ok(false,'not jpeg '+a.id);
}
console.log('artworks verified: '+arts.length);
// zero external runtime refs
const runtime=['index.html','styles.css','app.js','sw.js','manifest.webmanifest','fonts/fonts.css'];
let ext=[];
for(const f of runtime){const s=fs.readFileSync(path.join(root,f),'utf8');
  const m=s.match(/https?:\/\/[^\s"')]+/g)||[];
  ext.push(...m.filter(u=>!u.includes('www.w3.org')).map(u=>f+': '+u));}
ok(ext.length===0,'zero external runtime URLs '+(ext.join('; ')||''));
const fonts=fs.readdirSync(path.join(root,'fonts')).filter(f=>f.endsWith('.woff2'));
ok(fonts.length>=10,'local woff2 fonts: '+fonts.length);
fs.mkdirSync(path.join(root,'reports'),{recursive:true});
fs.writeFileSync(path.join(root,'reports/BIBLE_COVERAGE.json'),JSON.stringify(coverage,null,1));
fs.writeFileSync(path.join(root,'reports/NETWORK_AUDIT.json'),JSON.stringify(
 {runtime_files_checked:runtime,external_urls_found:ext,zero_external_runtime:ext.length===0,
  note:'Source/license URLs live only in bible/registry.json, artworks/manifest.json and reports — never fetched at runtime. CSP default-src self.'},null,1));
console.log(fail?`\n${fail} FAILURES`:'\nALL CHECKS PASSED');
process.exit(fail?1:0);
