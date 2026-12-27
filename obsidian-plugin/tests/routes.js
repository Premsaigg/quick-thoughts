// Obsidian's settings page, as far as the add-on uses it: it keeps what each control would do.
const ui=[];class S{constructor(){this.c=[];ui.push(this)}setName(n){this.name=n;return this}setDesc(){return this}setHeading(){return this}
_(f){const c=new Proxy({},{get:(t,k)=>k==='on'?t.on:(v)=>{if(k==='onClick'||k==='onChange')t.on=v;return c}});f(c);this.c.push(c);return this}
addText(f){return this._(f)}addTextArea(f){return this._(f)}addToggle(f){return this._(f)}addButton(f){return this._(f)}addExtraButton(f){return this._(f)}}
const Module=require('module'),fs=require('fs'),path=require('path'),os=require('os'),assert=require('assert');
class P{async loadData(){return this._d}async saveData(d){this._d=JSON.parse(JSON.stringify(d));}addCommand(){}addSettingTab(){}registerInterval(){}registerDomEvent(){}registerEvent(){}}
const ob={Plugin:P,PluginSettingTab:class{constructor(){this.containerEl={empty(){ui.length=0},createDiv(){return{}}}}},Setting:S,Notice:class{},moment:require('moment'),normalizePath:p=>p.replace(/\/+/g,'/').replace(/^\/|\/$/g,'')};
const o=Module._load;Module._load=(n,...a)=>n==='obsidian'?ob:o(n,...a);global.window={setInterval(){}};
const home=fs.mkdtempSync(path.join(os.tmpdir(),'qt-'));os.homedir=()=>home;const Q=require('../main.js');
const files={};const F=p=>({path:p,basename:p.split('/').pop().slice(0,-3),stat:{ctime:1}});
const vault={configDir:'.obsidian',on(){},adapter:{exists:async p=>p in files||Object.keys(files).some(f=>f.startsWith(p+'/')),read:async p=>files[p]},getAbstractFileByPath:p=>p in files?F(p):null,getMarkdownFiles:()=>Object.keys(files).filter(p=>p.endsWith('.md')).map(F),read:async f=>files[f.path],process:async(f,fn)=>{files[f.path]=fn(files[f.path])},createFolder:async()=>{},create:async(p,t)=>{assert(!(p in files));files[p]=t}};
const app={vault,workspace:{onLayoutReady(){}},metadataCache:{getFileCache:()=>null},fileManager:{generateMarkdownLink:f=>`[[${f.basename}]]`}};
(async()=>{const start=async d=>{const q=new Q();q.app=app;q._d=d;await q.onload();return q};
// settings of version 1.4 turn into one route
let q=await start({subfolder:'Info brain',source:'/x/Caps/Info brain',suffix:'',noteFolder:'A/B',indexes:[],imported:['n.md','phone:1'],phone:{}});
assert.deepEqual(q.settings.routes,[{name:'Thought',drive:'Info brain',noteFolder:'A/B'}]);assert.equal(q.settings.source,'/x/Caps');assert.deepEqual(q.settings.imported,['Info brain/n.md','phone:1']);assert(!('subfolder' in q._d));
q=await start({subfolder:'Journal',source:'',suffix:'',noteFolder:'',imported:[]});assert.deepEqual(q.settings.routes,[{name:'Journal',drive:'Journal',noteFolder:''}]);
// a new vault: no routes, then its own names, with the folders made in Drive
const my=path.join(home,'Library/CloudStorage/GoogleDrive-a/My Drive');fs.mkdirSync(my,{recursive:true});
q=await start(null);assert.deepEqual(q.settings.routes,[]);await q.run(true);
q.settings.folder='Notes in';q.settings.routes=[{name:'Dream',drive:'Dreams/2026',noteFolder:''},{name:'Работа',drive:'',noteFolder:'Work/Ideas'}];
const base=await q.makeDrive();assert.equal(base,path.join(my,'Notes in'));assert(fs.existsSync(base+'/Dreams/2026'));
const L=(id,type,text)=>JSON.stringify({id,type,created:'2026-12-24T09:00:00',text});fs.writeFileSync(base+'/Phone captures.txt',[L(1,'dream','flying'),L(2,'работа','a plan'),L(3,'recipe','soup')].join('\n'));
fs.writeFileSync(base+'/Dreams/2026/plain.md','from a file');fs.utimesSync(base+'/Dreams/2026/plain.md',new Date('2026-12-24T10:00'),new Date('2026-12-24T10:00'));
await q.run();const D=files['2026-12-24.md'];assert.equal(D,'**10:00 am**\nfrom a file\n\n**9:00 am**\nflying\n');assert(files['Work/Ideas/a plan.md'].includes('type: работа'));
assert.deepEqual(await q.others(),['recipe']);const b=JSON.stringify(files);await q.run();assert.equal(JSON.stringify(files),b);
// a second route into the daily note brings the tags, above the lists of links
files['2026-12-25.md']='mine\n\n## Links\n- a\n';q.settings.indexes=[{folder:'None',heading:'Links'}];q.settings.routes.push({name:'Recipe',drive:'',noteFolder:''});fs.appendFileSync(base+'/Phone captures.txt','\n'+JSON.stringify({id:4,type:'dream',created:'2026-12-25T07:00:00',text:'sea'}));await q.run();assert(files['2026-12-24.md'].endsWith('**9:00 am** #recipe\nsoup\n'));assert.equal(files['2026-12-25.md'],'mine\n\n**7:00 am** #dream\nsea\n\n## Links\n- a\n');
q.settings.routes[0].drive='../out';await assert.rejects(q.makeDrive(),/not in the captures folder/);
// the settings page
let tab;const q3=new Q();q3.app=app;q3._d=null;q3.addSettingTab=t=>{tab=t};await q3.onload();q3.settings.folder='Notes in';
const at=n=>ui.find(s=>s.name===n);tab.display();await at('Routes').c[0].on();await at('Button name').c[0].on(' Dream ');await at('Drive subfolder').c[0].on('/Dreams/');assert.deepEqual(q3._d.routes,[{name:'Dream',drive:'Dreams',noteFolder:''}]);
tab.display();await new Promise(r=>setTimeout(r,100));await ui.find(s=>/recipe/.test(s.name)).c[0].on();assert.equal(q3._d.routes[1].name,'recipe');await at('Captures folder').c[1].on();assert(fs.existsSync(base+'/Dreams'));await at('Dream').c[0].on();assert.equal(q3._d.routes.length,1);
console.log('ok3')})().catch(e=>{console.error(e);process.exit(1)});
