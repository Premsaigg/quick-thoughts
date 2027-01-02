// What the app knows, kept in one private file. Everything a person does goes into the queue first and leaves it only when
// the captures folder or Notion has it, so nothing is lost offline or when the app closes. The same rules as the Android app's Core.
'use strict';
if (typeof require !== 'undefined') Object.assign(globalThis, require('./notion.js'));

const FILE = 'Phone captures Mac.txt'; // the Obsidian add-on reads every "Phone captures….txt" in the folder

/** The name of an event's tick in the files. A calendar gives the same event another id on each device, so its name and time stand for it. */
const markOf = e => (e.id.startsWith('cal-') ? 'cal/' + e.name.trim().toLowerCase() + '/' + e.time : e.id) + '/' + e.day;
/** 50 min, 1 h, 1 h 15 min */
const span = m => m < 60 ? m + ' min' : Math.floor(m / 60) + ' h' + (m % 60 ? ' ' + m % 60 + ' min' : '');

class Core {
  /** native: what only the Mac can do. Each answers a promise: load, save, http, key, capture, captures, calendar, alert. */
  constructor(native, changed) {
    this.native = native; this.changed = changed; this.pause = 1200;
    this.message = ''; this.saved = ''; this.refreshing = false; this.key = false;
    this.phone = []; this.marks = {}; this.mac = { allowed: false, calendars: [], events: [] };
    this.line = Promise.resolve(); this.writing = Promise.resolve();
  }
  async start() {
    let raw = '', s = {};
    try { raw = await this.native('load'); } catch (e) { await this.native('aside'); }
    // Never overwrite a file that can't be read: it may hold notes that are not saved yet.
    if (raw) try { s = JSON.parse(raw); } catch (e) { await this.native('aside'); }
    this.s = Object.assign({ queue: [], entries: [], tasks: [], projects: [], bases: [], events: [], briefs: [], jots: [], notePages: [], away: [], ticks: {}, marks: {}, finished: {}, off: [], alerts: {}, picks: {}, buttons: ['Journal', 'Thought'], cover: 0, inbox: '', draft: '', next: true, hover: true, theme: '', habits: [], ticked: {}, reminded: {}, remind: 'using', again: 0 }, s);
    // Up to 2.5 a focus session had a length. Now it counts up, and asks every so many minutes whether to go on.
    this.s.nudge ??= 30; delete this.s.minutes; delete this.s.times;
    // The first version opened by a click alone.
    if (!this.s.two) { this.s.two = true; this.s.hover = true; }
    // Version 1.5 reads a field for focus time, and has the evening nudge.
    // The brief and the sign-up reminders come on the phone, so here they start as off.
    if (!this.s.five) { this.s.five = true; this.s.looked &&= 1; this.s.alerts.wrap ??= '21:00'; delete this.s.alerts.brief; delete this.s.alerts.closing; }
    // Version 2.1 reads the lists of habits.
    if (!this.s.seven) { this.s.seven = true; this.s.looked &&= 1; } // the link of an event was not read before
    if (!this.s.eight) { this.s.eight = true; this.s.looked &&= 1; } // so that a field for sub-tasks which was added since is found at once
    // Version 2.6 shows which project a project belongs to, and comes down at the time of a task.
    if (!this.s.nine) { this.s.nine = true; this.s.looked &&= 1; this.s.alerts.task ??= 'on'; }
    if (!this.s.six) { this.s.six = true; this.s.looked &&= 1; }
    // Each Mac has a file of its own, so that two of them never write over each other.
    this.s.file ||= Object.keys(s).length ? FILE : FILE.replace('.', ' ' + Math.floor(Math.random() * 0x10000 + 0x10000).toString(16).slice(1) + '.');
    // macOS may ask the person before it hands out the key, for every new version of the app. Nothing waits for that answer.
    const hint = "macOS asks if this app may use your Notion key. Choose Always Allow.";
    const late = setTimeout(() => { this.message = hint; this.tell(); }, 1500);
    this.asking = true;
    this.asked = this.native('key', { do: 'has' }).catch(() => false).then(k => {
      clearTimeout(late); this.asking = false; if (k) this.key = true; if (this.message === hint) this.message = ''; this.tell();
    });
  }
  /** False if the Mac could not store it. */
  keep() {
    const text = JSON.stringify(this.s);
    return this.writing = this.writing.then(() => this.native('save', { text })).then(ok => { if (!ok) this.message = 'Your Mac could not store this. Is it full?'; return ok; }, () => false);
  }
  tell() { this.changed(); }
  /** One thing at a time, in order. */
  work(fn) { return this.line = this.line.then(fn).catch(e => { console.error(e); this.message = 'Something went wrong. It will be tried again.'; this.refreshing = false; this.tell(); }); }
  today() { return iso(new Date()); }

  // ---- What a person does ----

