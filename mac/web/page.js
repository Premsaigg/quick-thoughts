// The line, the board and the settings, and the strip beside the notch. The window itself is the Mac's part (app/main.swift).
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
let mode = 'closed', card = '', page = '', place = -1, edit = null, sel = '', folder = 0, openTask = '', more = {}, notes = {}, flash = null, timer = null, over = false, listening = false, heard = 0, back = false;

// ---- The places a thought can go: the folders, and then Task, Note, Idea and Project ----
const places = () => [...S.buttons.map((name, i) => ({ name, kind: 'capture', type: name.toLowerCase(), cls: 'c' + (i % 2), card: 'capture' })), { name: 'Task', kind: 'task' }, { name: 'Note', kind: 'jot', cls: 'c3', card: 'notes' }, { name: 'Idea', kind: 'idea', cls: 'c2', card: 'projects' }, { name: 'Project', kind: 'project', card: 'projects' }];
const now = () => places()[Math.max(0, place)] || places()[0];
/** What stands on the line, as the item that it will become. In an open project, a task or a note is for that project. */
function item() {
  const text = line.value.trim(), p = now(), of = card === 'projects' && S.projects.find(x => x.id === sel), one = text.replace(/\s*\n\s*/g, ' ');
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
  if (card === 'projects' && i.kind === 'note' && i.project === sel) (notes[sel] ||= []).unshift?.({ when: 'Just now', text: i.text });
  const at = saves;
  if (mode === 'line') more.tall ? mode = 'board' : close();
  await core.add(i);
  draw();
  // Without a connection it stays here, and says so.
  setTimeout(() => { if (saves === at) say(i.kind === 'capture' && !S.inbox ? 'Kept. Choose a folder.' : 'Kept until it can be sent.', 'pen'); }, 1500);
}
let saves = 0, linked = false, day = null; // a day picked by hand for the task on the line
const step = n => { place = (Math.max(0, place) + n + places().length) % places().length; if (place < 0) place = 0; typed(); };
/** A link that comes to an empty line goes where the last one went, until a person picks another place. */
function link(t) { if (edit || !/board|line/.test(mode) || line.value.trim() || !/^https?:\/\/\S+$/.test(t.trim())) return; linked = true; const i = places().findIndex(p => p.name === core.s.links); if (place < 0 && i >= 0) place = i; }
function choose(i) { if (edit || !/board|line/.test(mode) || i < 0 || i >= places().length) return; place = i; typed(); line.focus(); }
function stopEdit() { edit = null; more.sure = false; line.value = S.draft || ''; typed(); }

// ---- Opening and closing ----
function open(to, { place: p = -1, soft = false } = {}) {
  clearTimeout(leaving); more.used = false;
  // A session that has ended asks first, and then the evening nudge.
  if (to === 'board' && mode === 'closed') to = timer?.to ? 'end' : S.wrap ? 'wrap' : back ? 'settings' : to;
  back = false;
  if (mode === 'closed') { flash = null; card = ''; page = ''; sel = ''; openTask = ''; more = {}; edit = null; line.value = core.s.draft || ''; if (!line.value) place = -1; linked = false; since = Date.now(); }
  if (p >= 0) place = p;
  turn(to); typed(); native('focus', { on: true, soft }); line.focus(); line.setSelectionRange(line.value.length, line.value.length);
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
function escape() {
  if (listening) { hush(); return; }
  if (edit) { stopEdit(); return; }
  if (mode === 'line' && more.tall) { mode = 'board'; draw(true); return; }
  if (mode === 'settings' && page) { page = ''; draw(); return; }
  if (mode === 'settings') { more.done = true; close(); return; }
  if (mode === 'board' && card) { grow(''); return; }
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
const grow = c => { card = c; openTask = ''; more.sure = more.sub = false; if (c !== 'projects') sel = ''; draw(); };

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
  if (!timer) return;
  if (timer.to) { if (mode !== 'end' && Date.now() - timer.to > 30 * MIN) settle('later'); return; } // without an answer, the time counts all the same
  if (timer.since && !left()) { finishAt(timer.since + timer.len - timer.spent); native('alert', { id: 'timer', title: 'Time is up', body: 'What got done on ' + timer.name + '?', sound: true }); }
  strip(); clockRow();
}, 1000);
function finishAt(at) { timer.spent = spent(at); timer.since = 0; timer.to = at; keepTimer(timer); }
function focusOn(t) {
  if (timer) { if (!timer.to) finishAt(Date.now()); record(timer.text); }
  native('allow', { what: 'alerts' });
  const at = Date.now(); keepTimer({ task: t.id, name: t.name, project: (t.projects || [])[0] || '', from: at, len: core.s.minutes * MIN, spent: 0, since: at });
  if (mode !== 'closed') close();
}
function pause() { timer.spent = spent(); timer.since = timer.since ? 0 : Date.now(); keepTimer(timer); }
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
/** The running timer also stands on the open board, since the strip gives way to it. */
function clockRow() {
  const c = $('timer'); c.hidden = !timer || !/board|settings/.test(mode);
  if (c.hidden) return;
  const state = timer.name + !!timer.since + !!timer.to;
  if (c.dataset.state !== state || !c.firstChild) { c.dataset.state = state; c.replaceChildren(el('span', 'n', timer.name), el('b'), ...(timer.to ? [button('', 'What got done?', () => open('end'))] : [button('', timer.since ? 'Pause' : 'Go on', pause), button('', 'Stop', stop)])); }
  c.querySelector('b').textContent = timer.to ? 'Time is up' : watch();
}
/** Under the line of a session that is over. */
function ending() {
  const p = S.projects.find(p => p.id === timer.project), a = new Date(timer.from), b = new Date(timer.to), t = d => clock(d).slice(0, -3), m = Math.round(timer.spent / MIN), h = el('span', '', p ? 'Goes to ' + p.name + '’s notes' : 'Goes to the task’s page'); h.id = 'hint';
  $('sess').replaceChildren(el('span', '', timer.name), el('small', '', `${t(a)} to ${t(b)}, ${span(m)}`));
  $('places').replaceChildren(button('pl ask on', 'Done', () => settle('done')), button('pl ask', core.s.minutes + ' more', () => settle('more')), button('pl ask', 'Later', () => settle('later')), button('drop', 'Don’t save', () => settle('drop')), h);
}

