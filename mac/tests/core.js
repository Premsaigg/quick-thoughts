// The parts without a window: Notion, the day, dates in words, and what is kept and sent. Run: node mac/tests/core.js
process.env.TZ = 'Asia/Kolkata';
const assert = require('assert'), { Core, span } = require('../web/core.js'), eq = assert.deepStrictEqual;
const head = (id, t) => ({ id, type: 'heading_2', heading_2: { rich_text: [{ plain_text: t }] } }), li = (id, ...r) => ({ id, type: 'bulleted_list_item', bulleted_list_item: { rich_text: r } }), tx = (t, x) => ({ plain_text: t, ...x });
const opt = (...n) => n.map((name, i) => ({ id: '' + (i + 1), name })), src = (id, name, properties) => ({ id, title: [tx(name)], properties });
const TASKS = src('tasks', 'Tasks', { 'Task name': { type: 'title', title: {} }, Status: { type: 'status', status: { default_option: 'Not started', options: opt('Not started', 'In progress', 'Done', 'Dropped'), groups: [{ option_ids: ['1'] }, { option_ids: ['2'] }, { option_ids: ['3', '4'] }] } }, 'Due date': { type: 'date', date: {} }, 'Est. minutes': { type: 'number', number: {} }, Priority: { type: 'select', select: { options: [{ name: 'High' }] } }, Projects: { type: 'relation', relation: { data_source_id: 'projects' } } });
const PROJECTS = src('projects', 'Projects', { Summary: { type: 'title', title: {} }, Status: { type: 'status', status: { default_option: null, options: opt('💡 Ideas', 'Planned', 'Active', 'Paused', 'Completed', 'Archived'), groups: [{ option_ids: ['1', '2'] }, { option_ids: ['3', '4'] }, { option_ids: ['5', '6'] }] } } });
const EVENTS = src('events', 'Events', { Event: { type: 'title', title: {} }, 'Register by': { type: 'date', date: {} }, Date: { type: 'date', date: {} }, Status: { type: 'status', status: { default_option: 'Interested', options: opt('Interested', 'Registered', 'Skipped', 'Attended'), groups: [{ option_ids: ['1'] }, { option_ids: ['2'] }, { option_ids: ['3', '4'] }] } } });
const TODO = src('td', 'To-dos', { What: { type: 'title', title: {} }, State: { type: 'select', select: { options: ['Open', 'Doing', 'Shipped', 'Not finished'].map(name => ({ name })) } }, Made: { type: 'date', date: {} }, Deadline: { type: 'date', date: {} }, Importance: { type: 'select', select: { options: [] } }, Area: { type: 'relation', relation: { data_source_id: 'areas' } }, 'Parent to-do': { type: 'relation', relation: { data_source_id: 'td' } }, 'Sub to-dos': { type: 'relation', relation: { data_source_id: 'td' } } });