  /** kind: capture (with its folder's name as type), note (of a project), jot (a general note), task, project (or an idea), status, due, stage (of a project), event, session (focus time on a task),
   *  sort (puts a general note somewhere else), rejot (changes its words), unjot (deletes one), habit (a new one), habitset (how it goes on), habitgone or tick (a habit on a day). */
  async add(item) {
    const s = this.s, at = Date.now(), here = /^(habit|habitset|habitgone|tick)$/.test(item.kind) && this.where() === 'here';
    if (/^habit(set)?$/.test(item.kind)) item.often = Habits.oftenOf(item.often || '');
    if (item.kind === 'habit') s.alerts.habits ??= '20:30';
    Object.assign(item, { id: at + '-' + Math.floor(Math.random() * 0xffff).toString(16), at, state: 'waiting' });
    // A second change to the same thing replaces the first one if that is still waiting.
    if (['status', 'due', 'stage', 'event', 'habitset', 'tick'].includes(item.kind)) s.queue = s.queue.filter(q => q.kind !== item.kind || q.task !== item.task || item.kind === 'tick' && q.day !== item.day || q.tried);
    if (!here) s.queue.push(item); // habits that are kept on this Mac alone are done with at once
    if (item.kind === 'capture') { const d = new Date(at); s.entries.push({ id: item.id, type: item.type, created: iso(d) + 'T' + d.toTimeString().slice(0, 8), text: item.text }); }
    this.overlay(item);
    this.message = '';
    this.tell();
    const kept = this.keep();
    // A note can tick a habit by itself.
    if (item.kind === 'capture') for (const h of this.habits()) if (h.self === item.type && h.state !== 'paused' && h.today === 't') this.tick(h.id, this.today(), true, 'By itself');
    this.work(async () => { await kept; await this.flush(); });
    const ok = await kept;
    if (!ok) this.tell();
    return ok;
  }
  /** Changes a saved capture. The captures file is written again, and Obsidian's add-on takes over the new text. One that the phone or another Mac wrote comes
   *  into this Mac's file too, under the same id: of the two, the last change counts. */
  edit(id, text) {
    let e = this.s.entries.find(e => e.id === id); const q = this.s.queue.find(q => q.id === id), far = e ? null : this.phone.find(e => e.id === id);
    if (!text || !e && !far) return;
    if (far) { e = { id, type: far.type, created: far.created, text }; this.s.entries.push(e); }
    e.text = text; e.edited = Date.now(); if (q) q.text = text;
    this.s.rewrite = this.s.changed = true;
    this.sent();
  }
  /** Deletes a saved capture, also one from another device, and says so in the captures file: Obsidian's add-on removes its copy, unless that was changed there. */
  erase(id) {
    const e = this.s.entries.find(e => e.id === id) || this.phone.find(e => e.id === id);
    if (!e) return;
    (this.s.gone ||= []).push({ id, type: e.type, created: e.created, at: Date.now() });
    this.s.queue = this.s.queue.filter(q => q.id !== id); this.s.entries = this.s.entries.filter(e => e.id !== id); this.s.rewrite = true;
    this.sent();
  }
  sent() { this.message = ''; this.keep(); this.tell(); this.work(() => this.flush()); }
  finish(id, done) {
    const t = this.s.tasks.find(t => t.id === id), u = this.use('tasks');
    if (!t || done === !!t.doneOn) return;
    this.add({ kind: 'status', task: id, status: done ? u.done || 'Done' : t.status || u.first || 'Not started', done });
    // Its times in the calendar go with it.
    for (const e of this.events()) if (e.task === id && (done ? !e.done : this.s.ticks[e.id + '/' + e.day]?.by === id)) this.attend(e.id, e.day, done, id);
  }
  /** Focus time on a task: its minutes go to the task, and one line to its project's notes, or to the task's own page if it has none. Without a task it is only counted here. */
  session({ task, name, project, plan, from, to, minutes, text = '' }) {
    const day = this.today(), f = this.s.focus?.day === day ? this.s.focus : null, of = task ? this.s.projects.find(p => p.id === project)?.name || name : 'Just focus', by = { ...f?.by };
    by[of] = (by[of] || 0) + minutes;
    this.s.focus = { day, minutes: (f?.minutes || 0) + minutes, by };
    if (!task) { this.keep(); this.tell(); return; }
    return this.add({ kind: 'session', task, name, project: project || '', projectName: this.s.projects.find(p => p.id === project)?.name || '', ...(plan ? { plan } : {}), from, to, minutes, text: text.trim().replace(/\s*\n\s*/g, ' ') });
  }
  /** Moves a project to one of the stages, if its database has a status for it. */
  stage(id, stage) { const to = this.use('projects').stages?.[stage]; if (to) this.add({ kind: 'stage', task: id, status: to }); }
  /** Ticks an event for one of its days. The last day of one in Notion also sets its status there; the Mac's calendar is never changed. */
  attend(id, day, done, by) {
    const { ticks, marks } = this.s, k = id + '/' + day, was = ticks[k], e = this.s.events.find(e => e.id === id), u = this.use('events'), r = this.events().find(r => r.id === id && r.day === day), last = r?.last;
    if (done) ticks[k] = { was: !e || e.state === 'done' ? '' : e.status, ...(by ? { by } : {}) }; else delete ticks[k];
    const old = plus(this.today(), -60);
    if (r) marks[markOf(r)] = [done ? 1 : 0, Date.now()];
    for (const l of [ticks, marks]) for (const k of Object.keys(l)) if (k.replace(/.*\//, '') < old) delete l[k];
    this.s.rewrite = true; // the phone reads the ticks in this Mac's file
    this.keep();
    // A task with an open part is not finished. What was ticked along with it comes back too.
    if (!done && !by && r?.task && this.s.tasks.find(t => t.id === r.task)?.doneOn) this.finish(r.task, false);
    const to = e && last && u.status ? done ? u.done : was?.was || u.doing[0] || u.first : '';
    if (to) this.add({ kind: 'event', task: id, status: to }); else this.sent();
  }
  retry(id) { const q = this.s.queue.find(q => q.id === id); if (q) { q.state = 'waiting'; delete q.why; } this.sent(); }
  remove(id) {
    const s = this.s; s.queue = s.queue.filter(q => q.id !== id); s.entries = s.entries.filter(e => e.id !== id); s.tasks = s.tasks.filter(t => t.id !== 'new-' + id); s.habits = s.habits.filter(h => h.id !== 'new-' + id);
    this.keep(); this.tell(); this.refresh();
  }
  // ---- Habits ----

  /** Where the habits are: 'here' for this Mac alone, 'notion', or '' until the person has said it. */
  where() { return this.s.picks.habits === 'here' ? 'here' : this.use('habits').id && this.use('habitLog').id ? 'notion' : ''; }
  /** Every habit with how its last five weeks went. */
  habits() { return this.where() ? Habits.view(this.s.habits, this.s.ticked, this.today()) : []; }
  tick(id, day, on, from = 'Mac') {
    const h = this.s.habits.find(h => h.id === id);
    if (h && !!this.s.ticked[id]?.includes(day) !== on) return this.add({ kind: 'tick', task: id, name: h.name, day, on, from });
  }
  /** Makes the two lists in Notion: on a page called Habits, else beside the notes or the brief, else on any page that the key can open. */
  makeHabits() {
    return this.work(async () => {
      const n = this.notion(), p = this.s.picks;
      if (!n) return;
      try {
        await this.search(n); // they may be there already
        if (this.where() !== 'notion') {
          const a = Schema.guess(this.s.bases, 'habits'), b = Schema.guess(this.s.bases, 'habitLog');
          if (a && b) { this.pick('habitLog', b); this.pick('habits', a); return; }
          const page = (await n.pages('Habits', 'habits'))[0]?.id || p.notes || p.brief || (await n.pages('', ''))[0]?.id;
          if (!page) throw new Refused(0, 'Give the key access to a page in Notion first. The lists go there.');
          const [list, log] = await n.makeHabits(page);
          this.s.bases.push(list, log); this.s.madeHabits = Date.now();
          this.pick('habitLog', log.id); this.pick('habits', list.id);
        }
        this.message = '';
      } catch (e) { this.message = e instanceof Refused ? e.message : e.offline ? 'Could not reach Notion.' : "Notion's answer was not understood."; }
      this.tell();
    });
  }
  /** Sends the habits that were kept on this Mac to the list that was just chosen. */
  moveHabits() {
    const s = this.s, { habits, ticked } = s, at = Date.now(); s.habits = []; s.ticked = {};
    habits.forEach((h, i) => {
      const id = at + '-h' + i, q = [{ id, kind: 'habit', text: h.name, often: h.often, self: h.self, mode: h.state, made: h.made }, ...(ticked[h.id] || []).map((day, k) => ({ id: id + '-' + k, kind: 'tick', task: 'new-' + id, name: h.name, day, on: true, from: 'Mac' }))];
      for (const x of q) { s.queue.push(Object.assign(x, { at, state: 'waiting' })); this.overlay(x); }
    });
  }
  /** What stands before a general note that a person sorted. */
  sorted(i) { return { task: 'Task', idea: 'Idea', project: i.projectName }[i.into] || 'Kept'; }
  /** Makes a general note what the person says it is, writes that into its line, and takes back what the daily run made of it. Each step is kept, so a repeat goes on where it stopped. */
  async sort(n, i, again, zone) {
    const stages = this.use('projects').stages || {}, { into, text, was, to: old } = i;
    if (i.made === undefined) {
      let made = '';
      if (into === 'task') made = await n.newTask(i.short || text, i.due || '', '', '', i.at, again);
      if (into === 'idea') { made = await n.newProject(text, stages.idea || '', i.at, again, zone); this.addProject(made, text, stages.idea || ''); }
      if (into === 'project') { made = i.project; await n.addNote(made, i.when || '', text, false, again); }
      i.made = made; await this.keep();
    }
    await n.sortJot(i.note, i.block, this.sorted(i), i.time, text, i.made, into === 'project' ? i.projectName : i.short || text);
    if (was === 'Unsure') await n.dropUnder(i.note);
    if (!old || old === i.made) return;
    const t = Schema.dropped(this.use('tasks'));
    if (was === 'Task') { if (t) await n.setStatus(old, t); }
    else if (was === 'Idea') { if (stages.dropped) await n.setStage(old, stages.dropped); }
    else if (was !== 'Update' && this.s.projects.some(p => p.id === old)) await n.dropNote(old, i.said || text);
  }

  /** Shows a waiting change in the lists before Notion has it. */
  overlay(i) {
    const s = this.s, t = s.tasks.find(t => t.id === i.task);
    if (i.kind === 'status' && t) t.doneOn = i.done ? this.today() : '';
    if (i.kind === 'due' && t) { t.due = i.day; t.end = i.end || ''; }
    if (i.kind === 'session' && t && !t.sessions?.includes(i.id)) { t.minutes = (t.minutes || 0) + i.minutes; (t.sessions ||= []).push(i.id); }
    if (i.kind === 'task' && !s.tasks.some(t => t.id === 'new-' + i.id)) s.tasks.push({ id: 'new-' + i.id, name: i.text, due: i.day || '', status: '', priority: '', parent: i.parent || '', projects: i.project ? [i.project] : [] });
    if (i.kind === 'stage') { const p = s.projects.find(p => p.id === i.task); if (p) Notion.project(this.use('projects'), p, i.status); }
    if (i.kind === 'sort') { const j = s.jots.find(j => j.id === i.note); if (j) { j.type = this.sorted(i); j.to = i.made ?? (i.project || ''); j.name = i.projectName || ''; delete j.ask; } }
    if (i.kind === 'rejot') { const j = s.jots.find(j => j.id === i.note); if (j) j.text = i.text; }
    if (i.kind === 'unjot') s.jots = s.jots.filter(j => j.id !== i.note);
    if (i.kind === 'habit' && !s.habits.some(h => h.id === 'new-' + i.id)) s.habits.push({ id: 'new-' + i.id, name: i.text, often: i.often || '', self: i.self || '', state: i.mode || 'active', made: i.made || this.today() });
    if (i.kind === 'habitset') { const h = s.habits.find(h => h.id === i.task); if (h) Object.assign(h, { often: i.often, self: i.self || '', state: i.mode }); }
    if (i.kind === 'habitgone') s.habits = s.habits.filter(h => h.id !== i.task);
    if (i.kind === 'tick') { const old = plus(this.today(), -60), l = (s.ticked[i.task] || []).filter(d => d !== i.day && d >= old); s.ticked[i.task] = i.on ? [...l, i.day] : l; }
    if (i.kind === 'event') { const e = s.events.find(e => e.id === i.task); if (e) { e.status = i.status; e.state = Schema.event(this.use('events'), i.status); } }
  }

  // ---- Sending ----

  /** Sends what waits, oldest first. True if nothing is left to try again. */
  async flush() {
    let left = !await this.capture();
    const n = this.notion(), held = new Set();
    while (n) {
      // Its task may not be in Notion yet.
      const i = this.s.queue.find(q => q.state === 'waiting' && q.kind !== 'capture' && this.ready(q) && !held.has(q.id) && (!/^new-/.test(q.task || '') && !/^new-/.test(q.parent || '') || (held.add(q.id), false)));
      if (!i) break;
      const again = !!i.tried;
      try {
        i.tried = true; await this.keep();
        await this.send(n, i, again);
        this.s.queue = this.s.queue.filter(q => q.id !== i.id);
        await this.keep();
        this.message = ''; held.clear();
        this.say({ note: 'Saved to ' + i.projectName + '.', task: 'Task saved.', project: i.stage === 'idea' ? 'Idea saved.' : 'Project saved.', jot: 'Note saved.', rejot: 'Change saved.', habit: 'Habit saved.', sort: i.into === 'note' ? 'Kept as a note.' : 'Moved to ' + this.sorted(i) + '.', session: span(i.minutes) + ' saved' + (i.projectName ? '\n' + i.projectName : '.') }[i.kind] || '');
      } catch (e) {
        if (!(e instanceof Refused)) { if (!e.offline) console.error(e); if (e.offline) { left = true; this.tell(); break; } i.state = 'failed'; i.why = "Notion's answer was not understood."; }
        else { this.message = e.message; if (e.later || e.status === 401) { left = e.later; this.tell(); break; } i.state = 'failed'; i.why = e.message; }
        this.keep(); this.tell();
      }
    }
    return !left;
  }
  say(words) { this.saved = words; this.tell(); this.saved = ''; }
  async send(n, i, again) {
    const s = this.s, zone = Intl.DateTimeFormat().resolvedOptions().timeZone, at = new Date(i.at);
    if (i.kind === 'status') await n.setStatus(i.task, i.status);
    if (i.kind === 'stage') await n.setStage(i.task, i.status);
    if (i.kind === 'event') await n.setEvent(i.task, i.status);
    if (i.kind === 'due') await n.setDue(i.task, i.day, i.end);
    if (i.kind === 'task') {
      const id = await n.newTask(i.text, i.day || '', i.project || '', i.parent || '', i.at, again), was = 'new-' + i.id;
      for (const t of s.tasks) { if (t.id === was) t.id = id; if (t.parent === was) t.parent = id; }
      for (const q of s.queue) { if (q.task === was) q.task = id; if (q.parent === was) q.parent = id; }
      if (s.timer?.task === was) s.timer.task = id;
    }
    if (i.kind === 'sort') await this.sort(n, i, again, zone);
    if (i.kind === 'rejot') await n.reword(i.note, i.was, i.text);
    if (i.kind === 'unjot') await n.dropBlock(i.note);
    if (i.kind === 'habit') {
      const id = await n.newHabit({ often: i.often, self: i.self, state: i.mode || 'active' }, i.text, i.at, again), was = 'new-' + i.id;
      for (const h of s.habits) if (h.id === was) h.id = id;
      if (s.ticked[was]) { s.ticked[id] = s.ticked[was]; delete s.ticked[was]; }
      for (const q of s.queue) if (q.task === was) q.task = id;
    }
    if (i.kind === 'habitset') await n.setHabit(i.task, { often: i.often, self: i.self, state: i.mode });
    if (i.kind === 'habitgone') await n.dropPage(i.task);
    if (i.kind === 'tick') await n.tick(i.task, i.name || '', i.day, i.on, i.from);
    if (i.kind === 'project') { const st = i.stage && this.use('projects').stages?.[i.stage] || ''; this.addProject(await n.newProject(i.text, st, i.at, again, zone), i.text, st); }
    if (i.kind === 'jot') {
      await n.addJot(s.picks.notes, iso(at), clock(at), i.text, again);
      // The note is saved by now, so the list may fail: the next reading brings it.
      try { s.jots = await n.jots(s.picks.notes, this.today()); } catch (e) { }
    }
    if (i.kind === 'session') {
      const a = new Date(i.from), b = new Date(i.to), half = d => clock(d).slice(-2), range = (a, b) => (half(a) === half(b) ? clock(a).slice(0, -3) : clock(a)) + ' to ' + clock(b), date = d => d.getDate() + ' ' + MONTHS[d.getMonth()].slice(0, 3);
      // The time that was set aside for it stands beside the time it took.
      const [p, q] = (i.plan || []).map(t => t && new Date(t)), plan = p ? ', planned ' + (iso(p) === iso(a) ? '' : date(p) + ', ') + (q ? range(p, q) : clock(p)) : '';
      if (!i.noted) await n.addNote(i.project || i.task, `${date(a)} ${a.getFullYear()}, ${range(a, b)}`, span(i.minutes) + (i.project ? ' on ' + i.name : '') + plan + (i.text ? ': ' + i.text : ''), false, again);
      i.noted = true;
      if (this.use('tasks').minutes) {
        // The new sum is kept before it is sent, so that a lost answer never counts the minutes twice.
        i.sum ??= await n.minutes(i.task) + i.minutes;
        await this.keep(); await n.setMinutes(i.task, i.sum);
      }
    }
    if (i.kind === 'note') await n.addNote(i.project, `${at.getDate()} ${MONTHS[at.getMonth()].slice(0, 3)} ${at.getFullYear()}, ${clock(at)}`, i.text, false, again);
  }
  addProject(id, name, status) { const u = this.use('projects'); if (!this.s.projects.some(p => p.id === id)) this.s.projects.push(Notion.project(u, { id, name, edited: new Date().toISOString() }, status || u.first || '')); }

  /** Writes this Mac's captures file, which Obsidian's add-on reads. It holds every entry of the last 90 days, so a repeat does no harm.
   *  Older ones leave the file at the next save, but stay on this Mac, and an edit puts one back so that the add-on sees it. */
  async capture() {
    const s = this.s, wait = s.queue.filter(q => q.kind === 'capture').map(q => q.id), last = s.queue.filter(q => q.kind === 'capture').pop()?.type, { changed } = s;
    // The file is there from the start, also without a note, so that the phone app can be pointed to it.
    if (!wait.length && !s.rewrite && s.made === s.inbox || !s.inbox) return true; // without a folder it waits for the person to choose one
    s.entries = s.entries.slice(-2000);
    const since = Date.now() - 90 * 864e5, day = iso(new Date(since)), notes = s.entries.filter(e => e.created >= day || (e.edited || 0) >= since || wait.includes(e.id)).map(e => JSON.stringify(e) + '\n').join(''), gone = (s.gone || []).filter(g => g.at >= since), text = notes + (gone.length ? JSON.stringify({ gone }) + '\n' : '') + (notes && !Object.keys(s.marks).length ? '' : JSON.stringify({ ticks: s.marks }) + '\n') + this.reminds();
    delete s.rewrite; delete s.changed; // an edit made during the write sets them again
    const why = await this.native('capture', { dir: s.inbox, name: s.file, text }).catch(() => 'failed');
    if (why) {
      s.rewrite = true; if (changed) s.changed = true;
      this.message = why === 'gone' ? 'The captures folder is not there. Is Google Drive running?' : 'The captures folder did not take the note yet. It will be tried again.';
      this.keep(); this.tell();
      return false;
    }
    s.queue = s.queue.filter(q => !wait.includes(q.id)); s.made = s.inbox;
    this.keep(); this.message = '';
    this.say(wait.length ? 'Saved as ' + this.nameOf(last) + '.' : changed ? 'Change saved.' : '');
    return true;
  }
  /** Tells the phone which of the two daily reminders come on this Mac, and which came today, so that one is not heard twice. */
  reminds() {
    const s = this.s, what = ['brief', 'habits'].filter(k => s.alerts[k] && this.fits(k)), day = this.today();
    return s.remind === 'phone' || !what.length ? '' : JSON.stringify({ remind: { on: s.remind, what, rang: what.filter(k => s.rang?.[k] === day), day } }) + '\n';
  }
  /** mac, phone, or using: on the one that is in use. */
  setRemind(on) { this.s.remind = on; this.s.rewrite = true; this.sent(); }
  setInbox(dir) { this.s.inbox = dir; this.s.led = false; this.s.rewrite = this.s.entries.length > 0; this.sent(); this.look(); }
  /** What the phone, or another Mac, wrote in its own file in the same folder: notes, which are only shown here, ticks on events, and the phone's folders. */
  async look() {
    if (!this.s.inbox) return;
    const files = await this.native('captures', { dir: this.s.inbox, not: this.s.file }).catch(() => []), out = new Map(), lost = new Set(), marks = {}; let setup = null;
    for (const { name, text } of files) for (const line of text.split('\n')) {
      const mac = name.startsWith('Phone captures Mac'); let e;
      try { e = JSON.parse(line); } catch (x) { continue; }
      if (e?.id && e.type && e.created && e.text) { if (!(out.get('' + e.id)?.edited > (+e.edited || 0))) out.set('' + e.id, { id: '' + e.id, type: ('' + e.type).toLowerCase(), created: '' + e.created, text: '' + e.text, edited: +e.edited || 0, from: mac ? 'mac' : 'phone' }); }
      else if (Array.isArray(e?.gone)) for (const g of e.gone) { if (g?.id) lost.add('' + g.id); }
      else if (e?.ticks) for (const [k, m] of Object.entries(e.ticks)) { if (Array.isArray(m) && !(marks[k]?.[1] >= m[1])) marks[k] = m; }
      else if (!mac && Array.isArray(e?.setup?.folders) && !(setup?.at >= e.setup.at)) setup = e.setup;
    }
    if (files.length || !this.phone.length) { this.phone = [...out.values()]; this.lost = lost; this.marks = marks; }
    // The phone leads for the folders: this Mac takes them over, and keeps them for when the file can't be read.
    const l = (setup?.folders || []).map(n => ('' + n).trim()).filter(Boolean).slice(0, 4);
    if (l.length && !(this.s.led && l.join('\n') === this.s.buttons.join('\n'))) { this.s.buttons = l; this.s.led = true; this.keep(); }
    this.tell();
  }

  // ---- Reading ----

  refresh() {
    return this.work(async () => {
      await this.flush();
      let n = this.notion();
      if (!n) return this.tell();
      this.refreshing = true; this.tell();
      const s = this.s;
      try {
        if (!this.known()) { await this.search(n); n = this.notion(); await this.flush(); }
        let r;
        try { r = await this.read(n); }
        catch (e) {
          // A property may have a new name, or a database may be gone.
          if (e.status !== 400 && e.status !== 404) throw e;
          await this.search(n); n = this.notion(); r = await this.read(n);
        }
        // Tasks ticked today stay on show, crossed out, until tomorrow.
        for (const o of s.tasks) if (o.doneOn === this.today() && !o.id.startsWith('new-') && !r.tasks.some(t => t.id === o.id)) r.tasks.push(o);
        Object.assign(s, r, { read: Date.now() });
        s.queue.forEach(i => this.overlay(i));
        this.keep(); this.message = '';
      } catch (e) {
        if (!(e instanceof Refused) && !e.offline) console.error(e);
        this.message = e instanceof Refused ? e.message : e.offline ? 'Could not reach Notion. Showing the last list.' : "Notion's answer was not understood. Has a database changed?";
      } finally { this.refreshing = false; this.tell(); }
    });
  }
  async read(n) {
    const t = this.use('tasks'), p = this.use('projects'), { brief: page, notes } = this.s.picks, soft = e => { if (!(e instanceof Refused) || e.later || e.status === 401) throw e; };
    const r = { tasks: t.id ? await n.tasks() : [], projects: p.id ? await n.projects() : [], events: this.use('events').id ? await n.events(this.today()) : [], finished: t.id ? await n.finished() : {}, brief: null };
    if (this.where() === 'notion') { r.habits = await n.habits(); r.ticked = await n.ticked(r.habits, plus(Habits.monday(this.today()), 7 * (1 - Habits.WEEKS))); }
    r.closed = { day: this.today(), ids: n.closed || [] };
    // Without its page, the app writes the brief itself.
    if (page) try { r.brief = await n.brief(page); } catch (e) { soft(e); }
    if (notes) try { r.jots = await n.jots(notes, this.today()); } catch (e) { soft(e); }
    return r;
  }
  async calendar() { this.mac = await this.native('calendar', { from: +noon(this.today()) - 432e5, days: Day.AHEAD + 1 }).catch(() => this.mac); this.tell(); }

  // ---- Which databases ----

  /** Databases change, so the app looks again after a day, and after an hour while something is not found yet. */
  known() { const { picks: p, looked = 0 } = this.s; return Date.now() - looked < ('events' in p && 'brief' in p && 'notes' in p && 'habits' in p ? 24 : 1) * 36e5; }
  /** Asks Notion which databases the key can open. The first time, it picks the ones plainly meant. */
  async search(n) {
    const s = this.s, p = s.picks, bases = await n.bases(), briefs = await n.pages('brief', 'brief'), some = await n.pages('notes', 'note'), notes = some.length ? some : await n.pages('note', 'note');
    // A page that was chosen by its link may not be in the search yet.
    for (const [k, l, found] of [['brief', s.briefs, briefs], ['notes', s.notePages, notes]]) { const was = l.find(x => x.id === p[k]); if (was && !found.some(x => x.id === was.id)) found.push(was); }
    // The same goes for the lists of habits, for a day after the app made them.
    if (Date.now() - (s.madeHabits || 0) < 864e5) for (const k of ['habits', 'habitLog']) { const was = s.bases.find(x => x.id === p[k]); if (was && !bases.some(x => x.id === was.id)) bases.push(was); }
    for (const k of ['tasks', 'projects', 'events', 'habits', 'habitLog']) if (!(k in p) || p[k] && p[k] !== 'here' && !bases.some(b => b.id === p[k])) { const id = k.startsWith('habit') && p.habits === 'here' ? '' : Schema.guess(bases, k); if (id) p[k] = id; else delete p[k]; }
    if (!('brief' in p)) { const x = briefs.find(x => /^\W*daily brief\W*$/i.test(x.name)); if (x) p.brief = x.id; }
    if (!('notes' in p)) { const l = notes.filter(x => /^\W*notes\W*$/i.test(x.name)); if (l.length === 1) p.notes = l[0].id; }
    Object.assign(s, { bases, briefs, notePages: notes, looked: Date.now() });
    this.keep();
  }
  /** What the app uses of the chosen database for tasks, projects, events, habits or habitLog. Empty if none is chosen. */
  use(what) { const p = this.s.picks, b = this.s.bases.find(b => b.id === p[what]); return !b ? {} : what === 'habits' ? Schema.habits(b) : what === 'habitLog' ? Schema.log(b, p.habits || '') : Schema.use(b, p.projects || '', what === 'tasks' ? p : {}); }
  /** Whether the database that a waiting change needs is known. */
  ready(q) { return /^(habit|habitset|habitgone|tick)$/.test(q.kind) ? this.where() === 'notion' : { task: 'tasks', status: 'tasks', due: 'tasks', session: 'tasks', project: 'projects', stage: 'projects', note: 'projects', event: 'events' }[q.kind] ? !!this.use({ task: 'tasks', status: 'tasks', due: 'tasks', session: 'tasks', event: 'events' }[q.kind] || 'projects').id : /^(jot|sort|rejot|unjot)$/.test(q.kind) ? !!this.s.picks.notes : true; }
  /** what: tasks, projects, events, brief, notes, habits or habitLog, with an id or '' for none ('here' keeps the habits on this Mac alone); or status or due, with a property's name. */
  pick(what, v) {
    const { s } = this, p = s.picks, here = this.where() === 'here'; p[what] = v;
    if (v === 'here') delete p.habitLog;
    if (here && what === 'habits' && v && v !== 'here') this.moveHabits();
    if (what === 'tasks') { delete p.status; delete p.due; }
    if (what === 'brief') s.brief = null; else if (what === 'notes') s.jots = []; else if (what.startsWith('habit')) { if (!here) { s.habits = []; s.ticked = {}; } } else s[/projects|events/.test(what) ? what : 'tasks'] = [];
    this.message = ''; this.keep(); this.tell(); this.refresh();
  }
  /** Chooses the page for the brief or the notes by its link. */
  pickLink(what, link) {
    return this.work(async () => {
      const n = this.notion();
      if (!n) return;
      try { const p = await n.page(link), l = this.s[what === 'brief' ? 'briefs' : 'notePages']; if (!l.some(x => x.id === p.id)) l.push(p); this.pick(what, p.id); }
      catch (e) { this.message = e instanceof Refused ? e.message : 'Could not reach Notion.'; this.tell(); }
    });
  }
  /** Adds a field for focus time to the tasks database. */
  addMinutes() {
    return this.work(async () => {
      const n = this.notion();
      if (!n || !this.use('tasks').id) return;
      try { await n.addMinutes(); this.lookAgain(); } catch (e) { this.message = e instanceof Refused ? e.message : 'Could not reach Notion.'; this.tell(); }
    });
  }
  lookAgain() { this.s.looked = 0; return this.refresh(); }

  // ---- The Notion key. It stands in the Mac's keychain, and the page never gets it back ----

  notion() { return this.key ? new Notion((m, p, b) => this.http(m, p, b), this.use('tasks'), this.use('projects'), this.use('events'), this.pause).with(this.use('habits'), this.use('habitLog')) : null; }
  async http(method, path, body, key) { try { return await this.native('http', { method, path, body, key }); } catch (e) { throw Object.assign(new Error('offline'), { offline: true }); } }
  /** '' if the key works; else what is wrong. */
  async setKey(key) {
    try {
      if (!(await new Notion((m, p, b) => this.http(m, p, b, key), {}, {}, {}).bases()).length) return "The key works, but it can't open a database yet. Give it access to yours in Notion.";
      if (!await this.native('key', { do: 'set', key })) return 'Your Mac could not store the key.';
    } catch (e) { return e instanceof Refused ? e.message : e.offline ? 'Could not reach Notion.' : "Notion's answer was not understood."; }
    this.key = true; this.s.looked = 0; this.refresh();
    return '';
  }
  async forget() { await this.native('key', { do: 'forget' }); this.key = false; this.s.brief = null; this.keep(); this.tell(); }

  // ---- What the page shows ----

  nameOf(type) { return this.s.buttons.find(b => b.toLowerCase() === type) || (type || '').replace(/^./, c => c.toUpperCase()); }
  setButtons(names) {
    const seen = new Set(), l = names.map(n => n.trim()).filter(n => n && !seen.has(n.toLowerCase()) && seen.add(n.toLowerCase())).slice(0, 4);
    if (l.length) { this.s.buttons = l; this.keep(); }
    this.tell();
  }
  set(k, v) { this.s[k] = v; this.keep(); this.tell(); }

  // ---- Pages and sections that are switched off: capture with notes, today with brief, soon and habits, projects, and focus ----

  /** A section goes with its page. Nothing is deleted: it only does not show. */
  on(k) { const page = { notes: 'capture', brief: 'today', soon: 'today', habits: 'today' }[k]; return !this.s.off.includes(k) && (!page || this.on(page)); }
  /** One page always stays. */
  lone(k) { const l = ['capture', 'today', 'projects'].filter(x => this.on(x)); return l.length === 1 && l[0] === k; }
  turn(k) { if (this.lone(k)) return; const l = this.s.off; this.s.rewrite = true; this.set('off', l.includes(k) ? l.filter(x => x !== k) : [...l, k]); this.sent(); }
  /** Whether a notification belongs to something that is switched on. */
  fits(what) { return ({ event: ['today'], task: ['today'], closing: ['today'], wrap: ['today'], brief: ['brief', 'habits'], habits: ['habits'], nudge: ['capture'] }[what] || []).some(k => this.on(k)); }
  mark(e) { const k = markOf(e), a = this.s.marks[k], b = this.marks[k]; return !a || b?.[1] > a[1] ? b : a; }
  /** The events that begin after a time, without those that are ticked. */
  starts(after = Date.now()) {
    const status = !!this.use('events').status;
    return Day.starts(this.s.events, this.mac.events.filter(e => !this.s.away.includes(e.calendar)), this.s.ticks, after).filter(e => !this.mark(e)?.[0] || status && !e.id.startsWith('cal-'));
  }
  /** How long before an event its reminder comes, or 0 while it is off. */
  lead() { return this.fits('event') ? (+this.s.alerts.event || 0) * 6e4 : 0; }
  /** The events to remind of now. Each comes once, unless its time or name changes. */
  ahead(now = Date.now()) {
    const lead = this.lead(), had = this.s.reminded, l = lead ? this.starts(now).filter(e => e.starts - lead <= now && !had[e.key]) : [];
    if (!l.length) return l;
    for (const k of Object.keys(had)) if (had[k] < now) delete had[k];
    for (const e of l) had[e.key] = e.starts;
    this.keep();
    return l;
  }
  /** The tasks whose time is now, from a list of times today. Each comes once, and up to ten minutes late. */
  onTime(l, now = Date.now()) {
    const had = this.s.reminded, key = x => `task/${x.id}/${x.at}`, out = this.s.alerts.task && this.fits('task') ? l.filter(x => !x.done && x.at <= now && now - x.at < 6e5 && !had[key(x)]) : [];
    if (!out.length) return out;
    for (const x of out) had[key(x)] = x.at + 36e5;
    this.keep();
    return out;
  }
  events() {
    const l = Day.events(this.s.events, this.mac.events.filter(e => !this.s.away.includes(e.calendar)), this.s.ticks, this.today()), status = !!this.use('events').status;
    // The latest tick counts, whichever device it was made on. For the last day of an event in Notion, its status there does.
    for (const e of l) { const m = this.mark(e); if (m && !(status && e.last && !e.id.startsWith('cal-'))) e.done = !!m[0]; }
    for (const e of l) if (e.pages && e.time !== Day.WHOLE) e.task = e.pages.map(p => this.s.tasks.find(t => t.id.replace(/-/g, '') === p)?.id).find(Boolean) || '';
    return l;
  }
  projects() { const linked = !!this.use('tasks').project, now = new Date(); return this.s.projects.map(p => ({ ...p, look: Day.look(p, this.s.tasks, linked, this.s.finished, now) })); }
  /** Today's brief from Notion, or else the app's own. */
  brief() { const b = this.s.brief; return b && b.day === this.today() && b.paras.length ? b.paras : Brief.write(this.s.tasks, this.events(), this.s.events, this.projects(), this.today()); }
  /** The last 50 of each folder, from this Mac and the phone, the newest first. */
  /** The latest captures of every device. One that stands in two files shows once, as it was changed last. */
  recent() {
    const n = {}, all = new Map(), off = new Set((this.s.gone || []).map(g => g.id));
    for (const e of [...this.phone, ...this.s.entries]) if (!off.has(e.id) && !this.lost?.has(e.id) && !((all.get(e.id)?.edited || 0) > (e.edited || 0))) all.set(e.id, e);
    return [...all.values()].sort((a, b) => a.created < b.created ? 1 : -1).filter(e => (n[e.type] = (n[e.type] || 0) + 1) <= 50);
  }
  async notes(id) { const n = this.notion(); if (!n) return []; return n.notes(id); }
  /** What the evening nudge is about: today's tasks that are still open, and how many are done. */
  left() {
    const day = this.today(), open = this.s.tasks.filter(t => !t.doneOn && dayOf(t.due) === day), { closed } = this.s;
    return { open, done: new Set([...this.s.tasks.filter(t => t.doneOn === day).map(t => t.id), ...(closed?.day === day ? closed.ids : [])]).size };
  }
  view() {
    const s = this.s, t = this.use('tasks'), p = this.use('projects'), name = (l, id) => l.find(x => x.id === id)?.name || '';
    return { buttons: s.buttons, queue: s.queue, recent: this.recent(), tasks: s.tasks, projects: this.projects(), events: this.events(), others: s.events, jots: s.jots, habits: this.habits(), kept: this.where(), reminded: s.rang?.habits === this.today(), remind: s.remind, brief: this.brief(), calendars: this.mac.calendars.map(c => ({ ...c, on: !s.away.includes(c.id) })), calendar: this.mac.allowed,
      alerts: s.alerts, cover: s.cover, theme: s.theme, inbox: s.inbox, notion: this.key || !!(this.asking && s.looked), looked: !!s.looked, next: s.next, hover: s.hover, nudge: s.nudge, draft: s.draft, message: this.message, saved: this.saved, off: s.off, wrap: this.on('today') && s.wrap === this.today() && this.left().open.length ? this.left() : null, led: !!s.led, focused: s.focus?.day === this.today() ? s.focus.minutes : 0, focusBy: s.focus?.day === this.today() ? s.focus.by || {} : {}, refreshing: this.refreshing,
      db: { tasks: t.name || '', projects: p.name || '', events: this.use('events').name || '', brief: name(s.briefs, s.picks.brief), notes: name(s.notePages, s.picks.notes), habits: this.use('habits').name || '', habitLog: this.use('habitLog').name || '', minutes: t.minutes || '', due: !!t.due, sub: !!t.parent, stages: p.stages || {}, briefs: s.briefs, notePages: s.notePages,
        all: s.bases.map(b => ({ id: b.id, name: b.name, tasks: Schema.forTasks(b), events: Schema.forEvents(b), projects: true, habits: true, habitLog: Schema.forLog(b) })),
        parts: t.id ? ['status', 'due'].map(part => ({ part, value: t[part], options: Schema.fit(s.bases.find(b => b.id === t.id), part).map(x => x.name) })).filter(x => x.options.length > 1) : [] } };
  }

  // ---- Notifications ----

  /** The page shows the evening one itself, below the notch. */
  drop() { }

  /** Shows each one that is due by now and was not shown today. Up to an hour late still counts, for a Mac that slept. */
  async ring(now = new Date()) {
    if (this.s.again && now >= this.s.again) { const same = iso(new Date(this.s.again)) === iso(now); this.s.again = 0; this.keep(); if (same && Habits.today(this.habits(), true).length) this.drop(); }
    const s = this.s, day = iso(now), min = now.getHours() * 60 + now.getMinutes(), rung = s.rung ||= {};
    for (const [what, at] of Object.entries(s.alerts)) {
      if (!at || !this.fits(what) || what === 'event' || what === 'task' || rung[what] === day) continue; // those for events and tasks have no time of day of their own
      const [h, m] = at.split(':').map(Number), late = min - h * 60 - m;
      if (late < 0) continue;
      rung[what] = day; this.keep();
      if (late > 60 && what !== 'wrap') continue;
      if (what !== 'nudge') { await this.refresh(); await this.calendar(); }
      // The two of the day come on one device: here always, never, or if this Mac was used in the last ten minutes.
      if (/^(brief|habits)$/.test(what)) {
        if (s.remind === 'phone' || s.remind === 'using' && await this.native('idle').catch(() => 0) > 600) continue;
        const h = this.on('habits') ? this.habits() : [];
        if (what === 'habits' && !Habits.today(h, true).length) continue;
        (s.rang ||= {})[what] = day; s.rewrite = true; this.sent();
        if (what === 'habits') { this.drop(); continue; }
        const [title, body] = this.on('brief') ? Brief.opening(this.brief()) : ['', '']; if (title || body || this.on('brief') || Habits.morning(h)) this.native('alert', { id: what, title: title || 'Today', body: [body, Habits.morning(h)].filter(Boolean).join('\n') });
      }
      if (what === 'closing') for (const e of Day.closing(s.events, plus(day, 1), plus(day, 1))) this.native('alert', { id: 'event-' + e.id, title: 'Sign-up for ' + e.name + ' closes tomorrow', body: 'Click to open the event.' });
      // Only on a day when more is still open than done.
      if (what === 'wrap') {
        const { open, done } = this.left(), n = open.length;
        if (n > done) { this.set('wrap', day); this.native('alert', { id: what, title: `${n} of ${n + done} ${n + done === 1 ? 'task' : 'tasks'} still open`, body: 'Click to close or move them.' }); }
      }
      if (what === 'nudge') { await this.look(); if (!this.recent().some(e => e.created.startsWith(day))) this.native('alert', { id: what, title: 'Nothing written today', body: 'Click to write or speak.' }); }
    }
  }
}
if (typeof module !== 'undefined') module.exports = { Core, FILE, span };