// ---- The evening nudge: what is still open today, to close or to move ----
/** Another day keeps the time of day. */
function move(t, day) { const at = timeOf(t.due), z = at && -at.getTimezoneOffset(); core.add({ kind: 'due', task: t.id, day: day && at ? `${day}T${pad(at.getHours())}:${pad(at.getMinutes())}:00${z < 0 ? '-' : '+'}${pad(Math.floor(Math.abs(z) / 60))}:${pad(Math.abs(z) % 60)}` : day }); }
function wrapUp() {
  const { open: l, done } = S.wrap || { open: [], done: 0 }, d = el('div', 'cd left'), h = el('div', 'hd'), b = el('div', 'bd'), f = el('div', 'end'), t1 = plus(today(), 1);
  const act = fn => () => { fn(); if (!core.left().open.length) { close(); core.set('wrap', ''); } };
  h.append(el('span', '', 'Still open today'), el('small', '', `${done} of ${done + l.length} done`));
  for (const t of l) {
    const go = (n, fn) => { const x = button('go', n, fn); x.setAttribute('aria-label', n + ': ' + t.name); return x; }, r = row(t.name), of = S.projects.find(p => (t.projects || []).includes(p.id)), other = go('Another day', () => { more.move = more.move === t.id ? '' : t.id; draw(); });
    if (of) r.append(el('small', 'of', of.name));
    other.setAttribute('aria-expanded', more.move === t.id);
    r.append(go('Close', act(() => core.finish(t.id, true))), go('Tomorrow', act(() => move(t, t1))), other); b.append(r);
    if (more.move !== t.id) continue;
    const c = el('div', 'chips'), to = d => act(() => move(t, d)), t2 = plus(today(), 2), n = (8 - new Date().getDay()) % 7 || 7, i = el('input'), p = button('', 'Pick a date', () => { const l = el('label'); l.append(i); p.replaceWith(l); i.focus(); });
    i.type = 'date'; i.setAttribute('aria-label', 'Pick a date'); i.onchange = () => i.value && to(i.value)();
    c.append(button('', DAYS[noon(t2).getDay()], to(t2)), button('', 'Next Monday', to(plus(today(), n < 3 ? n + 7 : n))), p, button('', 'No day', to(''))); b.append(c);
  }
  if (!l.length) b.append(row('Nothing is left open', '', null, 'soft'));
  f.append(button('', 'Leave them', () => { close(); core.set('wrap', ''); }), button('pl on', 'All to tomorrow', act(() => l.forEach(t => move(t, t1)))));
  d.append(h, b); return l.length ? [d, f] : [d];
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
const row = (name, side = '', fn, cls = '') => { const r = el('div', 'r ' + cls), n = fn ? button('n', name, fn) : el('span', 'n', name); r.append(n); if (side) r.append(typeof side === 'string' ? el('small', '', side) : side); return r; };
const sub = t => el('div', 'sh', t);
const tickBox = (name, on, fn) => { const b = button('tick', undefined, fn); b.setAttribute('role', 'checkbox'); b.setAttribute('aria-checked', !!on); b.setAttribute('aria-label', name); b.innerHTML = '<i><svg viewBox="0 0 24 24"><path d="M5 12l5 5 9-10"/></svg></i>'; return b; };
const SHORT = d => DAYS[noon(d).getDay()].slice(0, 3), gap = d => Math.round((noon(d) - noon(today())) / 864e5);
const dayName = d => { const n = gap(d), x = noon(d); return n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : n === -1 ? 'Yesterday' : n > 1 && n < 7 ? DAYS[x.getDay()] : `${DAYS[x.getDay()]}, ${x.getDate()} ${MONTHS[x.getMonth()]}${n < 0 && x.getFullYear() !== new Date().getFullYear() ? ' ' + x.getFullYear() : ''}`; };
const near = d => { const n = gap(d), x = noon(d); return n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : n === -1 ? 'Yesterday' : n > 1 && n < 7 ? SHORT(d) : x.getDate() + ' ' + MONTHS[x.getMonth()].slice(0, 3); };
/** 'Fri, 10:00 am' */
const due = (at, day = dayOf(at)) => [day && day !== today() && near(day), timeOf(at) && clock(timeOf(at))].filter(Boolean).join(', ');
const isNow = t => dayOf(t.due) ? dayOf(t.due) <= today() : !!t.doing, live = t => !t.doneOn || t.doneOn === today();
const byDay = (a, b) => { const x = dayOf(a.due) || '9', y = dayOf(b.due) || '9'; return x < y ? -1 : x > y ? 1 : (+timeOf(a.due) || 0) - (+timeOf(b.due) || 0); };
const see = id => native('open', id.startsWith('cal-') ? { event: id.slice(4) } : { url: 'https://www.notion.so/' + id.replace(/[^0-9a-f]/gi, '') });

/** Sub-tasks stand under their task if it is in the same list. Outside its project, a task also says which one it is part of. */
function tree(l, side = t => due(t.due), named = true) {
  const seen = new Set(), out = [], of = t => named && S.projects.find(p => (t.projects || []).includes(p.id))?.name || '', put = (t, kid, above) => { if (seen.has(t.id)) return; seen.add(t.id); const n = of(t); out.push(...task(t, side(t), n === above ? '' : n, kid)); l.filter(c => c.parent === t.id).forEach(c => put(c, true, n)); };
  l.filter(t => !t.parent || !l.some(p => p.id === t.parent)).forEach(t => put(t, false, '')); l.forEach(t => put(t, false, '')); return out;
}
function task(t, side = due(t.due), of = '', kid = false) {
  const r = row(t.name, '', () => { if (t.draft) return; openTask = openTask === t.id ? '' : t.id; draw(); }, (t.doneOn ? 'did ' : '') + (t.draft ? 'new ' : '') + (openTask === t.id ? 'whole ' : '') + (kid ? 'kid' : ''));
  r.prepend(tickBox(t.name, t.doneOn, () => { if (!t.draft) core.finish(t.id, !t.doneOn); }));
  if (!t.doneOn && !t.draft) r.append(icon('play', 'Start the focus timer for ' + t.name, () => focusOn(t), 'play'));
  if (of) r.append(el('small', 'of', of));
  if (t.minutes) r.append(el('small', '', span(t.minutes)));
  r.append(el('small', Day.late(t, today()) ? 'hot' : '', side));
  if (t.draft ? !S.db.due : openTask !== t.id || t.doneOn) return [r];
  const c = el('div', 'chips'), mon = plus(today(), (8 - new Date().getDay()) % 7 || 7), set = t.draft ? d => { day = d; typed(); line.focus(); } : d => { openTask = ''; core.add({ kind: 'due', task: t.id, day: d }); };
  if (S.db.due) { for (const [n, d] of [['Today', today()], ['Tomorrow', plus(today(), 1)], ...(mon === plus(today(), 1) ? [] : [['Monday', mon]]), ['No day', '']]) { const b = button('', n, () => set(d)); if (t.draft) b.setAttribute('aria-pressed', dayOf(t.due) === d); c.append(b); } const l = el('label'), i = el('input'); i.type = 'date'; i.value = dayOf(t.due); i.setAttribute('aria-label', 'Pick a day'); i.onchange = () => i.value && set(i.value); l.append(i); c.append(l); }
  if (t.draft) return [r, c];
  const sub = S.db.sub && !t.parent;
  if (sub && more.sub !== t.id) c.append(button('', 'Add a sub-task', () => { more.sub = t.id; draw(); $('body').querySelector('[aria-label="New sub-task"]')?.focus(); }));
  if (!t.id.startsWith('new-')) c.append(button('', 'Open in Notion', () => see(t.id)));
  return [r, c, ...(sub && more.sub === t.id ? [field('New sub-task', 'Add', text => { const d = S.db.due ? dated(text) : { text, due: '' }; more.sub = ''; core.add({ kind: 'task', text: d.text, day: d.due, project: (t.projects || [])[0] || '', parent: t.id }); line.focus(); })] : [])];
}
function event(e, side = e.day === today() ? e.time : near(e.day) + (e.time === Day.WHOLE ? '' : ', ' + e.time)) {
  const r = row(e.name, '', () => see(e.id), e.done ? 'did' : '');
  r.prepend(tickBox(e.name, e.done, () => core.attend(e.id, e.day, !e.done)));
  // A call can be joined from ten minutes before it begins.
  if (e.join && !e.done && e.day === today() && Date.now() > e.at - 6e5) r.append(button('join', 'Join', () => { native('open', { url: e.join }); close(); }));
  r.append(el('small', '', side));
  return r;
}
/** With words on the line, the lists already hold what they will become. */
function lists() {
  const draft = line.value.trim() && !edit && mode === 'board' ? item() : null, tasks = S.tasks.filter(live);
  if (draft?.kind === 'task') tasks.push({ id: 'draft', draft: true, name: draft.text, due: draft.day, projects: draft.project ? [draft.project] : [] });
  return { draft, tasks };
}
const target = d => !d ? '' : d.kind === 'task' ? d.project ? 'projects' : dayOf(d.day) && dayOf(d.day) <= today() ? 'today' : 'soon' : d.kind === 'note' ? 'projects' : now().card;

// One piece of the brief. A name opens what it stands for: red if that is overdue, crossed out once it is done.
function run(r) {
  const id = (r.id || '').replace(/-/g, ''), find = l => r.id ? l.find(x => x.id.replace(/-/g, '') === id) : r.named ? l.find(x => x.name.trim().toLowerCase() === r.t.trim().toLowerCase()) : null, t = find(S.tasks), e = find(S.events), p = find(S.projects);
  if (!r.id && !t && !e && !p) return document.createTextNode(r.t);
  const b = el('span', t ? t.doneOn ? 'did' : Day.late(t, today()) ? 'late' : '' : e?.done ? 'did' : r.id === 'overdue' ? 'late' : '', r.t);
  b.setAttribute('role', 'button'); b.tabIndex = 0; b.onkeydown = k => { if (k.key === 'Enter') b.click(); };
  b.onclick = () => { if (t) { grow(isNow(t) ? 'today' : 'soon'); openTask = t.id; more.late = true; draw(); } else if (p) toProject(p.id); else if (r.id === 'overdue') { grow('today'); more.late = true; draw(); } else see(e ? e.id : r.id); };
  return b;
}
const brief = () => { const d = el('div', 'br'); d.append(...S.brief.map(p => { const x = el('p'); x.append(...p.map(run)); return x; })); return d; };
const connect = (words, to = 'connect') => row(words, '', () => { mode = 'settings'; page = to; draw(); }, 'act');

/** The heading over today's tasks, with the day's focus time. */
const focused = () => { const h = sub('Tasks'); if (S.focused) h.append(el('small', '', span(S.focused) + ' focused')); return h; };
const cards = {
  today: { name: 'Today', cls: 'pp', mini: () => { const t = S.tasks.filter(t => !t.doneOn && isNow(t)).length, e = S.events.filter(e => e.day === today() && !e.done).length; return [t && t + (t > 1 ? ' tasks' : ' task'), e && e + (e > 1 ? ' events' : ' event')].filter(Boolean).join(', ') || 'Clear'; },
    side: () => { const d = new Date(); return `${DAYS[d.getDay()]}, ${d.getDate()} ${MONTHS[d.getMonth()]}`; },
    lists({ tasks }) {
      const close = Day.closing(S.others, today(), today()).map(e => row(e.name + ' sign-up closes', 'Today', () => see(e.id)));
      const l = tasks.filter(isNow), late = l.filter(t => Day.late(t, today())).sort(byDay), rest = Day.tasks(l.filter(t => !late.includes(t)), today()), ev = S.events.filter(e => e.day === today());
      return [...(S.db.tasks || l.length ? [focused(), ...(late.length ? [row(late.length + ' overdue', '', () => { more.late = !more.late; draw(); }, 'hot'), ...(more.late ? tree(late) : [])] : []), ...tree(rest), ...(l.length ? [] : [row('Nothing due today', '', null, 'soft')])] : []),
        ...(S.db.events || S.calendar || ev.length ? [sub('Events'), ...close, ...ev.map(e => event(e)), ...(ev.length || close.length ? [] : [row('No events today', '', null, 'soft')])] : []), ...setup()];
    },
    // On the board the brief gives its first part, so that the tasks can be seen.
    small(x) { const b = brief(); while (b.children.length > 1) b.lastChild.remove(); return [b, ...this.lists(x)]; },
    big(x) { const d = el('div', 'two'), a = el('div'), b = el('div'); a.append(brief()); b.append(...this.lists(x)); d.append(a, b); return [d]; } },
  soon: { name: 'Coming up', cls: 'c2', mini: () => { const n = coming(S.tasks.filter(live))[0]; return n ? n.name + ', ' + near(n.day) : ''; },
    small({ tasks }) { const l = coming(tasks), none = tasks.filter(t => !isNow(t) && !dayOf(t.due)), d = none.filter(t => t.draft); return [...d.flatMap(t => task(t, 'No day')), ...l.map(x => x.row()), ...(none.length > d.length ? [row((none.length - d.length) + ' without a day', '', () => grow('soon'), 'soft')] : []), ...(l.length || none.length ? [] : [row('Nothing planned yet', '', null, 'soft')])]; },
    big({ tasks }) {
      const l = coming(tasks), none = tasks.filter(t => !isNow(t) && !dayOf(t.due)), out = []; let day = '';
      for (const x of l) { if (x.day !== day) out.push(sub(dayName(day = x.day))); out.push(...x.rows()); }
      if (none.length) out.push(sub('No day yet'), ...tree(none));
      return out.length ? out : [row('Nothing planned yet', '', null, 'soft')];
    } },
  projects: { name: 'Projects', cls: 'pp', mini: () => { const n = S.projects.filter(p => p.stage === 'active').length; return n ? n + ' active' : ''; },
    small({ draft }) {
      if (!S.db.projects) return [connect(S.notion ? 'Choose your databases' : 'Connect Notion')];
      const l = sorted().filter(p => p.stage !== 'idea' && !p.old), wait = [...(draft?.kind === 'project' ? [{ ...draft, isNew: 1 }] : []), ...S.queue.filter(q => q.kind === 'project')];
      return [...wait.map(q => row(q.text, q.stage === 'idea' ? 'Idea' : 'Planned', null, q.isNew ? 'new' : 'soft')), ...l.map(p => row(p.name, p.look && p.look !== 'No next task' ? p.look : p.stage === 'active' ? nextOf(p)?.name || 'No next task' : 'Planned', () => toProject(p.id))), ...(l.length || wait.length ? [] : [row('No projects yet', '', null, 'soft')])];
    },
    big({ tasks, draft }) {
      if (!S.db.projects) return this.small({});
      const l = sorted(), part = (name, x) => x.length ? [sub(name), ...x.flatMap(p => [row(p.name, p.stage === 'idea' ? '' : count(p), () => toProject(p.id), p.id === sel ? 'sel' : ''), ...(p.stage === 'active' ? [el('div', 'nx', nextOf(p)?.name || 'No next task')] : [])])] : [], d = el('div', 'two'), a = el('div'), b = el('div'), old = l.filter(p => p.old), wait = [...(draft?.kind === 'project' ? [draft] : []), ...S.queue.filter(q => q.kind === 'project')];
      a.append(...wait.map(q => row(q.text, q.stage === 'idea' ? 'Idea' : 'Project', null, q.id ? 'soft' : 'new')), ...part('Active', l.filter(p => p.stage === 'active')), ...part('Planned', l.filter(p => p.stage === 'planned' && !p.old)), ...(more.old ? part('Paused and finished', old) : old.length ? [row('Show paused and finished', '', () => { more.old = true; draw(); }, 'act')] : []),
        ...(S.db.stages.idea ? part('Ideas', l.filter(p => p.stage === 'idea')) : [el('div', 'tip', 'Ideas are projects that have not begun. To keep them here, add a status called Idea to your projects database in Notion.')]));
      const p = S.projects.find(p => p.id === sel);
      if (p) {
        const c = el('div', 'chips'), chip = (n, stage, on) => { const x = button('', n, () => { if (!on) core.stage(p.id, stage); }); x.setAttribute('aria-pressed', !!on); c.append(x); };
        if (p.stage === 'idea') { if (S.db.stages.planned || S.db.stages.active) chip('Make it a project', S.db.stages.planned ? 'planned' : 'active'); if (S.db.stages.dropped) chip('Drop', 'dropped'); }
        else for (const k of ['planned', 'active', 'paused', 'finished']) if (S.db.stages[k]) chip(k[0].toUpperCase() + k.slice(1), k, p.stage === k);
        const t = tasks.filter(t => (t.projects || []).includes(p.id)).sort(byDay), n = notes[p.id], h = row(p.name, '', () => see(p.id)); h.firstChild.style.fontWeight = 600; h.firstChild.title = 'Open in Notion';
        b.append(h, ...(c.children.length ? [c] : []), ...(p.stage === 'idea' && !t.length ? [] : [sub('Tasks'), ...(t.length ? tree(t, undefined, false) : [row('No next task', '', null, 'soft')])]), sub('Notes'),
          ...(draft?.kind === 'note' ? [entry(draft.text, 'Now', 'new')] : []), ...(!n ? [row('Loading notes…', '', null, 'soft')] : typeof n === 'string' ? [row(n, '', null, 'soft whole')] : n.length ? n.map(x => entry(x.text, x.when)) : draft?.kind === 'note' ? [] : [row('No notes yet', '', null, 'soft')]));
      }
      d.append(a, b); return [d];
    } },
  notes: { name: 'Notes', cls: 'c3', mini: () => { const n = jots().filter(n => n.day === today()).length; return n ? n + ' today' : ''; },
    small({ draft }) { if (!S.db.notes && !jots().length && draft?.kind !== 'jot') return [connect(S.notion ? 'Choose your notes page' : 'Connect Notion')]; const l = jots(); return [...(draft?.kind === 'jot' ? [row(draft.text, 'Now', null, 'new')] : []), ...l.slice(0, 30).map(n => row(n.text, n.type || (n.day === today() ? n.time : n.day ? near(n.day) : ''), () => opened(n))), ...(l.length || draft ? [] : [row('No notes yet', '', null, 'soft')])]; },
    big({ draft }) { const out = []; let day = '-'; if (draft?.kind === 'jot') out.push(row(draft.text, 'Now', null, 'new')); for (const n of jots()) { if (n.day !== day) out.push(sub(n.day ? dayName(n.day) : 'Without a day')); day = n.day; out.push(row(n.text, n.type || n.time, () => opened(n), 'whole')); } return out.length ? out : this.small({}); } },
  capture: { name: 'Capture', cls: 'c0', mini: () => { const n = S.recent.filter(e => e.created.startsWith(today())).length; return n ? n + ' today' : ''; },
    small({ draft }) { const l = S.recent; return [...(S.inbox ? [] : [connect('Choose where notes go')]), ...(draft?.kind === 'capture' ? [entry(draft.text.split('\n')[0], now().name + ', now', 'new')] : []), ...l.slice(0, 20).map(e => entry(e.text.split('\n')[0], core.nameOf(e.type) + ', ' + when(e), '', () => { folder = Math.max(0, S.buttons.findIndex(b => b.toLowerCase() === e.type)); grow('capture'); if (!e.from) startEdit(e); })), ...(l.length || draft || !S.inbox ? [] : [row('Nothing here yet', '', null, 'soft')])]; },
    big({ draft }) {
      const c = el('div', 'chips'), names = S.buttons, known = t => names.some(b => b.toLowerCase() === t), here = names[folder] ? names[folder].toLowerCase() : names[folder = 0].toLowerCase();
      names.forEach((n, i) => { const b = button('', n, () => { folder = i; draw(); }); b.setAttribute('aria-pressed', i === folder); c.append(b); });
      // Notes from a folder that is gone stand in the first one, with its name.
      const l = S.recent.filter(e => e.type === here || folder === 0 && !known(e.type));
      return [c, ...waiting(), ...(draft?.kind === 'capture' && draft.type === here ? [entry(draft.text, 'Now', 'new')] : []), ...l.flatMap(e => {
        const x = entry(e.text, (known(e.type) ? '' : core.nameOf(e.type) + ', ') + dayName(e.created.slice(0, 10)) + ', ' + clock(new Date(e.created)) + (e.from ? ', ' + e.from : ''), '', e.from ? null : () => startEdit(e));
        if (edit?.id !== e.id) return [x];
        const k = el('div', 'chips'), del = button('', more.sure ? 'Click again to delete' : 'Delete', () => { if (!more.sure) { more.sure = true; draw(); return; } const id = edit.id; stopEdit(); core.erase(id); }); k.append(button('', 'Cancel', stopEdit), del);
        return [x, k, ...(more.sure ? [el('div', 'tip', 'If Obsidian has it already, its copy goes too, unless you changed it there.')] : [])];
      }), ...(l.length ? [] : [row('Nothing here yet', '', null, 'soft')])];
    } },
};
const ORDER = ['today', 'notes', 'capture', 'projects', 'soon'];
const entry = (text, side, cls = '', fn) => { const e = fn ? button('e ' + cls, undefined, fn) : el('div', 'e ' + cls); e.append(el('span', 'n', text), el('small', '', side)); return e; };
const when = e => { const d = e.created.slice(0, 10); return d === today() ? clock(new Date(e.created)) : near(d); };
const nextOf = p => S.tasks.filter(t => !t.doneOn && (t.projects || []).includes(p.id)).sort(byDay)[0];
const sorted = () => S.projects.slice().sort((a, b) => a.order - b.order || a.name.localeCompare(b.name)), count = p => { const n = S.tasks.filter(t => !t.doneOn && (t.projects || []).includes(p.id)).length; return n ? n + (n > 1 ? ' tasks' : ' task') : ''; };
/** General notes by day, the newest on top. What is not sorted yet comes first, then type by type. */
const jots = () => { const l = [...S.queue.filter(q => q.kind === 'jot').reverse().map(q => ({ day: iso(new Date(q.at)), type: '', time: 'Waiting', text: q.text, to: '' })), ...S.jots].map((n, i) => [n, i]); return l.sort(([a, i], [b, k]) => a.day !== b.day ? a.day < b.day ? 1 : -1 : a.type === b.type ? i - k : a.type < b.type ? -1 : 1).map(x => x[0]); };
/** What a note became opens here if the app has it, or else in Notion. */
function opened(n) { const is = x => x.id.replace(/-/g, '') === (n.to || '').replace(/-/g, ''), t = n.to && S.tasks.find(is), p = n.to && S.projects.find(is); if (t) { grow(isNow(t) ? 'today' : 'soon'); openTask = t.id; draw(); } else if (p) toProject(p.id); else if (n.to) see(n.to); else grow('notes'); }
function toProject(id) { grow('projects'); sel = id; if (S.projects.find(p => p.id === id)?.old) more.old = true; draw(); core.notes(id).then(l => { notes[id] = l; }, e => { notes[id] = e instanceof Refused ? e.message : 'Could not reach Notion.'; }).then(draw); }
/** Tasks, events and closing sign-ups after today, by day. */
function coming(tasks) {
  const l = [], t0 = today(), one = (day, at, name, rows, first) => l.push({ day, at, name, rows, row: first });
  for (const t of tasks) if (dayOf(t.due) > t0) one(dayOf(t.due), +timeOf(t.due) || 0, t.name, () => task(t, timeOf(t.due) ? clock(timeOf(t.due)) : ''), () => task(t)[0]);
  // A birthday is only worth knowing on the day.
  for (const e of S.events) if (e.day > t0 && !/\bbirthday\b/i.test(e.name)) one(e.day, e.at, e.name, () => [event(e, e.time)], () => event(e));
  for (const e of S.others) { const by = dayOf(e.by), start = dayOf(e.start), f = side => row(e.name, side, () => see(e.id)); if (by > t0 && (e.state === 'maybe' || !e.status)) one(by, 0, e.name, () => [f('Sign-up closes')], () => f('Sign-up, ' + near(by))); if (start > plus(t0, Day.AHEAD) && e.state === 'open') one(start, 0, e.name, () => [f('')], () => f(near(start))); }
  return l.sort((a, b) => a.day < b.day ? -1 : a.day > b.day ? 1 : a.at - b.at);
}
/** What is not sent yet, with a way out for what was refused. */
const waiting = () => S.queue.filter(q => q.state === 'failed' || q.kind === 'capture').flatMap(q => { const r = row(q.text || 'A change', q.state === 'failed' ? 'Not saved' : 'Waiting', null, q.state === 'failed' ? 'hot' : 'soft'); if (q.state !== 'failed') return []; const c = el('div', 'chips'); c.append(button('', 'Save again', () => core.retry(q.id)), button('', 'Remove', () => core.remove(q.id))); return [r, el('div', 'tip', q.why || ''), c]; });
const setup = () => !S.notion ? [connect('Connect Notion')] : S.looked && !S.db.tasks ? [connect('Choose your databases')] : !S.calendar ? [connect('Show my calendar', 'calendars')] : [];
function startEdit(e) { edit = e; more.sure = false; line.value = e.text; typed(); line.focus(); }

function box(k, big, x) {
  const c = cards[k], d = el('div', 'cd ' + c.cls + (big ? ' big' : '') + (target(x.draft) === k ? ' hi' : '')), h = el('div', 'hd'), b = el('div', 'bd');
  h.append(big ? el('span', '', c.name) : button('', c.name, () => grow(k))); d.dataset.card = k;
  if (!big) h.onclick = e => { if (e.target === h || e.target.tagName === 'SMALL') grow(k); };
  if (big) h.append(icon('x', 'Back to the board', () => grow(''))); else if (c.side) h.append(el('small', '', c.side()));
  b.append(...(big ? c.big(x) : c.small(x))); d.append(h, b); return d;
}
const mini = (name, side, cls, fn, on) => { const b = button('cd mini ' + cls + (on ? ' hi' : ''), undefined, fn); b.append(el('b', '', name), el('span', '', side)); return b; };
function board() {
  const x = lists(), g = el('div', 'bo ' + (card ? 'grown' : 'board') + (x.draft ? ' dim' : ''));
  if (!card) { g.append(...ORDER.map(k => box(k, false, x))); g.firstChild.style.gridRow = '1/3'; return g; }
  // All cards stay on the left, also the open one.
  g.append(...ORDER.map(k => { const m = mini(cards[k].name, cards[k].mini(), cards[k].cls, () => grow(k), target(x.draft) === k); m.dataset.mini = k; m.classList.toggle('at', k === card); return m; }));
  const b = box(card, true, x); b.style.gridArea = '1/2/6/3'; g.append(b); return g;
}

// ---- Settings ----
const flip = (name, on, fn) => { const b = button('sw', undefined, fn); b.setAttribute('role', 'switch'); b.setAttribute('aria-checked', !!on); b.setAttribute('aria-label', name); return row(name, b); };
const to = p => () => { page = p; more.pick = ''; draw(); };
const KEYS = ['⌥ Space', '⌃⌥ Space', '⇧⌥ Space', '⌥⌘ Space'], COVERS = ['Blue', 'Forest', 'Plum', 'Ink'], COLOURS = ['#1f4fd8', '#1c6647', '#6a2f8f', '#4a5473'];
const chips = (l, on, fn) => { const c = el('div', 'chips'); for (const [n, v] of l) { const b = button('', n, () => fn(v)); b.setAttribute('aria-pressed', v === on); c.append(b); } return c; };
const field = (ph, btn, fn, type = 'text') => { const f = el('form', 'f'), i = el('input'); i.type = type; i.placeholder = ph; i.setAttribute('aria-label', ph); i.autocomplete = 'off'; f.append(i, el('button', '', btn)); f.onsubmit = e => { e.preventDefault(); if (i.value.trim()) fn(i.value.trim(), i); }; return f; };
const folders = l => { more.dup = new Set(l.map(n => n.trim().toLowerCase())).size < l.length; more.dup ? draw() : core.setButtons(l); };
const hour = at => { const d = new Date(); const [h, m] = at.split(':'); d.setHours(h, m); return clock(d); };
const alerts = () => [['brief', 'Morning brief', '07:00'], ['closing', 'Registration deadlines', '09:00'], ['nudge', 'Evening nudge to write', '21:00'], ['wrap', 'Evening wrap-up', '21:00']];
const setAlert = (k, at) => { core.set('alerts', { ...core.s.alerts, [k]: at }); if (at) native('allow', { what: 'alerts' }); };
const pages = {
  mac: { name: 'This Mac', cls: 'pp', mini: () => KEYS[core.s.hot || 0],
    small() {
      const sg = el('div', 'sg'); for (const [n, v] of [['Click', false], ['Hover', true]]) { const b = button('', n, () => core.set('hover', v)); b.setAttribute('aria-pressed', S.hover === v); sg.append(b); }
      return [row('Shortcuts', KEYS[core.s.hot || 0] + ', ⌃⌥1 to ' + places().length, to('mac')), row('Open with', sg), flip('Show what is next beside the notch', S.next, () => core.set('next', !S.next)), flip('Open when I log in', more.login, () => native('login', { on: !more.login }).then(on => { more.login = on; draw(); })), row('Focus timer', S.minutes + ' min', to('mac')), row('Quit Quick thoughts', '', () => native('quit'), 'act')];
    },
    big: () => [sub('Open the line from any app'), chips(KEYS.map((k, i) => [k, i]), core.s.hot || 0, v => { core.set('hot', v); keys(); }), ...(more.taken ? [el('div', 'tip hot', 'Another app uses this one. Pick another, or change it there.')] : []), el('div', 'tip', `⌃⌥1 to ⌃⌥${places().length} open it straight in a place: ${places().map((p, i) => i + 1 + ' ' + p.name).join(', ')}.`), sub('Focus timer'), chips([15, 25, 45, 60].map(n => [n + ' min', n]), S.minutes, v => core.set('minutes', v))] },
  connect: { name: 'Connections', cls: 'c2', mini: () => S.notion && S.inbox ? 'Connected' : 'Not finished',
    small: () => [row('Obsidian notes', S.inbox ? 'Connected' : 'Choose', to('connect')), row('Notion', S.notion ? 'Connected' : 'Connect', to('connect')), row('Daily brief', S.db.brief ? 'Notion page' : 'By the app', to('connect')), row('Notes', S.db.notes ? 'Notion page' : 'Choose', to('connect'))],
    big() {
      if (more.pick) return pick(more.pick);
      const p = (n, k, v) => row(n, v || 'None', () => { more.pick = k; if (/brief|notes/.test(k) && !S.db[k]) core.lookAgain(); draw(); });
      return [sub('Obsidian'), row('Captures folder', S.inbox ? S.inbox.split('/').pop() : 'Choose', async () => { const d = await native('folder', { dir: S.inbox }); if (d) core.setInbox(d); }), ...(S.inbox ? [] : [el('div', 'tip', 'Pick the folder in Google Drive that the phone saves to. This Mac writes its own file there, and Obsidian’s add-on reads both.')]),
        sub('Notion'), ...(S.notion ? [...(S.looked ? [p('Tasks', 'tasks', S.db.tasks), ...S.db.parts.map(x => p(x.part === 'due' ? 'Due date' : 'Status', x.part, x.value)), ...(S.db.tasks ? [row('Focus minutes', S.db.minutes || 'Add a Minutes field', S.db.minutes ? null : () => core.addMinutes())] : []), p('Projects', 'projects', S.db.projects), p('Events', 'events', S.db.events), p('Daily brief', 'brief', S.db.brief || 'By the app'), p('Notes', 'notes', S.db.notes)] : [row('Loading…', '', null, 'soft')]), row('Disconnect Notion', '', () => core.forget(), 'hot')]
          : [field('Paste your Notion key', 'Connect', async (k, i) => { i.value = ''; more.key = 'Checking the key…'; draw(); more.key = await core.setKey(k); draw(); }, 'password'), el('div', 'tip', more.key || 'The same key as on the phone works, or a new one from notion.so/my-integrations. It stays in this Mac’s keychain.')])];
    } },
  alerts: { name: 'Notifications', cls: 'c3', mini: () => { const n = Object.values(S.alerts).filter(Boolean).length; return n ? n + ' on' : 'Off'; },
    small: () => alerts().map(([k, n, at]) => row(n, S.alerts[k] ? k === 'closing' ? 'The day before' : hour(S.alerts[k]) : 'Off', to('alerts'))),
    big: () => [...alerts().flatMap(([k, n, at]) => { const on = !!S.alerts[k], r = flip(n, on, () => setAlert(k, on ? '' : at)), i = el('input'); if (!on) return [r]; i.type = 'time'; i.value = S.alerts[k]; i.setAttribute('aria-label', 'Time of ' + n); i.onchange = () => i.value && setAlert(k, i.value); const l = el('label'); l.append(i); const c = el('div', 'chips'); c.append(l); return [r, c]; }), el('div', 'tip', 'The wrap-up comes only when more of today’s tasks are open than done. Each device has its own notifications. If they are on for the phone too, both will ring.')] },
  folders: { name: 'Folders', cls: 'c0', mini: () => S.buttons.length + ' folders',
    small: () => [...S.buttons.map((n, i) => row(n, i ? '' : 'Opens first', to('folders'))), ...(S.led ? [row('Set on the phone', '', null, 'soft')] : S.buttons.length < 4 ? [row('New folder', '', to('folders'), 'act')] : [])],
    big: () => S.led ? [...S.buttons.map((n, i) => row(n, i ? '' : 'Opens first')), el('div', 'tip', 'These come from the phone. Change their names or order there, and this Mac follows.')] : [...S.buttons.map((n, i) => { const f = field('Name', 'Save', v => folders(S.buttons.map((x, k) => k === i ? v : x))); f.firstChild.value = n; const up = el('button', '', '↑'); up.type = 'button'; up.setAttribute('aria-label', 'Move ' + n + ' up'); up.onclick = () => { const l = S.buttons.slice(); l.splice(i - 1, 0, ...l.splice(i, 1)); core.setButtons(l); }; const x = el('button', '', '×'); x.type = 'button'; x.setAttribute('aria-label', 'Remove ' + n); x.onclick = () => core.setButtons(S.buttons.filter((_, k) => k !== i)); if (i) f.append(up); if (S.buttons.length > 1) f.append(x); return f; }),
      ...(S.buttons.length < 4 ? [field('New folder', 'Add', v => folders([...S.buttons, v]))] : []), ...(more.dup ? [el('div', 'tip hot', 'Another folder has that name.')] : []), el('div', 'tip', 'Obsidian’s add-on has a route for each folder, by its name. A new name needs one there too. Removing a folder keeps its notes.')] },
  colours: { name: 'Colours', cls: 'pp', mini: () => COVERS[S.cover], cover() { const c = el('div', 'cov'); COLOURS.forEach((x, i) => { const b = button('', undefined, () => core.set('cover', i)); b.style.background = x; b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', S.cover === i); b.setAttribute('aria-label', COVERS[i]); c.append(b); }); return row('Background', c); },
    looks() { const g = el('div', 'sg'); for (const [n, v] of [['Auto', ''], ['Light', 'light'], ['Dark', 'dark']]) { const b = button('', n, () => core.set('theme', v)); b.setAttribute('aria-pressed', S.theme === v); g.append(b); } return row('Appearance', g); },
    small() { return [this.cover(), this.looks(), row('Sections', 'Match the background')]; } },
  calendars: { name: 'Calendars', cls: 'pp', mini: () => S.calendar ? S.calendars.filter(c => c.on).length + ' on' : 'Off',
    small: () => S.calendar ? [...S.calendars.slice(0, 3).map(c => row(c.name, c.on ? 'On' : 'Off', to('calendars'))), ...(S.calendars.length > 3 ? [row('All ' + S.calendars.length, '', to('calendars'), 'act')] : [])] : [row('Show my calendar', '', allow, 'act')],
    big: () => S.calendar ? [...S.calendars.map(c => flip(c.name, c.on, () => { core.set('away', c.on ? [...core.s.away, c.id] : core.s.away.filter(x => x !== c.id)); })), el('div', 'tip', 'Events from these stand under Today and Coming up. The app never changes your calendar.')] : [row('Show my calendar', '', allow, 'act'), el('div', 'tip', more.no ? 'Allow it under System Settings, Privacy & Security, Calendars.' : 'The app asks to read this Mac’s Calendar. It never changes it.')] },
};
const allow = async () => { const ok = await native('allow', { what: 'calendar' }); more.no = !ok; if (!ok) page = 'calendars'; await core.calendar(); };
function pick(k) {
  const set = v => { more.pick = ''; core.pick(k, v); }, back = row('‹ Back', '', () => { more.pick = ''; draw(); }, 'act'), part = S.db.parts.find(p => p.part === k), again = row(S.refreshing ? 'Looking…' : 'Look again', '', () => core.lookAgain(), 'act');
  if (part) return [back, ...part.options.map(o => row(o, o === part.value ? 'Now' : '', () => set(o)))];
  if (k === 'brief' || k === 'notes') return [back, ...S.db[k === 'brief' ? 'briefs' : 'notePages'].map(x => row(x.name, x.name === S.db[k] ? 'Now' : '', () => set(x.id))), row(k === 'brief' ? 'Written by the app' : 'None', '', () => set('')), field('Or paste the page’s link', 'Use', v => { more.pick = ''; core.pickLink(k, v); draw(); }), el('div', 'tip', 'A page shows here once the key has access to it in Notion. That can take some minutes; pasting its link works at once.'), again];
  const need = { tasks: 'A tasks database needs a status or a checkbox. ', events: 'An events database needs a date. ' }[k] || '';
  return [back, ...S.db.all.filter(b => b[k]).map(b => row(b.name, b.name === S.db[k] ? 'Now' : '', () => set(b.id))), row('None', '', () => set('')), el('div', 'tip', need + 'If yours is missing, give the key access to it in Notion.'), again];
}
function settings() {
  const all = Object.keys(pages), g = el('div', 'bo set' + (page ? ' big' : ''));
  const one = (k, big) => { const p = pages[k], d = el('div', 'cd ' + p.cls), h = el('div', 'hd'), b = el('div', 'bd'); d.dataset.page = k; h.append(el('span', '', p.name)); if (big) h.append(icon('x', 'Back to the settings', to(''))); b.append(...(big && p.big ? p.big() : p.small())); d.append(h, b); return d; };
  if (!page) { g.append(...['mac', 'connect', 'alerts', 'folders', 'colours', 'calendars'].map(k => one(k))); return g; }
  g.append(...all.map(k => { const m = mini(pages[k].name, pages[k].mini(), pages[k].cls, to(k)); m.classList.toggle('at', k === page); return m; })); const b = one(page, true); b.style.gridArea = '1/2/7/3'; g.append(b); return g;
}

// ---- All of it ----
function typed() { if (!line.value) day = null; more.sure = false; draw(true); }
function draw(typing) {
  if (!S) return;
  const o = mode !== 'closed'; $('n').classList.toggle('open', o);
  if (!o) { strip(); return; }
  if (mode === 'end' && !timer?.to) turn('board');
  const l = places(), words = !!line.value.trim(), tall = mode === 'line' && more.tall, w = Math.min(/end|wrap/.test(mode) ? 620 : mode === 'line' && !tall ? 620 + 90 * Math.max(0, l.length - 6) : 880, screen.w - 60);
  $('open').style.width = w + 'px'; $('gear').setAttribute('aria-pressed', mode === 'settings');
  $('tabs').replaceChildren(...TABS.map(k => { const on = mode === 'board' && card === k, b = button('', undefined, () => tab(on ? '' : k)); b.append(el('span', '', cards[k].name)); b.setAttribute('aria-pressed', on); return b; }));
  $('ln').hidden = mode === 'settings' || mode === 'wrap'; $('sess').hidden = mode !== 'end';
  // On the board a short text stands beside the notch; a longer one gets a line of its own.
  $('open').classList.toggle('side', mode === 'board');
  if (mode === 'board' && (line.value.includes('\n') || line.scrollHeight > 30)) $('open').classList.remove('side');
  $('open').classList.toggle('tall', !!tall); line.placeholder = listening ? 'Listening…' : mode === 'end' ? 'What did you get done?' : 'Write or speak';
  const [low, high] = tall ? [148, 244] : [40, 130]; line.style.height = low + 'px'; line.style.height = Math.min(high, Math.max(low, line.scrollHeight)) + 'px';
  $('places').hidden = !/line|end/.test(mode); if (mode === 'end') ending();
  if (mode === 'line') {
    const on = words ? Math.max(0, place) : place, of = card === 'projects' && /^(task|jot)$/.test(now().kind) && S.projects.find(x => x.id === sel), h = el('span', '', words ? '↩ Save' + (of ? ' in ' + of.name : '') : tall ? 'esc Back' : '↓ more'); h.id = 'hint';
    $('places').replaceChildren(...l.map((p, i) => { const b = button('pl ' + (p.cls || '') + (i === on ? ' on' : ''), undefined, () => choose(i)), k = el('kbd', '', '⌘' + (i + 1)); k.style.color = p.cls ? `color-mix(in srgb, var(--${p.cls}) var(--mix, 100%), var(--tx))` : 'var(--a)'; b.setAttribute('aria-pressed', i === on); b.append(k, p.name); return b; }), h);
  }
  const p = now(), of = card === 'projects' && /^(task|jot)$/.test(p.kind) && S.projects.find(x => x.id === sel); $('pill').hidden = mode !== 'board' || !words && place < 0 && !edit; $('pill').className = 'pl on ' + (edit ? 'c0' : p.cls || ''); $('pill').textContent = edit ? '↩ Save changes' : p.name + (of ? ' in ' + of.name : '');
  const bad = S.queue.filter(q => q.state === 'failed').length, m = $('msg'), t = S.message || (bad ? bad + ' not saved' : ''); m.hidden = !t || mode === 'line' && !bad; m.replaceChildren(t); if (bad) m.append(' ', button('', 'Show', () => { turn('board'); folder = 0; grow('capture'); }));
  clockRow();
  // A list that was scrolled stays where it was, and a field that is being written in stays too.
  const at = document.activeElement, busy = $('body').contains(at) && at.tagName === 'INPUT' && !typing && draw.mode === mode + card + page + more.pick && !(at.type !== 'password' && at.type !== 'text');
  if (!busy) {
    const key = mode + card + page, keep = draw.key === key ? [...$('body').querySelectorAll('.bd,.two>div')].map(x => x.scrollTop) : [];
    $('body').replaceChildren(...(mode === 'board' ? [board()] : mode === 'settings' ? [settings()] : mode === 'wrap' ? wrapUp() : tall ? asTask() : []));
    draw.key = key; [...$('body').querySelectorAll('.bd,.two>div')].forEach((x, i) => { if (keep[i]) x.scrollTop = keep[i]; });
    if (typing) { const n = $('body').querySelector('.new'), b = n?.closest('.two>div,.bd'); if (b) { const y = n.getBoundingClientRect(), z = b.getBoundingClientRect(); if (y.bottom > z.bottom) b.scrollTop += y.bottom - z.bottom + 4; else if (y.top < z.top) b.scrollTop -= z.top - y.top; } }
  }
  draw.mode = mode + card + page + more.pick;
  size(w, $('open').offsetHeight);
}

// ---- What the person and the Mac do ----
line.oninput = () => { lastKey = Date.now(); if (listening) heard = -1; typed(); };
line.onkeydown = e => {
  if (e.isComposing || e.keyCode === 229) return;
  if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); save(); }
  else if (e.key === 'Tab' && !edit && mode !== 'end') { e.preventDefault(); step(place < 0 && !line.value.trim() ? e.shiftKey ? -1 : 0 : e.shiftKey ? -1 : 1); }
  else if (e.key === 'ArrowDown' && mode === 'line' && line.selectionStart === line.value.length) { e.preventDefault(); mode = 'board'; draw(true); }
};
addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); escape(); } else if (e.metaKey && /^[1-9]$/.test(e.key)) { e.preventDefault(); choose(e.key - 1); } });
$('gear').innerHTML = ICON.gear; $('gear').onclick = () => { if (mode === 'settings') { more.done = true; mode = 'board'; page = ''; draw(true); line.focus(); } else { gearOpen(); } };
// The phone's three pages stand left of the notch. A second click goes back to the board.
const TABS = ['capture', 'today', 'projects'];
function tab(k) { if (mode === 'settings') more.done = true; turn('board'); page = ''; more.pick = ''; grow(k); line.focus(); }
function gearOpen() { if (mode === 'closed') open('settings'); turn('settings'); page = ''; more.pick = ''; draw(); native('login', {}).then(on => { more.login = on; draw(); }); }
$('mic').innerHTML = ICON.mic; $('mic').onclick = () => { if (listening) hush(); else { write(); speak(); } };
/** Under the writing, a task with its day. */
function asTask() { const i = item(); if (i.kind !== 'task' || !i.text) return []; const d = el('div', 'cd as'); d.append(...task({ id: 'draft', draft: true, name: i.text, due: i.day, projects: i.project ? [i.project] : [] })); return [d]; }
/** A click on the text bar or the microphone gives the whole notch to writing. */
function write() { if (mode !== 'board' || edit) return; mode = 'line'; more.tall = true; draw(true); line.focus(); }
line.onclick = write;
line.addEventListener('paste', e => link(e.clipboardData?.getData('text/plain') || ''));
$('pill').onclick = () => { if (edit) save(); else step(1); line.focus(); };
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
  hot(i) { if (mode !== 'closed' && (i < 0 || i === place)) close(); else open(mode === 'board' ? 'board' : 'line', { place: i }); },
  key: i => choose(i),
  /** From the menu bar. */
  focus(id) { const t = S.tasks.find(t => t.id === id); if (t) focusOn(t); },
  stop: () => stop(),
  settings: () => gearOpen(),
  heard(t, end) { if (heard < 0 || !t && !end) return; line.value = before + t; if (end) before = line.value; typed(); },
  deaf(why) { listening = false; $('mic').classList.remove('on'); if (why) { core.message = why; mode === 'line' ? (mode = 'board', show()) : show(); } },
  drop(t) { open(mode === 'closed' ? 'line' : /settings|wrap/.test(mode) ? 'board' : mode); link(t); line.value = (line.value.trim() ? line.value.trimEnd() + '\n' : '') + t; typed(); },
  /** A click on a notification. */
  tapped(id) { if (id.startsWith('event-')) see(id.slice(6)); else if (id === 'nudge') open('line'); else if (id === 'timer' && timer?.to) open('end'); else open('board'); },
  calendar: () => core.calendar(),
  wake() { fresh = Date.now(); core.calendar(); core.look(); core.refresh(); },
};
core.start().then(async () => {
  timer = core.s.timer || null; show(); qt.ready = true; keys(); await native('ready'); qt.wake(); core.asked.then(() => core.refresh());
  // The first time, the settings show what is left to connect.
  if (!core.s.met) { core.set('met', true); if (!core.s.inbox) { const d = await native('guess'); if (d) core.setInbox(d); } gearOpen(); page = 'connect'; draw(); }
  setInterval(() => { core.ring(); if (mode === 'closed') strip(); if (core.s.queue.some(q => q.state === 'waiting') || core.s.rewrite) core.work(() => core.flush()); }, 60000);
  setInterval(() => qt.wake(), 15 * 60000);
  let day = today(); setInterval(() => { if (today() !== day) { day = today(); show(); qt.wake(); } }, 30000);
});
