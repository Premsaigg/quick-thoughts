// A note deleted in the app: this add-on removes what it wrote for it, and nothing that anyone changed.
const Module=require('module'),fs=require('fs'),path=require('path'),os=require('os'),assert=require('assert');
const notices=[];class P{async loadData(){return this._d}async saveData(d){this._d=JSON.parse(JSON.stringify(d));}addCommand(){}addSettingTab(){}registerInterval(){}registerDomEvent(){}registerEvent(){}}
const ob={Plugin:P,PluginSettingTab:class{},Setting:class{},Notice:class{constructor(m){notices.push(m)}},moment:require('moment'),normalizePath:p=>p.replace(/\/+/g,'/').replace(/^\/|\/$/g,'')};
const o=Module._load;Module._load=(n,...a)=>n==='obsidian'?ob:o(n,...a);global.window={setInterval(){}};
const home=fs.mkdtempSync(path.join(os.tmpdir(),'qt-'));os.homedir=()=>home;const Q=require('../main.js');
const base=path.join(home,'Library/CloudStorage/GoogleDrive-a/My Drive/Obsidian captures');fs.mkdirSync(base,{recursive:true});
const files={},trash=[],F=p=>({path:p,basename:p.split('/').pop().slice(0,-3),stat:{ctime:Date.now()+1e4}});let locked='';
const links=()=>Object.fromEntries(Object.keys(files).filter(p=>p.endsWith('.md')).map(p=>{const to={};for(const m of files[p].matchAll(/\[\[(.*?)\]\]/g)){const t=Object.keys(files).find(x=>x.endsWith('/'+m[1]+'.md'));if(t)to[t]=(to[t]||0)+1}return[p,to]}));
const vault={configDir:'.obsidian',on(){},adapter:{exists:async p=>p in files||Object.keys(files).some(f=>f.startsWith(p+'/')),read:async p=>files[p]},getAbstractFileByPath:p=>p in files&&p!==locked?F(p):null,getMarkdownFiles:()=>Object.keys(files).filter(p=>p.endsWith('.md')).map(F),read:async f=>files[f.path],process:async(f,fn)=>{files[f.path]=fn(files[f.path])},createFolder:async()=>{},create:async(p,t)=>{assert(!(p in files));files[p]=t},trash:async(f,sys)=>{assert(sys);trash.push(f.path);delete files[f.path]}};
const app={vault,workspace:{onLayoutReady(){}},metadataCache:{getFileCache:f=>{const m=(files[f.path]||'').match(/created: (.*)/);return m?{frontmatter:{created:m[1]}}:{}},get resolvedLinks(){return links()}},fileManager:{generateMarkdownLink:f=>`[[${f.basename}]]`}};
const D='Daily/26 Dec 25.md',at=i=>'2026-12-25T08:0'+i+':00',note=(i,text,type='journal')=>({id:'n'+i,type,created:at(i),text}),out=(...n)=>({gone:n.map(({id,type,created})=>({id,type,created,at:1}))});
const phone=(...l)=>fs.writeFileSync(base+'/Phone captures.txt',l.map(x=>JSON.stringify(x)+'\n').join(''));
(async()=>{
files['.obsidian/daily-notes.json']='{"format":"YY MMM DD","folder":"Daily"}';files[D]='my words\n';
const q=new Q();q.app=app;q._d={routes:[{name:'Journal',drive:'',noteFolder:''},{name:'Thought',drive:'',noteFolder:'Writing/Thoughts'}],indexes:[{folder:'Writing',heading:'Writing'}]};await q.onload();
const a=note(1,'one'),b=note(2,'two\n\nmore'),c=note(3,'three'),t=note(4,'a thought','thought'),u=note(5,'another thought','thought'),v=note(6,'linked thought','thought'),w=note(7,'moved thought','thought');
phone(a,b,c);await q.run();
const three='my words\n\n**8:01 am**\none\n\n**8:02 am**\ntwo\n\nmore\n\n**8:03 am**\nthree\n';assert.equal(files[D],three);
// one that only left the file, by its age, stays
phone(b,c);await q.run();assert.equal(files[D],three);
// deleted: the middle one, then again, then the last
phone(a,c,out(b));await q.run();assert.equal(files[D],'my words\n\n**8:01 am**\none\n\n**8:03 am**\nthree\n');assert(/^Removed 1 note deleted/.test(notices.at(-1)));let n=notices.length,z=files[D];
await q.run();assert.equal(files[D],z);assert.equal(notices.length,n);
// changed here: it stays, and is said once. Still in another file, it does not come back.
files[D]=files[D].replace('three','three, by hand');z=files[D];phone(a,out(b,c));fs.writeFileSync(base+'/Phone captures (1).txt',JSON.stringify(b)+'\n');await q.run();assert.equal(files[D],z);assert(/^1 note deleted in the app was changed/.test(notices.at(-1)));n=notices.length;await q.run();assert.equal(notices.length,n);assert.equal(files[D],z);
// deleted before Obsidian saw it
phone(a,out(note(8,'never')),note(8,'never'));await q.run();assert.equal(files[D],z);
// notes of their own, linked in the day's note
phone(a,t,u,v,w);await q.run();const N=x=>`Writing/Thoughts/${x}.md`;assert(files[D].endsWith('## Writing\n**8:04 am** in Thoughts\n![[a thought]]\n\n**8:05 am** in Thoughts\n![[another thought]]\n\n**8:06 am** in Thoughts\n![[linked thought]]\n\n**8:07 am** in Thoughts\n![[moved thought]]\n'),files[D]);
// not loaded yet: it is tried again
locked=N('a thought');phone(a,out(t));await q.run();assert.deepEqual(trash,[]);locked=D;await q.run();assert.deepEqual(trash,[]);locked='';
await q.run();assert.deepEqual(trash,[N('a thought')]);assert(files[D].includes('## Writing\n**8:05 am** in Thoughts\n![[another thought]]\n\n**8:06'),files[D]);
// changed, or linked from another note: the note and its link stay
files[N('another thought')]=files[N('another thought')].replace('type:','tags: x\ntype:');files['Writing/Mine.md']='see [[linked thought]]';z=files[D];phone(a,out(u,v));await q.run();assert(N('another thought')in files&&N('linked thought')in files);assert.equal(files[D].startsWith(z.trimEnd()),true);assert.equal(trash.length,1);assert(/^2 notes deleted in the app were/.test(notices.at(-1)));
// the last one; and a new note with its name counts as new
z=files[D];phone(a,out(w));await q.run();assert.equal(trash.length,2);assert(!files[D].includes('moved thought'));const again=note(9,'moved thought','thought');phone(a,out(w),again);await q.run();assert(files[D].includes('**8:09 am** in Thoughts\n![[moved thought]]'),files[D]);
// edited and then deleted, all before Obsidian looked
phone({...a,text:'one, better',edited:5},out(a));await q.run();assert(!files[D].includes('8:01'));assert(files[D].startsWith('my words\n\n**8:03 am**'),files[D]);
console.log('ok4')})().catch(e=>{console.error(e);process.exit(1)});
