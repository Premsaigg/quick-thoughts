// The opening view, the pages and the settings, and the strip beside the notch. The window itself is the Mac's part (app/main.swift).
'use strict';
const native = window.fake || ((op, a = {}) => window.webkit.messageHandlers.mac.postMessage({ ...a, op }));
addEventListener('error', e => native('error', { what: e.message + ' ' + e.lineno })); addEventListener('unhandledrejection', e => native('error', { what: '' + (e.reason?.message || e.reason) }));
const $ = id => document.getElementById(id), el = (tag, cls = '', text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const svg = d => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`, ICON = {
  mic: svg('<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>'), gear: svg('<path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.6"/><circle cx="8" cy="17" r="2.6"/>'),
  x: svg('<path d="M6 6l12 12M18 6L6 18"/>'), ok: svg('<path d="M5 12l5 5 9-10"/>'), pen: svg('<path d="M4 20l4-1L19 8l-3-3L5 16z"/>'), play: svg('<path d="M8 5l11 7-11 7z"/>'), pause: svg('<path d="M8 5v14M16 5v14"/>') };
const core = new Core(native, () => show());
const line = $('line');
let S = null, screen = { nw: 0, nh: 32, w: 1440, h: 900, real: false };
// card is the page: '' (the opening view), capture, today or projects. sub is what stands open in it, from the list on its left.
let mode = 'closed', card = '', page = '', place = -1, edit = null, openTask = '', more = {}, notes = {}, flash = null, timer = null, over = false, listening = false, heard = 0, back = false;
const sub = { capture: 'write', today: 'day', projects: '' };

// ---- The places a thought can go: the folders, and then Task, Note, Idea and Project ----
const places = () => [...S.buttons.map((name, i) => ({ name, kind: 'capture', type: name.toLowerCase(), cls: 'c' + i % 2 })), { name: 'Task', kind: 'task' }, { name: 'Note', kind: 'jot' }, { name: 'Idea', kind: 'idea' }, { name: 'Project', kind: 'project' }];
const now = () => places()[Math.max(0, place)] || places()[0];
/** The project that is open. A task or a note written there is for it. */
const chosen = () => card === 'projects' ? S.projects.find(p => p.id === sub.projects) || S.projects.find(p => p.id === more.of) : null;
/** What stands on the line, as the item that it will become. */
function item() {
  const text = line.value.trim(), p = now(), of = chosen(), one = text.replace(/\s*\n\s*/g, ' ');
  if (p.kind === 'capture') return { kind: 'capture', type: p.type, text };
  if (p.kind === 'task') { const d = S.db.due || !S.db.tasks ? dated(one) : { text: one, due: '' }; return { kind: 'task', text: d.text, day: day ?? d.due, ...(of ? { project: of.id } : {}) }; }
  if (p.kind === 'jot') return of ? { kind: 'note', project: of.id, projectName: of.name, text } : { kind: 'jot', text };
  return { kind: 'project', text: one, ...(p.kind === 'idea' ? { stage: 'idea' } : {}) };
}
async function save() {
  if (listening) await hush();
  const text = line.value.trim();
  if (mode === 'end') { settle('done'); return; }
  if (!text) return;
  if (edit) { core.edit(edit.id, text); stopEdit(); return; }
  const i = item();
  if (linked) core.set('links', now().name); // the next link opens in the same place
  linked = false; line.value = ''; day = null; core.set('draft', '');
  if (i.kind === 'jot') more.note = '';
  if (i.kind === 'note') (Array.isArray(notes[i.project]) ? notes[i.project] : notes[i.project] = []).unshift({ when: 'Just now', text: i.text });
  const at = saves;
  if (mode === 'line') { if (more.from) { mode = 'board'; place = -1; } else close(); }
  await core.add(i);
  draw();
  // Without a connection it stays here, and says so.
  setTimeout(() => { if (saves === at) say(i.kind === 'capture' && !S.inbox ? 'Kept. Choose a folder.' : 'Kept until it can be sent.', 'pen'); }, 1500);
}
let saves = 0, linked = false, day = null; // a day picked by hand for the task on the line
const step = n => { place = (Math.max(0, place) + n + places().length) % places().length; typed(); };
/** Writing has the large field: from the text bar or a shortcut, on Capture's first page, and while an entry is changed. */
const large = () => mode === 'line' || mode === 'board' && (!!edit || card === 'capture' && sub.capture === 'write');
/** A link that comes to an empty line goes where the last one went, until a person picks another place. */
function link(t) { if (edit || !/board|line/.test(mode) || line.value.trim() || !/^https?:\/\/\S+$/.test(t.trim())) return; linked = true; const i = places().findIndex(p => p.name === core.s.links); if (place < 0 && i >= 0) place = i; }
function choose(i) { if (edit || !/board|line/.test(mode) || i < 0 || i >= places().length) return; place = i; if (large()) typed(); else write(); line.focus(); }
function stopEdit() { edit = null; more.sure = false; line.value = S.draft || ''; draw(); }

// ---- Opening and closing ----
function open(to, { place: p = -1, soft = false } = {}) {
  clearTimeout(leaving); more.used = false;
  // A session that has ended asks first, and then the evening nudge.
  if (to === 'board' && mode === 'closed') to = timer?.to ? 'end' : S.wrap ? 'wrap' : back ? 'settings' : to;
  back = false;
  if (mode === 'closed') { flash = null; card = ''; page = ''; openTask = ''; sub.capture = 'write'; sub.today = 'day'; more = {}; edit = null; line.value = core.s.draft || ''; if (!line.value) place = -1; linked = false; since = Date.now(); }
  if (p >= 0) place = p;
  turn(to); draw(true); native('focus', { on: true, soft }); line.focus(); line.setSelectionRange(line.value.length, line.value.length);
  if (Date.now() - fresh > 60000) { fresh = Date.now(); setTimeout(() => { core.calendar(); core.look(); core.refresh(); }, 400); } // once the shape stands still
}
let fresh = 0, since = 0, leaving;
/** The end of a session has the line for itself. The draft waits until it is over. */
function turn(to) {
  if (to === 'end' && mode !== 'end') { if (edit) stopEdit(); core.set('draft', line.value.trim() ? line.value : ''); line.value = timer.text || ''; }
  if (to !== 'end' && mode === 'end') { if (timer?.to) { timer.text = line.value; core.keep(); } line.value = core.s.draft || ''; }
  mode = to;
}
function close() {
  if (mode === 'closed') return;
  if (listening) hush();
  const seen = mode === 'wrap' && Date.now() - since > 3000; // one good look at the nudge is enough
  turn(mode === 'end' ? 'line' : mode);
  if (!edit) core.set('draft', line.value.trim() ? line.value : '');
  back = mode === 'settings' && !more.done;
  mode = 'closed'; clearTimeout(leaving); line.blur(); native('focus', { on: false }); if (seen) core.set('wrap', ''); draw();
}
/** One step back: from a word that is being heard, a change, a task, a page, and then out. */
function escape() {
  if (listening) { hush(); return; }
  if (edit) { stopEdit(); return; }
  if (mode === 'line' && more.from) { mode = 'board'; place = -1; draw(); return; }
  if (mode === 'settings' && more.pick) { more.pick = ''; draw(); return; }
  if (mode === 'settings') { more.done = true; close(); return; }
  if (mode === 'board' && (openTask || more.brief || more.none)) { openTask = ''; more.brief = more.none = false; draw(); return; }
  if (mode === 'board' && card) { go(''); return; }
  close();
}
/** The mouse is over the shape, or left it. Leaving closes it, also with words on the line: they stay as a draft. */
function hover(on) {
  over = on; clearTimeout(leaving);
  if (on && mode === 'closed' && S?.hover) leaving = setTimeout(() => open('board', { soft: true }), 70);
  else if (!on && mode !== 'closed') leaving = setTimeout(leave, 180);
  if (mode === 'closed' && !(on && S?.hover)) strip(); // it opens in one move, without the strip growing first
}
/** Not in the middle of a word, a recording, a change to an entry, or a field that is being filled in. */
function leave() {
  if (over || mode === 'closed') return;
  const at = document.activeElement, busy = listening || edit || Date.now() - lastKey < 1500 || $('body').contains(at) && at.tagName === 'INPUT' && at.value;
  if (busy) leaving = setTimeout(leave, 300); else close();
}
let lastKey = 0;
/** To a page, and there to one of the entries on its left. */
function go(c, s) { if (edit) { edit = null; line.value = S.draft || ''; } card = c; if (s !== undefined) sub[c] = s; openTask = ''; page = ''; more.sure = more.sub = more.brief = more.none = more.pick = more.of = false; place = -1; draw(); if (c === 'projects' && chosen()) readNotes(chosen().id); }

// ---- The strip beside the notch ----
function say(words, icon = 'ok') { const [a, side = ''] = words.split('\n'); flash = { words: a, side, icon }; clearTimeout(say.t); say.t = setTimeout(() => { flash = null; strip(); }, 2600); strip(); }
const today = () => iso(new Date());
/** The next thing today that has a time. */
function next() {
  const t = Date.now(), l = [...S.tasks.filter(t => !t.doneOn && dayOf(t.due) === today() && timeOf(t.due)).map(t => ({ name: t.name, at: +timeOf(t.due), join: '' })), ...S.events.filter(e => e.day === today() && !e.done && e.time !== Day.WHOLE)];
  return l.filter(x => x.at >= t - 5 * 60000).sort((a, b) => a.at - b.at)[0];
}

function strip() {
  if (!S || mode !== 'closed') return;
  const L = $('left'), R = $('right'), put = (icon, t, r = []) => { const w = el('span', 't', t); L.replaceChildren(icon, w); R.replaceChildren(...r); }, mark = (k, c) => { const i = el('span'); i.innerHTML = ICON[k]; i.style.color = c; return i; }, dot = () => { const d = el('i', 'dot'); d.style.background = 'var(--strip,#b9b2e9)'; return d; };
  const small = (k, name, fn) => { const b = el('button'); b.innerHTML = ICON[k]; b.setAttribute('aria-label', name); b.onclick = e => { e.stopPropagation(); fn(); }; return b; };
  let bare = false; const n = S.next || over ? next() : null;
  if (flash) put(mark(flash.icon, flash.icon === 'ok' ? '#5fd39a' : '#ffc83d'), flash.words, flash.side ? [el('span', '', flash.side)] : []);
  else if (timer?.to) put(mark('ok', '#5fd39a'), 'Time is up', [el('span', '', 'What got done?')]);
  else if (timer) put(dot(), timer.name, [el('span', '', watch()), small(timer.since ? 'pause' : 'play', timer.since ? 'Pause' : 'Go on', pause), small('x', 'Stop the timer', stop)]);
  else if (S.wrap) put(dot(), `${S.wrap.open.length} of ${S.wrap.open.length + S.wrap.done} still open`, [el('span', '', 'Close or move')]);
  else if (core.s.draft) put(mark('pen', '#ffc83d'), 'Draft', n ? [el('span', '', clock(new Date(n.at)))] : []);
  else if (n) put(dot(), n.name, [el('span', '', clock(new Date(n.at)))]);
  else if (over) { const t = S.tasks.filter(t => !t.doneOn && dayOf(t.due) && dayOf(t.due) <= today()).length; put(dot(), 'Today', [el('span', '', t === 1 ? '1 task' : t + ' tasks')]); }
  else { L.replaceChildren(); R.replaceChildren(); bare = true; }
  $('n').classList.toggle('bare', bare);
  // Both sides are as wide as the wider one, since the notch stands in the middle.
  let wing = 0; if (!bare) { $('strip').style.width = '900px'; wing = Math.min(190, Math.max(56, L.scrollWidth, R.scrollWidth) + 24); $('strip').style.width = ''; }
  size(screen.nw + 2 * wing, screen.nh + (over && !bare ? 6 : 0));
}
// ---- A focus session: time for one task ----
// timer: {task, name, project, from, len, spent, since, to, text}. since is 0 while it stands still, and to is set once it is over.
// It is kept with everything else, so quitting the app does not lose it.
const MIN = 60000, spent = (at = Date.now()) => Math.min(timer.len, timer.spent + (timer.since ? Math.max(0, at - timer.since) : 0)), left = () => Math.ceil((timer.len - spent()) / 1000), watch = () => Math.floor(left() / 60) + ':' + pad(left() % 60);
const keepTimer = t => core.set('timer', timer = t);
setInterval(() => {
  if (mode === 'board' && !card && !timer) minute();
  if (!timer) return;
  if (timer.to) { if (mode !== 'end' && Date.now() - timer.to > 30 * MIN) settle('later'); return; } // without an answer, the time counts all the same
  if (timer.since && !left()) { finishAt(timer.since + timer.len - timer.spent); native('alert', { id: 'timer', title: 'Time is up', body: 'What got done on ' + timer.name + '?', sound: true }); }
  strip(); ticking();
}, 1000);
function finishAt(at) { timer.spent = spent(at); timer.since = 0; timer.to = at; keepTimer(timer); }
function focusOn(t, minutes = S.minutes) {
  if (timer) { if (!timer.to) finishAt(Date.now()); record(timer.text); }
  native('allow', { what: 'alerts' });
  const at = Date.now(); keepTimer({ task: t.id, name: t.name, project: (t.projects || [])[0] || '', from: at, len: minutes * MIN, spent: 0, since: at });
  if (mode !== 'closed') close();
}
function pause() { timer.spent = spent(); timer.since = timer.since ? 0 : Date.now(); keepTimer(timer); }
function longer() { timer.len += 5 * MIN; keepTimer(timer); }
/** Stops it, and asks what got done. Less than a minute is a slip, and leaves nothing behind. */
function stop() { if (!timer) return; if (!timer.to) finishAt(Date.now()); if (timer.spent < MIN) keepTimer(null); else open('end'); }
/** Gives the session to Notion, with one line about it or none. */
function record(text = '') { const t = timer; keepTimer(null); if (t.spent >= MIN) core.session({ task: t.task, name: t.name, project: t.project, from: t.from, to: t.to, minutes: Math.round(t.spent / MIN), text }); }
/** how: done (ticks the task), more (goes on with it), later, or drop (keeps nothing). */
async function settle(how) {
  if (listening) await hush();
  const t = timer, text = mode === 'end' ? line.value : t.text, at = saves;
  if (mode === 'end') close();
  if (how === 'drop') keepTimer(null); else record(text);
  if (how === 'done') core.finish(t.task, true);
  if (how === 'more') focusOn({ id: t.task, name: t.name, projects: [t.project] });
  if (how !== 'drop' && how !== 'more') setTimeout(() => { if (saves === at) say('Kept until it can be sent.', 'pen'); }, 1500);
}
/** The clock moves by itself, so that nothing under the pointer is drawn again each second. */
function ticking() {
  if (mode === 'closed') return;
  for (const t of document.querySelectorAll('.clock')) t.textContent = watch();
  const b = document.querySelector('.bar>i'); if (b) b.style.width = 100 * spent() / timer.len + '%';
}
let shown = '';
/** What comes first may change with the time alone. */
function minute() { const x = first(), k = (x?.id || '') + (x?.e ? until(x.e) : clock(new Date())); if (k !== shown && !line.value) { shown = k; draw(); } }

// ---- The evening nudge: what is still open today, to close or to move ----
/** Another day keeps the time of day. */
function move(t, day) { const at = timeOf(t.due), z = at && -at.getTimezoneOffset(); core.add({ kind: 'due', task: t.id, day: day && at ? `${day}T${pad(at.getHours())}:${pad(at.getMinutes())}:00${z < 0 ? '-' : '+'}${pad(Math.floor(Math.abs(z) / 60))}:${pad(Math.abs(z) % 60)}` : day }); }
const NUMBERS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'], many = (n, one) => (NUMBERS[n] || n) + ' ' + one + (n === 1 ? '' : 's');
function wrapUp() {
  const { open: l, done } = S.wrap || { open: [], done: 0 }, b = el('div', 'sc rows'), t1 = plus(today(), 1);
  const act = fn => () => { fn(); if (!core.left().open.length) { close(); core.set('wrap', ''); } };
  for (const t of l) {
    const r = row(t.name), of = S.projects.find(p => (t.projects || []).includes(p.id)), one = (n, fn) => { const x = button('do', n, fn); x.setAttribute('aria-label', n + ': ' + t.name); r.append(x); return x; };
    r.classList.add('tall'); if (of) r.firstChild.append(el('small', '', of.name));
    one('Close', act(() => core.finish(t.id, true))); one('Tomorrow', act(() => move(t, t1))); one('Another day', () => { more.move = more.move === t.id ? '' : t.id; draw(); }).setAttribute('aria-expanded', more.move === t.id); b.append(r);
    if (more.move !== t.id) continue;
    const t2 = plus(today(), 2), n = (8 - new Date().getDay()) % 7 || 7, to = d => act(() => move(t, d));
    b.append(chips([chip(DAYS[noon(t2).getDay()], to(t2)), chip('Next Monday', to(plus(today(), n < 3 ? n + 7 : n))), date('', d => to(d)()), chip('No day', to(''))], 'end'));
  }
  const leave = () => { close(); core.set('wrap', ''); };
  return [hero('', l.length ? many(l.length, 'thing') + (l.length > 1 ? ' are' : ' is') + ' still open' : 'Nothing is left open', `${done} of ${done + l.length} done today`, null, ...(l.length ? [pill('Leave them', leave, true), pill('All to tomorrow', act(() => l.forEach(t => move(t, t1))))] : [pill('Close', leave)])), b];
}

// ---- The size of the shape. The window around it keeps its size, so nothing jumps while the shape grows ----
let was = [0, 0];
function size(w, h) {
  w = Math.round(w); h = Math.round(h);
  if (was[0] === w && was[1] === h) return;
  was = [w, h]; $('n').style.width = w + 'px'; $('n').style.height = h + 'px';
  native('shape', { w, h });
}

// ---- Drawing ----
function show() {
  if (!core.s) return;
  S = core.view();
  if (S.saved) { saves++; if (mode === 'closed') say(S.saved); }
  document.documentElement.dataset.cover = S.cover;
  const today_ = [...Day.tasks(S.tasks, today()), ...S.tasks.filter(t => Day.late(t, today()))].filter(t => !t.doneOn).slice(0, 8), menu = { timer: timer && !timer.to ? timer.name : '', tasks: today_.map(t => ({ id: t.id, name: t.name })) }, now_ = JSON.stringify(menu);
  if (show.menu !== now_) { show.menu = now_; native('menu', menu); }
  if (show.theme !== S.theme) native('look', { theme: show.theme = S.theme });
  draw();
}
const button = (cls, text, fn) => { const b = el('button', cls, text); b.onclick = fn; return b; };
const icon = (k, name, fn, cls = '') => { const b = button(cls, undefined, fn); b.innerHTML = ICON[k]; b.setAttribute('aria-label', name); return b; };
const box = (cls, ...kids) => { const d = el('div', cls); d.append(...kids.filter(k => k != null)); return d; };
const pill = (name, fn, calm = false) => button('pl' + (calm ? ' calm' : ''), name, fn), say2 = t => el('p', 'tip', t), head = (t, cls = '') => el('div', 'k ' + cls, t), act = (name, fn, cls = '') => button('act ' + cls, name, fn);
const chip = (name, fn, on) => { const b = button('ch', name, fn); if (on !== undefined) b.setAttribute('aria-pressed', !!on); return b; }, chips = (l, cls = '') => box('chips ' + cls, ...l);
/** A day from a calendar. It looks like the other days, and shows the one that was picked. */
const date = (v, fn, name = 'Pick a day') => { const l = el('label', 'ch' + (v ? ' on' : '')), i = el('input'); i.type = 'date'; i.value = v; i.setAttribute('aria-label', name); i.onchange = () => i.value && fn(i.value); l.append(v ? near(v) : name, i); l.onclick = () => { try { i.showPicker(); } catch (e) { } }; return l; };
const row = (name, side = '', fn, cls = '') => { const r = el('div', 'r ' + cls), n = fn ? button('n', name, fn) : el('span', 'n', name); r.append(n); if (side) r.append(typeof side === 'string' ? el('small', '', side) : side); return r; };
/** The one large thing of a page: a word above it, its name, a line below, and what can be done. */
function hero(k, name, about, open, ...acts) { const t = el('h1'); t.append(name); if (open) { t.role = 'button'; t.tabIndex = 0; t.onclick = open; t.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); open(); } }; }; return box('hero', box('', k ? head(k) : null, t, about ? el('p', '', about) : null), acts.length ? box('acts', ...acts) : null); }
const tickBox = (name, on, fn) => { const b = button('tick', undefined, fn); b.setAttribute('role', 'checkbox'); b.setAttribute('aria-checked', !!on); b.setAttribute('aria-label', name); b.innerHTML = '<i><svg viewBox="0 0 24 24"><path d="M5 12l5 5 9-10"/></svg></i>'; return b; };
const SHORT = d => DAYS[noon(d).getDay()].slice(0, 3), gap = d => Math.round((noon(d) - noon(today())) / 864e5);
const dayName = d => { const n = gap(d), x = noon(d); return n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : n === -1 ? 'Yesterday' : n > 1 && n < 7 ? DAYS[x.getDay()] : `${DAYS[x.getDay()]}, ${x.getDate()} ${MONTHS[x.getMonth()]}${n < 0 && x.getFullYear() !== new Date().getFullYear() ? ' ' + x.getFullYear() : ''}`; };
const near = d => { const n = gap(d), x = noon(d); return n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : n === -1 ? 'Yesterday' : n > 1 && n < 7 ? SHORT(d) : x.getDate() + ' ' + MONTHS[x.getMonth()].slice(0, 3); };
/** 'Fri, 10:00 am' */
const due = (at, day = dayOf(at)) => [day && day !== today() && near(day), timeOf(at) && clock(timeOf(at))].filter(Boolean).join(', ');
const isNow = t => dayOf(t.due) ? dayOf(t.due) <= today() : !!t.doing, live = t => !t.doneOn || t.doneOn === today();
const byDay = (a, b) => { const x = dayOf(a.due) || '9', y = dayOf(b.due) || '9'; return x < y ? -1 : x > y ? 1 : (+timeOf(a.due) || 0) - (+timeOf(b.due) || 0); };
const see = id => native('open', id.startsWith('cal-') ? { event: id.slice(4) } : { url: 'https://www.notion.so/' + id.replace(/[^0-9a-f]/gi, '') });


// ---- What comes first ----
const nameOf = t => S.projects.find(p => (t.projects || []).includes(p.id))?.name || '', timed = e => e.time !== Day.WHOLE, until = e => Math.round((e.at - Date.now()) / MIN);
const isLate = t => Day.late(t, today()), put = () => core.s.put?.day === today() ? core.s.put.ids : [];
/** The one thing now: a call that is about to start, then a task with a time, one that is due, one in progress, one that is overdue, and a later event. "Not now" puts one behind the others for the day. The same order as on the phone. */
function first() {
  const off = put(), l = [];
  for (const e of S.events) if (e.day === today() && !e.done && timed(e) && until(e) > -10) l.push({ e, id: e.id, rank: until(e) <= 15 ? 0 : 5, at: e.at });
  for (const t of S.tasks) if (!t.doneOn && isNow(t) && !S.tasks.some(p => p.id === t.parent && !p.doneOn && isNow(p))) l.push({ t, id: t.id, rank: isLate(t) ? 4 : !dayOf(t.due) ? 3 : timeOf(t.due) ? 1 : 2, at: +timeOf(t.due) || Schema.rank(t.priority || '') });
  return l.sort((a, b) => off.indexOf(a.id) - off.indexOf(b.id) || a.rank - b.rank || a.at - b.at)[0];
}
const later = id => () => core.set('put', { day: today(), ids: [...put().filter(x => x !== id), id] });
const about = t => { const d = dayOf(t.due), at = timeOf(t.due), of = nameOf(t); return (!d ? t.doing ? 'In progress' : 'No day yet' : isLate(t) ? 'Overdue since ' + near(d) : d === today() ? at ? (at < new Date() ? 'Was due at ' : 'Before ') + clock(at) : 'Due today' : 'Due ' + (gap(d) === 1 ? 'tomorrow' : dayName(d)) + (at ? ', ' + clock(at) : '')) + (of ? ', for ' + of : ''); };
/** Starts a focus session of one of the three lengths. */
function start(t) { const g = box('start', ...S.times.map((m, i) => { const b = button(i === 1 ? 'on' : '', undefined, () => focusOn(t, m)); if (i === 1) { b.innerHTML = ICON.play; b.append(m + ' min'); } else b.textContent = m; b.setAttribute('aria-label', 'Start ' + m + ' minutes'); return b; })); g.setAttribute('role', 'group'); g.setAttribute('aria-label', 'Start a focus session'); return g; }
const foot = (...kids) => box('foot', ...kids), lead = (name, text) => { const s = el('span', 'n'); s.append(el('b', '', name), ' ', text); return s; };
const showTask = (id, c = 'today') => { const s = sub[c]; go(c); if (c === 'today' && s === 'notes') sub.today = 'day'; openTask = id; draw(); };

function opening() {
  if (timer && !timer.to) return session();
  const x = first(), ev = S.events.filter(e => e.day === today()), l = S.tasks.filter(t => !t.doneOn && isNow(t) && t.id !== x?.id), late = l.filter(isLate).length, rest = l.length - late;
  const link = late ? act(late + ' overdue', () => go('today', 'day'), 'hot') : rest ? act(rest + (x?.t ? ' more' : '') + (rest > 1 ? ' tasks' : ' task') + ' today', () => go('today', 'day')) : act('Coming up', () => go('today', 'soon'));
  if (!x) {
    if (!S.notion && !ev.length) return [hero('Today', 'Connect Notion', 'Your tasks and projects then show here.', null, pill('Connect', () => set('connect')))];
    if (S.notion && S.looked && !S.db.tasks) return [hero('Today', 'Choose your databases', 'Your tasks then show here.', null, pill('Choose', () => set('connect')))];
    const done = core.left().done, n = coming(S.tasks.filter(live))[0];
    return [hero('Today is clear', done || ev.length ? 'Nothing left to do' : 'Nothing is planned', [done && 'You finished ' + many(done, 'thing').toLowerCase(), S.focused && (done ? 'with ' : 'You had ') + span(S.focused) + ' of focus'].filter(Boolean).join(', ') + (done || S.focused ? '.' : ''), null, pill('Write about the day', () => { go('capture', 'write'); line.focus(); })),
      foot(n ? lead(near(n.day), n.name) : el('span', 'n', 'Nothing planned yet'), act('Coming up', () => go('today', 'soon')))];
  }
  const next = [...ev.filter(e => !e.done && timed(e) && e.id !== x.id && until(e) > -10).map(e => ({ name: e.name, at: e.at, cls: 'ev' })), ...l.filter(t => timeOf(t.due) && !isLate(t)).map(t => ({ name: t.name, at: +timeOf(t.due), cls: '' }))].sort((a, b) => a.at - b.at);
  if (x.e) {
    const e = x.e, m = until(e), then = l.filter(t => !isLate(t)).sort((a, b) => (+timeOf(a.due) || 9e15) - (+timeOf(b.due) || 9e15))[0];
    return [hero(m > 60 ? 'Next' : m > 0 ? 'In ' + m + (m > 1 ? ' minutes' : ' minute') : 'Now', e.name, e.time, () => see(e.id), pill('Not now', later(e.id), true), ...(e.join && m <= 10 ? [pill('Done', () => core.attend(e.id, e.day, true), true), pill('Join', () => { native('open', { url: e.join }); close(); })] : [pill('Done', () => core.attend(e.id, e.day, true))])),
      foot(then ? lead('Then', then.name + (timeOf(then.due) ? ', before ' + clock(timeOf(then.due)) : '')) : next[0] ? lead('Then', next[0].name + ', ' + clock(new Date(next[0].at))) : el('span', 'n', 'Nothing after it today'), link)];
  }
  const t = x.t, d = box('slim');
  if (next.length) d.append(...[{ name: 'Now', cls: 'on' }, ...next.slice(0, 4)].map(s => box('seg ' + s.cls, el('i'), el('span', '', s.at ? clock(new Date(s.at)).replace(/:00| [ap]m/g, '') + ', ' + s.name : s.name))));
  else d.append(el('span', 'n', rest ? 'Then ' + l.filter(t => !isLate(t))[0].name : 'Nothing else today'));
  return [hero('Now', t.name, about(t), () => showTask(t.id), pill('Not now', later(t.id), true), pill('Done', () => core.finish(t.id, true), true), start(t)), foot(d, link)];
}
function session() {
  const c = el('div', 'clock', watch()), i = el('i'), b = box('bar', i); i.style.width = 100 * spent() / timer.len + '%';
  return [box('hero', box('', head(timer.name), c), box('acts', pill(timer.since ? 'Pause' : 'Go on', () => { pause(); draw(); }, true), pill('5 more minutes', () => { longer(); draw(); }, true), pill('Finish', stop))), b];
}
/** A session that is over: what got done, in one line, and what comes next. */
function ending() {
  const p = S.projects.find(p => p.id === timer.project), a = new Date(timer.from), b = new Date(timer.to), t = d => clock(d).slice(0, -3), m = Math.round(timer.spent / MIN);
  return [[hero('Time is up', timer.name, `${t(a)} to ${t(b)}, ${span(m)}`, null, pill('Later', () => settle('later'), true), pill(S.minutes + ' more', () => settle('more'), true), pill('Done', () => settle('done')))],
    [foot(el('span', 'n', p ? 'Goes to the notes of ' + p.name + '.' : 'Goes to the task’s page.'), act('Don’t save', () => settle('drop'), 'soft'))]];
}

// ---- The pages ----
/** Sub-tasks stand under their task if it is in the same list. Outside its project, a task also says which one it is part of. */
function tree(l, side = t => due(t.due), named = true) {
  const seen = new Set(), out = [], put = (t, kid) => { if (seen.has(t.id)) return; seen.add(t.id); out.push(task(t, side(t) || (named && !kid ? nameOf(t) : ''), kid)); l.filter(c => c.parent === t.id).forEach(c => put(c, true)); };
  l.filter(t => !t.parent || !l.some(p => p.id === t.parent)).forEach(t => put(t)); l.forEach(t => put(t)); return out;
}
function task(t, side = '', kid = false) {
  const r = row(t.name, '', () => { openTask = t.id; more.sub = false; draw(); }, (t.doneOn ? 'did ' : '') + (kid ? 'kid' : ''));
  r.prepend(tickBox(t.name, t.doneOn, () => core.finish(t.id, !t.doneOn)));
  if (!t.doneOn) r.append(icon('play', 'Start the focus timer for ' + t.name, () => focusOn(t), 'play'));
  if (side) r.append(el('small', isLate(t) ? 'hot' : '', side));
  return r;
}
/** One task by itself: its day, a focus session, and its sub-tasks. */
function taskView(t) {
  const setDay = d => { openTask = ''; core.add({ kind: 'due', task: t.id, day: d }); }, d = dayOf(t.due), mon = plus(today(), (8 - new Date().getDay()) % 7 || 7), days = [['Today', today()], ['Tomorrow', plus(today(), 1)], ...(mon === plus(today(), 1) ? [] : [['Monday', mon]])], kids = S.tasks.filter(c => c.parent === t.id && live(c));
  const left = box('col', head(about(t).split(', for ')[0], isLate(t) ? 'hot' : ''), el('h2', '', t.name), el('p', '', [nameOf(t), t.minutes && span(t.minutes) + ' of focus so far'].filter(Boolean).join('. ')),
    S.db.due ? chips([...days.map(([n, x]) => chip(n, () => setDay(x), d === x)), date(d && !days.some(x => x[1] === d) ? d : '', setDay), chip('No day', () => setDay(''), !d)]) : null,
    box('acts', ...(t.doneOn ? [pill('Not done', () => core.finish(t.id, false), true)] : [start(t), pill('Done', () => { openTask = ''; core.finish(t.id, true); }, true)]), ...(t.id.startsWith('new-') ? [] : [pill('Open in Notion', () => see(t.id), true)])));
  const add = more.sub ? field('New sub-task', 'Add', (text, i) => { i.value = ''; const x = S.db.due ? dated(text) : { text, due: '' }; core.add({ kind: 'task', text: x.text, day: x.due, project: (t.projects || [])[0] || '', parent: t.id }); }) : row('Add a sub-task', '', () => { more.sub = true; draw(); $('body').querySelector('[aria-label="New sub-task"]')?.focus(); }, 'link');
  return [box('two', left, box('col sc', box('line', S.db.sub && !t.parent ? head('Sub-tasks') : el('span', 'n'), act('Back', () => { openTask = ''; draw(); })), ...(S.db.sub && !t.parent ? [...kids.map(k => task(k, due(k.due))), add] : [])))];
}
// One piece of the brief. A name opens what it stands for: red if that is overdue, crossed out once it is done.
function run(r) {
  const id = (r.id || '').replace(/-/g, ''), find = l => r.id ? l.find(x => x.id.replace(/-/g, '') === id) : r.named ? l.find(x => x.name.trim().toLowerCase() === r.t.trim().toLowerCase()) : null, t = find(S.tasks), e = find(S.events), p = find(S.projects);
  if (!r.id && !t && !e && !p) return document.createTextNode(r.t);
  const b = el('span', t ? t.doneOn ? 'did' : Day.late(t, today()) ? 'late' : '' : e?.done ? 'did' : r.id === 'overdue' ? 'late' : '', r.t);
  b.setAttribute('role', 'button'); b.tabIndex = 0; b.onkeydown = k => { if (k.key === 'Enter') b.click(); };
  b.onclick = () => { if (t) { openTask = t.id; draw(); } else if (p) toProject(p.id); else if (r.id === 'overdue') { more.brief = false; draw(); } else see(e ? e.id : r.id); };
  return b;
}
const brief = () => { const d = el('div', 'br'); d.append(...S.brief.map(p => { const x = el('p'); x.append(...p.map(run)); return x; })); return d; };
const set = to => { more.pick = ''; mode = 'settings'; page = to; draw(); }, connect = (words, to = 'connect') => row(words, '', () => set(to), 'link');
const setup = () => !S.notion ? [connect('Connect Notion')] : S.looked && !S.db.tasks ? [connect('Choose your databases')] : !S.calendar ? [connect('Show my calendar', 'calendars')] : [];

/** The day as a line: what has a time in its order, with the time now between what was and what comes. */
function dayLine(ev, tasks) {
  const l = [...ev.map(e => ({ e, at: timed(e) ? e.at : 0, over: e.done, name: e.name, time: timed(e) ? e.time : 'All day' })), ...tasks.map(t => ({ t, at: +timeOf(t.due), over: !!t.doneOn, name: t.name, time: clock(timeOf(t.due)) }))].sort((a, b) => a.at - b.at), t0 = Date.now(), x = first(), d = box('dl sc'); let marked = false;
  const mark = () => { marked = true; const m = box('at', el('i'), el('span', '', clock(new Date()).slice(0, -3))); m.setAttribute('role', 'img'); m.setAttribute('aria-label', 'The time now, ' + clock(new Date())); return m; };
  for (const i of l) {
    if (!marked && i.at > t0) d.append(mark());
    const b = box('blk ' + (i.over ? 'did' : i.t ? x?.t?.id === i.t.id ? 'on' : '' : 'ev'), button('n', i.name, () => { if (i.e) see(i.e.id); else { openTask = i.t.id; draw(); } }), tickBox(i.name, i.over, () => i.e ? core.attend(i.e.id, i.e.day, !i.e.done) : core.finish(i.t.id, !i.t.doneOn)));
    // A call can be joined from ten minutes before it begins.
    b.append(i.e?.join && !i.over && t0 > i.at - 6e5 ? button('join', 'Join', () => { native('open', { url: i.e.join }); close(); }) : el('small', '', i.over ? 'Done' : i.t ? nameOf(i.t) || 'Task' : 'Event'));
    d.append(box('slot', el('small', '', i.time), b));
  }
  if (!marked && l.length) d.append(mark());
  return l.length ? d : null;
}
const views = {
  day() {
    const l = S.tasks.filter(t => live(t) && isNow(t)), late = l.filter(t => !t.doneOn && isLate(t)).sort(byDay), rest = l.filter(t => !late.includes(t) && !(timeOf(t.due) && dayOf(t.due) === today())).sort((a, b) => !!a.doneOn - !!b.doneOn), ev = S.events.filter(e => e.day === today()), close = Day.closing(S.others, today(), today()).map(e => row(e.name + ' sign-up closes', 'Today', () => see(e.id), 'hot'));
    if (more.brief) return [box('line', head(`${DAYS[new Date().getDay()]}, ${new Date().getDate()} ${MONTHS[new Date().getMonth()]}`), act('Back to the day', () => { more.brief = false; draw(); })), box('whole sc', brief())];
    const b = box('short', brief(), act('More', () => { more.brief = true; draw(); })), line_ = dayLine(ev, l.filter(t => timeOf(t.due) && dayOf(t.due) === today()));
    const a = box('col sc', box('line', head(line_ ? 'No time yet' : 'Tasks'), S.focused ? el('small', '', span(S.focused) + ' of focus') : null), ...close, ...tree(rest), ...(rest.length || close.length ? [] : [row(l.length ? 'Nothing else today' : 'Nothing due today', '', null, 'soft')]), ...setup());
    return [b, line_, box('two', a, ...(late.length ? [box('col sc', head('Overdue', 'hot'), ...tree(late, t => near(dayOf(t.due))))] : []))];
  },
  soon() {
    const tasks = S.tasks.filter(live), l = coming(tasks), none = tasks.filter(t => !isNow(t) && !dayOf(t.due) && !t.doneOn), from = more.week ? 8 : 1, g = box('week');
    if (more.none) return [box('line', head('No day yet'), act('Back to the week', () => { more.none = false; draw(); })), box('sc rows', ...tree(none))];
    for (let i = from; i < from + 7; i++) {
      const d = plus(today(), i), c = box('sc', ...l.filter(x => x.day === d).map(x => { const b = button('blk ' + x.cls, undefined, x.open); b.append(el('b', '', x.name), el('small', '', x.side)); return b; }));
      g.append(box('dy' + (i === 1 ? ' next' : ''), el('span', '', SHORT(d) + ' ' + noon(d).getDate()), c));
    }
    const far = l.filter(x => x.day >= plus(today(), 15)).slice(0, 3).map(x => x.name + ' ' + near(x.day)).join(', ');
    return [box('line', el('h3', '', l.length ? l[0].name + ' is next' : 'Nothing planned yet'), act(more.week ? 'This week' : 'Following week', () => { more.week = !more.week; draw(); })), g,
      foot(far ? lead('Later', far) : el('span', 'n', S.db.tasks || !S.notion ? '' : 'Tasks show here once their database is chosen.'), none.length ? act(none.length + (none.length > 1 ? ' tasks' : ' task') + ' with no day', () => { more.none = true; draw(); }) : null)];
  },
  notes() {
    const l = jots(); if (!S.db.notes && !l.length) return [connect(S.notion ? 'Choose your notes page' : 'Connect Notion')];
    if (!l.length) return [hero('Notes', 'No notes yet', 'Write one from the bar, and pick Note.')];
    const key = n => n.day + n.time + n.text, x = l.find(n => key(n) === more.note) || l[0], r = box('col sc'); let day = '-';
    for (const n of l) { if (n === x && l.length > 1 && !more.note) continue; if (n.day !== day) r.append(head(n.day ? dayName(day = n.day) : 'Without a day')); day = n.day; r.append(row(n.text, n.type || n.time, () => { more.note = key(n); draw(); }, n === x ? 'sel' : '')); }
    return [box('two', box('col sc', head((x === l[0] ? 'Newest, ' : '') + (x.day && x.day !== today() ? dayName(x.day) + ', ' : '') + x.time), el('h2', 'read', x.text), box('acts', x.to ? pill(x.type ? 'Open the ' + x.type.toLowerCase() : 'Open', () => opened(x), true) : el('span', 'quiet', x.type || 'Waiting to be sorted'))), r)];
  },
  /** One folder: its notes on the left, and the one that is open beside them. */
  folder() {
    const names = S.buttons, here = sub.capture, known = t => names.some(b => b.toLowerCase() === t), l = S.recent.filter(e => e.type === here || here === names[0].toLowerCase() && !known(e.type)); // notes from a folder that is gone stand in the first one
    if (!l.length) return [hero('', 'Nothing here yet', '')];
    const x = l.find(e => e.id === more.entry) || l[0], a = box('list sc'); let day = '';
    for (const e of l) { const d = e.created.slice(0, 10); if (d !== day) a.append(head(dayName(day = d))); a.append(row(e.text.split('\n')[0], clock(new Date(e.created)), () => { more.entry = e.id; more.sure = false; draw(); }, e === x ? 'sel' : '')); }
    const acts = x.from ? [] : more.sure ? [pill('Delete it', () => { more.sure = false; core.erase(x.id); }), pill('Keep it', () => { more.sure = false; draw(); }, true)] : [pill('Change', () => startEdit(x)), pill('Delete', () => { more.sure = true; draw(); }, true)];
    return [box('two folder', a, box('pane', el('small', '', (known(x.type) ? '' : core.nameOf(x.type) + ', ') + dayName(x.created.slice(0, 10)) + ', ' + clock(new Date(x.created)) + (x.from ? ', ' + x.from : '')), el('div', 'read sc', x.text), more.sure ? say2('If Obsidian has it already, its copy goes too, unless you changed it there.') : null, acts.length ? box('acts', ...acts) : null))];
  },
  project() {
    if (!S.db.projects) return [connect(S.notion ? 'Choose your databases' : 'Connect Notion')];
    const s = sub.projects, one = S.projects.find(p => p.id === s);
    if (one) return projectView(one);
    const l = group(s), x = l.find(p => p.id === more.of) || l[0];
    if (!l.length) return [s === 'idea' && !S.db.stages.idea ? say2('Ideas are projects that have not begun. To keep them here, add a status called Idea to your projects database in Notion.') : hero('', { idea: 'No ideas yet', planned: 'Nothing planned yet', old: 'Nothing finished yet' }[s] || 'No projects yet', '')];
    return [box('two folder', box('list sc', ...l.map(p => row(p.name, s === 'old' ? p.stage === 'paused' ? 'Paused' : '' : count(p), () => { more.of = p.id; draw(); readNotes(p.id); }, p === x ? 'sel' : ''))), box('col', ...projectView(x, true)))];
  },
};
const group = s => sorted().filter(p => s === 'idea' ? p.stage === 'idea' : s === 'planned' ? p.stage === 'planned' && !p.old : s === 'old' ? p.old : p.stage === 'active');
/** A project: its next step large, what follows, and its notes. */
function projectView(p, narrow = false) {
  const n = notes[p.id], idea = p.stage === 'idea', l = S.tasks.filter(t => live(t) && (t.projects || []).includes(p.id)).sort((a, b) => !!a.doneOn - !!b.doneOn || byDay(a, b)), t = !narrow && !idea ? l.find(t => !t.doneOn && !t.parent) || l.find(t => !t.doneOn) : null, rest = l.filter(x => x !== t);
  const words = !n ? [row('Loading notes…', '', null, 'soft')] : typeof n === 'string' ? [say2(n)] : n.length ? n.map(x => { const r = row(x.text, (x.when || '').replace(/ 20\d\d,.*/, ''), () => { more.whole = more.whole === x.text ? '' : x.text; draw(); }, more.whole === x.text ? 'whole' : ''); return r; }) : [row('No notes yet', '', null, 'soft')];
  const st = S.db.stages, to = (name, stage) => pill(name, () => core.stage(p.id, stage), stage === 'dropped'), sub_ = t && S.tasks.filter(c => c.parent === t.id && !c.doneOn).length;
  const top = t ? hero('Next in ' + p.name, t.name, about(t).split(', for ')[0] + (sub_ ? `, with ${sub_ === 1 ? 'one sub-task' : sub_ + ' sub-tasks'}` : '') + (p.look ? '. ' + p.look : ''), () => { openTask = t.id; draw(); }, pill('Done', () => core.finish(t.id, true), true), start(t))
    : hero(idea ? 'Idea' : p.look && p.look !== 'No next task' ? p.look : { planned: 'Planned', paused: 'Paused', finished: 'Finished' }[p.stage] || 'Active', p.name, idea || l.some(t => !t.doneOn) ? '' : 'No next task. Write one from the bar.');
  const tasks = box('col sc', head(t ? 'After that' : 'Tasks'), ...(rest.length ? tree(rest, undefined, false) : [row(t ? 'Nothing after it' : 'No tasks yet', '', null, 'soft')])), said = box('col sc', head('Notes'), ...words);
  return [top, idea && !rest.length ? said : narrow ? box('col sc', ...(rest.length ? [...tasks.children] : []), ...said.children) : box('two', tasks, said),
    box('line low', ...(idea ? [...(st.planned || st.active ? [to('Make it a project', st.planned ? 'planned' : 'active')] : []), ...(st.dropped ? [to('Drop', 'dropped')] : [])] : ['planned', 'active', 'paused', 'finished'].filter(k => st[k]).map(k => chip(k[0].toUpperCase() + k.slice(1), () => { if (p.stage !== k) core.stage(p.id, k); }, p.stage === k))), el('span', 'n'), p.id.startsWith('new-') ? null : act('Open in Notion', () => see(p.id)))];
}
const readNotes = id => core.notes(id).then(l => { notes[id] = l; }, e => { notes[id] = e instanceof Refused ? e.message : 'Could not reach Notion.'; }).then(() => draw());
function toProject(id) { const p = S.projects.find(p => p.id === id), g = p.stage === 'active' ? id : p.stage === 'idea' ? 'idea' : p.old ? 'old' : 'planned'; go('projects', g); more.of = id; draw(); if (g !== id) readNotes(id); }
const sorted = () => S.projects.slice().sort((a, b) => a.order - b.order || a.name.localeCompare(b.name)), count = p => { const n = S.tasks.filter(t => !t.doneOn && (t.projects || []).includes(p.id)).length; return n ? n + (n > 1 ? ' tasks' : ' task') : ''; };
/** General notes by day, the newest on top. What is not sorted yet comes first, then type by type. */
const jots = () => { const l = [...S.queue.filter(q => q.kind === 'jot').reverse().map(q => ({ day: iso(new Date(q.at)), type: '', time: 'Waiting', text: q.text, to: '' })), ...S.jots].map((n, i) => [n, i]); return l.sort(([a, i], [b, k]) => a.day !== b.day ? a.day < b.day ? 1 : -1 : a.type === b.type ? i - k : a.type < b.type ? -1 : 1).map(x => x[0]); };
/** What a note became opens here if the app has it, or else in Notion. */
function opened(n) { const is = x => x.id.replace(/-/g, '') === (n.to || '').replace(/-/g, ''), t = S.tasks.find(is), p = S.projects.find(is); if (t) showTask(t.id); else if (p) toProject(p.id); else see(n.to); }
/** Tasks, events and closing sign-ups after today, by day. */
function coming(tasks) {
  const l = [], t0 = today(), one = (day, at, name, side, cls, open) => l.push({ day, at, name, side, cls, open });
  for (const t of tasks) if (dayOf(t.due) > t0) one(dayOf(t.due), +timeOf(t.due) || 0, t.name, [timeOf(t.due) && clock(timeOf(t.due)), nameOf(t)].filter(Boolean).join(', '), t.doneOn ? 'did' : '', () => { openTask = t.id; draw(); });
  // A birthday is only worth knowing on the day.
  for (const e of S.events) if (e.day > t0 && !/\bbirthday\b/i.test(e.name)) one(e.day, e.at, e.name, e.time, e.done ? 'did' : 'ev', () => see(e.id));
  for (const e of S.others) { const by = dayOf(e.by), start = dayOf(e.start), f = () => see(e.id); if (by > t0 && (e.state === 'maybe' || !e.status)) one(by, 0, e.name, 'Sign-up closes', 'hot', f); if (start > plus(t0, Day.AHEAD) && e.state === 'open') one(start, 0, e.name, '', 'ev', f); }
  return l.sort((a, b) => a.day < b.day ? -1 : a.day > b.day ? 1 : a.at - b.at);
}
/** What was refused, with a way out. */
const refused = () => S.queue.filter(q => q.state === 'failed').map(q => { const r = row(q.text || 'A change', '', null, 'tall'); r.firstChild.append(el('small', '', q.why || '')); r.append(pill('Save again', () => core.retry(q.id)), pill('Remove', () => core.remove(q.id), true)); return r; });
function startEdit(e) { core.set('draft', line.value.trim() ? line.value : ''); edit = e; more.sure = false; line.value = e.text; draw(true); line.focus(); }

/** Under the large field: where it goes, and what fits that. */
function writing() {
  const words = !!line.value.trim(), i = words ? item() : { kind: now().kind }, of = chosen(), fails = refused(), inPage = mode === 'board';
  if (edit) return [box('line', el('span', 'n quiet', core.nameOf(edit.type) + ', ' + when(edit)), pill('Cancel', stopEdit, true), pill('Save changes', save))];
  const go_ = words || listening ? [pill('Cancel', () => { if (listening) hush(); line.value = ''; core.set('draft', ''); if (mode === 'line') escape(); else draw(); }, true), pill(/capture|jot|note/.test(i.kind) ? 'Save' : 'Add', save)] : [];
  const c = box('line', chips(places().map((p, k) => { const b = chip(p.name, () => choose(k), k === Math.max(0, place)); if (p.cls) b.classList.add(p.cls); b.title = '⌘' + (k + 1); return b; })), el('span', 'n'), ...(inPage && !listening ? go_.slice(1) : go_)), out = [c];
  if (i.kind === 'task' && words && S.db.due) { const d = dayOf(i.day), x = v => { day = v; typed(); line.focus(); }; out.push(box('line', el('span', 'quiet', i.day ? dayName(d) + (timeOf(i.day) ? ', ' + clock(timeOf(i.day)) : '') : 'No day'), el('span', 'n quiet', of ? 'For ' + of.name : ''), chips([chip('Today', () => x(today()), d === today()), chip('Tomorrow', () => x(plus(today(), 1)), d === plus(today(), 1)), date('', x), chip('No day', () => x(''), !d)], 'slight'))); }
  else if (i.kind === 'note' && of) out.push(box('line', el('span', 'quiet', 'For ' + of.name)));
  if (!inPage) return out;
  const e = S.recent[0], n = S.recent.filter(e => e.created.startsWith(today())).length;
  if (fails.length) out.push(box('foot col', head(fails.length + ' not saved', 'hot'), box('sc rows', ...fails)));
  else if (!S.inbox) out.push(foot(el('span', 'n', 'Notes wait here until you choose their folder.'), act('Choose where notes go', () => set('connect'))));
  else if (e) out.push(foot(lead('Last', e.text.split('\n')[0] + ' ' + when(e)), act(n ? n + ' today' : 'All', () => go('capture', S.buttons.some(b => b.toLowerCase() === e.type) ? e.type : S.buttons[0].toLowerCase()))));
  return out;
}
const when = e => { const d = e.created.slice(0, 10); return d === today() ? clock(new Date(e.created)) : near(d); };

// ---- Settings ----
const flip = (name, on, fn) => { const b = button('sw', undefined, fn); b.setAttribute('role', 'switch'); b.setAttribute('aria-checked', !!on); b.setAttribute('aria-label', name); return row(name, b); };
const KEYS = ['⌥ Space', '⌃⌥ Space', '⇧⌥ Space', '⌥⌘ Space'], COVERS = ['Blue', 'Forest', 'Plum', 'Ink'], COLOURS = ['#1f4fd8', '#1c6647', '#6a2f8f', '#2a3148'];
const pickOf = (l, on, fn) => chips(l.map(([n, v]) => chip(n, () => fn(v), v === on)));
const seg = (l, on, fn) => box('sg', ...l.map(([n, v]) => { const b = button('', n, () => fn(v)); b.setAttribute('aria-pressed', v === on); return b; }));
const field = (ph, btn, fn, type = 'text') => { const f = el('form', 'f'), i = el('input'); i.type = type; i.placeholder = ph; i.setAttribute('aria-label', ph); i.autocomplete = 'off'; f.append(i, el('button', '', btn)); f.onsubmit = e => { e.preventDefault(); if (i.value.trim()) fn(i.value.trim(), i); }; return f; };
const folders = l => { more.dup = new Set(l.map(n => n.trim().toLowerCase())).size < l.length; more.dup ? draw() : core.setButtons(l); };
const hour = at => { const d = new Date(); const [h, m] = at.split(':'); d.setHours(h, m); return clock(d); };
const alerts = () => [['brief', 'Morning brief', '07:00'], ['closing', 'Registration deadlines', '09:00'], ['nudge', 'Evening nudge to write', '21:00'], ['wrap', 'Evening wrap-up', '21:00']];
const setAlert = (k, at) => { core.set('alerts', { ...core.s.alerts, [k]: at }); if (at) native('allow', { what: 'alerts' }); };
/** Three lengths, the middle one for a start with one click. */
const times = () => box('times', ...S.times.map((m, i) => { const x = el('input'); x.type = 'number'; x.min = 1; x.max = 240; x.value = m; x.setAttribute('aria-label', ['Short', 'Usual', 'Long'][i] + ' focus time in minutes'); x.onchange = () => { const v = Math.round(+x.value); if (v >= 1 && v <= 240) core.set('times', S.times.map((t, k) => k === i ? v : t)); else x.value = m; }; return x; }), el('small', '', 'min'));
const pages = {
  mac: { name: 'This Mac', draw: () => [row('Open the line from any app', pickOf(KEYS.map((k, i) => [k, i]), core.s.hot || 0, v => { core.set('hot', v); keys(); })), ...(more.taken ? [el('p', 'tip hot', 'Another app uses this one. Pick another, or change it there.')] : []), say2(`⌃⌥1 to ⌃⌥${places().length} open it straight in a place: ${places().map(p => p.name).join(', ')}.`),
    row('Open with', seg([['Click', false], ['Hover', true]], S.hover, v => core.set('hover', v))), flip('Show what is next beside the notch', S.next, () => core.set('next', !S.next)), flip('Open when I log in', more.login, () => native('login', { on: !more.login }).then(on => { more.login = on; draw(); })), row('Focus times', times()), row('Quit Quick thoughts', '', () => native('quit'), 'link')] },
  connect: { name: 'Connections', draw() {
    if (more.pick) return pick(more.pick);
    const p = (n, k, v) => row(n, v || 'None', () => { more.pick = k; if (/brief|notes/.test(k) && !S.db[k]) core.lookAgain(); draw(); });
    const a = [head('Obsidian'), row('Captures folder', S.inbox ? S.inbox.split('/').pop() : 'Choose', async () => { const d = await native('folder', { dir: S.inbox }); if (d) core.setInbox(d); }), ...(S.inbox ? [] : [say2('Pick the folder in Google Drive that the phone saves to. This Mac writes its own file there, and Obsidian’s add-on reads both.')]), head('Notion')];
    if (!S.notion) return [...a, field('Paste your Notion key', 'Connect', async (k, i) => { i.value = ''; more.key = 'Checking the key…'; draw(); more.key = await core.setKey(k); draw(); }, 'password'), say2(more.key || 'The same key as on the phone works, or a new one from notion.so/my-integrations. It stays in this Mac’s keychain.')];
    if (!S.looked) return [...a, row('Loading…', '', null, 'soft')];
    return [box('two', box('col sc', ...a, p('Tasks', 'tasks', S.db.tasks), ...S.db.parts.map(x => p(x.part === 'due' ? 'Due date' : 'Status', x.part, x.value))), box('col sc', ...(S.db.tasks ? [row('Focus minutes', S.db.minutes || 'Add a Minutes field', S.db.minutes ? null : () => core.addMinutes())] : []), p('Projects', 'projects', S.db.projects), p('Events', 'events', S.db.events), p('Daily brief', 'brief', S.db.brief || 'By the app'), p('Notes', 'notes', S.db.notes), row('Disconnect Notion', '', () => core.forget(), 'hot')))];
  } },
  folders: { name: 'Folders', draw: () => S.led ? [...S.buttons.map((n, i) => row(n, i ? '' : 'Opens first')), say2('These come from the phone. Change their names or order there, and this Mac follows.')] : [...S.buttons.map((n, i) => { const f = field('Name', 'Save', v => folders(S.buttons.map((x, k) => k === i ? v : x))); f.firstChild.value = n; const up = el('button', '', '↑'); up.type = 'button'; up.setAttribute('aria-label', 'Move ' + n + ' up'); up.onclick = () => { const l = S.buttons.slice(); l.splice(i - 1, 0, ...l.splice(i, 1)); core.setButtons(l); }; const x = el('button', '', '×'); x.type = 'button'; x.setAttribute('aria-label', 'Remove ' + n); x.onclick = () => core.setButtons(S.buttons.filter((_, k) => k !== i)); if (i) f.append(up); if (S.buttons.length > 1) f.append(x); return f; }),
    ...(S.buttons.length < 4 ? [field('New folder', 'Add', v => folders([...S.buttons, v]))] : []), ...(more.dup ? [el('p', 'tip hot', 'Another folder has that name.')] : []), say2('Obsidian’s add-on has a route for each folder, by its name. A new name needs one there too. Removing a folder keeps its notes.')] },
  colours: { name: 'Colours', draw: () => [head('Background'), box('cov', ...COLOURS.map((x, i) => { const b = button('', undefined, () => core.set('cover', i)), s = el('i'); s.style.background = x; b.append(s, COVERS[i]); b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', S.cover === i); return b; })), row('Appearance', seg([['Auto', ''], ['Light', 'light'], ['Dark', 'dark']], S.theme, v => core.set('theme', v))), row('Sections', 'Match the background')] },
  calendars: { name: 'Calendars', draw: () => S.calendar ? [...S.calendars.map(c => flip(c.name, c.on, () => { core.set('away', c.on ? [...core.s.away, c.id] : core.s.away.filter(x => x !== c.id)); })), say2('Events from these stand under Today and Coming up. The app never changes your calendar.')] : [row('Show my calendar', '', allow, 'link'), say2(more.no ? 'Allow it under System Settings, Privacy & Security, Calendars.' : 'The app asks to read this Mac’s Calendar. It never changes it.')] },
  alerts: { name: 'Notifications', draw: () => [...alerts().map(([k, n, at]) => { const on = !!S.alerts[k], r = flip(n, on, () => setAlert(k, on ? '' : at)); if (on) { const i = el('input', 'time'); i.type = 'time'; i.value = S.alerts[k]; i.setAttribute('aria-label', 'Time of ' + n); i.onchange = () => i.value && setAlert(k, i.value); r.lastChild.before(i); } return r; }), say2('The wrap-up comes only when more of today’s tasks are open than done. Each device has its own notifications. If they are on for the phone too, both will ring.')] },
};
const allow = async () => { const ok = await native('allow', { what: 'calendar' }); more.no = !ok; if (!ok) page = 'calendars'; await core.calendar(); };
function pick(k) {
  const set = v => { more.pick = ''; core.pick(k, v); }, back = box('line', head({ tasks: 'Tasks', projects: 'Projects', events: 'Events', brief: 'Daily brief', notes: 'Notes', due: 'Due date', status: 'Status' }[k]), act('Back', () => { more.pick = ''; draw(); })), part = S.db.parts.find(p => p.part === k), again = row(S.refreshing ? 'Looking…' : 'Look again', '', () => core.lookAgain(), 'link');
  if (part) return [back, ...part.options.map(o => row(o, o === part.value ? 'Now' : '', () => set(o)))];
  if (k === 'brief' || k === 'notes') return [back, ...S.db[k === 'brief' ? 'briefs' : 'notePages'].map(x => row(x.name, x.name === S.db[k] ? 'Now' : '', () => set(x.id))), row(k === 'brief' ? 'Written by the app' : 'None', '', () => set('')), field('Or paste the page’s link', 'Use', v => { more.pick = ''; core.pickLink(k, v); draw(); }), say2('A page shows here once the key has access to it in Notion. That can take some minutes; pasting its link works at once.'), again];
  const need = { tasks: 'A tasks database needs a status or a checkbox. ', events: 'An events database needs a date. ' }[k] || '';
  return [back, ...S.db.all.filter(b => b[k]).map(b => row(b.name, b.name === S.db[k] ? 'Now' : '', () => set(b.id))), row('None', '', () => set('')), say2(need + 'If yours is missing, give the key access to it in Notion.'), again];
}

// ---- All of it ----
/** The list on the left of a page: {name, on, go}, with null for a gap. */
function sides() {
  if (mode === 'settings') return Object.entries(pages).map(([k, p]) => ({ name: p.name, on: page === k, go: () => set(k) }));
  const of = (c, k, name) => ({ name, on: sub[c] === k, go: () => { go(c, k); if (large()) line.focus(); } });
  if (card === 'capture') return [of('capture', 'write', 'Write'), ...S.buttons.map(b => of('capture', b.toLowerCase(), b))];
  if (card === 'today') return [of('today', 'day', 'Day'), of('today', 'soon', 'Coming up'), of('today', 'notes', 'Notes')];
  const n = s => group(s).length;
  return S.db.projects ? [...group('active').map(p => of('projects', p.id, p.name)), null, of('projects', 'planned', 'Planned' + (n('planned') ? ', ' + n('planned') : '')), of('projects', 'idea', 'Ideas' + (n('idea') ? ', ' + n('idea') : '')), of('projects', 'old', 'Paused, finished')] : [];
}
function pageOf() {
  if (mode === 'settings') return [box('sc set', ...pages[page].draw())];
  const t = openTask && S.tasks.find(t => t.id === openTask);
  if (t) return taskView(t);
  if (card === 'capture') return views.folder();
  if (card === 'projects') return views.project();
  return views[sub.today]();
}
/** The first letter on the text bar gives writing the whole notch. */
function typed() { if (!line.value) day = null; more.sure = false; if (mode === 'board' && line.value && !large()) write(); else draw(true); }
function draw(typing) {
  if (!S) return;
  const o = mode !== 'closed'; $('n').classList.toggle('open', o);
  if (!o) { strip(); return; }
  if (mode === 'end' && !timer?.to) turn('board');
  if (mode === 'settings') page ||= 'mac';
  if (card === 'capture' && sub.capture !== 'write' && !S.buttons.some(b => b.toLowerCase() === sub.capture)) sub.capture = 'write';
  if (card === 'projects' && !/^(planned|idea|old)$/.test(sub.projects) && !group('active').some(p => p.id === sub.projects)) { const p = group('active')[0]; sub.projects = p ? p.id : 'planned'; if (p && !notes[p.id]) readNotes(p.id); }
  const paged = mode === 'settings' || mode === 'board' && !!card, big = large(), w = Math.min(paged ? 860 : 760, screen.w - 40), of = chosen();
  $('open').style.width = w + 'px'; $('open').className = (big ? 'large' : mode === 'end' ? 'ended' : 'bared') + (paged ? ' paged' : '') + (listening ? ' heard' : ''); $('gear').setAttribute('aria-pressed', mode === 'settings');
  $('tabs').replaceChildren(...TABS.map(([k, name]) => { const on = mode === 'board' && card === k, b = button('', undefined, () => tab(on ? '' : k)); b.append(el('span', '', name)); b.setAttribute('aria-pressed', on); return b; }));
  $('ln').hidden = /settings|wrap/.test(mode); $('talk').hidden = !listening || !big; $('state').textContent = listening ? 'Listening' : big ? 'Writing' : /settings|wrap/.test(mode) ? 'Write or speak' : '';
  line.placeholder = big ? listening ? 'Listening…' : 'What’s on your mind?' : mode === 'end' ? 'What got done? One line is enough.' : of ? of.stage === 'idea' ? 'Add a note to this idea' : 'Add to ' + (of.name.length > 24 ? 'this project' : of.name) : 'Write or speak';
  if (big && !(card === 'capture' && mode === 'board')) { line.style.height = '33px'; line.style.height = Math.min(198, Math.max(33, line.scrollHeight)) + 'px'; } else line.style.height = '';
  const bad = S.queue.filter(q => q.state === 'failed').length, m = $('msg'), t = S.message || (bad ? bad + ' not saved' : ''); m.hidden = !t || !S.message && card === 'capture' && big; m.replaceChildren(t); if (bad) m.append(' ', button('', 'Show', () => { turn('board'); go('capture', 'write'); }));
  $('side').hidden = !paged;
  if (paged) { const y = $('side').firstChild?.scrollTop || 0; $('side').replaceChildren(box('sc', ...sides().map(x => { if (!x) return el('div', 'gap'); const b = button('', x.name, x.go); b.setAttribute('aria-pressed', x.on); return b; })), ...(timer && mode !== 'settings' ? [(b => { b.append(timer.to ? 'Time is up' : el('span', 'clock', watch()), el('small', '', timer.name)); return b; })(button('run', undefined, () => timer.to ? open('end') : go('')))] : [])); $('side').firstChild.scrollTop = y; }
  // A list that was scrolled stays where it was, and a field that is being written in stays too.
  const key = mode + card + page + sub[card] + openTask + more.pick + more.brief + more.none, at = document.activeElement, busy = $('body').contains(at) && at.tagName === 'INPUT' && !typing && draw.key === key && /password|text/.test(at.type);
  if (!busy) {
    const keep = draw.key === key ? [...$('body').querySelectorAll('.sc')].map(x => [x.scrollTop, x.scrollLeft]) : [], end = mode === 'end' ? ending() : null;
    $('head').replaceChildren(...(end ? end[0] : []));
    $('body').replaceChildren(...(end ? end[1] : big ? writing() : mode === 'wrap' ? wrapUp() : paged ? pageOf() : opening()).filter(Boolean));
    [...$('body').querySelectorAll('.sc')].forEach((x, i) => { if (keep[i]) [x.scrollTop, x.scrollLeft] = keep[i]; });
    const o = !keep.length && $('body').querySelector('.dl .on'); if (o) { const d = o.closest('.dl'); d.scrollLeft = o.getBoundingClientRect().left - d.getBoundingClientRect().left; } // a full day starts at what is on now
  }
  draw.key = key;
  size(w, $('open').offsetHeight);
}

// ---- What the person and the Mac do ----
line.oninput = () => { lastKey = Date.now(); if (listening) heard = -1; typed(); };
line.onkeydown = e => {
  if (e.isComposing || e.keyCode === 229) return;
  if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); save(); }
  else if (e.key === 'Tab' && !edit && mode !== 'end') { e.preventDefault(); step(place < 0 && !line.value.trim() ? e.shiftKey ? -1 : 0 : e.shiftKey ? -1 : 1); }
};
line.onfocus = () => { if (mode === 'board' && !large()) line.setSelectionRange(line.value.length, line.value.length); };
addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); escape(); } else if (e.metaKey && /^[1-9]$/.test(e.key)) { e.preventDefault(); choose(e.key - 1); }
  // Words go to the text bar, wherever the last click was.
  else if (mode === 'board' && !/INPUT|TEXTAREA/.test(document.activeElement?.tagName) && !e.ctrlKey && (e.metaKey ? /^[av]$/.test(e.key) : e.key.length === 1 && e.key !== ' ')) line.focus(); });
$('gear').innerHTML = ICON.gear; $('gear').onclick = () => { if (mode === 'settings') { more.done = true; mode = 'board'; draw(); line.focus(); } else gearOpen(); };
// The phone's three pages stand left of the notch. A second click goes back to the opening view.
const TABS = [['capture', 'Capture'], ['today', 'Today'], ['projects', 'Projects']];
function tab(k) { if (mode === 'settings') more.done = true; if (mode === 'line') more.from = false; turn('board'); go(k, k === 'capture' ? 'write' : k === 'today' ? 'day' : undefined); line.focus(); }
function gearOpen() { if (mode === 'closed') open('settings'); turn('settings'); if (edit) stopEdit(); page ||= 'mac'; more.pick = ''; draw(); native('login', {}).then(on => { more.login = on; draw(); }); }
$('mic').innerHTML = $('talk').innerHTML = ICON.mic; $('talk').onclick = () => hush(); $('mic').onclick = () => { if (listening) hush(); else { if (/settings|wrap/.test(mode)) { more.done = true; mode = 'board'; } write(); speak(); } };
/** A click on the text bar or the microphone gives the whole notch to writing. On a page it starts with what fits there. */
function write() {
  if (mode !== 'board' || large()) return;
  const kind = card === 'today' ? sub.today === 'notes' ? 'jot' : 'task' : card === 'projects' ? chosen() ? 'jot' : sub.projects === 'idea' ? 'idea' : 'project' : '';
  if (place < 0 && kind && !line.value.slice(1)) place = places().findIndex(p => p.kind === kind);
  mode = 'line'; more.from = true; draw(true); line.focus();
}
line.onclick = write; $('bar').onclick = e => { if (e.target === $('state') && /settings|wrap/.test(mode)) { more.done = true; mode = 'board'; write(); } };
line.addEventListener('paste', e => link(e.clipboardData?.getData('text/plain') || ''));
$('strip').onmousedown = e => { if (e.button || e.target.closest('button')) return; e.preventDefault(); open('board'); };
document.body.onmousedown = e => { if (e.target === document.body || e.target === document.documentElement) mode === 'closed' ? e.button || open('board') : close(); else if (mode !== 'closed' && e.target.closest('#in') && !e.target.closest('textarea,input,button,.br [role=button]')) e.preventDefault(); }; // the line keeps the keyboard
let before = '';
function speak() { before = line.value ? line.value.replace(/\s*$/, ' ') : ''; heard = 0; listening = true; $('mic').classList.add('on'); draw(true); native('speak', { on: true }); }
async function hush() { listening = false; $('mic').classList.remove('on'); draw(true); await native('speak', { on: false }); }
async function keys() { const ok = await native('keys', { hot: core.s.hot || 0, places: places().length }); if (ok === false !== !!more.taken) { more.taken = ok === false; draw(); } }

const qt = {
  ready: false,
  /** The notch, and the screen that it is on. */
  screen(s) { screen = s; const r = document.documentElement.style; r.setProperty('--nw', (s.real ? s.nw : 0) + 'px'); r.setProperty('--nh', (s.real ? s.nh : 0) + 'px'); r.setProperty('--th', Math.max(34, s.nh) + 'px'); was = [0, 0]; draw(); },
  hover, close, escape,
  press() { if (mode === 'closed') open('board'); },
  hot(i) { if (mode !== 'closed' && (i < 0 || i === place && large())) close(); else if (mode === 'board') { if (large()) choose(i); else { place = i; write(); } } else open('line', { place: i }); },
  key: i => choose(i),
  /** From the menu bar. */
  focus(id) { const t = S.tasks.find(t => t.id === id); if (t) focusOn(t); },
  stop: () => stop(),
  settings: () => gearOpen(),
  heard(t, end) { if (heard < 0 || !t && !end) return; line.value = before + t; if (end) before = line.value; typed(); },
  deaf(why) { listening = false; $('mic').classList.remove('on'); if (why) { core.message = why; show(); } },
  drop(t) { open(mode === 'closed' ? 'line' : /settings|wrap/.test(mode) ? 'board' : mode); link(t); line.value = (line.value.trim() ? line.value.trimEnd() + '\n' : '') + t; typed(); },
  /** A click on a notification. */
  tapped(id) { if (id.startsWith('event-')) see(id.slice(6)); else if (id === 'nudge') open('line'); else if (id === 'timer' && timer?.to) open('end'); else open('board'); },
  calendar: () => core.calendar(),
  wake() { fresh = Date.now(); core.calendar(); core.look(); core.refresh(); },
};
core.start().then(async () => {
  timer = core.s.timer || null; show(); qt.ready = true; keys(); await native('ready'); qt.wake(); core.asked.then(() => core.refresh());
  // The first time, the settings show what is left to connect.
  if (!core.s.met) { core.set('met', true); if (!core.s.inbox) { const d = await native('guess'); if (d) core.setInbox(d); } gearOpen(); set('connect'); }
  setInterval(() => { core.ring(); if (mode === 'closed') strip(); if (core.s.queue.some(q => q.state === 'waiting') || core.s.rewrite) core.work(() => core.flush()); }, 60000);
  setInterval(() => qt.wake(), 15 * 60000);
  let day = today(); setInterval(() => { if (today() !== day) { day = today(); show(); qt.wake(); } }, 30000);
});
