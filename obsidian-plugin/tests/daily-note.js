const Module=require('module'),fs=require('fs'),path=require('path'),os=require('os'),assert=require('assert');
const notices=[];class P{async loadData(){return this._d}async saveData(d){this._d=JSON.parse(JSON.stringify(d));}addCommand(){}addSettingTab(){}registerInterval(){}registerDomEvent(){}registerEvent(){}}
const ob={Plugin:P,PluginSettingTab:class{},Setting:class{},Notice:class{constructor(m){notices.push(m)}},moment:require('moment'),normalizePath:p=>p.replace(/\/+/g,'/').replace(/^\/|\/$/g,'')};
const o=Module._load;Module._load=(n,...a)=>n==='obsidian'?ob:o(n,...a);global.window={setInterval(){}};
const home=fs.mkdtempSync(path.join(os.tmpdir(),'qt-'));os.homedir=()=>home;
const Q=require('../main.js');
const src=path.join(home,'Library/CloudStorage/GoogleDrive-b/My Drive/Obsidian captures/Journal');
function mk(files,data){const vault={getMarkdownFiles:()=>[],on(){},configDir:'.obsidian',adapter:{exists:async p=>p in files||Object.keys(files).some(f=>f.startsWith(p+'/')),read:async p=>files[p]},getAbstractFileByPath:p=>p in files?p:null,process:async(p,f)=>files[p]=f(files[p]),createFolder:async()=>{},create:async(p,t)=>{assert(!(p in files));files[p]=t}};
 const q=new Q();q.app={vault,workspace:{onLayoutReady(){}}};q._d=data;return q}
