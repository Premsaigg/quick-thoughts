const {chromium}=require('playwright'),assert=require('assert');
(async()=>{const b=await chromium.launch();
const iso=n=>{const d=new Date();d.setDate(d.getDate()+n);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')};
const T=(id,name,due='',projects=[],x={})=>({id,name,due,projects,status:'Not started',priority:'',...x});
const DB={looked:true,all:[{id:'t',name:'Tasks',tasks:true},{id:'p',name:'Projects',tasks:false}],parts:[{part:'due',value:'Due date',options:['Due date','Made on']}],tasks:'Tasks',projects:'Projects',sub:false,due:true};
const st={buttons:['Journal','Thought'],db:DB,queue:[],tasks:[T('a','Book the dentist',iso(0)),T('b','Fix the kitchen shelf',iso(0)),T('v','Send the visa form',iso(0),[],{doneOn:iso(0)}),T('c','Order running shoes',iso(2)),T('d','A very long overdue task name that will not fit on the line',iso(-3)),T('e','Compare hostel prices','',['p1'])],
projects:[{id:'p2',name:'Home shelf',status:'Planned',old:false,order:1},{id:'p1',name:'Trip in spring',status:'Active',old:false,order:0},{id:'p3',name:'Old one',status:'Archived',old:true,order:14}],today:['a','b','v'],overdue:1,event:{name:'Dinner with Mira',time:'8:00 pm'},inbox:true,notion:true,calendar:true,message:'',saved:''};
const mk=async(o={})=>{const c=await b.newContext({viewport:{width:360,height:740},deviceScaleFactor:2,hasTouch:true,isMobile:true,...o});const p=await c.newPage();p.errs=[];p.on('pageerror',e=>p.errs.push(e.message));p.on('console',m=>m.type()==='error'&&p.errs.push(m.text()));
await p.addInitScript(()=>{window.sent=[];window.Native={post:j=>sent.push(JSON.parse(j))}});await p.goto('file://'+require('path').resolve(__dirname,'../app/src/main/assets/index.html'));await p.evaluate(s=>{qt.insets(28,20,false);qt.mic(true);qt.show(s)},st);return p};
const last=p=>p.evaluate(()=>sent[sent.length-1]), shot=(p,n)=>p.waitForTimeout(320).then(()=>process.env.SHOTS&&p.screenshot({path:process.env.SHOTS+'/'+n+'.png'}));
const p=await mk();
assert(await p.locator('#bar button[data-k=journal]').isDisabled());
await p.fill('#note','A long ride\nlast hour');await shot(p,'1');await p.click('#bar button[data-k=journal]');
assert.deepEqual((await last(p)).item,{kind:'capture',type:'journal',text:'A long ride\nlast hour'});assert.equal(await p.inputValue('#note'),'');
// swipe with real touches
const cdp=await p.context().newCDPSession(p);const swipe=async(x1,x2)=>{const t=(type,x)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x,y:400}]});await t('touchStart',x1);for(let i=1;i<=8;i++)await t('touchMove',x1+(x2-x1)*i/8);await t('touchEnd')};
await swipe(300,80);assert.equal(await p.evaluate(()=>view),'today');await shot(p,'2');
await swipe(80,300);assert.equal(await p.evaluate(()=>view),'capture');await swipe(200,180);assert.equal(await p.evaluate(()=>view),'capture');
await p.click('#tabT');await p.waitForTimeout(300);
await p.getByRole('checkbox',{name:'Book the dentist'}).click();assert.deepEqual(await last(p),{do:'finish',task:'a',done:true});
await p.getByRole('checkbox',{name:'Send the visa form'}).click();assert.equal((await last(p)).done,false);
assert.equal(await p.getByText('Connections').count(),0);await p.click('#set');await p.getByText('Obsidian notes').click();assert.deepEqual(await last(p),{do:'file'});await shot(p,'c');await p.click('#back');await shot(p,'2');await p.click('.hot .n');await p.getByText('Order running shoes').click();await shot(p,'3');
await p.getByText('Tomorrow',{exact:true}).last().click();assert.deepEqual((await last(p)).item,{kind:'due',task:'c',day:iso(1)});
await p.fill('#new','Call the bank');await p.evaluate(s=>qt.show(s),st);assert.equal(await p.inputValue('#new'),'Call the bank');await p.click('.new button');assert.equal((await last(p)).item.text,'Call the bank');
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
await p.fill('#note','a draft');await p.click('#past');assert(!await p.locator('#note').isVisible()&&!await p.locator('#mic').isVisible());await shot(p,'a');
await p.getByText('Tset from phone').click();assert.equal(await p.inputValue('#note'),'Tset from phone');await p.fill('#note','Test from phone');await shot(p,'b');await p.evaluate(()=>{window.n=sent.length});
await p.click('#bar button[data-k=edit]');assert.deepEqual(await last(p),{do:'edit',id:'r1',text:'Test from phone'});assert.equal(await p.inputValue('#note'),'a draft');assert.equal(await p.locator('#bar button').count(),2);
await p.click('#past');await p.getByText('Fartlek').click();assert(await p.evaluate(()=>qt.back()));assert(await p.locator('#saved').isVisible());assert(await p.evaluate(()=>qt.back()));assert.equal(await p.inputValue('#note'),'a draft');assert(!await p.evaluate(()=>qt.back()));
await p.setViewportSize({width:360,height:440});await p.evaluate(()=>qt.insets(28,0,true));await shot(p,'k');await p.click('#bar button[data-k=thought]');assert.equal((await last(p)).item.text,'a draft');await p.setViewportSize({width:360,height:740});await p.evaluate(()=>qt.insets(28,20,false));
// speech; saving while listening takes the words heard once
await p.evaluate(()=>{qt.open('speak');qt.listening(true);qt.heard('hello wor',false)});await shot(p,'7');
await p.evaluate(()=>{qt.heard('hello world',true);qt.heard('again',false)});await p.click('#bar button[data-k=thought]');assert.equal((await last(p)).item.text,'hello world again');await p.evaluate(()=>{qt.heard('again',true);qt.listening(false)});assert.equal(await p.inputValue('#note'),'');
await p.evaluate(()=>qt.open('button0'));assert.equal(await p.locator('#bar button').count(),1);await p.evaluate(()=>qt.back());assert.equal(await p.locator('#bar button').count(),2);
await p.evaluate(()=>qt.open('overdue'));assert(await p.getByText(/A very long/).isVisible());
// first start, failed item, keyboard
const q=await mk({colorScheme:'dark'});await q.evaluate(s=>qt.show({...s,inbox:false,notion:false,calendar:false,tasks:[],today:[],projects:[],overdue:0,event:null,queue:[{id:'1',kind:'capture',type:'thought',text:'First one',state:'waiting'},{id:'2',kind:'note',projectName:'X',text:'Bad',state:'failed',why:'Notion refused this.'}]}),st);await shot(q,'8');
await q.getByText('Choose where').click();await shot(q,'9');await q.fill('#new','secret');await q.click('.new button');assert.equal((await last(q)).do,'key');assert(!(await q.content()).includes('secret'));
await q.evaluate(()=>{qt.back();qt.back();qt.insets(28,0,true)});assert(await q.locator('#bar button[data-k=journal]').isVisible());
// any databases, with sub-tasks, and any buttons
const r=await mk(), show=o=>r.evaluate(s=>qt.show(s),{...st,...o});
await show({db:{...DB,tasks:'',projects:'',parts:[]},tasks:[],today:[]});await r.click('#tabT');await r.getByText('Choose your databases').click();await r.getByText('Tasks',{exact:true}).click();assert.equal(await r.getByText('Projects',{exact:true}).count(),0);await shot(r,'d');await r.locator('#body .n',{hasText:'Tasks'}).first().click();assert.deepEqual(await last(r),{do:'pick',what:'tasks',value:'t'});
await show({});await r.getByRole('button',{name:'Due date'}).click();await r.getByText('Made on').click();assert.deepEqual(await last(r),{do:'pick',what:'due',value:'Made on'});await shot(r,'e');
await r.getByText('Buttons').click();await r.fill('#new','Dream');await r.locator('.new button',{hasText:'Add'}).click();assert.deepEqual(await last(r),{do:'buttons',names:['Journal','Thought','Dream']});await shot(r,'f');
await r.fill('#name0','Diary');await r.locator('.new button',{hasText:'Save'}).first().click();assert.deepEqual((await last(r)).names,['Diary','Thought']);await r.evaluate(()=>document.activeElement.blur());
await show({buttons:['Diary','Thought','Dream','Work idea'],db:{...DB,sub:true},tasks:[...st.tasks,T('s1','Ask for a quote','',[],{parent:'b'}),T('s2','Buy brackets',iso(0),[],{parent:'b'})]});
for(let i=0;i<2;i++)await r.evaluate(()=>qt.back());await r.click('#bar2 button:first-child');assert.equal(await r.locator('.row.under').count(),1);await shot(r,'g');
await r.getByText('Fix the kitchen shelf').click();await r.getByText('Add a sub-task').click();await r.fill('#sub','Measure it');await r.evaluate(()=>draw());assert.equal(await r.inputValue('#sub'),'Measure it');await shot(r,'h');await r.click('.new button:near(#sub)');assert.deepEqual((await last(r)).item,{kind:'task',text:'Measure it',day:'',project:'',parent:'b'});
await r.evaluate(()=>qt.back());await r.click('#tabC');await r.fill('#note','Flying');await shot(r,'i');await r.setViewportSize({width:360,height:440});await r.evaluate(()=>qt.insets(28,0,true));await shot(r,'j');await r.click('#bar button[data-k=dream]');assert.deepEqual((await last(r)).item,{kind:'capture',type:'dream',text:'Flying'});
for(const w of[p,q,r]){assert.deepEqual(w.errs,[]);assert(await w.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))}
console.log('page ok');await b.close()})().catch(e=>{console.error(e);process.exit(1)});