(async () => {
  // which property plays which part
  const tb = Schema.base(TASKS), pb = Schema.base(PROJECTS), eb = Schema.base(EVENTS), td = Schema.base(TODO), ch = Schema.base(src('ch', 'Chores', { Name: { type: 'title', title: {} }, Done: { type: 'checkbox', checkbox: {} } }));
  const tu = Schema.use(tb, 'projects', {}), pu = Schema.use(pb, '', {}), eu = Schema.use(eb, '', {}), u = Schema.use(td, 'areas', {});
  eq([tu.project, tu.due, tu.done, tu.first, tu.parent, tu.closed], ['Projects', 'Due date', 'Done', 'Not started', '', ['Done', 'Dropped']]);
  eq(pu.first, 'Planned'); eq(pu.stages, { idea: '💡 Ideas', planned: 'Planned', active: 'Active', paused: 'Paused', dropped: 'Archived', finished: 'Completed' });
  eq(['💡 Ideas', 'Planned', 'Active', 'Paused', 'Completed', ''].map(s => Schema.stage(pu, s)), ['idea', 'planned', 'active', 'paused', 'finished', 'planned']); eq([Schema.old(pu, 'Paused'), Schema.old(pu, '💡 Ideas')], [true, false]);
  eq([eu.date, eu.by, eu.done, ...['Interested', 'Registered', 'Skipped', 'Attended'].map(s => Schema.event(eu, s))], ['Date', 'Register by', 'Attended', 'maybe', 'open', 'skip', 'done']);
  eq([u.title, u.status, u.due, u.priority, u.project, u.parent, u.done, u.first, u.closed], ['What', 'State', 'Deadline', 'Importance', 'Area', 'Parent to-do', 'Shipped', 'Open', ['Shipped']]); eq(Schema.use(td, 'areas', { due: 'Made' }).due, 'Made');
  eq([Schema.guess([tb, pb, eb], 'tasks'), Schema.guess([tb, pb, eb], 'events'), Schema.guess([tb, td, pb], 'tasks'), Schema.guess([ch], 'tasks'), Schema.guess([tb, pb], 'events')], ['tasks', 'events', '', '', '']);

  // what is sent to Notion
  let log = [], kids = [], tpl = false, found = [];
  const n = new Notion(async (m, p, b) => {
    log.push([m, p, b && JSON.parse(b)]);
    const ok = x => ({ status: 200, body: JSON.stringify(x) });
    return p === 'pages/bad' ? { status: 404, body: '{}' } : m === 'GET' && p.startsWith('blocks/') ? ok({ results: kids }) : p.endsWith('templates') ? ok({ templates: tpl ? [{ is_default: true }] : [] }) : p.endsWith('query') ? ok({ results: found }) : ok({ id: 'new' });
  }, tu, pu, eu, 1), sent = () => { const l = log; log = []; return l; };
  await n.newTask('N', '2026-12-25', 'p1', '', 1, false); eq(sent()[0][2].properties, { 'Task name': { title: [{ type: 'text', text: { content: 'N' } }] }, Status: { status: { name: 'Not started' } }, 'Due date': { date: { start: '2026-12-25' } }, Projects: { relation: [{ id: 'p1' }] } });
  found = [{ id: 'old' }]; eq(await n.newTask('N', '', '', '', 1766580000000, true), 'old'); eq(sent().length, 1); found = [];
  await n.setDue('t', '2026-12-25T14:30:00+05:30', '2026-12-25T15:00:00+05:30'); eq(sent()[0][2], { properties: { 'Due date': { date: { start: '2026-12-25T14:30:00+05:30', end: '2026-12-25T15:00:00+05:30' } } } });
  await n.setDue('t', ''); eq(sent()[0][2], { properties: { 'Due date': { date: null } } }); await assert.rejects(n.setDue('bad', ''), e => e instanceof Refused && !e.later);
  { // other words for a general note: its time and its link stay, and words that are no longer there are left alone
    const run = (t, x = {}) => ({ type: 'text', plain_text: t, text: { content: t, link: null }, annotations: {}, ...x }), sent_ = [], rich = [run('Task'), run(' · '), run('9:12 am'), run(' Renew the card → '), run('Card', { text: { content: 'Card', link: { url: 'https://x' } } })];
    const m = new Notion(async (k, p, b) => { sent_.push([k, b && JSON.parse(b)]); return { status: 200, body: JSON.stringify(k === 'GET' ? { type: 'bulleted_list_item', bulleted_list_item: { rich_text: rich } } : {}) }; }, {}, {}, {}, 0);
    await m.reword('j', 'Renew the card', 'Renew both'); eq(sent_[1][1].bulleted_list_item.rich_text.map(r => r.text.content + (r.text.link ? '*' : '')).join('|'), 'Task| · |9:12 am| |Renew both| → |Card*'); await assert.rejects(m.reword('j', 'Other', 'X'), e => e instanceof Refused && !e.later); eq(sent_.length, 3); await m.reword('j', 'Gone', 'Renew the card'); eq(sent_.length, 4); }
  tpl = true; kids = [head('h', 'x')]; sent(); await n.newProject('P', '💡 Ideas', 1, false, 'Asia/Kolkata'); { const l = sent(); eq([l[1][2].template.type, l[2][0], l[3][0], l[3][2].properties.Status.status.name], ['default', 'GET', 'PATCH', '💡 Ideas']); }
  // a note goes under its heading, and not twice after a lost connection
  kids = [head('h0', 'Tasks'), head('h1', '💭Thoughts'), li('n', tx('24 Dec 2026, 5:11 pm', { annotations: { bold: true } }), tx(' Hi *there*')), head('h2', 'Artefacts')];
  await n.addNote('P', '24 Dec 2026, 6:00 pm', 'x'.repeat(4000), false, false); { const b = sent()[1][2]; eq([b.position.after_block.id, b.children[0].bulleted_list_item.rich_text.length], ['h1', 4]); }
  await n.addNote('P', '24 Dec 2026, 5:11 pm', 'Hi *there*', false, true); eq(sent().length, 1); eq(await n.notes('P'), [{ when: '24 Dec 2026, 5:11 pm', text: 'Hi *there*' }]);
  kids = []; sent(); await n.addNote('P', 'w', 't', false, false); eq(sent()[1][2].children[0].type, 'heading_2');
  // general notes: a heading for each day, the newest on top
  const J = (id, name = '') => ({ id, kind: 'bulleted_list_item', name });
  kids = [head('d1', 'Thursday, 24 December 2026'), li('a', tx('9:12 am'), tx(' Call the plumber')), li('b', tx('Task', { annotations: { bold: true } }), tx(' · 8:05 am Order shoes → '), tx('Order running shoes', { href: 'https://app.notion.com/p/0123456789abcdef0123456789abcdef' })), head('d2', 'Tuesday, 22 December'), li('c', tx('written by hand, see '), tx('this', { href: 'https://example.com' }))];
  eq(await n.jots('N', '2026-12-24'), [{ day: '2026-12-24', type: '', time: '9:12 am', text: 'Call the plumber', to: '', ...J('a') }, { day: '2026-12-24', type: 'Task', time: '8:05 am', text: 'Order shoes', to: '01234567-89ab-cdef-0123-456789abcdef', ...J('b', 'Order running shoes') }, { day: '2026-12-22', type: '', time: '', text: 'written by hand, see this', to: '', ...J('c') }]);
  sent(); await n.addJot('N', '2026-12-24', '9:12 am', 'Call the plumber', true); eq(sent().length, 1); await n.addJot('N', '2026-12-24', '9:30 am', 'Milk', false); { const b = sent()[1][2]; eq([b.position.after_block.id, b.children.length], ['d1', 1]); }
  await n.addJot('N', '2026-12-23', '9:30 pm', 'Late', false); { const b = sent()[1][2]; eq([b.position.after_block.id, b.children[0].heading_3.rich_text[0].text.content], ['b', 'Wednesday, 23 December 2026']); } await n.addJot('N', '2026-12-25', '9:30 pm', 'New', false); eq(sent()[1][2].position, { type: 'start' });
  // a brief: the first line is its day; links and mentions keep their page, bold names something without one
  const para = (...r) => ({ type: 'paragraph', last_edited_time: '2026-12-24T01:15:00.000Z', paragraph: { rich_text: r } });
  kids = [para(tx('2026-12-24')), para(tx('Do the '), tx('visa form', { href: 'https://www.notion.so/0123456789abcdef0123456789abcdef' }), tx(' or '), tx('Trip', { mention: { page: { id: 'pp' } } }), tx('Lunch', { annotations: { bold: true } })), para()];
  eq(await n.brief('B'), { day: '2026-12-24', paras: [[{ t: 'Do the ' }, { t: 'visa form', id: '01234567-89ab-cdef-0123-456789abcdef' }, { t: ' or ' }, { t: 'Trip', id: 'pp' }, { t: 'Lunch', named: true }]] }); kids.shift(); eq((await n.brief('B')).day, '2026-12-24');

  // the day
  const d = '2026-12-24', day0 = +new Date(d + 'T00:00:00'), hr = 36e5;
  eq(dayOf('2026-12-23T20:00:00.000+00:00'), d);
  { // a task taken to another place: the times stay, the tasks change places
    const T = t => +new Date(d + 'T' + t + ':00'), f = n => n ? new Date(n).toTimeString().slice(0, 5) : '', go = (l, id, b, now) => Day.arrange(l.map(([id, at, end, fixed]) => ({ id, at: T(at), end: end ? T(end) : 0, fixed: !!fixed })), id, b, T(now)).map(x => x.id + ' ' + f(x.at) + (x.end ? '-' + f(x.end) : '')).join(', ');
    const l = [['a', '12:00', '13:30'], ['b', '14:30', '15:00'], ['c', '17:00', '18:00']];
    eq(go(l, 'c', 'a', '09:00'), 'c 12:00-13:00, a 14:30-16:00, b 17:00-17:30'); eq(go(l, 'a', '', '09:00'), 'b 12:00-12:30, c 14:30-15:30, a 17:00-18:30'); eq(go(l, 'b', 'c', '09:00'), ''); eq(go(l, 'b', 'a', '09:00'), 'b 12:00-12:30, a 14:30-16:00');
    eq(go(l, 'new', 'b', '09:00'), 'new 13:30'); eq(go(l, 'new', 'a', '09:00'), 'new 11:30'); eq(go(l, 'new', 'a', '11:52'), 'new 11:55, a 12:25-13:55'); eq(go(l, 'new', '', '09:00'), 'new 18:00');
    eq(go(l, 'c', 'a', '13:02'), 'c 13:05-14:05, a 14:30-16:00, b 17:00-17:30'); // never before now
    eq(go([['a', '12:00', '14:00'], ['b', '12:30', '13:00'], ['c', '13:00', '14:00']], 'b', 'a', '09:00'), 'b 12:00-12:30, a 12:30-14:30, c 14:30-15:30'); // what overlaps moves on
    const e = [['a', '12:00', '13:00'], ['e', '13:00', '14:00', 1], ['b', '15:00', '16:00']]; eq(go(e, 'a', 'b', '09:00'), 'a 14:00-15:00'); eq(go(e, 'b', 'e', '09:00'), 'b 14:00-15:00'); eq(go([['a', '11:00', '11:30'], ...e.slice(1)], 'b', 'e', '09:00'), 'b 11:30-12:30'); eq(go([['e', '12:00', '13:00', 1], ['a', '12:30'], ['b', '15:00']], 'b', 'a', '09:00'), 'b 13:00, a 15:00');
  }
  eq(Day.tasks([{ id: '1', due: d, priority: 'Low' }, { id: '2', due: d, priority: 'High' }, { id: '3', due: '', doing: true }, { id: '4', due: '2026-12-20' }, { id: '5', due: d, doneOn: d }, { id: '7', due: '' }], d).map(t => t.id).join(''), '2135');
  const en = [{ id: 'n1', name: 'Fair', start: '2026-12-23', end: '2026-12-25', state: 'open' }, { id: 'n2', name: 'Lunch with Asha', start: d, state: 'open' }, { id: 'n3', name: 'Maybe', start: d, state: 'maybe', status: 'Interested', by: '2026-12-25' }, { id: 'n4', name: 'Seen', start: d + 'T09:00:00.000+05:30', state: 'done' }, { id: 'n5', name: 'Far', start: '2027-01-09', state: 'open' }, { id: 'n6', name: 'Late', start: d + 'T19:30:00.000+00:00', state: 'open', status: 'Registered', by: '2026-12-25' }];
  const em = [{ event: '7', name: 'lunch with Asha ', begin: day0 + 13 * hr, end: day0 + 14 * hr, join: 'https://meet.google.com/x' }, { event: '8', name: 'Standup', begin: day0 + 10.5 * hr, end: day0 + 11 * hr }, { event: '8', name: 'Standup', begin: day0 + 34 * hr, end: day0 + 35 * hr }, { event: '9', name: 'Holiday', begin: day0 + 24 * hr, end: day0 + 48 * hr - 1000, allDay: true }];
  const ev = Day.events(en, em, { 'cal-8/2026-12-24': {} }, d); eq(ev.map(q => `${q.id} ${q.day.slice(8)} ${q.time}${q.done ? ' x' : ''}${q.last ? '' : ' more'}${q.join ? ' join' : ''}`), ['n1 24 All day more', 'n4 24 9:00 am x', 'cal-8 24 10:30 am x', 'n2 24 1:00 pm join', 'cal-9 25 All day', 'n6 25 1:00 am']);
  // the place of an event, and the link of one that is online
  { const q = Day.events([{ id: 'o1', name: 'Workshop', start: d + 'T15:00:00.000+05:30', state: 'open', place: '', join: 'https://example.com/live' }, { id: 'o2', name: 'Dinner', start: d + 'T20:30:00.000+05:30', state: 'open' }], [{ event: '3', name: 'dinner', begin: day0 + 20.5 * hr, end: day0 + 22 * hr, place: 'Olive Bistro, 12 Hill Road, Pune' }], {}, d); eq(q.map(x => [x.place, x.join || '']), [['online', 'https://example.com/live'], ['Olive Bistro', '']]); }
  eq(['12, Hill Road, Pune', 'https://meet.google.com/x', 'Room 4\n2nd floor', '', undefined].map(x => Day.place(x)), ['12, Hill Road', '', 'Room 4', '', '']);
  eq([['https://example.com', 'Online'], ['https://example.com', 'In person'], ['https://us02web.zoom.us/j/1', ''], ['http://zoom.us.example.com/j/1', ''], ['javascript:1', 'Online'], ['', 'Online']].map(x => !!Schema.join(...x)), [true, false, true, false, false, false]);
  { const b = Schema.base(src('e2', 'Events', { Event: { type: 'title', title: {} }, Date: { type: 'date', date: {} }, Venue: { type: 'rich_text', rich_text: {} }, Site: { type: 'url', url: {} }, Link: { type: 'url', url: {} }, Format: { type: 'select', select: { options: opt('In person', 'Online') } } })), x = Schema.use(b, '', {}); eq([x.place, x.link, x.format], ['Venue', 'Link', 'Format']);
    const m = new Notion(async () => ({ status: 200, body: JSON.stringify({ results: [{ id: 'w', properties: { Event: { title: [tx('Talk')] }, Date: { date: { start: d } }, Venue: { rich_text: [tx('Town hall')] }, Link: { url: 'https://example.com/t' }, Format: { select: { name: 'Online' } } } }] }) }), tu, pu, x, 1); eq((await m.events(d)).map(e => [e.place, e.join]), [['Town hall', 'https://example.com/t']]); }
  // what begins after a time: every time of one that repeats, none that lasts all day, is ticked or only of interest, and one that is in both once
  { const l = Day.starts([...en, { id: 'n7', name: 'Standup', start: d + 'T10:45:00.000+05:30', state: 'open' }], [...em, { event: '6', name: 'Ticked', begin: day0 + 11 * hr, end: day0 + 12 * hr }], { 'cal-6/2026-12-24': {} }, day0 + 8 * hr); eq(l.map(e => `${e.id} ${e.day.slice(8)} ${e.time}`), ['n7 24 10:45 am', 'cal-7 24 1:00 pm', 'n6 25 1:00 am', 'cal-8 25 10:00 am']); }
  eq(Day.closing(en, '2026-12-25', '2026-12-25').length, 1); eq(Day.closing(en, d, d).length, 0);
  const at = new Date('2026-12-24T10:00:00Z'), pr = { id: 'p', stage: 'active', edited: '2026-11-10T10:00:00.000Z' }, pt = [{ id: '1', projects: ['p'], edited: '2026-11-15T10:00:00.000Z' }];
  eq([Day.look(pr, pt, true, {}, at), Day.look(pr, pt, true, { p: '2026-12-20T10:00:00.000Z' }, at), Day.look(pr, [], true, {}, at), Day.look(pr, [], false, {}, at), Day.look(pr, [{ id: 'new-1', projects: ['p'] }], true, {}, at)], ['Quiet for 5 weeks', '', 'No next task', 'Quiet for 6 weeks', '']);
  eq(Brief.write([{ id: '1', name: 'Order shoes', due: d, priority: 'Low' }, { id: '2', name: 'Send the visa form', due: d, priority: 'High' }, { id: '3', name: 'Dentist', due: '2026-12-20' }], ev, en, [{ id: 'p', name: 'Trip', look: 'No next task' }], d).map(Brief.words),
    ['Two things matter today: Send the visa form and Order shoes.', 'All day: Fair. You also have Seen at 9 am, Standup at 10:30 am and Lunch with Asha at 1 pm. Dentist is overdue.', 'Coming up: Holiday tomorrow and Late tomorrow. Sign-up for Maybe closes tomorrow. Trip has no next task.']);
  eq(Brief.words(Brief.write([], [], [], [], d)[0]), 'A clear day. Nothing is due.'); eq(Brief.opening([[{ t: 'A calm Saturday. Do the ' }, { t: 'visa form' }, { t: ' first.' }], [{ t: 'Then rest.' }]]), ['A calm Saturday.', 'Do the visa form first. Then rest.']); eq(Brief.opening([[{ t: 'Meet Dr. Rao at 5 p.m. today' }]])[0], 'Meet Dr. Rao at 5 p.m. today');

  // dates in words, on Sunday 27 December 2026, 5:46 pm
  const now = new Date('2026-12-27T17:46:00'), w = t => { const r = dated(t, now); return r.text + '|' + r.due; };
  for (const t of ['Jan 4th to 9th is the open, free entry until Thursday', '4 jan - 9 jan the fair', 'The fair is from 4th to 9th jan', 'The fair runs monday to friday', '4th jan till 9th the fair']) eq(w(t), t + '|'); eq([w('Move the call to friday'), w('tomorrow to do the wash')], ['Move the call|2027-01-01'.replace('call|', 'call to|'), 'to do the wash|2026-12-28']);
  for (const [said, is] of [['Pay the rent friday 10am', 'Pay the rent|2027-01-01T10:00:00+05:30'], ['Order seeds tomorrow', 'Order seeds|2026-12-28'], ['Call the bank by 6:30 pm', 'Call the bank|2026-12-27T18:30:00+05:30'], ['Run at 7am', 'Run|2026-12-28T07:00:00+05:30'], ['Dentist on 5 jan at 4.30pm', 'Dentist|2027-01-05T16:30:00+05:30'], ['tomorrow: water the plants', 'water the plants|2026-12-28'],
    ['Book club sunday', 'Book club|2027-01-03'], ['Renew passport in 2 weeks', 'Renew passport|2027-01-10'], ['Taxes March 31', 'Taxes|2027-03-31'], ['Taxes 31 march 2028', 'Taxes|2028-03-31'], ['Plan next week', 'Plan|2026-12-28'], ['Ring Ravi 9pm tuesday', 'Ring Ravi|2026-12-29T21:00:00+05:30'], ['Lunch noon tomorrow', 'Lunch|2026-12-28T12:00:00+05:30'],
    ['Buy tickets for Friday', 'Buy tickets for Friday|'], ['Read the Friday paper', 'Read the Friday paper|'], ['Put the plant in the sun', 'Put the plant in the sun|'], ['The cat sat', 'The cat sat|'], ['Trip in March', 'Trip in March|'], ['Pay 30 feb', 'Pay 30 feb|'], ['tomorrow', 'tomorrow|'], ['Meet at 25:10', 'Meet at 25:10|'], ['Buy milk', 'Buy milk|'], ['Call mom\nabout friday', 'Call mom\nabout friday|']]) eq(w(said), is, said);

  // what is kept and sent, with a pretend Mac and a pretend Notion
  let phone = '{"id":"9","type":"thought","created":"2026-12-20T10:00:00","text":"From the phone"}\n{"cut', dentist = false;
  const disk = {}, today = iso(new Date()); let net = true, folder = '', key = '', pages = {}, made = 0, views = 0, calls = [];
  const page = (id, name, st, more = {}) => ({ id, last_edited_time: new Date().toISOString(), properties: { 'Task name': { type: 'title', title: [tx(name)] }, Status: { type: 'status', status: { name: st } }, ...more } });
  pages.t1 = page('t1', 'Call the bank', 'Not started', { 'Due date': { date: { start: today } } });
  const sel = { type: 'select', select: { options: [] } }, lists = { H: src('H', 'Habits', { Name: { type: 'title', title: {} }, 'How often': sel, 'Ticks itself': sel, State: sel }), L: src('L', 'Habit log', { Name: { type: 'title', title: {} }, Day: { type: 'date', date: {} }, Habit: { type: 'relation', relation: { data_source_id: 'H' } }, From: sel }) };
  const answer = ({ method: m, path: p, body: b }) => {
    calls.push(m + ' ' + p); b = b && JSON.parse(b);
    if (p === 'search') return b.filter.value === 'data_source' ? { results: [TASKS, PROJECTS, EVENTS] } : { results: [{ id: 'notes', properties: { t: { type: 'title', title: [tx('Notes')] } } }].filter(() => b.query === 'notes') };
    if (p === 'data_sources/tasks/query') return { results: JSON.stringify(b).includes('does_not_equal') ? Object.values(pages).filter(x => x.properties['Task name'] && x.properties.Status.status.name !== 'Done') : [] };
    if (p === 'databases') return { id: 'd', data_sources: [{ id: JSON.stringify(b).includes('Habit log') ? 'L' : 'H' }] };
    if (m === 'GET' && lists[p.slice(13)]) return lists[p.slice(13)];
    if (p.endsWith('query')) return { results: [] };
    if (p.endsWith('templates')) return { templates: [] };
    if (m === 'POST' && p === 'pages') { const id = 'made' + ++made; pages[id] = { id, properties: Object.fromEntries(Object.entries(b.properties).map(([k, v]) => [k, v.title ? { title: v.title.map(t => tx(t.text.content)) } : v])) }; return { id }; }
    if (m === 'PATCH' && p === 'data_sources/tasks') { TASKS.properties.Minutes = { type: 'number', number: {} }; return { id: 'tasks' }; }
    if (m === 'GET' && p.startsWith('pages/')) return pages[p.slice(6)];
    if (m === 'PATCH' && p.startsWith('blocks/')) { (disk.blocks ||= []).push([p, b.children.map(c => (c.bulleted_list_item || c.heading_2 || c.heading_3).rich_text.map(r => r.text.content).join('')).join('|')]); return { results: [] }; }
    if (m === 'PATCH' && p.startsWith('pages/')) { Object.assign(pages[p.slice(6)].properties, b.properties); return { id: p.slice(6) }; }
    return { results: [] };
  };
  const native = async (op, a) => ({
    load: () => disk.state || '', save: () => { disk.state = a.text; return true; }, aside: () => { disk.aside = disk.state; },
    key: () => a.do === 'has' ? !!key : a.do === 'set' ? (key = a.key, true) : (key = '', true),
    http: () => { if (!net) throw new Error('offline'); return a.key === 'bad' ? { status: 401, body: '{}' } : a.path === 'pages/t1' && !pages.t1 ? { status: 404, body: '{}' } : { status: 200, body: JSON.stringify(answer(a)) }; },
    capture: () => folder === 'gone' ? 'gone' : (disk[a.name] = a.text, ''), captures: () => [{ name: 'Phone captures.txt', text: phone }], calendar: () => ({ allowed: !!dentist, calendars: [], events: dentist ? [{ event: 'k9', name: 'Dentist', begin: +new Date(today + 'T18:00:00'), end: +new Date(today + 'T19:00:00'), calendar: 'k' }] : [] }), alert: () => { (disk.alerts ||= []).push(a); },
  })[op]();
  const mk = async () => { const c = new Core(native, () => views++); c.pause = 1; await c.start(); await c.asked; return c; };
  let c = await mk(); assert(/^Phone captures Mac [0-9a-f]{4}\.txt$/.test(c.s.file)); const FILE = c.s.file;
  // a note waits for a folder, and a restart does not lose it
  await c.add({ kind: 'capture', type: 'journal', text: 'First\nline' }); await c.line; eq(c.s.queue.length, 1); c = await mk(); eq(c.s.queue[0].text, 'First\nline');
  folder = 'gone'; c.setInbox('/x'); await c.line; eq([c.s.queue.length, /Google Drive/.test(c.message)], [1, true]);
  { // the file is there as soon as the folder is, without a note
    const got = [], d = new Core(async (op, a) => op === 'load' ? '' : op === 'save' ? true : op === 'key' ? false : op === 'captures' ? [] : op === 'capture' ? (got.push(a), '') : null, () => {});
    await d.start(); await d.asked; d.setInbox('/y'); await d.line; await d.refresh(); await d.line;
    eq([got.length, got[0].dir, JSON.parse(got[0].text)], [1, '/y', { ticks: {} }]);
  }
  folder = ''; c.sent(); await c.line; eq(c.s.queue.length, 0); { const e = JSON.parse(disk[FILE]); eq([e.type, e.text, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d$/.test(e.created)], ['journal', 'First\nline', true]); c.edit(e.id, 'Better'); await c.line; eq(JSON.parse(disk[FILE]).text, 'Better'); assert(JSON.parse(disk[FILE]).edited); }
  await c.look(); eq(c.recent().map(e => e.text + (e.from ? ' *' : '')), ['Better', 'From the phone *']);
  { // one from the phone is changed or deleted here under its own id, and of two versions the last one counts
    const was = phone, D = (o = {}) => JSON.stringify({ id: '8', type: 'thought', created: '2026-12-19T10:00:00', text: 'Old words', ...o }) + '\n', all = () => c.recent().filter(e => e.id === '8').map(e => e.text); phone = D(); await c.look(); c.edit('8', 'New words'); await c.line; await c.look(); eq(all(), ['New words']);
    { const l = disk[FILE].trim().split('\n').map(x => JSON.parse(x)).find(x => x.id === '8'); eq([l.text, l.type, l.created, l.edited > 0], ['New words', 'thought', '2026-12-19T10:00:00', true]); }
    phone = D({ text: 'Newer words', edited: Date.now() + 1e5 }); await c.look(); eq(all(), ['Newer words']); phone = JSON.stringify({ gone: [{ id: '8', type: 'thought', created: '2026-12-19T10:00:00', at: 1 }] }) + '\n'; await c.look(); eq(all(), []);
    phone = D({ id: '7' }); await c.look(); c.erase('7'); await c.line; await c.look(); eq(c.recent().some(e => e.id === '7'), false); assert(disk[FILE].includes('"gone":[{"id":"7"')); c.s.entries = c.s.entries.filter(e => e.id !== '8'); c.s.gone = []; c.s.rewrite = true; phone = was; await c.look(); } { const { id, created } = c.s.entries[0]; c.erase(id); await c.line; const l = disk[FILE].trim().split('\n').map(x => JSON.parse(x)); eq(l.length, 2); eq([l[0].gone.length, l[0].gone[0].id, l[0].gone[0].type, l[0].gone[0].created, l[1]], [1, id, 'journal', created, { ticks: {} }]); }
  // the key, and the first reading
  eq(await c.setKey('bad'), 'Notion did not accept the key.'); eq(await c.setKey('good'), ''); await c.line; eq([c.view().db.tasks, c.view().db.projects, c.view().db.events, c.view().db.notes, c.s.tasks.map(t => t.name).join()], ['Tasks', 'Projects', 'Events', 'Notes', 'Call the bank']); assert(!disk.state.includes('good'));
  // offline, a task shows at once, can be ticked, and is made once when the net is back
  net = false; await c.add({ kind: 'task', text: 'Buy milk', day: today }); await c.line; const id = c.s.tasks[1].id; assert(id.startsWith('new-')); c.finish(id, true); await c.line; eq(c.s.queue.map(q => q.kind).join(), 'task,status'); eq(c.s.tasks[1].doneOn, today);
  net = true; await c.refresh(); eq([c.s.queue.length, made, pages.made1.properties.Status.status.name, c.s.tasks.length], [0, 1, 'Done', 2]);
  c.finish('t1', true); c.finish('t1', false); await c.line; eq([c.s.queue.length, pages.t1.properties.Status.status.name], [0, 'Not started']);
  await c.add({ kind: 'project', text: 'Pottery', stage: 'idea' }); await c.line; eq([pages.made2.properties.Status.status.name, c.projects()[0].stage], ['💡 Ideas', 'idea']); c.stage('made2', 'planned'); await c.line; eq([pages.made2.properties.Status.status.name, c.projects()[0].stage], ['Planned', 'planned']);
  await c.add({ kind: 'jot', text: 'Milk' }); await c.line; eq(c.s.queue.length, 0); assert(calls.includes('PATCH blocks/notes/children'));
  // focus time: a field for it, the minutes on the task, and a line on the task's page or in its project's notes; never counted twice
  eq([c.view().db.minutes, span(50), span(60), span(75)], ['', '50 min', '1 h', '1 h 15 min']); await c.addMinutes(); await c.line; eq(c.view().db.minutes, 'Minutes');
  const s1 = +new Date(2026, 11, 27, 10, 5), s2 = s1 + 25 * 6e4; disk.blocks = [];
  await c.session({ task: 't1', name: 'Call the bank', project: '', from: s1, to: s2, minutes: 25, text: 'Got the form\n' }); await c.line; eq([c.s.queue.length, pages.t1.properties.Minutes.number, disk.blocks[0]], [0, 25, ['blocks/t1/children', 'Notes|27 Dec 2026, 10:05 to 10:30 am 25 min: Got the form']]);
  net = false; await c.session({ task: 't1', name: 'Call the bank', project: 'made2', from: s1 + 72e5, to: s2 + 72e5, minutes: 25 }); await c.line; eq([c.s.tasks.find(t => t.id === 't1').minutes, c.view().focused], [50, 50]);
  net = true; await c.refresh(); eq([c.s.queue.length, pages.t1.properties.Minutes.number, c.s.tasks.find(t => t.id === 't1').minutes, disk.blocks.pop()[1]], [0, 50, 50, 'Notes|27 Dec 2026, 12:05 to 12:30 pm 25 min on Call the bank']);
  // the time that was planned stands beside the time it took, with its day if that was another one
  { const go = async (plan, x = {}) => { await c.session({ task: 't1', name: 'Call the bank', project: 'made2', from: s1 + 72e5, to: s2 + 72e5, minutes: 25, plan, ...x }); await c.line; return disk.blocks.pop()[1].split('pm ').slice(1).join('pm '); }, was = pages.t1.properties.Minutes.number, n = c.s.focus.minutes, m = c.s.tasks.find(t => t.id === 't1').minutes;
    eq([await go([s1 + 36e5, s1 + 72e5], { text: 'Got the form' }), await go([s1 - 864e5, 0]), await go(null)], ['25 min on Call the bank, planned 11:05 am to 12:05 pm: Got the form', '25 min on Call the bank, planned 26 Dec, 10:05 am', '25 min on Call the bank']);
    pages.t1.properties.Minutes.number = was; c.s.focus.minutes = n; c.s.tasks.find(t => t.id === 't1').minutes = m; }
  // the evening nudge comes only when more of today's tasks are open than done
  { const t = (h, m) => { const x = new Date(); x.setHours(h, m, 0, 0); return x; }; c.set('alerts', { wrap: '21:00' }); c.s.rung = {};
    await c.ring(t(20, 59)); eq(disk.alerts, undefined); await c.ring(t(22, 30)); eq([disk.alerts, c.view().wrap], [undefined, null]); // one open, one done
    await c.add({ kind: 'task', text: 'Sweep', day: today }); await c.line; c.s.rung = {}; await c.ring(t(22, 30)); eq(disk.alerts.pop().title, '2 of 3 tasks still open'); eq(c.view().wrap.open.length, 2); c.set('wrap', ''); eq(c.view().wrap, null); delete disk.alerts; }
  // a task with a start and an end keeps both, and an event that links to a task is one of its times
  { const T1 = c.s.tasks[0], e = { event: 'z', name: 'Bank 1', begin: +new Date(today + 'T10:00:00'), end: +new Date(today + 'T11:00:00'), calendar: 'k', pages: ['nope', T1.id.replace(/-/g, '')] }, l = Day.events([], [e, { ...e, event: 'y', name: 'Lunch', pages: [] }], {}, today); eq(l.map(x => [x.name, !!x.pages, x.end || 0]), [['Bank 1', true, e.end], ['Lunch', false, 0]]);
    const s = Day.sittings([{ id: 'q', name: 'Q', due: today + 'T12:00:00', end: today + 'T13:00:00' }, { id: 'r', name: 'R', due: today + 'T09:00:00', doneOn: today }, { id: 'n', name: 'N', due: today }], [{ ...l[0], task: 'n' }], today, +new Date(today + 'T12:30:00')); eq(s.map(x => [x.id, x.done, x.missed]), [['r', true, false], ['cal-z', false, true], ['q', false, false]]);
    // a task leaves the day to a sub-task of that day, unless only the task has a time; a finished sub-task gives it back
    { const at = (...l) => Day.sittings(l, [], today).map(x => x.id), t = (id, due, parent = '', doneOn = '') => ({ id, name: id, due, parent, doneOn }), P = t('P', today + 'T09:00:00');
      eq([at(P, t('C', today + 'T12:00:00', 'P')), at(P, t('C', today, 'P')), at(P, t('C', today + 'T12:00:00', 'P', today)), at(P, t('C', '2031-01-01T12:00:00', 'P'))], [['C'], ['P'], ['P', 'C'], ['P']]); }
    eq(Day.sittings([{ id: 'q', name: 'Q', due: today + 'T12:00:00' }], [], today, +new Date(today + 'T12:29:00'))[0].missed, false); eq(Day.sittings([{ id: 'q', name: 'Q', due: today + 'T12:00:00' }], [], today, +new Date(today + 'T12:30:00'))[0].missed, true); }
  // the phone's folders lead, and a tick on a calendar event counts on every device; the latest one wins
  dentist = true; await c.calendar(); const seen = () => c.events().find(e => e.name === 'Dentist').done, k = 'cal/dentist/6:00 pm/' + today; eq(seen(), false);
  phone += '\n{"setup":{"folders":["Thought","Journal","Recipes"],"at":5}}\n' + JSON.stringify({ ticks: { [k]: [1, Date.now() - 1000] } }) + '\n'; await c.look(); eq([seen(), c.view().buttons, c.view().led, c.recent().length], [true, ['Thought', 'Journal', 'Recipes'], true, 1]);
  c.attend('cal-k9', today, false); await c.line; eq([seen(), disk[FILE].trim().split('\n').map(x => JSON.parse(x)).pop().ticks[k][0]], [false, 0]); c.attend('cal-k9', today, true); await c.line; eq([seen(), disk[FILE].trim().split('\n').map(x => JSON.parse(x)).pop().ticks[k][0]], [true, 1]); dentist = false; await c.calendar();
  // a refusal stays in the list with its reason
  delete pages.t1; await c.add({ kind: 'due', task: 't1', day: '' }).catch(() => { }); await c.line; eq(c.s.queue[0].state, 'failed'); c.remove(c.s.queue[0].id); await c.line; eq(c.s.queue.length, 0);
  // notifications come once a day, and not long after their time
  c.set('alerts', { brief: '07:00', nudge: '21:00' }); const t = (h, m) => { const x = new Date(); x.setHours(h, m, 0, 0); return x; };
  await c.ring(t(6, 59)); eq(disk.alerts, undefined); await c.ring(t(7, 5)); await c.ring(t(7, 6)); eq(disk.alerts.length, 1); await c.ring(t(22, 30)); eq(disk.alerts.length, 1);
  // the reminder before an event comes once, again only if its time changes, and not for a calendar that is switched off
  { const w = Date.now() + 2 * 36e5, M = 6e4, at = m => c.ahead(w - m * M).map(e => e.name), e = { event: 'r', name: 'Dinner', begin: w, end: w + 36e5, calendar: 'k' }; c.mac = { allowed: true, calendars: [], events: [e] };
    eq([c.lead(), at(10)], [0, []]); c.set('alerts', { ...c.s.alerts, event: '30' }); eq([at(31), at(30), at(29), Object.keys(c.s.reminded).length], [[], ['Dinner'], [], 1]); await c.ring(t(7, 7)); eq(disk.alerts.length, 1);
    e.begin += 20 * M; eq([at(20), at(10), at(5)], [[], ['Dinner'], []]); e.begin += M; c.s.away = ['k']; eq(at(5), []); c.s.away = []; e.begin = w + 864e5; e.end = w + 90e6; eq([at(-23.6 * 60), Object.keys(c.s.reminded).length], [['Dinner'], 1]); c.mac = { allowed: false, calendars: [], events: [] }; c.set('alerts', { brief: '07:00', nudge: '21:00' }); }
  // habits: on this Mac alone first, with one that a note ticks, then moved into the lists that the app makes
  eq([c.view().kept, c.view().habits], ['', []]); c.pick('habits', 'here'); await c.line; await c.add({ kind: 'habit', text: 'Read', often: 'Every day', self: 'journal' }); await c.line; const h = () => c.view().habits[0]; eq([c.view().kept, h().name, h().today, c.s.queue.length, c.s.alerts.habits], ['here', 'Read', 't', 0, '20:30']);
  await c.add({ kind: 'capture', type: 'journal', text: 'By itself' }); await c.line; eq([h().today, h().k], ['x', 1]); await c.tick(h().id, today, false); await c.line; eq([h().today, h().k], ['t', 0]);
  // the evening reminder comes down here if this Mac is in use, and the file says so to the phone
  let drops = 0, idle = 5; c.drop = () => drops++; { const was = c.native; c.native = (op, a) => op === 'idle' ? Promise.resolve(idle) : was(op, a); } const remind = () => disk[FILE].trim().split('\n').map(x => JSON.parse(x)).find(x => x.remind)?.remind;
  await c.ring(t(20, 31)); await c.line; eq([drops, remind()], [1, { on: 'using', what: ['brief', 'habits'], rang: ['brief', 'habits'], day: today }]); await c.ring(t(20, 40)); eq(drops, 1); c.s.rung = {}; idle = 900; await c.ring(t(20, 31)); eq(drops, 1); c.s.rung = {}; c.setRemind('mac'); await c.ring(t(20, 31)); eq(drops, 2); c.setRemind('phone'); await c.line; eq(remind(), undefined);
  await c.tick(h().id, today, true); c.s.rung = {}; c.setRemind('mac'); await c.ring(t(20, 31)); eq(drops, 2); // nothing left, no reminder
  calls = []; await c.makeHabits(); await c.line; eq([c.view().kept, calls.filter(x => x === 'POST databases').length, c.s.queue.length], ['notion', 2, 0]); { const l = Object.values(pages).slice(-2).map(p => p.properties); eq([l[0].Name.title[0].plain_text, l[0]['How often'].select.name, l[1].Day.date.start, l[1].From.select.name], ['Read', 'Every day', today, 'Mac']); }
  // from a version before 2.6: no more lengths for a session, a reminder for tasks, and the projects are read again for what they belong to
  disk.state = JSON.stringify({ ...JSON.parse(disk.state), nine: undefined, nudge: undefined, times: [15, 25, 50], minutes: 25, alerts: { event: '30' }, looked: 5 }); c = await mk(); eq([c.s.nine, c.s.nudge, c.s.times, c.s.minutes, c.s.alerts], [true, 30, undefined, undefined, { event: '30', task: 'on' }]);
  delete c.s.alerts.task; c.keep(); await new Promise(r => setTimeout(r, 400)); c = await mk(); eq(c.s.alerts, { event: '30' }); c.set('nudge', 0); await new Promise(r => setTimeout(r, 400)); c = await mk(); eq(c.view().nudge, 0); // what was turned off stays off
  // time without a task is counted here alone, and both add up by name
  { c.s.focus = null; const q = c.s.queue.length, now = Date.now(), S = (task, name, minutes) => c.session({ task, name, project: '', from: now - minutes * 6e4, to: now, minutes }); net = false; await S('', 'Focus', 10); await S('', 'Focus', 5); eq([c.view().focused, c.view().focusBy, c.s.queue.length], [15, { 'Just focus': 15 }, q]); await S('t1', 'Call the bank', 20); eq([c.view().focused, c.view().focusBy, c.s.queue.length], [35, { 'Just focus': 15, 'Call the bank': 20 }, q + 1]); c.s.focus.day = '2020-01-01'; eq([c.view().focused, c.view().focusBy], [0, {}]); }
  // at the time of a task: once, never more than ten minutes late, and not for what is done
  { const T = Date.now(), L = [{ id: 'x', at: T - 6e4 }, { id: 'y', at: T - 7e5 }, { id: 'z', at: T + 6e4 }, { id: 'd', at: T, done: true }], r = now => c.onTime(L, now).map(x => x.id); eq(r(T), []); c.s.alerts.task = 'on'; eq([r(T), r(T), r(T + 6e4)], [['x'], [], ['z']]); L[0].at = T + 12e4; eq(r(T + 12e4), ['x']); }
  // a broken file is put aside, never written over
  await new Promise(r => setTimeout(r, 400)); await c.line; await c.writing; disk.state = '{"queue":[{'; c = await mk(); eq([disk.aside, c.s.queue.length], ['{"queue":[{', 0]);
  console.log('core ok');
})().catch(e => { console.error(e); process.exit(1); });
