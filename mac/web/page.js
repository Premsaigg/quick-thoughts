// The pages and the settings at the notch, and the strip beside it. The window itself is the Mac's part (app/main.swift).
'use strict';
const native = window.fake || ((op, a = {}) => window.webkit.messageHandlers.mac.postMessage({ ...a, op }));
addEventListener('error', e => native('error', { what: e.message + ' ' + e.lineno })); addEventListener('unhandledrejection', e => native('error', { what: '' + (e.reason?.message || e.reason) }));
const $ = id => document.getElementById(id), el = (tag, cls = '', text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const svg = d => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`, ICON = {
  mic: svg('<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>'), gear: svg('<path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.6"/><circle cx="8" cy="17" r="2.6"/>'),
  x: svg('<path d="M6 6l12 12M18 6L6 18"/>'), ok: svg('<path d="M5 12l5 5 9-10"/>'), pen: svg('<path d="M4 20l4-1L19 8l-3-3L5 16z"/>'), play: svg('<path d="M8 5l11 7-11 7z"/>'), pause: svg('<path d="M8 5v14M16 5v14"/>'),
  dial: svg('<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2M9.5 2.5h5"/>'), right: svg('<path d="M9 6l6 6-6 6"/>'), down: svg('<path d="M6 9l6 6 6-6"/>'), both: svg('<path d="M8 9l4-4 4 4M8 15l4 4 4-4"/>'), left: svg('<path d="M15 6l-6 6 6 6"/>'), out: svg('<path d="M8 16L17 7M9 7h8v8"/>') };
const core = new Core(native, () => show());
const line = $('line');
let S = null, screen = { nw: 0, nh: 32, w: 1440, h: 900, real: false };
// mode: closed, board (the pages), line (a line to write on), end (what got done?), wrap (the evening), settings, or left (something came down by itself: see fallen).
// card is the page: '' (home), capture, today, projects or focus. sub is what stands open in it.
let mode = 'closed', card = '', page = '', place = -1, edit = null, openTask = '', more = {}, notes = {}, flash = null, timer = null, over = false, listening = false, heard = 0, back = false;
const sub = { capture: 'all', today: 'day', projects: '' };

// ---- The places a thought can go: the folders and Note, and what the open page adds. The daily run makes tasks and ideas of the notes ----
const isOn = k => core.on(k), places = () => {
  const task = isOn('today') ? [{ name: 'Task', kind: 'task' }] : [], more_ = [{ name: 'Idea', kind: 'idea' }, { name: 'Project', kind: 'project' }];
  return [...(isOn('capture') ? S.buttons.map((name, i) => ({ name, kind: 'capture', type: name.toLowerCase(), cls: 'c' + i % 2 })) : []), ...(isOn('notes') || card === 'projects' ? [{ name: 'Note', kind: 'jot' }] : []),
    ...(card === 'today' ? sub.today === 'habits' && S.kept ? [{ name: 'Habit', kind: 'habit' }] : sub.today === 'habits' && isOn('capture') ? [] : task : card === 'projects' ? [...task, ...more_] : isOn('capture') ? [] : task.length ? task : more_)];
};
/** Where the words go while no other place was picked: among one folder's notes, to that folder. */
const placed = () => { const l = places(), i = card !== 'capture' || sub.capture === 'all' ? 0 : l.findIndex(p => sub.capture === '#note' ? p.kind === 'jot' : p.type === sub.capture); return place >= 0 && place < l.length ? place : Math.max(0, i); };
const now = () => places()[placed()];
/** The project that is open. A task or a note written there is for it. */
const chosen = () => card === 'projects' ? S.projects.find(p => p.id === sub.projects) : null;
/** What stands on the line, as the item that it will become. */
function item() {
  const text = line.value.trim(), p = now(), of = chosen(), one = text.replace(/\s*\n\s*/g, ' ');
  if (p.kind === 'capture') return { kind: 'capture', type: p.type, text };
  if (p.kind === 'task') { const d = S.db.due || !S.db.tasks ? dated(one) : { text: one, due: '' }; return { kind: 'task', text: d.text, day: day ?? d.due, ...(of ? { project: of.id } : {}) }; }
  if (p.kind === 'habit') { const r = Habits.routine(one); return { kind: 'habit', text: r.text.slice(0, 200), often: Habits.oftenOf(more.often || r.often) }; }
  // A day or a time in a note makes it a task at once.
  if (p.kind === 'jot' && !of && !more.keep && isOn('today') && S.db.tasks && S.db.due && !text.includes('\n') && text.length <= 200 && dated(text).due) { const d = dated(text); return { kind: 'task', text: d.text, day: d.due, noted: true }; }
  if (p.kind === 'jot') return of ? { kind: 'note', project: of.id, projectName: of.name, text } : { kind: 'jot', text };
  return { kind: 'project', text: one, ...(p.kind === 'idea' ? { stage: 'idea' } : {}) };
}
async function save() {
  if (listening) await hush();
  const text = line.value.trim();
  if (mode === 'end') { settle(); return; }
  if (!text) return;
  if (edit) { saveEdit(text); return; }
  const i = item(); delete i.noted;
  if (linked) core.set('links', now().name); // the next link opens in the same place
  linked = false; line.value = ''; day = null; core.set('draft', '');
  more.keep = more.often = more.own = null;
  if (i.kind === 'note') (Array.isArray(notes[i.project]) ? notes[i.project] : notes[i.project] = []).unshift({ when: 'Just now', text: i.text });
  const at = saves;
  if (mode === 'line') { if (more.from) { mode = 'board'; place = -1; line.blur(); } else close(); }
  await core.add(i);
  draw();
  // Without a connection it stays here, and says so.
  setTimeout(() => { if (saves === at) say(i.kind === 'capture' && !S.inbox ? 'Kept. Choose a folder.' : 'Kept until it can be sent.', 'pen'); }, 1500);
}
let saves = 0, linked = false, day = null; // a day picked by hand for the task on the line
const step = n => { place = (placed() + n + places().length) % places().length; typed(); };
/** The text field shows: at home, on Capture's page, and wherever something is being written. */
const large = () => mode === 'line' || mode === 'board' && isOn('capture') && /^(capture)?$/.test(card);
/** A link that comes to an empty line goes where the last one went, until a person picks another place. */
function link(t) { if (edit || !/board|line/.test(mode) || line.value.trim() || !/^https?:\/\/\S+$/.test(t.trim())) return; linked = true; const i = places().findIndex(p => p.name === core.s.links); if (place < 0 && i >= 0) place = i; }
function choose(i) { if (edit || !/board|line/.test(mode) || i < 0 || i >= places().length) return; place = i; if (large()) typed(); else write(); line.focus(); }
/** Ends a change without keeping it. */
function stopEdit() { delete held[edit.id]; edit = null; more.sure = more.other = false; more.into = null; line.value = S.draft || ''; draw(); }
/** Leaves an entry for something else. Words that were changed and not saved are there again when it is opened. */
const held = {}, differs = () => !!edit && line.value !== edit.text, hold = () => { if (!edit) return; if (differs()) held[edit.id] = line.value; else delete held[edit.id]; }, letGo = () => { if (!edit) return; hold(); edit = null; line.value = core.s.draft || ''; };

// ---- Opening and closing ----
function open(to, { place: p = -1, soft = false } = {}) {
  clearTimeout(leaving);
  // A session that has ended asks first, then the time away, and then the evening nudge.
  if (to === 'board' && /closed|left/.test(mode)) { to = timer?.to ? 'end' : timer?.away ? 'left' : S.wrap ? 'wrap' : back ? 'settings' : to; if (to === 'left') fallen = { kind: 'away' }; }
  back = false;
  if (/closed|left/.test(mode)) { flash = null; card = ''; page = ''; openTask = ''; picked = null; sub.capture = 'all'; sub.today = 'day'; more = {}; letGo(); line.value = core.s.draft || ''; if (!line.value) place = -1; linked = false; since = Date.now(); }
  if (p >= 0) place = p;
  turn(to); draw(true); native('focus', { on: true, soft });
  // The letters C, T, P and F change the page, so the field waits for a click, unless it is what was asked for.
  if (/line|end/.test(to)) { line.focus(); line.setSelectionRange(line.value.length, line.value.length); } else line.blur();
  if (Date.now() - fresh > 60000) { fresh = Date.now(); setTimeout(() => { core.calendar(); core.look(); core.refresh(); }, 400); } // once the shape stands still
}
let fresh = 0, since = 0, leaving;
/** The end of a session has the line for itself. The draft waits until it is over. */
function turn(to) {
  if (to === 'end' && mode !== 'end') { letGo(); core.set('draft', line.value.trim() ? line.value : ''); line.value = timer.text || ''; }
  if (to !== 'end' && mode === 'end') { if (timer?.to) { timer.text = line.value; core.keep(); } line.value = core.s.draft || ''; }
  mode = to;
}
function close() {
  if (mode === 'closed') return;
  if (mode === 'left') { clearTimeout(leaving); mode = 'closed'; fallen = null; native('focus', { on: false }); draw(); clearTimeout(close.t); close.t = setTimeout(() => { if (falling.length && mode === 'closed') fall(...falling.shift()); }, 500); return; }
  if (listening) hush();
  const seen = mode === 'wrap' && Date.now() - since > 3000; // one good look at the nudge is enough
  turn(mode === 'end' ? 'line' : mode);
  if (!edit) core.set('draft', line.value.trim() ? line.value : '');
  back = mode === 'settings' && !more.done;
  mode = 'closed'; clearTimeout(leaving); line.blur(); native('focus', { on: false }); if (seen) core.set('wrap', ''); draw();
}
/** One step back: from a word that is being heard, a change, a field, a list that opened, a task, a page, and then out. */
function escape() {
  const at = document.activeElement;
  if (listening) { hush(); return; }
  if (edit) { stopEdit(); return; }
  if (more.menu) { more.menu = false; draw(); return; }
  if ($('body').contains(at) && at.tagName === 'INPUT' && /text|password/.test(at.type)) { at.value = ''; at.blur(); draw(); return; }
  if (mode === 'line' && more.from) { mode = 'board'; place = -1; line.blur(); draw(); return; }
  if (mode === 'board' && at === line) { line.blur(); return; }
  if (mode === 'settings' && more.pick) { more.pick = ''; draw(); return; }
  if (mode === 'settings') { more.done = true; close(); return; }
  if (mode === 'board' && (more.hab || more.habit || more.st)) { if (more.hab) more.hab = null; else more.habit = more.st = ''; more.sure = false; draw(); return; }
  if (mode === 'board' && openTask) { openTask = ''; draw(); return; }
  if (mode === 'board' && card && hasHome()) { go(''); return; }
  close();
}
/** The mouse is over the shape, or left it. Leaving closes it, also with words on the line: they stay as a draft. */
function hover(on) {
  over = on; clearTimeout(leaving);
  if (on && mode === 'closed' && S?.hover) leaving = setTimeout(() => open('board', { soft: true }), 70);
  else if (!on && mode !== 'closed') leaving = setTimeout(leave, 180);
  if (mode === 'closed' && !(on && S?.hover)) strip(); // it opens in one move, without the strip growing first
}
/** Not in the middle of a word, a recording, a change to an entry, a card that is being moved, or a field that is being filled in. */
function leave() {
  if (over || mode === 'closed') return;
  const at = document.activeElement, busy = listening || differs() || dragging || Date.now() - lastKey < 1500 || $('body').contains(at) && at.tagName === 'INPUT' && at.value;
  if (busy) leaving = setTimeout(leave, 300); else close();
}
let lastKey = 0, dragging = false;
/** To a page, and there to one of its parts. */
function go(c, s) { letGo(); card = c; if (s !== undefined) sub[c] = s; openTask = page = ''; more = { st: '' }; place = -1; draw(); if (c === 'projects' && chosen()) readNotes(chosen().id); }

// ---- The strip beside the notch ----
function say(words, icon = 'ok') { const [a, side = ''] = words.split('\n'); flash = { words: a, side, icon }; clearTimeout(say.t); say.t = setTimeout(() => { flash = null; mode === 'closed' ? strip() : large() && draw(true); }, 2600); mode === 'closed' ? strip() : large() && draw(true); }
const today = () => iso(new Date());
/** What begins in the next half hour, for the strip: before that, the notch stays by itself. */
function next() {
  if (!isOn('today')) return;
  const t = Date.now(), l = [...S.tasks.filter(t => !t.doneOn && dayOf(t.due) === today() && timeOf(t.due) && !Day.gives(S.tasks, t, today())).map(t => ({ name: t.name, at: +timeOf(t.due), join: '' })), ...S.events.filter(e => e.day === today() && !e.done && e.time !== Day.WHOLE)];
  return l.filter(x => x.at >= t - 5 * MIN && x.at <= t + 30 * MIN).sort((a, b) => a.at - b.at)[0];
}

/** The event that is about to begin, from its reminder until five minutes after it began. */
const soon_ = () => core.lead() ? core.starts(Date.now() - 5 * MIN).find(e => e.starts - Date.now() <= core.lead()) : null;
let ringing = null; // its reminder, for a moment also in front of the timer
/** One sound and a glow. */
function cue() { native('sound'); $('n').classList.add('cue'); clearTimeout(cue.t); cue.t = setTimeout(() => $('n').classList.remove('cue'), 5000); }
function remind() {
  const [e] = core.ahead(), c = soon_(), was = remind.was; remind.was = c ? c.key + Math.round((c.starts - Date.now()) / MIN) : '';
  for (const x of [...core.onTime(sits()), ...again.splice(0).filter(a => a.at <= Date.now() || (again.push(a), false)).map(a => sits().find(s => s.id === a.id)).filter(s => s && !s.done)]) { back = false; cue(); fall('task', x); }
  if (!e) { if (was !== remind.was && !timer) strip(); return; } // the minutes until it begins
  ringing = e; back = false; cue(); setTimeout(() => { ringing = null; strip(); }, 10000);
  if (mode === 'closed') strip(); else if (mode === 'board' && !card && !timer) draw();
  fall('event', e);
}
const again = []; // the reminders that were put off: {id, at}
function strip() {
  if (!S || mode !== 'closed') return;
  const L = $('left'), R = $('right'), put = (icon, t, r = []) => { const w = el('span', 't', t); L.replaceChildren(icon, w); R.replaceChildren(...r); }, mark = (k, c) => { const i = el('span'); i.innerHTML = ICON[k]; i.style.color = c; return i; }, dot = () => { const d = el('i', 'dot'); d.style.background = 'var(--strip,#b9b2e9)'; return d; };
  const small = (k, name, fn) => { const b = el('button'); b.innerHTML = ICON[k]; b.setAttribute('aria-label', name); b.onclick = e => { e.stopPropagation(); fn(); }; return b; };
  const inn = e => { const m = Math.round((e.starts - Date.now()) / MIN), c = el('span', 'clock past'); if (m > 0) c.append('in ', el('b', '', m), ' min'); else c.append(el('b', '', 'now')); return c; };
  let bare = false; const n = S.next || over ? next() : null, ev = soon_();
  if (flash) put(mark(flash.icon, flash.icon === 'ok' ? '#5fd39a' : '#ffc83d'), flash.words, flash.side ? [el('span', '', flash.side)] : []);
  else if (ringing) put(dot(), ringing.name, [inn(ringing)]);
  else if (timer?.to) put(mark('ok', '#5fd39a'), timer.name, [el('span', '', 'What got done?')]);
  else if (timer?.away) put(dot(), timer.name, [el('span', '', `Away ${gone()} min`)]);
  else if (timer) put(dot(), timer.name, [watch(), small(timer.since ? 'pause' : 'play', timer.since ? 'Pause' : 'Go on', pause), small('x', 'Stop the timer', stop)]);
  else if (ev) put(dot(), ev.name, [inn(ev)]);
  else if (S.wrap) put(dot(), `${S.wrap.open.length} of ${S.wrap.open.length + S.wrap.done} still open`, [el('span', '', 'Close or move')]);
  else if (S.reminded && isOn('habits') && left_().length) put(dot(), 'Habits', [el('span', '', left_().length + ' left')]);
  else if (core.s.draft) put(mark('pen', '#ffc83d'), 'Draft', n ? [el('span', '', clock(new Date(n.at)))] : []);
  else if (n) put(dot(), n.name, [el('span', '', clock(new Date(n.at)))]);
  else if (over && isOn('today')) { const t = S.tasks.filter(t => !t.doneOn && dayOf(t.due) && dayOf(t.due) <= today()).length; put(dot(), 'Today', [el('span', '', t === 1 ? '1 task' : t + ' tasks')]); }
  else { L.replaceChildren(); R.replaceChildren(); bare = true; }
  $('n').classList.toggle('bare', bare);
  // Both sides are as wide as the wider one, since the notch stands in the middle.
  let wing = 0; if (!bare) { $('strip').style.width = '900px'; wing = Math.min(190, Math.max(56, L.scrollWidth, R.scrollWidth) + 24); $('strip').style.width = ''; }
  size(screen.nw + 2 * wing, screen.nh + (over && !bare ? 6 : 0));
}

// ---- What comes down from the notch by itself, and can be answered there ----
let fallen = null; const falling = [];
/** It leaves the keyboard where it is, and goes again if nobody answers. One waits for the other, and none comes over an open page. */
function fall(kind, x) {
  if (mode === 'left') { falling.push([kind, x]); return; } if (mode !== 'closed') return;
  fallen = { kind, x }; mode = 'left'; draw(); native('focus', { on: true, quiet: true }); clearTimeout(leaving); leaving = setTimeout(close, 45000);
}
core.drop = () => fall('habits');
function reminder() {
  const { kind, x } = fallen, card_ = (name, about, ...acts) => [box('rem', box('n', el('b', '', name), el('small', '', about)), ...acts)], open_ = () => { close(); open('board'); };
  if (kind === 'nudge') return card_(mins() % 60 || mins() < 60 ? mins() < 60 ? many2(mins(), 'minute') : span(mins()) : many2(mins() / 60, 'hour'), timer.task ? timer.name : 'Just focus', pill('Stop', () => { close(); stop(); }, true), pill('Keep going', close));
  if (kind === 'away') return card_(`Away ${gone()} min`, timer.task ? timer.name : 'Just focus', pill('Leave it out', () => { mode = 'board'; counted(false); }, true), pill('Count it', () => { mode = 'board'; counted(true); }));
  if (kind === 'event') { const m = Math.max(0, Math.round((x.starts - Date.now()) / MIN)), e = S.events.find(e => e.id === x.id && e.join); return card_(x.name, [m ? 'In ' + many2(m, 'minute') : 'Now', x.place].filter(Boolean).join(', '), pill('Not now', close, true), ...(e ? [pill('Join', () => { native('open', { url: e.join }); close(); })] : [pill('Open', open_)])); }
  if (kind === 'task') { const s = sits().find(s => s.id === x.id) || x; return card_(s.name, span_(s), pill('In 5 min', () => { again.push({ id: s.id, at: Date.now() + 5 * MIN }); close(); }, true), pill('Done', () => { close(); tickOff(s.t.id, true, s.e); say(s.name + '\nDone'); }, true), ...(isOn('focus') ? [icon('play', 'Start the focus timer for ' + s.name, () => { close(); focusOn(s); }, 'go')] : [])); }
  const l = left_(), h = l[0]; if (!h) return [box('rem', dayRing(44, 4), box('n', el('b', '', 'All done today')))];
  const b = button('', undefined, () => { tick(h); if (!left_().length) { clearTimeout(leaving); leaving = setTimeout(close, 1400); } }); b.append(ring(44, h.n, h.k, false, 4)); b.setAttribute('aria-label', h.name + ' done');
  return [box('rem', b, box('n', el('b', '', h.name), el('small', '', many2(l.length, 'habit') + ' left today')), pill('Later', () => { core.set('again', Date.now() + 36e5); close(); }, true))];
}
const many2 = (n, one) => n + ' ' + one + (n === 1 ? '' : 's');

// ---- A focus session: time that counts up, for a task or for none ----
// timer: {task, event, name, project, plan, from, spent, since, seen, nudged, away, how, to, text}. task is '' for just focus. since is 0 while it stands still, and to is set once it is over.
// It counts up until it is stopped. Every so many minutes (S.nudge) it asks whether to go on; nudged is how often it did. It is kept with everything else, so quitting the app does not lose it.
// plan: [start, end] that the time was set aside for, if any. away: [from, to] when nobody was at the Mac, which counts only if the person says so.
const MIN = 60000, AWAY = 15 * MIN, spent = (at = Date.now()) => timer.spent + (timer.since ? Math.max(0, at - timer.since) : 0), mins = (ms = spent()) => Math.floor(ms / MIN), nudges = () => S.nudge ? Math.floor(mins() / S.nudge) : 0;
const keepTimer = t => core.set('timer', timer = t), gone = () => Math.round((timer.away[1] - timer.away[0]) / MIN);
/** '12 min' */
function watch(cls = '') { const c = el('span', 'clock ' + cls); c.append(el('b', '', mins()), ' min'); return c; }
let left_at = 0, ticks = 0, drawn = '';
setInterval(() => { if (S) remind(); }, 5000);
setInterval(async () => {
  if (mode === 'board' && /^(today)?$/.test(card)) minute();
  if (!timer) { left_at = 0; return; }
  if (timer.to) { if (mode !== 'end' && Date.now() - timer.to > 30 * MIN) settle(); return; } // without an answer, the time counts all the same
  if (timer.since) {
    // The app was not running, or the Mac was asleep; or no key and no click came for a while.
    const at = Date.now(), last = Math.max(timer.seen || at, timer.since);
    if (at - last > AWAY) { back_(last, at); left_at = 0; }
    timer.seen = at;
    if (++ticks % 15 === 0) {
      const t = timer, idle = 1000 * (await native('idle').catch(() => 0) || 0); if (timer !== t || !t.since || t.to) return;
      if (idle >= AWAY) left_at ||= at - idle; else if (left_at) { back_(left_at, at - idle); left_at = 0; }
      if (ticks % 60 === 0) core.keep();
    }
    if (nudges() > (timer.nudged || 0) && !timer.away) { timer.nudged = nudges(); core.keep(); cue(); fall('nudge'); }
  } else left_at = 0;
  const now_ = [mins(), !!timer.away].join(); if (now_ !== drawn) { drawn = now_; strip(); } ticking();
}, 1000);
/** Back after a while: the time in between is left out, and the notch asks whether it counts. */
function back_(from, to) { from = Math.max(from, timer.since); if (to - from < AWAY) return; timer.spent = spent(from); timer.since = to; timer.away = [from, to]; timer.nudged = nudges(); core.keep(); if (mode === 'left') close(); if (mode === 'closed') strip(); else if (mode === 'board' && !card) draw(); }
function counted(yes) { if (yes) timer.spent += timer.away[1] - timer.away[0]; delete timer.away; timer.nudged = nudges(); keepTimer(timer); draw(); }
function finishAt(at) { timer.spent = spent(at); timer.since = 0; timer.to = at; delete timer.away; keepTimer(timer); }
/** x: a task, or one of its times today, which is ticked in place of the task when it is done; or nothing, for just focus. */
function focusOn(x) {
  if (!isOn('focus')) return;
  const t = x ? x.t || x : null, e = x?.e, own = !t ? [] : x.at ? [x] : sits().filter(s => s.t.id === t.id && !s.done), plan = own.length === 1 ? [own[0].at, own[0].end || 0] : timeOf(t?.due || '') ? [+timeOf(t.due), +timeOf(t.end || '') || 0] : null;
  if (timer) { if (!timer.to) finishAt(Date.now()); record(timer.text); }
  const at = Date.now(); left_at = ticks = 0; keepTimer({ task: t?.id || '', ...(e ? { event: { id: e.id, day: e.day } } : {}), name: x ? x.name : 'Focus', project: (t?.projects || [])[0] || '', ...(plan ? { plan } : {}), from: at, spent: 0, since: at, seen: at });
  if (mode !== 'closed') close();
}
function pause() { timer.spent = spent(); timer.since = timer.since ? 0 : Date.now(); timer.seen = Date.now(); keepTimer(timer); draw(); }
/** Ends it. For a task it asks what got done. Less than a minute is a slip, and leaves no time behind. */
function stop() {
  if (!timer) return; if (!timer.to) finishAt(Date.now());
  if (timer.spent < MIN) { keepTimer(null); draw(); } else if (!timer.task) { record(); say(span(core.s.focus.minutes) + ' of focus today'); draw(); } else open('end');
}
/** Gives the session to Notion, with one line about it or none. */
function record(text = '') { const t = timer; keepTimer(null); if (t.spent >= MIN) core.session({ task: t.task, name: t.name, project: t.project, plan: t.plan, from: t.from, to: t.to, minutes: mins(t.spent), text }); }
/** Ticks a task, or one of its times or an event (e). A session on it ends with that, and its time is saved. */
function tickOff(id, on, e) {
  if (on && timer && !timer.to && (e ? timer.event?.id === e.id && timer.event.day === e.day : timer.task === id)) { finishAt(Date.now()); record(); }
  e ? core.attend(e.id, e.day, on) : core.finish(id, on);
}
/** Saves the session, or keeps nothing of it. */
async function settle(keep = true) {
  if (listening) await hush();
  const text = mode === 'end' ? line.value : timer.text, at = saves;
  if (mode === 'end') close();
  if (!keep) { keepTimer(null); return; }
  record(text); setTimeout(() => { if (saves === at) say('Kept until it can be sent.', 'pen'); }, 1500);
}
/** The clock moves by itself, so that nothing under the pointer is drawn again each second. */
function ticking() { if (mode !== 'closed') for (const c of document.querySelectorAll('#open .clock b')) if (c.textContent !== String(mins())) c.textContent = mins(); }
let shown = '';
/** What comes first, and the line of the time now, may change with the clock alone. */
function minute() { const k = clock(new Date()); if (k !== shown && !(document.activeElement?.value)) { shown = k; draw(); } }

// ---- The evening nudge: what is still open today, to close or to move ----
/** Another day keeps the time of day. */
const stamp = d => { const z = -d.getTimezoneOffset(); return `${iso(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}:00${z < 0 ? '-' : '+'}${pad(Math.floor(Math.abs(z) / 60))}:${pad(Math.abs(z) % 60)}`; };
function move(t, day) {
  const at = timeOf(t.due), end = timeOf(t.end || ''); if (!day || !at) { core.add({ kind: 'due', task: t.id, day }); return; }
  const to = new Date(`${day}T${pad(at.getHours())}:${pad(at.getMinutes())}:00`); core.add({ kind: 'due', task: t.id, day: stamp(to), ...(end > at ? { end: stamp(new Date(+to + (end - at))) } : {}) });
}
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
  return [hero('', l.length ? many(l.length, 'thing') + (l.length > 1 ? ' are' : ' is') + ' still open' : 'Nothing is left open', `${done} of ${done + l.length} done today`, ...(l.length ? [pill('Leave them', leave, true), pill('All to tomorrow', act(() => l.forEach(t => move(t, t1))))] : [pill('Close', leave)])), b];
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
  if (S.saved) { saves++; say(S.saved); }
  document.documentElement.dataset.cover = S.cover;
  const { timed: a, any, late } = dayItems(), menu = { focus: isOn('focus'), timer: timer && !timer.to ? timer.name : '', tasks: [...a, ...any, ...late].filter(i => i.x && !i.done).slice(0, 8).map(i => ({ id: i.id, name: i.name })) }, now_ = JSON.stringify(menu);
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
/** What a page says large: its name, a line below, and what can be done. */
function hero(k, name, about, ...acts) { return box('hero', box('', k ? head(k) : null, el('h1', '', name), about ? el('p', '', about) : null), acts.length ? box('acts', ...acts) : null); }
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
const sits = () => Day.sittings(S.tasks, S.events, today()), timed_ = t => dayOf(t.due) === today() && !!timeOf(t.due);
/** A task whose own times are still to come, in the calendar or as sub-tasks, stands there, and not a second time among the others. */
const aside = t => { const on = d => d === today() || dayOf(t.due) !== today(); return Day.gives(S.tasks, t, today()) || !isLate(t) && (S.events.some(e => e.task === t.id && !e.done && on(e.day)) || S.tasks.some(c => c.parent === t.id && !c.doneOn && timeOf(c.due) && !isLate(c) && on(dayOf(c.due)))); }, plain_ = () => S.events.filter(e => !(e.task && e.day === today()));
const span_ = x => clock(new Date(x.at)) + (x.end ? ' to ' + clock(new Date(x.end)) : ''), miss = l => l.filter(x => x.missed).length;
/** The one thing now: a call or a task with a time that is about to start, then one that was missed today, the next task with a time, one that is due, one in progress, one that is overdue, and the events to come. "Not now" puts one behind the others for the day. */
/** From how many minutes before an event it comes first: a quarter of an hour, or as long as its reminder. */
const lead_ = () => Math.max(15, core.lead() / MIN);
function first() {
  const off = put(), l = [];
  for (const x of sits()) if (!x.done) l.push({ ...x, sit: true, rank: x.missed ? 0.5 : until(x) <= (x.e ? lead_() : 15) ? 0 : 1 });
  for (const e of plain_()) if (e.day === today() && !e.done && timed(e) && until(e) > -10) l.push({ e, id: e.id, rank: until(e) <= lead_() ? 0 : 5, at: e.at });
  for (const t of S.tasks) if (!t.doneOn && isNow(t) && !timed_(t) && !aside(t) && !S.tasks.some(p => p.id === t.parent && !p.doneOn && isNow(p) && !aside(p))) l.push({ t, id: t.id, name: t.name, rank: isLate(t) ? 4 : !dayOf(t.due) ? 3 : 2, at: Schema.rank(t.priority || '') });
  return l.sort((a, b) => off.indexOf(a.id) - off.indexOf(b.id) || a.rank - b.rank || a.at - b.at)[0];
}
const later = id => () => core.set('put', { day: today(), ids: [...put().filter(x => x !== id), id] });
/** 'Before 6:30 pm', 'Any time today', 'Overdue since 21 Dec' */
const about = t => { const d = dayOf(t.due), at = timeOf(t.due); return !d ? t.doing ? 'In progress' : 'No day yet' : isLate(t) ? 'Overdue since ' + near(d) : d === today() ? at ? t.end ? span_({ at: +at, end: +timeOf(t.end) }) : (at < new Date() ? 'Was due at ' : 'Before ') + clock(at) : 'Any time today' : 'Due ' + (gap(d) === 1 ? 'tomorrow' : dayName(d)) + (at ? ', ' + clock(at) : ''); };
/** The same for what first() found, such as 'In 5 minutes' for something about to begin. */
const soon = m => m > 60 ? '' : m === 60 ? 'In an hour' : m > 0 ? 'In ' + many2(m, 'minute') : 'Now';
const aboutX = x => x.missed ? 'Missed at ' + clock(new Date(x.at)) : x.end ? span_(x) : about(x.t);
const showTask = id => { go('today', 'day'); openTask = id; draw(); }, part = e => { if (card !== 'today') go('today', 'day'); openTask = 'part/' + e.id + '/' + e.day; draw(); };
/** What a session would begin on: what the person picked, or else the first task of the day if there is one (and auto is set). '' picks just focus. */
let picked = null;
const pickedOne = auto => { if (picked === null) { const x = auto ? first() : null; return !x || x.e && !x.sit ? auto ? sits().find(s => !s.done && !s.missed) || dayItems().any.find(i => !i.done)?.x || null : null : x; } return sits().find(s => s.id === picked) || S.tasks.find(t => t.id === picked && !t.doneOn) || null; };

// ---- What the pages are made of ----
/**
 * What the day holds: {timed, any, late}, each a list of {id, name, at, time, done, ev, missed, x, tick, open, join}. x is what a session can begin on.
 * timed are in their order; any have no time; late were due before today.
 */
function dayItems() {
  const timed_l = [], of = t => ({ id: t.id, name: t.name, done: !!t.doneOn, x: t, tick: on => tickOff(t.id, on), open: () => showTask(t.id) });
  for (const e of plain_()) if (e.day === today()) timed_l.push({ id: e.id, name: e.name, at: timed(e) ? e.at : 0, time: timed(e) ? e.time : 'All day', done: e.done, ev: true, end: e.till || 0, join: e.join && !e.done && Date.now() > e.at - 6e5 ? e.join : '', tick: on => tickOff('', on, e), open: () => see(e.id) });
  for (const s of sits()) timed_l.push({ id: s.id, name: s.name, at: s.at, end: s.end, time: clock(new Date(s.at)), done: s.done, missed: s.missed, x: s, tick: on => tickOff(s.t.id, on, s.e), open: () => s.e ? part(s.e) : showTask(s.t.id) });
  const l = S.tasks.filter(t => live(t) && isNow(t) && !timed_(t) && !aside(t)), late = l.filter(t => !t.doneOn && isLate(t)).sort(byDay);
  return { timed: timed_l.sort((a, b) => a.at - b.at), any: l.filter(t => !late.includes(t)).sort((a, b) => !!a.doneOn - !!b.doneOn || Schema.rank(a.priority) - Schema.rank(b.priority)).map(of), late: late.map(t => ({ ...of(t), late: true, time: near(dayOf(t.due)) })) };
}
/** One of them as a small card: a box to tick, its name, its time, and play. An event is tinted, and has a dot to tick. */
function small(i, time = i.time) {
  const hot = i.missed || i.late, run = timer && !timer.to && i.x && timer.task === (i.x.t || i.x).id && (!timer.event || timer.event.id === i.id), r = box('it' + (i.ev ? ' ev' : '') + (i.done ? ' did' : '') + (hot ? ' hot' : ''), tickBox(i.name, i.done, () => i.tick(!i.done)), name_(i.name, i.open));
  if (i.join) r.append(button('join', 'Join', () => { native('open', { url: i.join }); close(); })); else if (run) r.append(watch()); else if (time) r.append(el('small', '', time));
  if (i.x && !i.done && isOn('focus')) r.append(run ? icon(timer.since ? 'pause' : 'play', timer.since ? 'Pause' : 'Go on', pause, 'play') : icon('play', 'Start the focus timer for ' + i.name, () => focusOn(i.x), 'play'));
  r.item = i; return i.x && !i.done && !i.x.e && S.db.due ? carry(r) : r;
}
/**
 * Lets a task of today be taken to another place in its list. The others make room, and every time shows what it would become; letting go keeps that.
 * Below the ones with a time it has none; an event stays where it is. Escape puts it back.
 */
function carry(r) {
  r.classList.add('mv'); r.querySelector('.n').onclick = clicked(r.item.open);
  r.onpointerdown = e => {
    if (e.button || e.target.closest('.tick,.play,.join')) return;
    const list = r.parentNode, x0 = e.clientX, y0 = e.clientY, b = r.getBoundingClientRect(), id = r.item.id, rows = [...list.querySelectorAll('.it')].filter(x => x.item), was = new Map(rows.map(x => [x, x.querySelector('small')?.textContent]));
    const open_ = i => i.at && !i.done && i.time !== 'All day' && !i.late, times = rows.filter(x => open_(x.item)).map(x => ({ id: x.item.id, at: x.item.at, end: x.item.end, fixed: !x.item.x || !!x.item.x.e })).sort((a, b) => a.at - b.at);
    let g = null, y = y0, to = null, roll = 0;
    const say = (x, words) => { const s = x.querySelector('small'); if (s && s.textContent !== words) s.textContent = words; };
    // Where it would go is worked out from the places that the rows had at first, so that nothing jumps while they make room.
    const first_ = rows.filter(x => !x.item.done), rest = first_.filter(x => x !== r), top = x => x.getBoundingClientRect().top + list.scrollTop, mids = rest.map(x => top(x) + x.offsetHeight / 2), mid = top(r) + b.height / 2 - list.scrollTop;
    const place = () => {
      const c_ = mid + y - y0 + list.scrollTop, k = mids.filter(m => m < c_).length, a = rest.slice(0, k).filter(x => x.item.time !== 'All day').pop(), z = rest.slice(k).find(x => open_(x.item)); let l = [...rest.slice(0, k), r, ...rest.slice(k)];
      to = k === first_.indexOf(r) ? [] : z ? Day.arrange(times, id, z.item.id) : open_(r.item) && (!a || open_(a.item)) ? Day.arrange(times, id, '') : open_(r.item) || r.item.late ? [{ id, at: 0, end: 0 }] : [];
      const at = x => to.find(c => c.id === x.item.id)?.at ?? (open_(x.item) ? x.item.at : 0);
      if (to.length) { const t = l.filter(at).sort((a, b) => at(a) - at(b)); l = l.map(x => at(x) ? t.shift() : x); }
      const now_ = [...list.querySelectorAll('.it')].filter(x => l.includes(x));
      if (now_.some((x, i) => x !== l[i])) now_.map(x => { const m = document.createComment(''); x.before(m); return m; }).forEach((m, i) => m.replaceWith(l[i]));
      for (const x of rows) { const c = to.find(c => c.id === x.item.id), w = c ? c.at ? clock(new Date(c.at)) : 'Any time' : was.get(x); if (w !== undefined) say(x, w); x.classList.toggle('new', !!c); if (x === r) say(g, w || ''); }
    };
    const mv = e => {
      if (!g) { if (Math.hypot(e.clientX - x0, e.clientY - y0) < 5) return; if (!r.querySelector('small')) { r.querySelector('.n').after(el('small')); was.set(r, ''); } g = r.cloneNode(true); { const c = getComputedStyle(r); Object.assign(g.style, { width: b.width + 'px', minHeight: b.height + 'px', padding: c.padding, gap: c.gap }); } g.classList.add('ghost', 'new'); $('clip').append(g); g.base = $('clip').getBoundingClientRect(); r.classList.add('held'); dragging = true;
        roll = setInterval(() => { const q = list.getBoundingClientRect(), d = y < q.top + 22 ? -3 : y > q.bottom - 22 ? 3 : 0; if (d) { const s = list.scrollTop; list.scrollTop += d; if (s !== list.scrollTop) place(); } }, 16); }
      y = e.clientY; g.style.transform = `translate(${b.left - g.base.left}px,${b.top - g.base.top + y - y0}px)`; place();
    }, end = keep => {
      removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', stop_); removeEventListener('keydown', key, true); clearInterval(roll); if (!g) return;
      g.remove(); dragging = false; drag.at = Date.now();
      if (keep) for (const c of to || []) core.add({ kind: 'due', task: c.id, day: c.at ? stamp(new Date(c.at)) : today(), ...(c.end ? { end: stamp(new Date(c.end)) } : {}) });
      draw();
    }, up = () => end(true), stop_ = () => end(false), key = e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); end(false); } };
    addEventListener('pointermove', mv); addEventListener('pointerup', up); addEventListener('pointercancel', stop_); addEventListener('keydown', key, true);
  };
  return r;
}
/** A name that stands whole, on as many lines as it needs. */
const name_ = (name, fn) => { const b = button('n', undefined, fn); b.append(el('span', '', name)); return b; };
const title_ = (name, fn, ...side) => { const b = fn ? button('k', undefined, fn) : el('span', 'k', name); if (fn) { b.append(name); const i = el('i'); i.innerHTML = ICON.right; b.append(i); } return box('line tt', b, el('span', 'n'), ...side); };
const shortTime = i => i.time || 'Any time';
/** Shows the day and the time in some words in another colour: into m goes v, with the part that dated() took out of it marked. False if it found none. */
function marked(m, v) {
  const d = v.trim() ? dated(v) : { due: '' }, t = v.trimStart(), i = v.length - t.length, end = v.trimEnd().length; m.replaceChildren(); if (!d.due) return false;
  const a = t.startsWith(d.text) ? i + d.text.length : i, b = t.startsWith(d.text) ? end : Math.max(i, end - d.text.length), c = a + v.slice(a, b).search(/\S|$/); m.append(v.slice(0, c), el('b', '', v.slice(c, b)), v.slice(b)); return true;
}
/** A line to add something with. Return adds it, and the line stays for the next one. A day or a time in the words stands out as soon as it is understood. */
let refocus = '';
function adder(ph, fn, days = false) {
  const f = el('form', 'add'), i = el('input'), m = el('span', 'mir'), w = box('w', m, i); i.placeholder = ph; i.setAttribute('aria-label', ph); i.autocomplete = 'off'; f.append(el('i'), w);
  const paint = () => { w.classList.toggle('on', days && marked(m, i.value)); m.style.left = -i.scrollLeft + 'px'; };
  i.oninput = i.onscroll = paint; i.onkeydown = () => { lastKey = Date.now(); };
  f.onsubmit = e => { e.preventDefault(); const v = i.value.trim(); if (!v) return; i.value = ''; refocus = ph; fn(v); draw(); };
  return f;
}
const newTask = (day_, x = {}) => text => { const d = S.db.due ? dated(text) : { text, due: '' }; core.add({ kind: 'task', text: d.text, day: d.due || (S.db.due ? day_ : ''), ...x }); };
/** What is left to connect, in place of an empty list. */
const set = to => { more.pick = ''; mode = 'settings'; page = to; draw(); }, connect = (words, to = 'connect') => row(words, '', () => set(to), 'link');
const setup = () => !S.notion ? [connect('Connect Notion')] : S.looked && !S.db.tasks ? [connect('Choose your databases')] : !S.calendar ? [connect('Show my calendar', 'calendars')] : [];

// ---- Home: focus, capture, tasks and habits ----
/** Without Capture and Today there is nothing to show at home, and Projects stands there. */
const hasHome = () => isOn('capture') || isOn('today');
function home() { return [isOn('focus') ? focusBar() : null, box('cards', isOn('capture') ? box('cd hc', title_('Capture', null, flash && mode === 'board' ? el('small', '', flash.words) : null, mic()), el('div', 'n'), box('line', ...puts())) : null, isOn('today') ? tasksCard() : null, isOn('habits') ? habitsCard() : null)]; }
const mic = () => { const b = icon('mic', listening ? 'Stop listening' : 'Speak', talk, 'mc' + (listening ? ' on' : '')); return b; };
/** One thing to begin with: a call that is about to start, or a task. It can be another one: a click on its name opens the list. */
function focusBar() {
  const run = timer && !timer.to, f = first(), ev = !run && picked === null && f?.e && !f.sit && f.rank === 0 ? f.e : null, x = run || ev ? null : pickedOne(true), b = button('who', undefined, () => { if (ev) see(ev.id); else { more.menu = !more.menu; draw(); } });
  b.append(el('b', '', run ? timer.task ? timer.name : 'Just focus' : ev ? ev.name : x ? x.name : 'Just focus')); if (!ev) b.insertAdjacentHTML('beforeend', ICON.both);
  const r = box('fb gl', b, run ? watch() : el('span', '', ev ? [soon(until(ev)), ev.place].filter(Boolean).join(', ') : x ? aboutX(x.t ? x : { t: x }) : ''), el('span', 'n'), ev ? ev.join ? button('join', 'Join', () => { native('open', { url: ev.join }); close(); }) : null : goOn(24, x));
  return more.menu ? box('over', r, chooser(x)) : r;
}
/** Play, or pause while it runs. */
function goOn(z, x) { if (!isOn('focus')) return null; const run = timer && !timer.to && timer.since, b = icon(run ? 'pause' : 'play', run ? 'Pause' : timer && !timer.to ? 'Go on' : 'Start', () => timer && !timer.to ? pause() : focusOn(x), 'go'); b.style.width = b.style.height = z + 'px'; return b; }
/** The line at the time now, in a list of the day. */
const mark = () => { const m = box('at', clock(new Date()).slice(0, -3), el('i')); m.setAttribute('role', 'img'); m.setAttribute('aria-label', 'The time now, ' + clock(new Date())); return m; };
function tasksCard() {
  const d = dayItems(), open_ = d.timed.filter(i => !i.missed && !i.done), all = [...d.timed.filter(i => i.missed), ...open_, ...d.any.filter(i => !i.done), ...d.late, ...[...d.timed, ...d.any].filter(i => i.done)], n = all.filter(i => i.done).length, s = setup(), l = all.map(i => small(i)); if (open_.length) { const k = open_.findIndex(i => i.at > Date.now()), i = all.indexOf(open_[k < 0 ? open_.length - 1 : k]) + (k < 0); l.splice(i, 0, mark()); }
  return box('cd tc', title_('Tasks', () => go('today', 'day'), all.length ? el('small', '', `${n} of ${all.length} done`) : null), box('sc list fade', ...l, ...(s.length ? s : !all.length ? [el('p', 'quiet', 'Nothing today')] : [])));
}
function habitsCard() {
  const l = planned(), n = l.length - left_().length, one = h => { const b = button('hb', undefined, () => tick(h)), on = h.today === 'x'; b.append(ring(26, h.n, h.k, on, 2.6), el('span', 'n', h.name), el('small', '', h.k + '/' + h.n)); b.setAttribute('role', 'checkbox'); b.setAttribute('aria-checked', on); b.setAttribute('aria-label', h.name + ', ' + spoken(h)); return b; };
  return box('cd', title_('Habits', () => go('today', 'habits'), l.length ? el('small', '', `${n} of ${l.length}`) : null), box('sc list hbs fade', ...(l.length ? l.map(one) : [el('p', 'quiet', !S.kept ? 'Not set up yet' : S.habits.length ? 'Nothing planned today' : 'No habits yet')])));
}
/** Every open task to focus on, those of today first, with a field to find one. */
function chooser(x) {
  const d = dayItems(), day = [...d.timed.filter(i => i.x && !i.done), ...d.any.filter(i => !i.done), ...d.late], seen = new Set(day.map(i => (i.x.t || i.x).id)), rest = S.tasks.filter(t => !t.doneOn && !seen.has(t.id)).sort(byDay);
  const l = [['', 'Just focus', ''], ...day.map(i => [i.id, i.name, i.missed ? 'Missed' : i.time || '']), ...rest.map(t => [t.id, t.name, dayOf(t.due) ? near(dayOf(t.due)) : nameOf(t)])], on = x ? x.id : '';
  const choose_ = id => { picked = id; more.menu = false; if (timer && !timer.to) { focusOn(id ? sits().find(s => s.id === id) || S.tasks.find(t => t.id === id) : null); return; } draw(); };
  const rows = l.map(([id, name, side]) => { const b = button('', undefined, () => choose_(id)); b.append(el('span', 'n', name), id === on && !timer ? (i => { i.innerHTML = ICON.ok; return i; })(el('i')) : el('small', '', side)); b.setAttribute('role', 'option'); b.setAttribute('aria-selected', id === on); return b; });
  const f = el('input'); f.placeholder = 'Find a task'; f.setAttribute('aria-label', 'Find a task'); f.oninput = () => { const q = f.value.trim().toLowerCase(); lastKey = Date.now(); rows.forEach((r, i) => { r.hidden = !!q && !l[i][1].toLowerCase().includes(q); }); };
  f.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); rows.find(r => !r.hidden)?.click(); } };
  const m = box('menu', f, box('sc', ...rows)); m.setAttribute('role', 'listbox'); return m;
}

// ---- Writing: where the words go, and what they were understood as ----
/** A day or a time makes a note a task at once; then the day and the time stand there in place of the folders. A click on Task takes that back. */
function puts(save_ = true) {
  const words = !!line.value.trim(), i = words ? item() : { kind: now().kind }, out = [];
  if (i.noted) out.push(chips([chip('Task', () => { more.keep = true; typed(); line.focus(); }, true), ...due(i.day).split(', ').concat(dayOf(i.day) === today() ? ['Today'] : []).filter(Boolean).sort((a, b) => /^\d+:/.test(a) - /^\d+:/.test(b)).map(t => el('span', 'ch', t))]));
  else out.push(chips(places().map((p, k) => { const b = chip(p.name, () => choose(k), k === placed()); b.title = '⌘' + (k + 1); return b; })));
  out.push(el('span', 'n')); if (save_ && words) out.push(pill(/capture|jot|note/.test(i.kind) && !i.noted ? 'Save' : 'Add', save)); return out;
}
/** Under the line, when it has the notch for itself. */
function writing() {
  const words = !!line.value.trim(), i = words ? item() : { kind: now().kind }, of = chosen(), out = [];
  if (i.kind === 'habit') { const l = often(i.often || 'Every day', v => { more.often = v; typed(); line.focus(); }); l[0].prepend(el('span', 'quiet', 'How often')); out.push(...l); }
  else if (i.kind === 'task' && words && !i.noted && S.db.due) { const d = dayOf(i.day), x = v => { day = v; typed(); line.focus(); }; out.push(chips([chip('Today', () => x(today()), d === today()), chip('Tomorrow', () => x(plus(today(), 1)), d === plus(today(), 1)), date(d && gap(d) > 1 ? d : '', x), chip('No day', () => x(''), !d), timeOf(i.day) ? el('span', 'quiet', clock(timeOf(i.day))) : null, of ? el('span', 'quiet', 'For ' + of.name) : null].filter(Boolean), 'slight')); }
  else if (i.kind === 'note' && of) out.push(el('p', 'quiet', 'For ' + of.name));
  const a = puts(false); a.push(mic(), pill('Cancel', () => { if (listening) hush(); line.value = ''; core.set('draft', ''); escape(); if (mode === 'line') close(); }, true), (b => { b.disabled = !words; return b; })(pill(/capture|jot|note/.test(i.kind) && !i.noted ? 'Save' : 'Add', save)));
  return [...out, box('line', ...a)];
}

// ---- Capture: the text on the left, what was written on the right ----
const timeKey = n => { const m = /^(\d+):(\d+) (am|pm)$/.exec(n.time); return n.day + 'T' + (m ? pad(m[1] % 12 + (m[3] === 'pm' ? 12 : 0)) + ':' + m[2] : '00:00'); };
function capture() {
  if (edit) return [box('cards', box('cd wr', ...editing()), wrote())];
  const low = [...puts(false), flash && !line.value ? el('small', '', flash.words) : null, mic(), (b => { b.disabled = !line.value.trim(); return b; })(pill('Save', save))];
  return [box('cards', box('cd wr', el('div', 'n'), box('line', ...low)), wrote())];
}
function wrote() {
  const known = t => S.buttons.some(b => b.toLowerCase() === t), first_ = S.buttons[0].toLowerCase(), f = sub.capture;
  const all = [...S.recent.map(e => ({ id: e.id, e, type: known(e.type) ? e.type : first_, text: e.text, kind: core.nameOf(e.type), created: e.created })), ...(isOn('notes') ? jots() : []).map((n, i) => ({ id: n.id || 'w' + i, n, type: '#note', text: n.text, kind: n.type && n.type !== 'Unsure' ? n.type : n.wait || (n.type ? 'Not sorted yet' : 'Note'), created: timeKey(n) }))].sort((a, b) => a.created < b.created ? 1 : -1), l = f === 'all' ? all : all.filter(x => x.type === f), fails = refused();
  const pick_ = (name, k) => { const b = button('', name, () => { sub.capture = k; place = -1; draw(); }); b.setAttribute('aria-pressed', f === k); return b; };
  return box('wro', box('fil', pick_('All', 'all'), ...S.buttons.map(b => pick_(b, b.toLowerCase())), ...(isOn('notes') && (S.db.notes || S.jots.length) ? [pick_('Notes', '#note')] : [])), box('sc list fade', ...fails, ...(!S.inbox ? [connect('Choose where notes go')] : []),
    ...l.map(x => { const b = button('en', undefined, x.n && !x.n.id ? () => { } : () => startEdit(x)); if (edit?.id === x.id) b.setAttribute('aria-current', 'true'); b.append(el('span', '', x.text.split('\n')[0]), el('small', '', x.kind + ', ' + (x.created.slice(0, 10) === today() ? /T00:00$/.test(x.created) ? 'today' : clock(new Date(x.created)) : near(x.created.slice(0, 10))))); if (x.n?.ask) b.append(el('small', 'ask', x.n.ask)); return b; }), ...(l.length || fails.length ? [] : [el('p', 'quiet', 'Nothing here yet')])));
}
const backTo = fn => icon('left', 'Back', fn, 'bk');
/** General notes, the newest on top. */
const jots = () => [...S.queue.filter(q => q.kind === 'jot').reverse().map(q => ({ day: iso(new Date(q.at)), type: '', time: clock(new Date(q.at)), wait: 'Waiting', text: q.text, to: '' })), ...S.jots];
/** An entry that was opened from the list: its words are in the field on the left, and the list stays. */
function startEdit(x) {
  if (edit?.id === x.id) { line.focus(); return; }
  if (edit) hold(); else core.set('draft', line.value.trim() ? line.value : '');
  edit = { id: x.id, text: x.text, kind: x.kind, created: x.created, n: x.n }; more.sure = more.other = false; more.into = null; line.value = held[x.id] ?? x.text;
  draw(true); line.focus(); line.setSelectionRange(line.value.length, line.value.length); line.scrollTop = 0;
}
/** Around the field: what it is, for a general note also where it went, and Delete and Save changes. */
function editing() {
  const { n } = edit, s = n && sortOf(n), t = edit.created, time = /T00:00$/.test(t) ? '' : clock(new Date(t)), day_ = t.slice(0, 10), ok = pill('Save changes', save); ok.disabled = !line.value.trim() || !differs() && !s?.into;
  const low = more.sure ? [pill('Delete it', () => { const { id } = edit; stopEdit(); if (n) core.add({ kind: 'unjot', note: id }); else core.erase(id); }, true), pill('Keep it', () => { more.sure = false; draw(); }, true), n ? null : el('small', 'n', 'Its copy in Obsidian goes too')]
    : [act('Delete', () => { more.sure = true; draw(); }, 'hot'), el('span', 'n'), n?.to ? act('Open in Notion', () => see(n.to)) : null, ok];
  return [box('line', el('small', 'n', [edit.kind, day_ !== today() && near(day_), time].filter(Boolean).join(', ')), act('Cancel', stopEdit, 'soft')), el('div', 'n'),
    box('foot', n?.ask ? el('p', 'quiet', n.ask) : null, n ? head(more.other ? 'Which project' : s.was ? 'Sorted into' : 'Sort into') : null, n ? s.chips : null, box('line', ...low))];
}
/** Where a general note went, and the places that it can go to instead. into: the one that was picked, if it is another. */
function sortOf(n) {
  const same = (a, b) => a.replace(/-/g, '') === b.replace(/-/g, ''), p = n.to && S.projects.find(p => same(p.id, n.to) && p.stage !== 'idea'), open = !n.type || n.type === 'Unsure';
  const was = n.type === 'Task' ? 'task' : n.type === 'Idea' ? 'idea' : n.type === 'Kept' ? 'note' : p ? p.id : open ? '' : 'other', to = more.into ?? was, mine = S.projects.find(p => p.id === to);
  const put = v => () => { more.into = v; more.other = false; draw(); }, l = more.other ? sorted().filter(p => !p.old && p.stage !== 'idea').map(p => chip(p.name, put(p.id), p === mine))
    : [...(was === 'other' ? [chip(n.type, put('other'), to === 'other')] : []), ...(mine ? [chip(mine.name, () => { }, true)] : []), ...(S.db.projects ? [chip(mine ? 'Other project' : 'A project', () => { more.other = true; draw(); }, false)] : []), ...(S.db.tasks ? [chip('Task', put('task'), to === 'task')] : []), ...(S.db.stages.idea ? [chip('Idea', put('idea'), to === 'idea')] : []), chip('Only a note', put('note'), to === 'note')];
  return { was, mine, chips: chips(l), into: to && to !== was && to !== 'other' ? to : '' };
}
function saveEdit(text) {
  const { id, n, text: was } = edit, { into, mine } = n ? sortOf(n) : {}, new_ = text !== was;
  stopEdit();
  if (!n) { if (new_) core.edit(id, text); return; }
  if (new_) core.add({ kind: 'rejot', note: id, was, text });
  if (!into) return;
  const t = dated(text), d = n.day && noon(n.day);
  core.add({ kind: 'sort', note: id, block: n.kind || '', time: n.time, text, ...(new_ ? { said: was } : {}), was: n.type, to: n.to, into: mine ? 'project' : into, ...(mine ? { project: mine.id, projectName: mine.name, when: [d && `${d.getDate()} ${MONTHS[d.getMonth()].slice(0, 3)} ${d.getFullYear()}`, n.time].filter(Boolean).join(', ') } : {}), ...(into === 'task' && t.due && S.db.due ? { short: t.text, due: t.due } : {}) });
}
/** What was refused, with a way out. */
const refused = () => S.queue.filter(q => q.state === 'failed').map(q => { const r = row(q.text || 'A change', '', null, 'tall'); r.firstChild.append(el('small', '', q.why || '')); r.append(pill('Save again', () => core.retry(q.id)), pill('Remove', () => core.remove(q.id), true)); return r; });
const when = e => { const d = e.created.slice(0, 10); return d === today() ? clock(new Date(e.created)) : near(d); };

// ---- Today: the brief, the one thing now, and the day ----
function day_() {
  if (S.notion && S.looked && !S.db.tasks) return [box('cards', box('cd mid gl', el('b', 'big', 'Choose your databases'), el('small', '', 'Your tasks then show here.'), pill('Choose', () => set('connect'))))];
  const d = dayItems(), close_ = Day.closing(S.others, today(), today()).map(e => ({ id: e.id, name: e.name + ' sign-up closes', time: 'Today', late: true, done: false, open: () => see(e.id), tick: () => see(e.id) })), t0 = Date.now(), l = []; let marked = false;
  for (const i of d.timed) { if (!marked && i.at > t0) { marked = true; l.push(mark()); } l.push(small(i, shortTime(i))); } if (!marked && d.timed.length) l.push(mark());
  l.push(...[...close_, ...d.any.filter(i => !i.done), ...d.late, ...d.any.filter(i => i.done)].map(i => small(i, shortTime(i))), ...setup()); if (!l.length) l.push(el('p', 'quiet', 'Nothing today'));
  return [box('cards', isOn('brief') ? box('cd', box('sc fade', brief())) : null, nowCard(), box('cd dy_', box('sc list fade', ...l), S.db.tasks ? adder('New task', newTask(today()), true) : null))];
}
/** The middle of the day: what runs, a call to join, or the one thing to start, which can wait or be done. */
function nowCard() {
  const c = (open, k, name, sub_, mid, ...low) => box('cd mid gl', el('small', 'k', k), open ? name_(name, open) : el('b', 'n', name), typeof sub_ === 'string' ? el('small', '', sub_) : sub_, el('span', 'n'), mid, el('span', 'n'), box('low' + (low.length > 1 ? '' : ' mono'), ...low)), t_ = (n, fn) => button('', n, fn);
  if (timer && !timer.to) return c(timer.task ? () => showTask(timer.task) : null, timer.since ? 'Now' : 'Paused', timer.task ? timer.name : 'Just focus', watch(), goOn(68), t_('Stop', stop), ...(timer.task ? [t_('Done', () => tickOff(timer.task, true, timer.event))] : []));
  const x = first();
  if (!x) { const n = core.left().done; return c(null, 'Today', S.notion ? 'Nothing left to do' : 'Just focus', n ? 'You finished ' + many(n, 'thing').toLowerCase() : '', goOn(68, null)); }
  if (x.e && !x.sit) { const e = x.e, m = until(e); return c(() => see(e.id), soon(m) || 'Next', e.name, [e.time, e.place].filter(Boolean).join(', '), e.join && m <= lead_() ? button('join', 'Join', () => { native('open', { url: e.join }); close(); }) : null, t_('Not now', later(e.id)), ...(e.join && m > 0 ? [] : [t_('Done', () => tickOff('', true, e))])); }
  return c(() => x.e ? part(x.e) : showTask(x.t.id), x.missed ? 'Missed' : x.sit ? soon(until(x)) || 'Next' : 'Now', x.name || x.t.name, [x.missed ? clock(new Date(x.at)) : aboutX(x), S.tasks.find(t => t.id === x.t.parent)?.name || nameOf(x.t)].filter(Boolean).join(', '), goOn(68, x), t_('Not now', later(x.id)), t_('Done', () => tickOff(x.t.id, true, x.e)));
}
// One piece of the brief. A name opens what it stands for: red if that is overdue, crossed out once it is done.
function run(r) {
  const id = (r.id || '').replace(/-/g, ''), find = l => r.id ? l.find(x => x.id.replace(/-/g, '') === id) : r.named ? l.find(x => x.name.trim().toLowerCase() === r.t.trim().toLowerCase()) : null, t = find(S.tasks), e = find(S.events), p = find(S.projects);
  if (!r.id && !t && !e && !p || r.id === 'overdue') return r.id ? el('span', 'late', r.t) : document.createTextNode(r.t);
  const b = el('span', t ? t.doneOn ? 'did' : isLate(t) ? 'late' : '' : e?.done ? 'did' : '', r.t);
  b.setAttribute('role', 'button'); b.tabIndex = 0; b.onkeydown = k => { if (k.key === 'Enter') b.click(); };
  b.onclick = () => { if (t) showTask(t.id); else if (p) toProject(p.id); else if (e?.task) part(e); else see(e ? e.id : r.id); };
  return b;
}
const brief = () => { const d = el('div', 'br'); d.append(...S.brief.map(p => { const x = el('p'); x.append(...p.map(run)); return x; })); return d; };
/** The ends of a text that goes on fade out. */
const fade = x => { x.classList.toggle('up', x.scrollTop > 2); x.classList.toggle('dn', x.scrollTop + x.clientHeight < x.scrollHeight - 2); };
/** One of the times in the calendar that belong to a task. Done is for this one alone; the whole task stands beside it. */
function partView(e, t) {
  const over_ = e.done || !!t.doneOn, x = sits().find(s => s.id === e.id), shut = () => { openTask = ''; draw(); };
  return [box('cards', box('cd col', box('line', backTo(shut), el('small', '', e.day === today() ? e.time : near(e.day) + ', ' + e.time)), el('h2', '', e.name), el('span', 'n'), box('acts', ...(over_ ? [pill('Not done', () => tickOff(t.id, false, e), true)] : [start(x || t), pill('Done', () => { openTask = ''; tickOff(t.id, true, e); }, true)]), pill('Open in Calendar', () => see(e.id), true))), box('cd col', head('Part of'), taskRow(t)))];
}
const start = x => { if (!isOn('focus')) return null; const b = pill('Focus', () => focusOn(x)); b.insertAdjacentHTML('afterbegin', ICON.play); return b; };
/** One task by itself: its day, and its sub-tasks. */
function taskView(t) {
  const setDay = d => { openTask = ''; move(t, d); }, d = dayOf(t.due), mon = plus(today(), (8 - new Date().getDay()) % 7 || 7), days = [['Today', today()], ['Tomorrow', plus(today(), 1)], ...(mon === plus(today(), 1) ? [] : [['Monday', mon]])], kids = S.tasks.filter(c => c.parent === t.id && live(c)), set_ = S.events.find(e => e.task === t.id && !e.done) || S.events.find(e => e.task === t.id), whole = S.tasks.find(p => p.id === t.parent);
  return [box('cards', box('cd col', box('line', backTo(() => { openTask = ''; draw(); }), el('small', isLate(t) ? 'hot' : '', about(t))), el('h2', '', t.name), el('p', '', [whole ? 'Part of ' + whole.name : nameOf(t), t.minutes && span(t.minutes) + ' of focus so far'].filter(Boolean).join('. ')),
    S.db.due ? chips([...days.map(([n, x]) => chip(n, () => setDay(x), d === x)), date(d && !days.some(x => x[1] === d) ? d : '', setDay), chip('No day', () => setDay(''), !d)]) : null, el('span', 'n'),
    box('acts', ...(t.doneOn ? [pill('Not done', () => tickOff(t.id, false), true)] : [start(t), pill('Done', () => { openTask = ''; tickOff(t.id, true); }, true)]), ...(t.id.startsWith('new-') ? [] : [pill('Open in Notion', () => see(t.id), true)]), ...(set_ ? [pill('Calendar', () => see(set_.id), true)] : []))),
    S.db.sub && !t.parent ? box('cd col', head('Sub-tasks'), box('sc', ...kids.map(k => taskRow(k))), adder('New sub-task', newTask('', { project: (t.projects || [])[0] || '', parent: t.id }), true)) : null)];
}
/** A task in a list: a box, its name, its day, and play. kids: [how many are done, how many there are, open or not, a click on them]. */
function taskRow(t, { kid = false, kids = null } = {}) {
  const r = box('tk' + (kid ? ' kid' : '') + (t.doneOn ? ' did' : ''), tickBox(t.name, t.doneOn, () => tickOff(t.id, !t.doneOn)), name_(t.name, () => { openTask = t.id; draw(); }));
  if (kids) { const [n, all, open_, fn] = kids, b = button('of', n ? `${n} of ${all}` : '' + all, fn); b.insertAdjacentHTML('beforeend', ICON[open_ ? 'down' : 'right']); b.setAttribute('aria-expanded', open_); b.setAttribute('aria-label', many2(all, 'sub-task') + ' of ' + t.name); r.append(b); }
  const s = due(t.due); r.append(el('span', 'n'), el('small', isLate(t) ? 'hot' : '', isLate(t) ? 'Overdue, ' + near(dayOf(t.due)) : s || (dayOf(t.due) === today() ? 'Today' : '')));
  if (!t.doneOn && !kid && isOn('focus')) r.append(icon('play', 'Start the focus timer for ' + t.name, () => focusOn(t), 'play')); return r;
}

// ---- Coming up: the next days, and what has no day yet. A task can be moved with the mouse ----
/** Makes a card something to take along to another day. */
function drag(b, t) {
  b.classList.add('mv');
  b.onpointerdown = e => {
    if (e.button || e.target.closest('.tick')) return;
    const x0 = e.clientX, y0 = e.clientY, r = b.getBoundingClientRect(); let g = null, on = null;
    const mv = e => {
      if (!g) { if (Math.hypot(e.clientX - x0, e.clientY - y0) < 5) return; g = b.cloneNode(true); g.classList.add('ghost'); g.style.width = r.width + 'px'; $('clip').append(g); g.base = $('clip').getBoundingClientRect(); b.classList.add('held'); dragging = true; }
      g.style.transform = `translate(${r.left - g.base.left + e.clientX - x0}px,${r.top - g.base.top + e.clientY - y0}px) rotate(-1.5deg)`;
      const z = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-day]') || null; if (z !== on) { on?.classList.remove('to'); z?.classList.add('to'); on = z; }
    }, up = e => {
      removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); if (!g) return;
      g.remove(); b.classList.remove('held'); on?.classList.remove('to'); dragging = false; drag.at = Date.now(); if (e.type === 'pointerup' && on && on.dataset.day !== dayOf(t.due)) move(t, on.dataset.day); else draw();
    };
    addEventListener('pointermove', mv); addEventListener('pointerup', up); addEventListener('pointercancel', up);
  };
  return b;
}
const clicked = fn => () => { if (Date.now() - (drag.at || 0) > 300) fn(); };
function soonPage() {
  const tasks = S.tasks.filter(live), l = coming(tasks), none = tasks.filter(t => !isNow(t) && !dayOf(t.due) && !t.doneOn && !aside(t) && !(t.parent && S.tasks.some(p => p.id === t.parent && !p.doneOn))), from = more.week ? 8 : 1, g = box('week');
  for (let i = from; i < from + 7; i++) {
    const d = plus(today(), i), x = l.filter(x => x.day === d), c = box('dy' + (x.length ? '' : ' free'), el('span', '', SHORT(d) + ' ' + noon(d).getDate()), box('sc', ...x.map(x => { const b = button('bl ' + x.cls, undefined, clicked(x.open)); b.append(el('b', '', x.name)); if (x.side) b.append(el('small', '', x.side)); return x.t && !x.t.doneOn && S.db.due ? drag(b, x.t) : b; })));
    c.dataset.day = d; g.append(c);
  }
  const far = l.filter(x => x.day >= plus(today(), 15)).slice(0, 2).map(x => x.name + ', ' + near(x.day)).join('; '), one = t => { const b = box('it', tickBox(t.name, false, () => tickOff(t.id, true)), name_(t.name, clicked(() => showTask2(t.id)))); return S.db.due ? drag(b, t) : b; };
  const low = box('up', box('line', head('No day yet'), el('span', 'n'), far ? el('small', '', 'Later: ' + far) : null, act(more.week ? 'This week' : 'Following week', () => { more.week = !more.week; draw(); })), box('sc nod', ...none.map(one), ...(S.db.tasks ? [adder('New task', newTask(''), true)] : setup()))); if (S.db.due) low.dataset.day = '';
  return [g, low];
}
const showTask2 = id => { openTask = id; draw(); };

// ---- Projects: each with its parts, and beside them the tasks or the notes of the one that is open ----
let grp = 'active'; const shut = {}; // which group is open, and which projects are open or shut
const GROUPS = { active: 'Active', planned: 'Planned', idea: 'Ideas', old: 'Paused, finished' };
const grpOf = p => p.stage === 'idea' ? 'idea' : p.old ? 'old' : p.stage === 'active' ? 'active' : 'planned';
const sorted = () => S.projects.slice().sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));
/** A part stands under its project as long as both are going on. */
const above = p => { const q = p.parent && S.projects.find(q => q.id === p.parent); return q && /active|planned/.test(grpOf(q)) && /active|planned/.test(grpOf(p)) && q.parent !== p.id ? q : null; };
const group = g => sorted().filter(p => grpOf(p) === g && !above(p)), partsOf = p => sorted().filter(q => above(q) === p || above(q)?.id === p.id);
const open2 = p => S.tasks.filter(t => !t.doneOn && (t.projects || []).includes(p.id)), countOf = (p, n = 0) => open2(p).length + (n < 3 ? partsOf(p).reduce((a, q) => a + countOf(q, n + 1), 0) : 0);
const toOne = id => { sub.projects = id; more = { st: '', tab: more.tab }; openTask = ''; place = -1; draw(); if (!Array.isArray(notes[id])) readNotes(id); };
function projectsPage() {
  if (!S.db.projects) return [box('cards', box('cd col', connect(S.notion ? 'Choose your databases' : 'Connect Notion')))];
  const x = chosen(), list = box('sc tree'), line_ = (g, open_) => { const b = button('gr_' + (open_ ? ' on' : ''), undefined, () => { grp = open_ ? 'active' : g; const p = group(grp)[0]; if (p) toOne(p.id); else { sub.projects = ''; draw(); } }); b.insertAdjacentHTML('afterbegin', grp === 'active' ? '' : ICON[open_ ? 'down' : 'right']); b.append(el('span', 'n', GROUPS[g]), el('small', '', group(g).length)); return b; };
  const put_ = (p, deep) => {
    const kids = deep < 2 && /active|planned/.test(grp) ? partsOf(p) : [], open_ = kids.length && !(shut[p.id] ?? !inside(p, x)), b = button('pj' + (deep ? ' sub' : ''), undefined, () => { shut[p.id] = p.id === sub.projects ? open_ : false; toOne(p.id); }); if (deep) b.style.marginLeft = deep * 25 + 'px'; b.setAttribute('aria-pressed', p.id === sub.projects);
    if (!deep && grp === 'active') { const i = el('i'); if (kids.length) i.innerHTML = ICON[open_ ? 'down' : 'right']; b.append(i); } if (kids.length) b.setAttribute('aria-expanded', !!open_);
    b.append(el('span', 'n', p.name), el('small', '', grp === 'old' ? p.stage === 'paused' ? 'Paused' : '' : countOf(p) || '')); list.append(b); if (open_) kids.forEach(q => put_(q, deep + 1));
  };
  if (grp === 'active') { group('active').forEach(p => put_(p, 0)); list.append(el('span', 'n')); for (const g of ['planned', 'idea', 'old']) if (group(g).length || g !== 'old' && S.db.stages[g]) list.append(line_(g)); }
  else for (const g of Object.keys(GROUPS)) { if (!(g === grp || group(g).length)) continue; list.append(line_(g, g === grp)); if (g === grp) { const n = el('div', 'in'); group(g).forEach(p => put_(p, 0)); while (list.lastChild !== list.querySelector('.gr_.on')) n.prepend(list.lastChild); list.append(n); if (g === 'idea') n.append(adder('New idea', text => core.add({ kind: 'project', text, stage: 'idea' }))); } }
  return [box('proj', list, x ? oneProject(x) : box('one', el('p', 'quiet', { idea: S.db.stages.idea ? 'No ideas yet' : 'To keep ideas here, add a status called Idea to your projects database in Notion.', planned: 'Nothing planned yet', old: 'Nothing finished yet' }[grp] || 'No projects yet')))];
}
/** Whether x is p or one of its parts, so that the way to the open one shows. */
const inside = (p, x) => { for (let n = 0; x && n < 4; n++) { if (x.id === p.id) return true; x = above(x); } return false; };
function oneProject(p) {
  const n = notes[p.id], idea = p.stage === 'idea', l = S.tasks.filter(t => live(t) && (t.projects || []).includes(p.id)).sort((a, b) => !!a.doneOn - !!b.doneOn || byDay(a, b)), st = S.db.stages, NAME = { idea: 'Idea', planned: 'Planned', active: 'Active', paused: 'Paused', finished: 'Finished', dropped: 'Drop' }, on = idea || more.tab === 'notes' ? 'notes' : 'tasks';
  const to = k => { core.stage(p.id, k); more.st = ''; const q = S.projects.find(q => q.id === p.id); grp = k === 'dropped' ? 'idea' : grpOf(q); if (k === 'dropped') { const q = group('idea').find(q => q.id !== p.id); sub.projects = q ? q.id : ''; } draw(); };
  const now_ = chip(NAME[p.stage], () => { more.st = more.st ? '' : 1; draw(); }, true); now_.setAttribute('aria-expanded', !!more.st);
  const top = box('line', el('h3', '', p.name), box('chips slight', now_, ...(more.st ? (idea ? ['planned', 'active', 'dropped'] : ['planned', 'active', 'paused', 'finished']).filter(k => st[k] && k !== p.stage).map(k => chip(NAME[k], () => to(k))) : [])), el('span', 'n'),
    idea ? null : box('sg', ...[['tasks', 'Tasks'], ['notes', 'Notes' + (Array.isArray(n) && n.length ? ' ' + n.length : '')]].map(([k, t]) => { const b = button('', t, () => { more.tab = k; draw(); }); b.setAttribute('aria-pressed', on === k); return b; })), p.id.startsWith('new-') ? null : icon('out', 'Open in Notion', () => see(p.id), 'bk'));
  if (on === 'notes') return box('one', top, box('sc', ...(!n ? [el('p', 'quiet', 'Loading…')] : typeof n === 'string' ? [el('p', 'quiet', n)] : n.map(x => box('nt', el('span', 'n', x.text), el('small', '', (x.when || '').replace(/ 20\d\d,.*/, '')))))), adder('New note', text => { (Array.isArray(notes[p.id]) ? notes[p.id] : notes[p.id] = []).unshift({ when: 'Just now', text }); core.add({ kind: 'note', project: p.id, projectName: p.name, text }); }));
  const roots = l.filter(t => !t.parent || !l.some(q => q.id === t.parent)), out = []; let first_ = true;
  for (const t of roots) {
    const kids = S.tasks.filter(c => c.parent === t.id && live(c)), open_ = kids.length && !(shut[t.id] ?? !first_); if (kids.length) first_ = false;
    out.push(taskRow(t, kids.length ? { kids: [kids.filter(k => k.doneOn).length, kids.length, !!open_, () => { shut[t.id] = !!open_; draw(); }] } : {})); if (open_) out.push(box('kids', ...kids.map(k => taskRow(k, { kid: true }))));
  }
  // Its parts stand below its own tasks. A click opens one.
  for (const q of partsOf(p)) { const b = button('pj', undefined, () => toOne(q.id)); b.insertAdjacentHTML('afterbegin', '<i>' + ICON.right + '</i>'); b.append(el('span', 'n', q.name), el('small', '', countOf(q) || '')); out.push(b); }
  return box('one', top, box('sc', ...out), S.db.tasks ? adder('New task', newTask('', { project: p.id }), true) : null);
}
const readNotes = id => core.notes(id).then(l => { notes[id] = l; }, e => { notes[id] = e instanceof Refused ? e.message : 'Could not reach Notion.'; }).then(() => draw());
function toProject(id) { if (!isOn('projects')) { see(id); return; } const p = S.projects.find(p => p.id === id); grp = grpOf(p); if (grp === 'planned' && above(p) && grpOf(above(p)) === 'active') grp = 'active'; go('projects', id); }

// ---- Focus: what to focus on, and how often to ask ----
function focusPage() {
  const run = timer && !timer.to, x = run ? null : pickedOne(false), who = button('who', undefined, () => { more.menu = !more.menu; draw(); }); who.append(el('b', '', run ? timer.task ? timer.name : 'Just focus' : x ? x.name : 'Just focus')); who.insertAdjacentHTML('beforeend', ICON.both);
  const by = Object.entries(S.focusBy).sort((a, b) => b[1] - a[1]).slice(0, 4), t_ = (n, fn) => button('pl dim', n, fn);
  return [box('cd fo gl', box('line', goOn(56, x), box('n', who, run ? watch() : el('small', '', x ? aboutX(x.t ? x : { t: x }) : 'No task chosen')), ...(run ? [t_('Stop', stop), ...(timer.task ? [t_('Done', () => tickOff(timer.task, true, timer.event))] : [])] : []), box('ev_', el('b', '', S.nudge ? S.nudge + ' min' : 'Off'), el('small', '', 'between nudges'))), el('span', 'n'), ruler(), el('span', 'n'),
    box('tot', (s => { s.append(el('b', '', span(S.focused)), ' today'); return s; })(el('span')), ...by.map(([n, m]) => el('span', '', n + ' ' + span(m))))), more.menu ? chooser(x) : null];
}
/** The minutes between two nudges, as a ruler that is drawn along with the mouse. */
function ruler() {
  const PX = 11, LOW = 5, TOP = 60, r = el('div', 'ru'), t = el('div', 'tr'); let v = Math.min(TOP, Math.max(LOW, S.nudge || 30));
  for (let m = LOW; m <= TOP; m++) { const i = el('i', m % 15 ? m % 5 ? '' : 'f' : 'q'); i.style.left = (m - LOW) * PX + 'px'; t.append(i); if (m % 5 === 0) { const n = el('span', '', m); n.style.left = (m - LOW) * PX + 'px'; t.append(n); } }
  const at = (x, slow) => { t.style.transition = slow ? '' : 'none'; t.style.transform = `translateX(${-(x - LOW) * PX}px)`; }, to = m => { v = Math.min(TOP, Math.max(LOW, Math.round(m / 5) * 5)); at(v, true); r.setAttribute('aria-valuenow', v); const b = document.querySelector('.ev_ b'); if (b) b.textContent = v + ' min'; }, keep_ = () => { if (v === S.nudge) return; S.nudge = v; if (timer) timer.nudged = nudges(); core.set('nudge', v); };
  r.setAttribute('role', 'slider'); r.tabIndex = 0; r.setAttribute('aria-label', 'Minutes between nudges'); r.setAttribute('aria-valuemin', LOW); r.setAttribute('aria-valuemax', TOP); r.setAttribute('aria-valuenow', v);
  r.onkeydown = e => { const n = { ArrowLeft: -5, ArrowRight: 5 }[e.key]; if (n) { e.preventDefault(); to(v + n); keep_(); } };
  r.onpointerdown = e => { if (e.button) return; e.preventDefault(); const x0 = e.clientX, v0 = v, box_ = r.getBoundingClientRect(); let far = false; dragging = true;
    const mv = e => { if (Math.abs(e.clientX - x0) > 3) far = true; const x = Math.min(TOP + 1, Math.max(LOW - 1, v0 - (e.clientX - x0) / PX)); if (far) { to(x); at(x); } }, up = e => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); dragging = false; to(far ? v : v0 + (e.clientX - box_.left - box_.width / 2) / PX); keep_(); };
    addEventListener('pointermove', mv); addEventListener('pointerup', up); addEventListener('pointercancel', up); };
  let sum = 0; r.onwheel = e => { e.preventDefault(); sum += Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY; if (Math.abs(sum) < 28) return; to(v + (sum > 0 ? 5 : -5)); sum = 0; clearTimeout(ruler.t); ruler.t = setTimeout(keep_, 250); };
  at(v); r.append(t, el('i', 'nd')); return r;
}

// ---- Habits ----
/** A ring with a part for each planned time of the week, k of them filled, and a check in it when today is done. */
function ring(z, n, k, on, w = Math.max(2.4, z * .075)) {
  const r = z / 2 - w / 2 - .5, gap = n > 1 ? (w + z * .045) / r / 2 : 0, at = a => `${(z / 2 + r * Math.cos(a)).toFixed(2)} ${(z / 2 + r * Math.sin(a)).toFixed(2)}`; let s = '';
  for (let i = 0; i < n; i++) { const a = -Math.PI / 2 + i * 2 * Math.PI / n + gap, b = -Math.PI / 2 + (i + 1) * 2 * Math.PI / n - gap - (n > 1 ? 0 : .001); s += `<path class="${i < k ? 'k' : ''}" d="M${at(a)}A${r} ${r} 0 ${b - a > Math.PI ? 1 : 0} 1 ${at(b)}"/>`; }
  if (on) s += `<circle cx="${z / 2}" cy="${z / 2}" r="${z * .33}"/><path class="v" style="stroke-width:${Math.max(1.8, z * .045)}" d="M${z * .39} ${z * .505}l${z * .08} ${z * .08} ${z * .15}-${z * .16}"/>`;
  const e = el('span', 'rg'); e.innerHTML = `<svg viewBox="0 0 ${z} ${z}" style="width:${z}px;height:${z}px;stroke-width:${w}" aria-hidden="true">${s}</svg>`; return e;
}
const planned = () => Habits.today(S.habits, false), left_ = () => Habits.today(S.habits, true), tick = (h, day = today(), on = h.today !== 'x') => core.tick(h.id, day, on);
const title = () => { const n = left_().length; return n ? (NUMBERS[n] || n) + ' left today' : 'All done today'; }, spoken = h => h.sub + (/ of /.test(h.sub) ? ' this week' : '');
const dayRing = (z, w) => { const n = planned().length, k = n - left_().length; return ring(z, n, k, k === n, w); };
const LET = ['M', 'T', 'W', 'T', 'F', 'S', 'S'], dow = () => (new Date().getDay() + 6) % 7, WORD = { x: 'done', X: 'done today', o: 'not done', t: 'still open today', f: 'to come', '.': 'not planned' };
/** A day that is over can be put right with a click. */
function week(h) {
  const sel = more.habit === h.id, r = box('wk' + (sel ? ' sel' : ''), (b => { b.append(el('b', '', h.name), el('small', '', h.state === 'paused' ? 'Paused' : h.state === 'formed' ? 'Second nature' : h.sub)); return b; })(button('nm', undefined, showHabit(h.id))));
  if (h.state !== 'paused') [...h.weeks[4]].forEach((c, i) => { const day = plus(h.from[4], i), m = el('i', 'd ' + (c === '.' ? 'no' : c)), b = day <= today() ? button('', undefined, () => tick(h, day, !/x/i.test(c))) : el('span'); if (/x/i.test(c)) m.innerHTML = ICON.ok; if (day <= today()) b.setAttribute('aria-label', h.name + ', ' + dayName(day) + ', ' + WORD[c]); b.append(m); r.append(b); });
  return r;
}
const showHabit = id => () => { more.habit = id; more.hab = null; more.sure = false; draw(); };
/** Daily, weekdays, 3 a week, or the person's own days. */
function often(now, set) {
  const l = [['Daily', 'Every day'], ['Weekdays', 'Weekdays'], ['3 a week', '3 a week']], own = !l.some(x => x[1] === now), p = Habits.planOf(now), out = [chips([...l.map(([t, v]) => chip(t, () => { more.own = false; set(v); }, v === now && !more.own)), chip(own ? now : 'Pick', () => { more.own = !more.own; set(now); }, own || !!more.own)], 'slight')];
  if (!more.own) return out;
  const on = i => () => { const d = p.times ? Array(7).fill(false) : p.days.slice(); d[i] = !d[i]; if (d.some(Boolean)) set(Habits.oftenOf(d.map((x, i) => x ? Habits.SHORT[i] : '').join(' '))); };
  out.push(chips([...LET.map((t, i) => { const c = chip(t, on(i), !p.times && p.days[i]); c.setAttribute('aria-label', Habits.LONG[i]); return c; }), el('span', 'quiet', 'or'), ...[1, 2, 4, 5].map(n => { const c = chip(n + '×', () => set(Habits.oftenOf(n + ' a week')), p.times === n); c.setAttribute('aria-label', n + ' a week'); return c; })], 'slight tiny'));
  return out;
}
/** One habit and its last five weeks. */
const oneHabit = h => box('cd one_', box('line', el('b', 'big', h.name), act('Change', () => { more.own = false; more.hab = { often: h.often, self: h.self, formed: h.state === 'formed' }; draw(); })), el('small', '', h.often), box('mon', ...h.weeks.flatMap((w, k) => [...w].map((c, i) => { const day = plus(h.from[k], i), x = /x/i.test(c), b = day <= today() ? button('', undefined, () => tick(h, day, !x)) : el('span'); b.className = x ? 'x' : day > today() ? 'f' : ''; if (day <= today()) { b.setAttribute('aria-label', dayName(day) + ', ' + WORD[c]); b.title = dayName(day); } return b; }))), el('small', '', 'Last five weeks'));
function changeHabit(h) {
  const m = more.hab, first = S.buttons[0], send = mode => { core.add({ kind: 'habitset', task: h.id, often: m.often, self: m.self || '', mode }); more.hab = null; draw(); }, name = S.buttons.find(b => b.toLowerCase() === m.self) || first, back = act('Back', () => { more.hab = null; draw(); }, 'soft');
  if (more.sure) return box('col', box('line', el('h3', '', 'Remove ' + h.name + '?')), el('p', '', S.kept === 'notion' ? 'It goes to Notion’s trash. Its days stay in the log.' : 'Its days go too.'), box('acts', pill('Remove', () => { more.sure = false; more.hab = null; more.habit = ''; core.add({ kind: 'habitgone', task: h.id }); }), pill('Keep it', () => { more.sure = false; draw(); }, true)));
  const self = flip('Tick it for me', !!m.self, () => { m.self = m.self ? '' : first.toLowerCase(); draw(); }, 'when I save a ' + name + ' note');
  return box('col sc', box('line', el('h3', '', h.name), back), ...often(m.often, v => { m.often = v; draw(); }), self, m.self && S.buttons.length > 1 ? chips(S.buttons.map(b => chip(b, () => { m.self = b.toLowerCase(); draw(); }, b === name)), 'slight') : null, flip('Second nature', m.formed, () => { m.formed = !m.formed; draw(); }, 'no ring and no reminder'),
    box('acts', pill('Save', () => send(m.formed ? 'formed' : h.state === 'formed' ? 'active' : h.state)), pill(h.state === 'paused' ? 'Go on' : 'Pause', () => send(h.state === 'paused' ? m.formed ? 'formed' : 'active' : 'paused'), true), act('Remove', () => { more.sure = true; draw(); }, 'hot'), S.kept === 'notion' && !h.id.startsWith('new-') ? act('Open in Notion', () => see(h.id), 'soft') : null));
}
function habitsPage() {
  if (!S.kept) return S.notion && !S.looked ? [box('cards', box('cd col', el('p', 'quiet', 'Loading…')))] : [box('cards', box('cd col where', el('h2', '', 'Where should your habits be kept?'), el('p', '', 'Notion keeps them the same on your phone and Mac.'), box('acts', ...(S.notion ? [pill(more.making ? 'Making the lists…' : 'Make the lists in Notion', () => { more.making = true; draw(); core.makeHabits().then(() => { more.making = false; draw(); }); }), pill('Choose lists I have', () => { set('connect'); more.pick = 'habits'; draw(); }, true)] : [pill('Connect Notion', () => set('connect'))]), pill('Only on this Mac', () => core.pick('habits', 'here'), true))))];
  const l = planned(), all = [...l, ...S.habits.filter(h => h.state === 'active' && !h.today), ...S.habits.filter(h => h.state === 'formed'), ...S.habits.filter(h => h.state === 'paused')], x = all.find(h => h.id === more.habit) || all[0]; if (x) more.habit = x.id;
  const hd = box('wk hd', el('span', 'nm', 'This week'), ...LET.map((d, i) => el('span', i === dow() ? 'on' : '', d)));
  return [box('cards', box('cd wks', hd, box('sc', ...(all.length ? all.map(week) : [el('p', 'quiet', 'No habits yet')])), adder('New habit, like “Read every day”', words => { const r = Habits.routine(words); core.add({ kind: 'habit', text: r.text.slice(0, 200), often: Habits.oftenOf(r.often) }); })), x ? more.hab ? changeHabit(x) : oneHabit(x) : null)];
}

/** Tasks, events and closing sign-ups after today, by day. */
function coming(tasks) {
  const l = [], t0 = today(), one = (day, at, name, side, cls, open, t) => l.push({ day, at, name, side, cls, open, t });
  for (const t of tasks) if (dayOf(t.due) > t0) one(dayOf(t.due), +timeOf(t.due) || 0, t.name, [timeOf(t.due) && clock(timeOf(t.due)), nameOf(t)].filter(Boolean).join(', '), t.doneOn ? 'did' : '', () => { openTask = t.id; draw(); }, t);
  // A birthday is only worth knowing on the day.
  // One of several days stands on each of them; one that goes on for weeks only on the first.
  for (const e of S.events) if (!/\bbirthday\b/i.test(e.name)) { const t = e.task && S.tasks.find(t => t.id === e.task), to = e.until && e.until <= plus(e.day, 9) ? e.until : e.day; for (let day = e.day; day <= to; day = plus(day, 1)) if (day > t0) one(day, day === e.day ? e.at : 0, e.name, [e.time, t && nameOf(t)].filter(Boolean).join(', '), e.done && day === e.day ? 'did' : t ? '' : 'ev', () => { if (t) part(e); else see(e.id); }); }
  for (const e of S.others) { const by = dayOf(e.by), start = dayOf(e.start), f = () => see(e.id); if (by > t0 && (e.state === 'maybe' || !e.status)) one(by, 0, e.name, 'Sign-up closes', 'hot', f); if (start > plus(t0, Day.AHEAD) && e.state === 'open') one(start, 0, e.name, '', 'ev', f); }
  return l.sort((a, b) => a.day < b.day ? -1 : a.day > b.day ? 1 : a.at - b.at);
}

// ---- Settings ----
const flip = (name, on, fn, about) => { const b = button('sw', undefined, fn); b.setAttribute('role', 'switch'); b.setAttribute('aria-checked', !!on); b.setAttribute('aria-label', name); const r = row(name, b); if (about) r.firstChild.append(el('small', '', about)); return r; };
const KEYS = ['⌥ Space', '⌃⌥ Space', '⇧⌥ Space', '⌥⌘ Space'], COVERS = ['Blue', 'Forest', 'Plum', 'Ink'], COLOURS = ['#1f4fd8', '#1c6647', '#6a2f8f', '#2a3148'];
const pickOf = (l, on, fn) => chips(l.map(([n, v]) => chip(n, () => fn(v), v === on)));
const seg = (l, on, fn) => box('sg', ...l.map(([n, v]) => { const b = button('', n, () => fn(v)); b.setAttribute('aria-pressed', v === on); return b; }));
const field = (ph, btn, fn, type = 'text') => { const f = el('form', 'f'), i = el('input'); i.type = type; i.placeholder = ph; i.setAttribute('aria-label', ph); i.autocomplete = 'off'; f.append(i, el('button', '', btn)); f.onsubmit = e => { e.preventDefault(); if (i.value.trim()) fn(i.value.trim(), i); }; return f; };
const folders = l => { more.dup = new Set(l.map(n => n.trim().toLowerCase())).size < l.length; more.dup ? draw() : core.setButtons(l); };
const NAMES = { capture: 'Capture', notes: 'Notes', focus: 'Focus', today: 'Today', brief: 'Brief', soon: 'Coming up', habits: 'Habits', projects: 'Projects' };
/** A page with its sections, which go with it. The last page that is on can't be switched off. */
const part_ = (k, ...l) => [k, ...(isOn(k) ? l : [])].map(x => { const r = flip(NAMES[x], isOn(x), () => { core.turn(x); keys(); }); r.lastChild.disabled = core.lone(x); if (x !== k) r.classList.add('sub_'); return r; });
const hour = at => { const d = new Date(); const [h, m] = at.split(':'); d.setHours(h, m); return clock(d); };
const alerts = () => [['event', 'Before an event', '30'], ['task', 'When a task’s time comes', 'on'], ['brief', 'Morning', '07:00', [isOn('brief') && 'the brief', S.kept && isOn('habits') && 'today’s habits'].filter(Boolean).join(' and ')], ['habits', 'Evening, to log habits', '20:30', 'only if something is left'], ['closing', 'Registration deadlines', '09:00', 'the day before one closes'], ['nudge', 'Evening nudge to write', '21:00'], ['wrap', 'Evening wrap-up', '21:00']].filter(x => core.fits(x[0]));
const setAlert = (k, at) => { core.s.rewrite = true; core.set('alerts', { ...core.s.alerts, [k]: at }); if (at && !/^(event|task)$/.test(k)) native('allow', { what: 'alerts' }); };
const NUDGES = [['Off', 0], ['15 min', 15], ['30 min', 30], ['45 min', 45], ['1 hour', 60]];
const pages = {
  mac: { name: 'This Mac', draw: () => [...[['Write from any app', 'hot', core.s.hot || 0], ['Speak from any app', 'talk', talkKey()]].flatMap(([n, k, on], i) => [row(n, pickOf(KEYS.map((k, i) => [k, i]), on, v => setKey(k, v))), ...(taken[i] ? [el('p', 'tip hot', 'Another app uses this one. Pick another, or change it there.')] : [])]), say2(`⌃⌥1 to ⌃⌥${places().length} open it straight in a place: ${places().map(p => p.name).join(', ')}.`),
    row('Open with', seg([['Click', false], ['Hover', true]], S.hover, v => core.set('hover', v))), flip('Show what is next beside the notch', S.next, () => core.set('next', !S.next)), flip('Open when I log in', more.login, () => native('login', { on: !more.login }).then(on => { more.login = on; draw(); })), row('Nudge during focus', seg(NUDGES.some(x => x[1] === S.nudge) ? NUDGES : [...NUDGES, [S.nudge + ' min', S.nudge]], S.nudge, v => { if (timer) { S.nudge = v; timer.nudged = nudges(); } core.set('nudge', v); })), row('Quit Quick thoughts', '', () => native('quit'), 'link')] },
  parts: { name: 'Pages', draw: () => [box('three', box('col', ...part_('capture', 'notes'), ...part_('focus')), box('col', ...part_('today', 'brief', 'soon', 'habits')), box('col', ...part_('projects')))] },
  connect: { name: 'Connections', draw() {
    if (more.pick) return pick(more.pick);
    const p = (n, k, v) => row(n, v || 'None', () => { more.pick = k; if (/brief|notes/.test(k) && !S.db[k]) core.lookAgain(); draw(); });
    const a = [head('Obsidian'), row('Captures folder', S.inbox ? S.inbox.split('/').pop() : 'Choose', async () => { const d = await native('folder', { dir: S.inbox }); if (d) core.setInbox(d); }), ...(S.inbox ? [] : [say2('Pick the folder in Google Drive that the phone saves to. This Mac writes its own file there, and Obsidian’s add-on reads both.')]), head('Notion')];
    if (!S.notion) return [...a, field('Paste your Notion key', 'Connect', async (k, i) => { i.value = ''; more.key = 'Checking the key…'; draw(); more.key = await core.setKey(k); draw(); }, 'password'), say2(more.key || 'The same key as on the phone works, or a new one from notion.so/my-integrations. It stays in this Mac’s keychain.')];
    if (!S.looked) return [...a, row('Loading…', '', null, 'soft')];
    return [box('two', box('col sc', ...a, p('Tasks', 'tasks', S.db.tasks), ...S.db.parts.map(x => p(x.part === 'due' ? 'Due date' : 'Status', x.part, x.value))), box('col sc', ...(S.db.tasks ? [row('Focus minutes', S.db.minutes || 'Add a Minutes field', S.db.minutes ? null : () => core.addMinutes())] : []), p('Projects', 'projects', S.db.projects), p('Events', 'events', S.db.events), p('Daily brief', 'brief', S.db.brief || 'By the app'), p('Notes', 'notes', S.db.notes), p('Habits', 'habits', S.kept === 'here' ? 'On this Mac' : S.db.habits), ...(S.db.habits ? [p('Habit log', 'habitLog', S.db.habitLog)] : []), row('Disconnect Notion', '', () => core.forget(), 'hot')))];
  } },
  folders: { name: 'Folders', draw: () => S.led ? [...S.buttons.map((n, i) => row(n, i ? '' : 'Opens first')), say2('These come from the phone. Change their names or order there, and this Mac follows.')] : [...S.buttons.map((n, i) => { const f = field('Name', 'Save', v => folders(S.buttons.map((x, k) => k === i ? v : x))); f.firstChild.value = n; const up = el('button', '', '↑'); up.type = 'button'; up.setAttribute('aria-label', 'Move ' + n + ' up'); up.onclick = () => { const l = S.buttons.slice(); l.splice(i - 1, 0, ...l.splice(i, 1)); core.setButtons(l); }; const x = el('button', '', '×'); x.type = 'button'; x.setAttribute('aria-label', 'Remove ' + n); x.onclick = () => core.setButtons(S.buttons.filter((_, k) => k !== i)); if (i) f.append(up); if (S.buttons.length > 1) f.append(x); return f; }),
    ...(S.buttons.length < 4 ? [field('New folder', 'Add', v => folders([...S.buttons, v]))] : []), ...(more.dup ? [el('p', 'tip hot', 'Another folder has that name.')] : []), say2('Obsidian’s add-on has a route for each folder, by its name. A new name needs one there too. Removing a folder keeps its notes.')] },
  colours: { name: 'Colours', draw: () => [head('Background'), box('cov', ...COLOURS.map((x, i) => { const b = button('', undefined, () => core.set('cover', i)), s = el('i'); s.style.background = x; b.append(s, COVERS[i]); b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', S.cover === i); return b; })), row('Appearance', seg([['Auto', ''], ['Light', 'light'], ['Dark', 'dark']], S.theme, v => core.set('theme', v))), row('Sections', 'Match the background')] },
  calendars: { name: 'Calendars', draw: () => S.calendar ? [...S.calendars.map(c => flip(c.name, c.on, () => { core.set('away', c.on ? [...core.s.away, c.id] : core.s.away.filter(x => x !== c.id)); })), say2('Events from these stand under Today and Coming up. The app never changes your calendar.')] : [row('Show my calendar', '', allow, 'link'), say2(more.no ? 'Allow it under System Settings, Privacy & Security, Calendars.' : 'The app asks to read this Mac’s Calendar. It never changes it.')] },
  alerts: { name: 'Notifications', draw: () => [...alerts().flatMap(([k, n, at, about]) => { const on = !!S.alerts[k], r = flip(n, on, () => setAlert(k, on ? '' : at), about); if (on && k === 'event') { r.classList.add('ahead'); r.lastChild.before(seg([['10 min', '10'], ['30 min', '30'], ['1 hour', '60']], S.alerts.event, v => setAlert('event', v))); } else if (on && k !== 'task') { const i = el('input', 'time'); i.type = 'time'; i.value = S.alerts[k]; i.setAttribute('aria-label', 'Time of ' + n); i.onchange = () => i.value && setAlert(k, i.value); r.lastChild.before(i); } return k === 'habits' ? [r, row('Remind me on', seg([['Mac', 'mac'], ['Phone', 'phone'], ['Whichever I am using', 'using']], S.remind, v => core.setRemind(v)))] : [r]; }), say2('Remind me on is for the morning and the evening one. The wrap-up comes only when more of today’s tasks are open than done.')] },
};
const allow = async () => { const ok = await native('allow', { what: 'calendar' }); more.no = !ok; if (!ok) page = 'calendars'; await core.calendar(); };
function pick(k) {
  const set = v => { more.pick = k === 'habits' && v && v !== 'here' && !S.db.habitLog ? 'habitLog' : ''; core.pick(k, v); }, back = box('line', head({ tasks: 'Tasks', projects: 'Projects', events: 'Events', brief: 'Daily brief', notes: 'Notes', habits: 'Habits', habitLog: 'Habit log', due: 'Due date', status: 'Status' }[k]), act('Back', () => { more.pick = ''; draw(); })), part = S.db.parts.find(p => p.part === k), again = row(S.refreshing ? 'Looking…' : 'Look again', '', () => core.lookAgain(), 'link');
  if (part) return [back, ...part.options.map(o => row(o, o === part.value ? 'Now' : '', () => set(o)))];
  if (k === 'brief' || k === 'notes') return [back, ...S.db[k === 'brief' ? 'briefs' : 'notePages'].map(x => row(x.name, x.name === S.db[k] ? 'Now' : '', () => set(x.id))), row(k === 'brief' ? 'Written by the app' : 'None', '', () => set('')), field('Or paste the page’s link', 'Use', v => { more.pick = ''; core.pickLink(k, v); draw(); }), say2('A page shows here once the key has access to it in Notion. That can take some minutes; pasting its link works at once.'), again];
  const need = { tasks: 'A tasks database needs a status or a checkbox. ', events: 'An events database needs a date. ', habits: 'A list with a habit in each entry. How often is read from a field with that name. ', habitLog: 'The log needs a date. It gets an entry for each day on which you do a habit. ' }[k] || '';
  return [back, ...S.db.all.filter(b => b[k]).map(b => row(b.name, b.name === S.db[k] ? 'Now' : '', () => set(b.id))), ...(k === 'habits' ? [row('Only on this Mac', S.kept === 'here' ? 'Now' : '', () => set('here'))] : []), row('None', '', () => set('')), say2(need + 'If yours is missing, give the key access to it in Notion.'), again];
}

// ---- All of it ----
const TABS = [['capture', 'Capture', 'C'], ['today', 'Today', 'T'], ['projects', 'Projects', 'P']], DAYS_ = [['day', 'Today'], ['soon', 'Coming up'], ['habits', 'Habits']];
/** The page names, left of the notch. Today opens up to hold its three parts. */
function tabs() {
  const o = mode === 'board' && card === 'today', k = t => o ? [] : [el('i', '', t)];
  return TABS.filter(t => isOn(t[0])).map(([c, name, key]) => {
    if (c === 'today' && o) { const g = box('grp', ...DAYS_.filter(d => d[0] === 'day' || isOn(d[0])).map(([s, n]) => { const b = button('', n, () => go('today', s)); b.setAttribute('aria-pressed', sub.today === s); if (s === 'day' && sub.today === 'soon') b.dataset.day = today(); return b; })); return g; }
    const on = mode === 'board' && card === c, b = button('', undefined, () => tab(on ? '' : c)); b.append(el('span', '', name), ...k(key)); b.setAttribute('aria-pressed', on); return b;
  });
}
function pageOf() {
  const e = S.events.find(e => 'part/' + e.id + '/' + e.day === openTask), t = openTask && S.tasks.find(t => t.id === (e ? e.task : openTask));
  if (t) return e ? partView(e, t) : taskView(t);
  return card === 'capture' ? capture() : card === 'projects' ? projectsPage() : card === 'focus' ? focusPage() : card === 'today' ? { day: day_, soon: soonPage, habits: habitsPage }[sub.today]() : home();
}
function settings() { return [box('fil', ...Object.entries(pages).map(([k, p]) => { const b = button('', p.name, () => set(k)); b.setAttribute('aria-pressed', page === k); return b; })), box('cd set', box('sc', ...pages[page].draw()))]; }
/** The line alone keeps its words apart from what was picked for them. */
function typed() { if (!line.value) { day = null; more.keep = more.often = null; } more.sure = false; if (mode === 'board' && line.value && !large()) write(); else draw(true); }
function draw(typing) {
  if (!S || dragging) return;
  const o = mode !== 'closed'; $('n').classList.toggle('open', o);
  if (!o) { strip(); return; }
  if (mode === 'end' && !timer?.to || mode === 'left' && /nudge|away/.test(fallen?.kind) && (!timer || timer.to) || mode === 'left' && fallen?.kind === 'away' && !timer.away) turn('board');
  if (mode === 'settings') page ||= 'mac';
  if (card && !isOn(card)) card = openTask = ''; if (!card && !hasHome()) card = 'projects'; if (sub.today !== 'day' && !isOn(sub.today)) sub.today = 'day'; if (sub.capture === '#note' && !isOn('notes')) sub.capture = 'all'; $('focus').hidden = !isOn('focus');
  if (card === 'capture' && !/^(all|#note)$/.test(sub.capture) && !S.buttons.some(b => b.toLowerCase() === sub.capture)) sub.capture = 'all';
  if (card === 'projects' && !chosen()) { const g = [grp, 'active', 'planned'].find(g => group(g).length), p = g && group(g)[0]; if (p && (g === grp || grp === 'active')) { grp = g; sub.projects = p.id; if (!notes[p.id]) readNotes(p.id); } }
  const full = /board|settings|wrap/.test(mode) || mode === 'line' && more.from, at_ = mode === 'board' ? card || 'home' : mode, w = Math.min(full ? 860 : mode === 'line' ? 560 : 460, screen.w - 40), of = chosen(), on = mode === 'line' || mode === 'end' || mode === 'board' && large();
  $('open').style.width = w + 'px'; $('open').className = 'p-' + at_ + (full ? ' full' : '') + (mode === 'line' && more.from ? ' from' : '') + (listening ? ' heard' : ''); $('gear').setAttribute('aria-pressed', mode === 'settings'); $('focus').setAttribute('aria-pressed', mode === 'board' && card === 'focus');
  $('tabs').replaceChildren(...tabs());
  $('bar').hidden = mode === 'line' || mode === 'board' && large(); $('focus').lastElementChild.previousElementSibling.hidden = !$('bar').hidden; $('ln').hidden = !on;
  $('state').textContent = line.value.trim() && mode !== 'end' ? line.value.trim().split('\n')[0] : of ? of.stage === 'idea' ? 'Add to this idea' : 'Add to ' + of.name : 'Write or speak';
  line.placeholder = listening ? 'Listening…' : mode === 'end' ? 'What got done?' : mode === 'line' && now().kind === 'habit' ? 'A habit, like “Read every day”' : 'What’s on your mind?';
  if (mode === 'line' && !more.from || mode === 'end') { line.style.height = '21px'; line.style.height = Math.min(168, Math.max(21, line.scrollHeight)) + 'px'; } else line.style.height = '';
  mirror();
  const bad = S.queue.filter(q => q.state === 'failed').length, m = $('msg'), t = S.message || (bad && !(card === 'capture' && mode === 'board') ? bad + ' not saved' : ''); m.hidden = !t || /left|end/.test(mode); m.replaceChildren(t); if (bad && !S.message) m.append(' ', button('', 'Show', () => { turn('board'); go('capture', 'all'); }));
  // A list that was scrolled stays where it was, and a field that is being written in keeps its words.
  const key = mode + card + page + sub[card] + openTask + more.pick + more.habit + !!more.hab + more.week + more.tab + (mode === 'left' ? fallen?.kind : ''), at = document.activeElement, mine = $('body').contains(at) && at.tagName === 'INPUT' && /text|password/.test(at.type) ? { name: at.getAttribute('aria-label'), v: at.value, a: at.selectionStart, b: at.selectionEnd } : null, same = draw.key === key;
  if (mine && same && composing) return;
  const keep = same ? [...$('body').querySelectorAll('.sc')].map(x => x.scrollTop) : [], menu = !!$('body').querySelector('.menu');
  $('head').replaceChildren(...(mode === 'end' ? ending() : []));
  $('body').replaceChildren(...(mode === 'end' ? endFoot() : mode === 'line' ? writing() : mode === 'left' ? reminder() : mode === 'wrap' ? [box('cd col', ...wrapUp())] : mode === 'settings' ? settings() : pageOf()).filter(Boolean));
  [...$('body').querySelectorAll('.sc')].forEach((x, i) => { if (keep[i] && menu === !!$('body').querySelector('.menu')) x.scrollTop = keep[i]; }); $('body').querySelectorAll('.fade').forEach(x => { fade(x); x.onscroll = () => fade(x); });
  if (!same) { const a = $('body').querySelector('.dy_ .at'), l = a?.parentNode; if (l) l.scrollTop = a.offsetTop - l.offsetTop - 70; } // a full day starts at what is on now
  const name = refocus || mine?.name, i = name && [...$('body').querySelectorAll('input')].find(x => x.getAttribute('aria-label') === name); if (i && (refocus || same)) { if (mine && !refocus) { i.value = mine.v; i.dispatchEvent(new Event('input')); } i.focus(); if (mine && !refocus) try { i.setSelectionRange(mine.a, mine.b); } catch (e) { } } refocus = '';
  if (more.menu && !menu) $('body').querySelector('.menu input')?.focus();
  draw.key = key; const ft = edit && $('body').querySelector('.foot'); $('ln').style.top = ft ? '56px' : ''; $('ln').style.bottom = ft ? ft.offsetHeight + 44 + 'px' : ''; // the field ends above what stands under it
  size(w, $('open').offsetHeight);
}
/** The same words behind the text field, with their day and time marked, while they will become a task. */
function mirror() { const m = $('mir'), on = mode !== 'end' && !composing && !!line.value.trim() && !edit && item().kind === 'task' && marked(m, line.value); line.classList.toggle('seen', on); m.hidden = !on; if (on) { m.style.width = line.clientWidth + 'px'; m.style.top = -line.scrollTop + 'px'; } }
line.addEventListener('scroll', () => { $('mir').style.top = -line.scrollTop + 'px'; });
let composing = false; addEventListener('compositionstart', () => { composing = true; }); addEventListener('compositionend', () => { composing = false; });
/** A session that is over: what got done, in one line. */
function ending() { return [box('rem', box('n', el('b', '', timer.name), el('small', '', `${halves(timer.from, timer.to)}, ${span(mins(timer.spent))}`)))]; }
const endFoot = () => [box('line', act('Don’t save', () => settle(false), 'soft'), el('span', 'n'), pill('Save', () => settle()))];
const halves = (a, b) => { const x = clock(new Date(a)), y = clock(new Date(b)); return (x.slice(-2) === y.slice(-2) ? x.slice(0, -3) : x) + ' to ' + y; };

// ---- What the person and the Mac do ----
line.oninput = () => { lastKey = Date.now(); if (listening) heard = -1; typed(); };
line.onkeydown = e => {
  if (e.isComposing || e.keyCode === 229) return;
  if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); save(); }
  else if (e.key === 'Tab' && !edit && mode !== 'end') { e.preventDefault(); step(place < 0 && !line.value.trim() ? e.shiftKey ? -1 : 0 : e.shiftKey ? -1 : 1); }
};
const typing_ = () => /INPUT|TEXTAREA/.test(document.activeElement?.tagName);
addEventListener('keydown', e => {
  if (e.key === 'Escape') { e.preventDefault(); escape(); return; }
  if (e.metaKey && /^[1-9]$/.test(e.key)) { e.preventDefault(); choose(e.key - 1); return; }
  // A letter goes to a page, unless something is being written.
  const c = { c: 'capture', t: 'today', p: 'projects', f: 'focus' }[e.key.toLowerCase()];
  if (c && isOn(c) && /board|settings/.test(mode) && !typing_() && !e.metaKey && !e.ctrlKey && !e.altKey) { e.preventDefault(); if (!e.repeat) tab(c); }
});
$('gear').innerHTML = ICON.gear; $('gear').onclick = () => { if (mode === 'settings') { more.done = true; mode = 'board'; draw(); } else gearOpen(); };
$('focus').insertAdjacentHTML('afterbegin', ICON.dial); $('focus').onclick = () => tab(mode === 'board' && card === 'focus' ? '' : 'focus');
function tab(k) { if (mode === 'settings') more.done = true; if (mode === 'line') more.from = false; turn('board'); go(k, { capture: 'all', today: 'day' }[k]); if (k === 'capture') line.focus(); else line.blur(); }
function gearOpen() { if (mode === 'closed') open('settings'); turn('settings'); letGo(); page ||= 'mac'; more.pick = ''; draw(); native('login', {}).then(on => { more.login = on; draw(); }); }
$('mic').innerHTML = ICON.mic; $('mic').onclick = e => { e.stopPropagation(); talk(); };
/** A click on the bar or the microphone gives the whole notch to writing. On a page it starts with what fits there. */
function write() {
  if (/settings|wrap/.test(mode)) { more.done = true; mode = 'board'; }
  if (mode !== 'board' || large()) { line.focus(); return; }
  const kind = card === 'today' ? sub.today === 'habits' ? 'habit' : 'task' : card === 'projects' ? chosen() ? 'jot' : grp === 'idea' ? 'idea' : 'project' : isOn('capture') ? '' : 'task';
  if (place < 0 && kind && !line.value.slice(1)) place = places().findIndex(p => p.kind === kind);
  mode = 'line'; more.from = true; draw(true); line.focus();
}
$('bar').onclick = write;
line.addEventListener('paste', e => link(e.clipboardData?.getData('text/plain') || ''));
$('strip').onmousedown = e => { if (e.button || e.target.closest('button')) return; e.preventDefault(); open('board'); };
document.body.onmousedown = e => {
  if (e.target === document.body || e.target === document.documentElement) { mode === 'closed' ? e.button || open('board') : close(); return; }
  if (mode === 'closed') return;
  if (more.menu && !e.target.closest('.menu,.who')) { more.menu = false; setTimeout(draw); }
  // Beside the field, a click leaves it, so that the letters work again. A card that holds the field gives it the keyboard.
  if (!e.target.closest('textarea,input,button,[role=button],[role=slider]')) { e.preventDefault(); if (e.target.closest('.hc,.wr') || mode === 'line' || mode === 'end') line.focus(); else document.activeElement?.blur(); }
};
let before = '';
/** The microphone, and its shortcut from any app: opens the notch and listens, or stops listening and keeps the words. */
function talk() {
  if (listening) { hush(); return; }
  if (/closed|left/.test(mode)) open('line'); else write();
  speak();
}
function speak() { before = line.value ? line.value.replace(/\s*$/, ' ') : ''; heard = 0; listening = true; draw(true); native('speak', { on: true }); }
async function hush() { listening = false; draw(true); await native('speak', { on: false }); }
const talkKey = () => core.s.talk ?? (core.s.hot === 2 ? 0 : 2);
/** Two shortcuts never share their keys: the other one takes those that are given up. */
function setKey(k, v) { const l = { hot: core.s.hot || 0, talk: talkKey() }, o = k === 'hot' ? 'talk' : 'hot'; core.set(o, l[o] === v ? l[k] : l[o]); core.set(k, v); keys(); }
let taken = [];
async function keys() { const ok = await native('keys', { hot: core.s.hot || 0, talk: talkKey(), places: places().length }), t = (ok || []).map(x => !x); if (String(t) !== String(taken)) { taken = t; draw(); } }

const qt = {
  ready: false,
  /** The notch, and the screen that it is on. */
  screen(s) { screen = s; const r = document.documentElement.style; r.setProperty('--nw', (s.real ? s.nw : 0) + 'px'); r.setProperty('--nh', (s.real ? s.nh : 0) + 'px'); r.setProperty('--th', Math.max(34, s.nh) + 'px'); was = [0, 0]; draw(); },
  hover, close, escape, talk,
  press() { if (/closed|left/.test(mode)) open('board'); },
  hot(i) { if (/line|settings|wrap|end/.test(mode) && (i < 0 || i === place)) close(); else if (mode === 'board') { if (large()) { if (i < 0 && document.activeElement === line) close(); else { choose(i); line.focus(); } } else { place = i; write(); } } else open('line', { place: i }); },
  key: i => choose(i),
  /** From the menu bar. Without an id it is just focus. */
  focus(id) { const x = id ? sits().find(x => x.id === id) || S.tasks.find(t => t.id === id) : null; if (x || !id) focusOn(x); },
  stop: () => stop(),
  settings: () => gearOpen(),
  heard(t, end) { if (heard < 0 || !t && !end) return; line.value = before + t; if (end) before = line.value; typed(); },
  deaf(why) { listening = false; if (why) { core.message = why; show(); } else draw(true); },
  drop(t) { if (/closed|left/.test(mode)) open('line'); else write(); link(t); line.value = (line.value.trim() ? line.value.trimEnd() + '\n' : '') + t; typed(); },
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