const cap=(n,t,ty='journal')=>fs.writeFileSync(path.join(src,`${n}.md`),`---\ntype: ${ty}\ndate: ${n.slice(0,10)}\ncreated: ${n.slice(0,10)}T${n.slice(11,13)}:${n.slice(13,15)}:${n.slice(15,17)}\n---\n${t}\n`);
(async()=>{
 const files={'.obsidian/daily-notes.json':'{"format":"YY MMM DD","folder":"Daily"}'};let q=mk(files,{subfolder:'Journal'});await q.onload();
 await q.run(false);assert(/not in Google Drive|ENOENT/.test(notices[0]),notices[0]);const n0=notices.length;await q.run(false);assert.equal(notices.length,n0);
 fs.mkdirSync(path.join(home,'Library/CloudStorage/GoogleDrive-a'),{recursive:true});fs.mkdirSync(src,{recursive:true});
 cap('2026-12-24 171100 hi','first $& thought\nline two\n\n# not a heading');cap('2026-12-24 090000 am','morning');fs.writeFileSync(src+'/junk.md','x');fs.utimesSync(src+'/junk.md',1.7e9,1.7e9);
 await q.run(true);assert.equal(files['Daily/26 Dec 24.md'],'**9:00 am**\nmorning\n\n**5:11 pm**\nfirst $& thought\nline two\n\n# not a heading\n');
 const before=files['Daily/26 Dec 24.md'];await q.run(true);assert.equal(files['Daily/26 Dec 24.md'],before);
 // written by hand after, section in the middle
 files['Daily/26 Dec 24.md']='my own words\n\n'+before+'\n## Evening\nmine\n';cap('2026-12-24 200000 pm','night');cap('2026-12-24 200001 pm','night walk');await q.run(false);assert.equal(files['Daily/26 Dec 24.md'],'my own words\n\n'+before+'\n## Evening\nmine\n\n**8:00 pm**\nnight\n\n**8:00 pm**\nnight walk\n');
 // crash before save -> no duplicate
 q=mk(files,{subfolder:'Journal'});await q.onload();const b=files['Daily/26 Dec 24.md'];await q.run(false);assert.equal(files['Daily/26 Dec 24.md'],b);
 // no settings vault, existing note without section, hand text kept
 const f2={'2026-12-24.md':'hello'};q=mk(f2,{subfolder:'Journal'});await q.onload();await q.run(false);assert(f2['2026-12-24.md'].startsWith('hello\n\n**9:00 am**\nmorning\n'));
 const f3={'.obsidian/daily-notes.json':'{"format":"YY MMM DD","folder":"1-Writing/Daily"}','1-Writing/Daily/26 Dec 24.md':'mine'};q=mk(f3,{subfolder:'Journal',suffix:' captures'});await q.onload();await q.run(false);assert.equal(f3['1-Writing/Daily/26 Dec 24.md'],'mine');assert(f3['1-Writing/Daily/26 Dec 24 captures.md'].includes('morning'));
 // the Android app's file: both types, a cut line, a repeat
 const top=path.dirname(src);fs.writeFileSync(top+'/Phone captures.txt',JSON.stringify({id:'1-a',type:'journal',created:'2026-12-25T08:00:00',text:'from "phone"\nsecond'})+'\n'+JSON.stringify({id:'2-b',type:'thought',created:'2026-12-25T08:05:00',text:'a thought'})+'\n{"id":"3-c","type":"jour');
 const f4={'.obsidian/daily-notes.json':'{"format":"YY MMM DD","folder":"Daily"}'};q=mk(f4,{subfolder:'Journal'});await q.onload();await q.run(false);assert.equal(f4['Daily/26 Dec 25.md'],'**8:00 am**\nfrom "phone"\nsecond\n');
 fs.writeFileSync(top+'/Phone captures (1).txt',fs.readFileSync(top+'/Phone captures.txt'));q=mk(f4,q._d);await q.onload();const k=f4['Daily/26 Dec 25.md'];await q.run(false);assert.equal(f4['Daily/26 Dec 25.md'],k);assert.equal(q._d.imported.filter(x=>x==='phone:1-a').length,1);
 // edits from the phone
 const P=top+'/Phone captures.txt',W=(...e)=>fs.writeFileSync(P,e.map(x=>JSON.stringify(x)).join('\n'));const E={id:'1-a',type:'journal',created:'2026-12-25T08:00:00'};
 const D='Daily/26 Dec 25.md';f4[D]='mine\n\n'+f4[D]+'\nby hand\n';W({...E,text:'edited $&\n\nthird',edited:5});await q.run();assert.equal(f4[D],'mine\n\n**8:00 am**\nedited $&\n\nthird\n\nby hand\n');
 let z=f4[D];await q.run();assert.equal(f4[D],z); // the stale copy in the second file does not undo it
 f4[D]=f4[D].replace('third','third, by hand');z=f4[D];W({...E,text:'again',edited:9});await q.run();assert.equal(f4[D],z);assert(/also changed here/.test(notices.at(-1)));const nn=notices.length;await q.run();assert.equal(notices.length,nn);
 f4[D]='**8:00 am**\nagain\nmy own line\n';z=f4[D];W({...E,text:'more',edited:12});await q.run();assert.equal(f4[D],z);
 // edited before it was first brought in; and one that 1.3 had added
 const f5={};q=mk(f5,{subfolder:'Journal'});await q.onload();await q.run();assert(f5['2026-12-25.md'].includes('**8:00 am**\nmore\n'));
 const f6={'2026-12-25.md':'## Quick thoughts\n- **8:00 am** #journal old\n'};W({...E,text:'old'});fs.unlinkSync(top+'/Phone captures (1).txt');q=mk(f6,{subfolder:'Journal',imported:['phone:1-a']});q._d.imported.push(...fs.readdirSync(src));await q.onload();await q.run();W({...E,text:'new',edited:20});await q.run();assert.equal(f6['2026-12-25.md'],'## Quick thoughts\n- **8:00 am** #journal new\n');
 // an entry in the form of version 2.0 stays in it, and is not added a second time
 const f7={'2026-12-25.md':'## Quick thoughts\n- **8:00 am** #journal two\n\n  parts\n- **9:00 am** #journal x\n'};W({...E,text:'two\n\nparts',edited:30});q=mk(f7,{subfolder:'Journal'});q._d.imported=fs.readdirSync(src).map(n=>n);await q.onload();z=f7['2026-12-25.md'];await q.run();assert.equal(f7['2026-12-25.md'],z);W({...E,text:'one',edited:31});await q.run();assert.equal(f7['2026-12-25.md'],'## Quick thoughts\n- **8:00 am** #journal one\n- **9:00 am** #journal x\n');
 console.log('ok');})().catch(e=>{console.error(e);process.exit(1)});
