const Module=require('module'),fs=require('fs'),path=require('path'),os=require('os'),assert=require('assert');
class P{async loadData(){return this._d}async saveData(d){this._d=JSON.parse(JSON.stringify(d));}addCommand(){}addSettingTab(){}registerInterval(){}registerDomEvent(){}registerEvent(){}}
const ob={Plugin:P,PluginSettingTab:class{},Setting:class{},Notice:class{},moment:require('moment'),normalizePath:p=>p.replace(/\/+/g,'/').replace(/^\/|\/$/g,'')};
const o=Module._load;Module._load=(n,...a)=>n==='obsidian'?ob:o(n,...a);global.window={setInterval(){}};
const home=fs.mkdtempSync(path.join(os.tmpdir(),'qt-'));os.homedir=()=>home;const Q=require('../main.js');
const src=path.join(home,'Library/CloudStorage/GoogleDrive-b/My Drive/Obsidian captures/Info brain');fs.mkdirSync(src,{recursive:true});
const cap=(n,t)=>fs.writeFileSync(path.join(src,n+'.md'),`---\ntype: thought\ndate: ${n.slice(0,10)}\ncreated: ${n.slice(0,10)}T${n.slice(11,13)}:${n.slice(13,15)}:${n.slice(15,17)}\n---\n${t}\n`);
const files={},st={},H={};const add=(p,t,c=1)=>{files[p]=t;st[p]=c};const F=p=>({path:p,basename:p.split('/').pop().slice(0,-3),stat:{ctime:st[p]}});
const vault={configDir:'.obsidian',on:(e,f)=>{H[e]=f},adapter:{exists:async p=>p in files||Object.keys(files).some(f=>f.startsWith(p+'/')),read:async p=>files[p]},getAbstractFileByPath:p=>p in files?F(p):null,getMarkdownFiles:()=>Object.keys(files).filter(p=>p.endsWith('.md')&&!p.startsWith('.')).map(F),read:async f=>{if(f.path.includes('locked'))throw new Error('locked');return files[f.path]},process:async(f,fn)=>{files[f.path]=fn(files[f.path])},createFolder:async()=>{},create:async(p,t)=>{assert(!(p in files));add(p,t,Date.now())}};
const app={vault,workspace:{onLayoutReady(){}},metadataCache:{getFileCache:f=>{const m=(files[f.path]||'').match(/created: (.*)/);return m?{frontmatter:{created:m[1]}}:{}}},fileManager:{generateMarkdownLink:(f,p,sub='')=>`[[${f.basename}${sub}]]`}};
add('.obsidian/daily-notes.json','{"format":"YY MMM DD","folder":"1-Writing/Daily"}');add('1-Writing/Sports/old.md','old');add('1-Writing/Daily/26 Dec 24.md','my words');
(async()=>{let q=new Q();q.app=app;q._d={subfolder:'Info brain',source:'',suffix:'',noteFolder:'1-Writing/Thoughts',indexes:[{folder:'1-Writing',heading:'Writing'},{folder:'Rd-highlight',heading:'Reading'}],baselined:['1-Writing'],known:['1-Writing/Sports/old.md'],since:Date.now()-1000,imported:[]};add('Rd-highlight/oldread.md','x');await q.onload();
cap('2026-12-24 171100 a','Why "cycling": is/was fun?\nmore [[Link]]');cap('2026-12-24 171200 b','Why "cycling": is/was fun?\ndifferent');await q.run(true);
const today=ob.moment().format('YY MMM DD');const D='1-Writing/Daily/26 Dec 24.md';assert(files[D].endsWith('## Writing\n**5:11 pm** in Thoughts\n![[Why cycling is was fun more Link]]\n\n**5:12 pm** in Thoughts\n![[Why cycling is was fun different]]\n'),files[D]);assert(files[D].startsWith('my words\n'));assert(!files[D].includes('old'));
let b=JSON.stringify(files);await q.run(true);assert.equal(JSON.stringify(files),b);
add('1-Writing/Sports/Weekly/Untitled.md','x',Date.now());await q.run();assert.equal(JSON.stringify(files).includes('[[Untitled]]'),false);
delete files['1-Writing/Sports/Weekly/Untitled.md'];add('1-Writing/Sports/Weekly/New piece.md','x',Date.now());add('Rd-highlight/r.md','# r\n## Metadata\n- a\n## Highlights\n- b\n',Date.now());await q.run();
const T=`1-Writing/Daily/${today}.md`;assert(files[T].includes(' in Sports/Weekly\n![[New piece]]\n'));assert(/## Reading\n\*\*.*\[\[r\]\]\n!\[\[r#Highlights\]\]\n/.test(files[T]),files[T]);assert(!JSON.stringify(files).includes('[[oldread]]'));
// without their text, the links are bullets
q.settings.show=false;add('Rd-highlight/s.md','x',Date.now());await q.run();assert(/!\[\[r#Highlights\]\]\n- \*\*.*\[\[s\]\]\n$/.test(files[T]),files[T]);q.settings.show=true;
// a note that can't be read is shown whole, and holds nothing up
add('Rd-highlight/locked.md','x',Date.now());await q.run();assert(files[T].endsWith('\n![[locked]]\n'),files[T]);
// rename stays known
files['1-Writing/Sports/Moved.md']='x';st['1-Writing/Sports/Moved.md']=Date.now();delete files['1-Writing/Sports/Weekly/New piece.md'];H.rename({path:'1-Writing/Sports/Moved.md'},'1-Writing/Sports/Weekly/New piece.md');b=files[T];await q.run();assert.equal(files[T],b);
// lost imported list: no duplicate notes
app.metadataCache.getFileCache=()=>null;cap('2026-12-20 080000 c','late one');await q.run();assert(files['1-Writing/Daily/26 Dec 20.md'].includes('[[late one]]'));q._d.imported=[];let q2=new Q();q2.app=app;q2._d=q._d;await q2.onload();b=JSON.stringify(files);await q2.run();assert.equal(JSON.stringify(files),b);
// a thought edited on the phone, after it was moved and given a property
const top=path.dirname(src),W=(t,e)=>fs.writeFileSync(top+'/Phone captures.txt',JSON.stringify({id:'9',type:'thought',created:'2026-12-20T09:00:00',text:t,edited:e}));W('phone thought');await q2.run();
const N='1-Writing/Thoughts/phone thought.md';assert(files[N].endsWith('---\nphone thought\n'));const M='1-Writing/Sports/phone thought.md';files[M]=files[N].replace('type:','tags: x\ntype:');st[M]=1;delete files[N];H.rename({path:M},N);
W('phone thought\nlonger',3);await q2.run();assert(files[M].endsWith('---\nphone thought\nlonger\n')&&files[M].includes('tags: x'));assert(!(N in files));
files[M]+='mine';b=files[M];W('x',4);await q2.run();assert.equal(files[M],b);delete files[M];W('y',5);await q2.run();assert(!(N in files));
console.log('ok2')})().catch(e=>{console.error(e);process.exit(1)});
