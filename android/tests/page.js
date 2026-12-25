const {chromium}=require('playwright'),assert=require('assert');
(async()=>{const b=await chromium.launch();
const iso=n=>{const d=new Date();d.setDate(d.getDate()+n);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')};
const T=(id,name,due='',projects=[],x={})=>({id,name,due,projects,status:'Not started',priority:'',...x});
const DB={looked:true,all:[{id:'t',name:'Tasks',tasks:true},{id:'p',name:'Projects',tasks:false}],parts:[{part:'due',value:'Due date',options:['Due date','Made on']}],tasks:'Tasks',projects:'Projects',sub:false,due:true};
const st={buttons:['Journal','Thought'],looks:[0,1],db:DB,queue:[],tasks:[T('a','Book the dentist',iso(0)),T('b','Fix the kitchen shelf',iso(0)),T('v','Send the visa form',iso(0),[],{doneOn:iso(0)}),T('c','Order running shoes',iso(2)),T('d','A very long overdue task name that will not fit on the line',iso(-3)),T('e','Compare hostel prices','',['p1'])],
projects:[{id:'p2',name:'Home shelf',status:'Planned',old:false,order:1},{id:'p1',name:'Trip in spring',status:'Active',old:false,order:0},{id:'p3',name:'Old one',status:'Archived',old:true,order:14}],today:['a','b','v'],overdue:1,event:{name:'Dinner with Mira',time:'8:00 pm'},inbox:true,notion:true,calendar:true,message:'',saved:''};
const mk=async(o={})=>{const c=await b.newContext({viewport:{width:360,height:740},deviceScaleFactor:2,hasTouch:true,isMobile:true,...o});const p=await c.newPage();p.errs=[];p.on('pageerror',e=>p.errs.push(e.message));p.on('console',m=>m.type()==='error'&&p.errs.push(m.text()));
await p.addInitScript(()=>{window.sent=[];window.Native={post:j=>sent.push(JSON.parse(j))}});await p.goto('file://'+require('path').resolve(__dirname,'../app/src/main/assets/index.html'));await p.evaluate(s=>{qt.insets(28,20,false);qt.mic(true);qt.show(s)},st);return p};
const last=p=>p.evaluate(()=>sent[sent.length-1]), shot=(p,n)=>p.waitForTimeout(320).then(()=>process.env.SHOTS&&p.screenshot({path:process.env.SHOTS+'/'+n+'.png'}));
const p=await mk();
await p.fill('#note','A long ride\nlast hour');await shot(p,'1');await p.click('#bar button[data-k=journal]');
assert.deepEqual((await last(p)).item,{kind:'capture',type:'journal',text:'A long ride\nlast hour'});assert.equal(await p.inputValue('#note'),'');
// swipe with real touches
const cdp=await p.context().newCDPSession(p);const swipe=async(x1,x2)=>{const t=(type,x)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x,y:400}]});await t('touchStart',x1);for(let i=1;i<=8;i++)await t('touchMove',x1+(x2-x1)*i/8);await t('touchEnd')};
const drag=async(c,y1,y2,x=180)=>{const t=(type,y)=>c.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x,y}]});await t('touchStart',y1);for(let i=1;i<=6;i++)await t('touchMove',y1+(y2-y1)*i/6);await t('touchEnd')};
const tabs=(p,at='#tabs')=>p.evaluate(a=>[...document.querySelectorAll(a+':not([hidden]) button')].map(b=>(b.getAttribute('aria-current')==='true'?'*':'')+b.textContent).join(),at), low=p=>p.evaluate(()=>[...document.querySelectorAll('#bar button')].map(b=>b.textContent).join());
await swipe(300,80);assert.equal(await p.evaluate(()=>view),'today');await shot(p,'2');
await swipe(80,300);assert.equal(await p.evaluate(()=>view),'capture');await swipe(200,180);assert.equal(await p.evaluate(()=>view),'capture');
await p.click('#tabT');await p.waitForTimeout(300);
await p.getByRole('checkbox',{name:'Book the dentist'}).click();assert.deepEqual(await last(p),{do:'finish',task:'a',done:true});
await p.getByRole('checkbox',{name:'Send the visa form'}).click();assert.equal((await last(p)).done,false);
assert.equal(await p.getByText('Connections').count(),0);await p.click('#set');await p.getByText('Obsidian notes').click();assert.deepEqual(await last(p),{do:'file'});await shot(p,'c');await p.click('#back');await shot(p,'2');await p.click('.hot .n');await p.getByText('Order running shoes').click();await shot(p,'3');
await p.getByText('Tomorrow',{exact:true}).last().click();assert.deepEqual((await last(p)).item,{kind:'due',task:'c',day:iso(1)});
assert(!await p.locator('.new+.days').first().isVisible());await p.fill('#new','Call the bank');await p.evaluate(s=>qt.show(s),st);assert.equal(await p.inputValue('#new'),'Call the bank');assert.equal(await p.locator('.new+.days [aria-pressed=true]').textContent(),'No day');await p.locator('.new+.days button',{hasText:'Tomorrow'}).click();assert.equal(await p.evaluate(()=>document.activeElement.id),'new');await shot(p,'y1');
await p.locator('.new+.days input').fill(iso(20));await p.locator('.new+.days input').focus();await p.evaluate(s=>qt.show(s),st);assert.equal(await p.inputValue('#new'),'Call the bank');await shot(p,'y2');await p.locator('.new+.days button',{hasText:'Tomorrow'}).click();
await p.click('.new button');assert.deepEqual((await last(p)).item,{kind:'task',text:'Call the bank',day:iso(1)});assert.equal(await p.inputValue('#new'),'');await p.evaluate(()=>document.activeElement.blur());await p.evaluate(()=>draw());assert(!await p.locator('.new+.days').first().isVisible());
await p.click('#back');await p.click('#bar2 button:last-child');await shot(p,'4');
await p.getByText('Show paused').click();assert(await p.getByText('Old one').isVisible());
await p.getByText('Trip in spring').click();assert.deepEqual(await last(p),{do:'notes',project:'p1'});
await p.evaluate(()=>qt.notes({project:'p1',list:[{when:'24 Dec 2026, 5:11 pm',text:'Go in April, before the summer crowds.'}]}));await shot(p,'5');
await p.getByText('New task').click();await p.fill('#new','Check passes');await p.click('.new button');assert.equal((await last(p)).item.project,'p1');
await p.getByText('Add a note').click();await p.fill('#note','Window seats');await shot(p,'6');await p.click('#note + * ~ footer button');assert.deepEqual((await last(p)).item,{kind:'note',text:'Window seats',project:'p1',projectName:'Trip in spring'});
assert.equal(await p.evaluate(()=>view),'today');
// Android back walks out of the pages, then leaves
for(let i=0;i<3;i++)assert(await p.evaluate(()=>qt.back()));assert(!await p.evaluate(()=>qt.back()));
// saved notes: change one, and the draft stays
await p.evaluate(s=>{document.querySelector('#note').value='';qt.show({...s,recent:[{id:'r2',type:'thought',created:'2026-12-20T19:52:45',text:'Fartlek beats intervals for me\nsecond line'},{id:'r1',type:'journal',created:s.now,text:'Tset from phone'}]})},{...st,now:iso(0)+'T19:52:45'});
// folders: a swipe up opens the first, then the next; a swipe down goes back
assert.equal(await tabs(p),'');await drag(cdp,500,300);assert.equal(await tabs(p),'*Journal');assert.equal(await low(p),'Thought');assert(await p.getByText('Tset from phone').isVisible()&&!await p.getByText('Fartlek').isVisible());await shot(p,'a');
await drag(cdp,700,450);assert.equal(await tabs(p),'Journal,*Thought');assert(await p.getByText('Fartlek').isVisible());await shot(p,'a2');await drag(cdp,500,300);assert.equal(await tabs(p),'Journal,*Thought');
await drag(cdp,300,500);assert.equal(await tabs(p),'*Journal');await drag(cdp,300,500);assert.equal(await tabs(p),'');await drag(cdp,300,500);await swipe(200,185);assert.equal(await tabs(p),'');
// a tap opens too, if nothing is written; the words come along, and Save names the folder
await p.click('#bar button[data-k=thought]');assert.equal(await tabs(p),'Journal,*Thought');await p.fill('#note','a draft');assert(!await p.locator('#saved').isVisible());await p.locator('#tabs button').first().click();assert.equal(await p.inputValue('#note'),'a draft');
await p.evaluate(()=>{window.n=sent.length});await p.click('#bar button[data-k=thought]');assert.equal(await p.evaluate(()=>sent.length-n),0);await p.locator('#tabs button').first().click();await shot(p,'a3');
await p.setViewportSize({width:360,height:440});await p.evaluate(()=>qt.insets(28,0,true));assert.equal(await tabs(p),'*Journal,Thought');await shot(p,'a4');await p.setViewportSize({width:360,height:740});await p.evaluate(()=>qt.insets(28,20,false));
assert.equal(await p.locator('#sv button').textContent(),'Save to Journal');await p.click('#sv button');assert.deepEqual((await last(p)).item,{kind:'capture',type:'journal',text:'a draft'});assert.equal(await p.inputValue('#note'),'');assert.equal(await tabs(p),'*Journal');
// changing an old note
await p.getByText('Tset from phone').click();assert.equal(await p.inputValue('#note'),'Tset from phone');await p.fill('#note','Test from phone');await shot(p,'b');
await p.click('#bar button[data-k=edit]');assert.deepEqual(await last(p),{do:'edit',id:'r1',text:'Test from phone'});assert.equal(await tabs(p),'*Journal');assert(await p.locator('#saved').isVisible());
await p.getByText('Tset from phone').click();assert(await p.evaluate(()=>qt.back()));assert.equal(await tabs(p),'*Journal');assert(await p.evaluate(()=>qt.back()));assert.equal(await tabs(p),'');assert(!await p.evaluate(()=>qt.back()));await p.evaluate(()=>step(1));
// deleting one takes two taps, and going on writing takes the first one back
await p.getByText('Tset from phone').click();await p.evaluate(()=>{window.n=sent.length});await p.waitForTimeout(300);assert.equal(await p.evaluate(()=>$('track').scrollLeft+Math.round($('cap').getBoundingClientRect().x)),0);await shot(p,'x1');await p.click('#del');await shot(p,'x2');await p.setViewportSize({width:360,height:440});await p.evaluate(()=>qt.insets(28,0,true));assert.equal(await p.locator('#del').textContent(),'Tap again');await shot(p,'x3');await p.setViewportSize({width:360,height:740});await p.evaluate(()=>qt.insets(28,20,false));await p.fill('#note','Tset from phones');await p.click('#del');assert.equal(await p.evaluate(()=>sent.slice(n).filter(x=>x.do==='erase').length),0);
await p.click('#del');assert.deepEqual(await last(p),{do:'erase',id:'r1'});assert.equal(await p.getByText('Tset from phone').count(),0);assert.equal(await p.locator('#del').count(),0);assert.equal(await tabs(p),'*Journal');assert.equal(await p.inputValue('#note'),'');await p.evaluate(()=>qt.back());
// a note from a folder that is gone is still found; a long list scrolls before the next folder opens
await p.evaluate(s=>qt.show({...s,recent:[{id:'z',type:'dream',created:'2026-12-01T10:00:00',text:'Flying'},...[...Array(30)].map((_,i)=>({id:'l'+i,type:'journal',created:'2026-11-01T10:00:00',text:'Line '+i}))]}),st);
await drag(cdp,500,300);assert.equal(await p.getByText('Dream, 1 Dec').count(),1);await drag(cdp,500,300);assert.equal(await tabs(p),'*Journal');await p.waitForTimeout(400);await p.evaluate(()=>{$('saved').scrollTop=9999});await p.waitForTimeout(100);await drag(cdp,300,500);assert.equal(await tabs(p),'*Journal');await p.waitForTimeout(400);await p.evaluate(()=>{$('saved').scrollTop=9999});await p.waitForTimeout(100);await drag(cdp,500,300);assert.equal(await tabs(p),'Journal,*Thought');
await p.evaluate(()=>qt.back());
// Today opens the same way
await p.click('#tabT');await p.waitForTimeout(300);await drag(cdp,650,450);assert.equal(await tabs(p,'#tabs2'),'*Tasks');await shot(p,'t1');await drag(cdp,650,450);assert.equal(await tabs(p,'#tabs2'),'Tasks,*Projects');await shot(p,'t2');await drag(cdp,300,500);assert.equal(await tabs(p,'#tabs2'),'*Tasks');await drag(cdp,300,500);assert.equal(await tabs(p,'#tabs2'),'');await p.click('#tabC');
await p.fill('#note','a draft');assert.equal(await low(p),'JournalSave,ThoughtSave');await shot(p,'a5');
await p.setViewportSize({width:360,height:440});await p.evaluate(()=>qt.insets(28,0,true));await shot(p,'k');await p.click('#bar button[data-k=thought]');assert.equal((await last(p)).item.text,'a draft');await p.setViewportSize({width:360,height:740});await p.evaluate(()=>qt.insets(28,20,false));
// speech; saving while listening takes the words heard once
await p.evaluate(()=>{qt.open('speak');qt.listening(true);qt.heard('hello wor',false)});await shot(p,'7');
await p.evaluate(()=>{qt.heard('hello world',true);qt.heard('again',false)});await p.click('#bar button[data-k=thought]');assert.equal((await last(p)).item.text,'hello world again');await p.evaluate(()=>{qt.heard('again',true);qt.listening(false)});assert.equal(await p.inputValue('#note'),'');
await p.evaluate(()=>qt.open('button1'));assert.equal(await tabs(p),'Journal,*Thought');await p.evaluate(()=>qt.back());assert.equal(await p.locator('#bar button').count(),2);
await p.evaluate(()=>qt.open('overdue'));assert(await p.getByText(/A very long/).isVisible());
// first start, failed item, keyboard
const q=await mk({colorScheme:'dark'});await q.evaluate(s=>qt.show({...s,inbox:false,notion:false,calendar:false,tasks:[],today:[],projects:[],overdue:0,event:null,queue:[{id:'1',kind:'capture',type:'thought',text:'First one',state:'waiting'},{id:'2',kind:'note',projectName:'X',text:'Bad',state:'failed',why:'Notion refused this.'}]}),st);await shot(q,'8');
await q.getByText('Choose where').click();await shot(q,'9');await q.fill('#new','secret');await q.click('.new button');assert.equal((await last(q)).do,'key');assert(!(await q.content()).includes('secret'));
await q.evaluate(()=>{qt.back();qt.back();qt.insets(28,0,true)});assert(await q.locator('#bar button[data-k=journal]').isVisible());
// any databases, with sub-tasks, and any buttons
const r=await mk(), show=o=>r.evaluate(s=>qt.show(s),{...st,...o});
await show({db:{...DB,tasks:'',projects:'',parts:[]},tasks:[],today:[]});await r.click('#tabT');await r.getByText('Choose your databases').click();await r.getByText('Tasks',{exact:true}).click();assert.equal(await r.getByText('Projects',{exact:true}).count(),0);await shot(r,'d');await r.locator('#body .n',{hasText:'Tasks'}).first().click();assert.deepEqual(await last(r),{do:'pick',what:'tasks',value:'t'});
await show({});await r.getByRole('button',{name:'Due date'}).click();await r.getByText('Made on').click();assert.deepEqual(await last(r),{do:'pick',what:'due',value:'Made on'});await shot(r,'e');
await r.getByText('Folders').click();await r.fill('#new','Dream');await r.locator('.new button',{hasText:'Add'}).click();assert.deepEqual(await last(r),{do:'buttons',names:['Journal','Thought','Dream'],looks:[0,1,2]});await shot(r,'f');
await r.fill('#new','dream');await r.locator('.new button',{hasText:'Add'}).click();assert.equal(await r.evaluate(()=>S.buttons.length),3);await r.fill('#new','');
// hold and drag: the last one goes to the top, and keeps its colour
const c2=await r.context().newCDPSession(r), g=await r.locator('.grip').nth(2).boundingBox();{const t=(type,y)=>c2.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x:g.x+20,y}]});await t('touchStart',g.y+20);for(let i=1;i<=6;i++)await t('touchMove',g.y+20-i*19);await shot(r,'f2');await r.evaluate(()=>draw());await t('touchEnd')}
assert.deepEqual(await last(r),{do:'buttons',names:['Dream','Journal','Thought'],looks:[2,0,1]});assert.equal(await r.evaluate(()=>at()),'buttons');await shot(r,'f3');
await r.locator('.fold .n',{hasText:'Journal'}).click();await r.fill('#name1','Diary');await shot(r,'f4');await r.locator('.new button',{hasText:'Save'}).click();assert.deepEqual(await last(r),{do:'buttons',names:['Dream','Diary','Thought'],looks:[2,0,1]});
await r.locator('.fold .n',{hasText:'Dream'}).click();await r.getByText('Remove').click();assert.deepEqual(await last(r),{do:'buttons',names:['Diary','Thought'],looks:[0,1]});
await show({buttons:['Diary','Thought','Dream','Work idea'],db:{...DB,sub:true},tasks:[...st.tasks,T('s1','Ask for a quote','',[],{parent:'b'}),T('s2','Buy brackets',iso(0),[],{parent:'b'})]});
for(let i=0;i<2;i++)await r.evaluate(()=>qt.back());await r.click('#bar2 button:first-child');assert.equal(await r.locator('.row.under').count(),1);await shot(r,'g');
await r.getByText('Fix the kitchen shelf').click();await r.getByText('Add a sub-task').click();await r.fill('#sub','Measure it');await r.evaluate(()=>draw());assert.equal(await r.inputValue('#sub'),'Measure it');assert.equal(await r.inputValue('#new'),'');assert.equal(await r.locator('.days:visible').count(),1);await shot(r,'h');await r.click('.new button:near(#sub)');assert.deepEqual((await last(r)).item,{kind:'task',text:'Measure it',day:'',project:'',parent:'b'});
await r.evaluate(()=>qt.back());await r.click('#tabC');await r.fill('#note','Flying');await shot(r,'i');for(let i=0;i<3;i++)await r.evaluate(()=>step(1));await shot(r,'i2');await r.setViewportSize({width:360,height:440});await r.evaluate(()=>qt.insets(28,0,true));await shot(r,'j');assert.equal(await tabs(r),'Diary,Thought,*Dream,Work idea');await r.evaluate(()=>enter(null));await shot(r,'j2');await r.click('#bar button[data-k=dream]');assert.deepEqual((await last(r)).item,{kind:'capture',type:'dream',text:'Flying'});
// a larger text size on the phone stretches the lines of text; the drawn lines follow
const z=await mk();await z.addStyleTag({content:'textarea,.lines,#ten{font-size:26.45px!important;line-height:41.4px!important}.row small{line-height:43.7px!important}'});await z.waitForTimeout(100);
await z.fill('#note',Array.from({length:12},(_,i)=>'Line '+(i+1)+' of a long note').join('\n'));await shot(z,'z1');
const fit=await z.evaluate(()=>{const l=parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--l'));note.style.flex='none';note.style.height='50px';const h=note.scrollHeight;note.style.cssText='';return[l,(h-2)/12]});assert(Math.abs(fit[0]-41.4)<.1&&Math.abs(fit[1]-fit[0])<.2,fit+'');
await z.fill('#note','');await z.click('#tabT');await z.evaluate(()=>step(1));await shot(z,'z2');await z.click('#set');await shot(z,'z3');
// shared from another app: the link stands under the cursor, the draft stays, and the saved note has the link
const h=await mk(), url='https://www.example.com/why-we-sleep?utm=1', at0=()=>h.evaluate(()=>[note.selectionStart,note.selectionEnd]);
await h.evaluate(u=>qt.shared('Why we sleep\n'+u),url);assert.deepEqual(await at0(),[0,0]);assert(!await h.locator('#out').isVisible());await h.keyboard.type('Naps count too');assert.equal(await h.inputValue('#note'),'Naps count too\n\nWhy we sleep\n'+url);await shot(h,'h1');
await h.click('#bar button[data-k=thought]');assert.equal((await last(h)).item.text,'Naps count too\n\nWhy we sleep\n'+url);
await h.fill('#note','a draft');await h.evaluate(u=>{qt.shared(u);qt.shared(u)},url);assert.equal(await h.inputValue('#note'),'a draft\n\n'+url);await h.fill('#note','');
await h.evaluate(u=>qt.shared(u),url);await h.click('#bar button[data-k=thought]');assert.equal((await last(h)).item.text,url);
// sharing a note out, as text or as a picture, with its link
const long='Rest is not the reward for the work. '.repeat(22).trim(), rec=[['n1','thought','Naps count too, and nobody has to earn one.\n\n'+url],['n2','journal','Short'],['n3','journal',long],['n4','thought',long.repeat(6)],['n5','thought',url]].map(([id,type,text])=>({id,type,text,created:'2026-12-20T10:00:00'}));
const openNote=async i=>{await h.evaluate(([l,i])=>{qt.show({...S,recent:l});while(qt.back());enter(l[i].type);const e=S.recent[i];$('saved').querySelectorAll('button')[S.recent.filter(x=>x.type===e.type).indexOf(e)].click()},[rec,i]);await h.click('#out');await h.waitForFunction(()=>sharing)};
const pic=async n=>{const d=await h.evaluate(()=>sharing.png);if(d)require('fs').writeFileSync(process.env.SHOTS?process.env.SHOTS+'/pic'+n+'.png':'/dev/null',Buffer.from(d.split(',')[1],'base64'));return h.evaluate(()=>[$('shot').firstChild.naturalWidth,$('shot').firstChild.naturalHeight])};
await openNote(0);await h.waitForTimeout(200);assert.deepEqual(await pic(0),[1080,1350]);await shot(h,'h2');
await h.click('#bar button[data-k=send0]');assert.deepEqual(await last(h),{do:'share',text:rec[0].text});await h.click('#bar button[data-k=send1]');let o=await last(h);assert.equal(o.text,url);assert(o.picture.startsWith('iVBOR'));
assert(await h.evaluate(()=>qt.back()));assert.equal(await h.inputValue('#note'),rec[0].text);await shot(h,'h3');
await openNote(1);await h.waitForTimeout(200);await pic(1);await h.click('#bar button[data-k=send1]');assert.equal((await last(h)).text,'');
await openNote(2);await h.waitForTimeout(200);await pic(2);await openNote(4);await h.waitForTimeout(200);await pic(4);
await openNote(3);assert.equal(await h.locator('#bar button').count(),1);await shot(h,'h4');
// a link that arrives while an old note is being changed does not lose the change
await openNote(1);await h.evaluate(()=>qt.back());await h.fill('#note','Short, changed');await h.evaluate(u=>{window.n=sent.length;qt.shared(u)},url);assert.deepEqual(await h.evaluate(()=>{const e=sent.slice(n).find(x=>x.do==='edit');return e&&[e.id,e.text]}),['n2','Short, changed']);
for(const w of[p,q,r,z,h]){assert.deepEqual(w.errs,[]);assert(await w.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))}
console.log('page ok');await b.close()})().catch(e=>{console.error(e);process.exit(1)});
