// What the Mac app does in Notion, and how it reads a day. The same rules as the Android app's Schema, Notion, Day and Brief.
// Days are strings such as 2026-12-24, in this Mac's time zone. No page and no window in here, so Node can test it.
'use strict';
(() => {
const pad = n => String(n).padStart(2, '0');
const iso = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const noon = day => new Date(day + 'T12:00:00');
const plus = (day, n) => { const d = noon(day); d.setDate(d.getDate() + n); return iso(d); };
const clock = d => (d.getHours() % 12 || 12) + ':' + pad(d.getMinutes()) + (d.getHours() < 12 ? ' am' : ' pm');
/** The local day of a due date, or ''. */
const dayOf = at => { if (!at) return ''; if (at.length <= 10) return at; const d = new Date(at); return isNaN(d) ? '' : iso(d); };
const timeOf = at => { if (!at || at.length <= 10) return null; const d = new Date(at); return isNaN(d) ? null : d; };
const plain = rich => (rich || []).map(r => r.plain_text || '').join('');
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** Finds out what a Notion database calls its status, due date, priority, project and parent task, or an event's date and sign-up deadline. */
const Schema = (() => {
  const CLOSED = /\b(done|completed?|finished|closed|shipped|dropped|cancell?ed|archived?)\b/i, RESTING = /paused?|on hold|someday|dropped|cancell?ed|archived?/i,
    DOING = /progress|doing|active|started/i, IDEA = /^\W*ideas?\W*$/i, GONE = /dropped|cancell?ed|archived?|rejected/i,
    MAYBE = /\b(interested|maybe|ideas?|wish ?list|tentative|consider(ing)?|to consider)\b/i, ONLINE = /^\W*(online|virtual|remote)\W*$/i, DEADLINE = /register|registration|rsvp|sign.?up|deadline|closes|\bdue\b|\bby\b/i;
  const same = (a, b) => !!a && a.replace(/-/g, '') === (b || '').replace(/-/g, '');

  /** Keeps what matters of one data source, as Notion's search returns it: {id, name, props: [{name, type, options, first, to}]}. */
  function base(ds) {
    const props = [];
    for (const [name, p] of Object.entries(ds.properties)) {
      const c = p[p.type] || {}, k = { name, type: p.type };
      if (p.type === 'relation') k.to = c.data_source_id || '';
      else if (p.type === 'select' || p.type === 'status') {
        const group = {}, groups = c.groups || []; // to-do, in progress, complete, in this order; they can be renamed
        groups.forEach((g, i) => (g.option_ids || []).forEach(id => { group[id] = i === 0 ? 'todo' : i === groups.length - 1 ? 'closed' : 'doing'; }));
        k.options = (c.options || []).map(x => ({ name: x.name, group: group[x.id] || (/^\W*not /i.test(x.name) ? 'todo' : CLOSED.test(x.name) ? 'closed' : DOING.test(x.name) ? 'doing' : 'todo') }));
        if (c.default_option) k.first = c.default_option;
      } else if (!['title', 'date', 'checkbox', 'number', 'rich_text', 'url'].includes(p.type)) continue;
      props.push(k);
    }
    return { id: ds.id, name: plain(ds.title).trim() || 'Untitled', props };
  }

  /** The properties that can play a part, the likeliest first. */
  function fit(b, part) {
    const score = p => {
      const t = p.type, n = p.name;
      switch (part) {
        case 'title': return t === 'title' ? 9 : 0;
        case 'status': return t === 'status' ? 9 : t === 'select' && /status|state|stage/i.test(n) && p.options.some(x => x.group === 'closed') ? 8 : t === 'checkbox' ? /done|complete|finished/i.test(n) ? 7 : 1 : 0;
        case 'due': return t !== 'date' ? 0 : /due|deadline/i.test(n) ? 9 : /\b(do|when|date|day)\b/i.test(n) ? 5 : 1;
        case 'date': return t !== 'date' || DEADLINE.test(n) ? 0 : /\b(event )?(date|when|day)\b/i.test(n) ? 9 : 5;
        case 'by': return t === 'date' && DEADLINE.test(n) ? 9 : 0;
        case 'place': return worded(t) && /\b(venue|place|location|where|address)\b/i.test(n) ? 9 : 0;
        case 'link': return t !== 'url' ? 0 : /link|url|join|meet|call/i.test(n) ? 9 : 5;
        case 'format': return (t === 'select' || t === 'status') && p.options.some(x => ONLINE.test(x.name)) ? 9 : 0;
        case 'minutes': return t === 'number' && /\b(focus|minutes?|mins?)\b/i.test(n) && !/estimat|\best\b|plan/i.test(n) ? 9 : 0;
        case 'priority': return (t === 'select' || t === 'status') && /priority|importance|urgency/i.test(n) ? 9 : 0;
        case 'parent': return t === 'relation' && same(p.to, b.id) && /parent/i.test(n) ? 9 : 0;
        case 'often': return worded(t) && /how often|frequency|\boften\b|repeat|schedule|\bdays\b|cadence/i.test(n) ? 9 : 0;
        case 'self': return worded(t) && /itself|\bauto/i.test(n) ? 9 : 0;
        case 'state': return !worded(t) ? 0 : /^\W*state\W*$/i.test(n) ? 9 : /status|stage/i.test(n) ? 7 : 0;
        case 'day': return t !== 'date' ? 0 : /\b(day|date|when|done)\b/i.test(n) ? 9 : 5;
        case 'from': return worded(t) && /^\W*(from|source|device)\W*$/i.test(n) ? 9 : 0;
        default: return 0;
      }
    };
    return b.props.map(p => [score(p), p]).filter(x => x[0]).sort((x, y) => y[0] - x[0]).map(x => x[1]);
  }
  const worded = t => ['select', 'status', 'rich_text'].includes(t);
  /** A database that can hold the days on which habits were done. */
  const forLog = b => fit(b, 'day').length > 0;
  const parts = (b, ...l) => { const u = { id: b.id, name: b.name, title: chosen(b, 'title')?.name || '' }; for (const k of l) { const p = chosen(b, k); u[k] = p?.name || ''; u[k + 'Kind'] = p?.type || ''; } return u; };
  /** What the app uses of the list of habits, and of the habit log: the name of each property, and its type. habit is the log's link to the list, if it has one. */
  const habits = b => parts(b, 'often', 'self', 'state');
  const log = (b, list) => ({ ...parts(b, 'day', 'from'), habit: b.props.filter(p => p.type === 'relation' && same(p.to, list)).pop()?.name || '' });
  /** The status for a task that turned out to be none, or ''. */
  const dropped = u => (u.closed || []).find(c => GONE.test(c)) || '';
  const forTasks = b => fit(b, 'status').length > 0, forEvents = b => fit(b, 'date').length > 0;
  const chosen = (b, part, pick) => { const l = fit(b, part); return l.find(p => p.name === pick) || l[0]; };

  /** What the Notion code needs: the name of each property, and which statuses mean open, in progress and closed. */
  function use(b, projects, picks) {
    const st = chosen(b, 'status', picks.status), group = g => (st?.options || []).filter(x => x.group === g).map(x => x.name);
    let closed = group('closed'), todo = group('todo'), done = closed.find(n => /done|complete|finished|attended|went/i.test(n)) || closed[0] || '';
    // An idea is not a project yet, so a new project never starts as one.
    let first = st?.first || todo.find(n => !IDEA.test(n)) || todo[0] || '';
    if (st?.type === 'checkbox') { done = 'Done'; first = 'Not started'; closed = [done]; }
    const rel = b.props.filter(p => p.type === 'relation' && same(p.to, projects)), pr = chosen(b, 'priority'), pl = chosen(b, 'place'), fo = chosen(b, 'format'), name = p => p?.name || '';
    return { id: b.id, name: b.name, title: name(chosen(b, 'title')), status: name(st), kind: st?.type || '', closed, doing: group('doing'), order: (st?.options || []).map(x => x.name), done, first,
      due: name(chosen(b, 'due', picks.due)), priority: name(pr), priorityKind: pr?.type || '', project: name(rel.filter(p => /project/i.test(p.name)).pop() || rel[0]), parent: name(chosen(b, 'parent')), minutes: name(chosen(b, 'minutes')),
      date: name(chosen(b, 'date')), by: name(chosen(b, 'by')), place: name(pl), placeKind: pl?.type || '', link: name(chosen(b, 'link')), format: name(fo), formatKind: fo?.type || '', stages: stages(st, done, first) };
  }
  /** The four stages of a project, an idea before them, and dropped, each with the status that the database has for it. One without a status is left out. */
  function stages(st, done, first) {
    const to = {};
    if (!st) return to;
    if (st.type === 'checkbox') return { active: first, finished: done };
    for (const { name: n, group: g } of st.options) {
      const k = g === 'closed' ? GONE.test(n) ? 'dropped' : '' : IDEA.test(n) ? 'idea' : /paused?|on hold/i.test(n) ? 'paused' : RESTING.test(n) ? '' : g === 'doing' ? 'active' : 'planned';
      if (k && (!to[k] || k === 'planned' && n === first)) to[k] = n;
    }
    if (done) to.finished = done;
    return to;
  }
  /** Which of the four, or idea, a status belongs to. */
  const stage = (u, s) => (u.closed || []).includes(s) ? 'finished' : IDEA.test(s) ? 'idea' : RESTING.test(s) ? 'paused' : (u.doing || []).includes(s) || u.kind === 'checkbox' ? 'active' : 'planned';
  /** What a status says of an event: done, skip, maybe (not decided yet) or open. */
  const event = (u, s) => !s ? 'open' : s === u.done ? 'done' : (u.closed || []).includes(s) ? 'skip' : MAYBE.test(s) ? 'maybe' : 'open';
  /** A paused or finished project is folded away. */
  const old = (u, s) => (u.closed || []).includes(s) || RESTING.test(s);

  /** The database that is plainly meant for tasks, projects or events, or '' if a person has to say. */
  function guess(bases, what) {
    if (what.startsWith('habit')) { const l = bases.filter(b => what === 'habits' ? /^\W*(my |all )?habits?( list)?\W*$/i.test(b.name) : /\bhabits?\b.*\b(log|entries|history|check-?ins?)\b/i.test(b.name) && forLog(b)); return l.length === 1 ? l[0].id : ''; }
    const words = { tasks: [/^\W*(my |all )?(tasks?|to-?dos?|to do( list)?)\W*$/i, /\btasks?\b|to-?do/i], events: [/^\W*(my |all )?events?\W*$/i, /\bevents?\b/i], projects: [/^\W*(my |all )?projects?\W*$/i, /\bprojects?\b/i] }[what];
    const fits = b => what === 'tasks' ? forTasks(b) : what !== 'events' || forEvents(b);
    for (const w of words) { const l = bases.filter(b => fits(b) && w.test(b.name)); if (l.length === 1) return l[0].id; if (l.length) return ''; }
    return '';
  }
  /** 0 is high. Unknown words stand between medium and low. */
  const rank = (p = '') => /urgent|immediate|critical|asap|highest|\bp0\b/i.test(p) ? -1 : /lowest|low|minor|\bp[3-9]\b/i.test(p) ? 3 : /high|\bp1\b/i.test(p) ? 0 : /medium|normal|\bp2\b/i.test(p) ? 1 : 2;
  /** The link to join by: that of a video call, or of an event that says it is online. */
  const join = (link, format) => /^https?:\/\//i.test(link) && (ONLINE.test(format) || /^https:\/\/(meet\.google\.com\/[a-z]|([a-z0-9-]+\.)?zoom\.us\/(j|my|w)\/|teams\.(microsoft|live)\.com\/(l\/)?meet|[a-z0-9-]+\.webex\.com\/)/i.test(link)) ? link : '';
  return { join, base, fit, forTasks, forEvents, forLog, habits, log, dropped, use, stage, event, old, guess, rank };
})();

/**
 * What a habit asks of a week, and how it went. A habit is {id, name, often, self, state, made}: often in words such as "Every day", "Weekdays", "3 a week"
 * or "Mon Wed"; self is the folder whose notes tick it, or ''; state is active, formed (second nature) or paused; made is the day it was added. Weeks start on Monday.
 * The same rules as the Android app's Habits.
 */
const Habits = (() => {
  const WEEKS = 5;
  const SHORT = ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'], LONG = ['Mondays','Tuesdays','Wednesdays','Thursdays','Fridays','Saturdays','Sundays'], TIMES = '([1-7]|once|twice|three|four|five|six|seven) *(?:times|x|days)? *(?:a|per|every|each|/) *week';
  /** {days: seven yes or no, Monday first, times: how many a week on any days, or 0}. */
  function planOf(often){
    const w=often.toLowerCase(), m=w.match(new RegExp('\\b'+TIMES)), days=Array(7).fill(false);
    const times=m?+m[1]||['once','twice','three','four','five','six','seven'].indexOf(m[1])+1:/^\s*(weekly|every week)\s*$/.test(w)?1:0;
    if(times&&times<7)return{days,times};
    if(!times){if(w.includes('weekday'))days.fill(true,0,5);if(w.includes('weekend'))days.fill(true,5);for(const d of w.matchAll(/\b(mon|tue|wed|thu|fri|sat|sun)/g))days[SHORT.findIndex(x=>x.toLowerCase()===d[1])]=true}
    if(!days.some(Boolean))days.fill(true);
    return{days,times:0};
  }
  /** The same thing in the app's own words. */
  function oftenOf(words){
    const{days:d,times}=planOf(words), l=d.map((on,i)=>on?i:-1).filter(i=>i>=0), n=l.length;
    return times?times===1?'Once a week':times+' a week':n===7?'Every day':n===5&&!d[5]&&!d[6]?'Weekdays':n===2&&d[5]&&d[6]?'Weekends':n===1?LONG[l[0]]:l.map(i=>SHORT[i]).join(' ');
  }
  /** Reads how often from the start or the end of a habit's words: "Read ten pages every day" is "Read ten pages", every day. */
  function routine(words){
    const D='(?:mon|tues?|wed(?:nes)?|thu(?:rs?)?|fri|sat(?:ur)?|sun)(?:day)?s?', P=`(?:every ?day|daily|each day|(?:on |every )?weekdays?|(?:on |every )?weekends?|weekly|every week|${TIMES.replace('(','(?:')}|(?:on |every )${D}(?:(?:,? and |, ?| )${D})*|${D}(?:(?:,? and |, ?| )${D})+|${D.replace('s?','s')})`;
    const all=words.trim(), m=all.match(new RegExp(`^([\\s\\S]*?\\S)[ ,]+(${P})[.!]?$`,'i')), r=m||(x=>x&&[x[0],x[2],x[1]])(all.match(new RegExp(`^(${P})[ ,:]+([\\s\\S]*\\S)$`,'i')));
    return r?{text:m?r[1]:r[1][0].toUpperCase()+r[1].slice(1),often:oftenOf(r[2])}:{text:all,often:''};
  }
  const monday = day => plus(day, -((noon(day).getDay() + 6) % 7));
  /** One week, a letter for each day: x done, X done today, t still open today, o missed, f to come, . not that day. */
  function week(p, from, done, made, today) {
    const l = Array.from({ length: 7 }, (_, i) => plus(from, i)), k = l.filter(d => done.has(d)).length;
    return l.map((d, i) => done.has(d) ? d === today ? 'X' : 'x' : !(p.times ? d === today && k < p.times : p.days[i]) ? '.' : d === today ? 't' : d > today ? 'f' : made && d < made ? '.' : 'o').join('');
  }
  /** What every page shows of the habits: the habit with n (times this week), k (done), today (x done, t open, '' not today), sub, and weeks, the present one last. */
  const view = (habits, ticked, today) => habits.map(h => {
    const p = planOf(h.often || ''), done = new Set(ticked[h.id]), from = Array.from({ length: WEEKS }, (_, i) => plus(monday(today), 7 * (i + 1 - WEEKS))), weeks = from.map(m => week(p, m, done, h.made, today));
    const now = weeks[WEEKS - 1], k = now.replace(/[^x]/gi, '').length, n = p.times || p.days.filter(Boolean).length, t = now[(noon(today).getDay() + 6) % 7], often = oftenOf(h.often || '');
    return { ...h, often, n, k: Math.min(k, n), today: t === 'X' ? 'x' : t === 't' ? 't' : '', sub: !p.times && n === 1 ? often : k + ' of ' + n, weeks, from };
  });
  /** The habits in the ring and in the reminders: today's, without those that are second nature. open: only the ones left. */
  const today = (view, open) => view.filter(h => h.state === 'active' && (open ? h.today === 't' : h.today));
  const names = l => l.map((h, i) => (i ? i === l.length - 1 ? ' and ' : ', ' : '') + h.name).join('');
  const morning = view => { const l = today(view, true); return l.length ? 'Habits today: ' + names(l) + '.' : ''; };
  const state = w => /second nature|formed|automatic/i.test(w) ? 'formed' : /paused?|on hold|stopped|archived?|dropped|done/i.test(w) ? 'paused' : 'active';
  const stateOf = s => s === 'formed' ? 'Second nature' : s === 'paused' ? 'Paused' : 'Active';
  /** The folder in "With a Journal note", or ''. */
  const self = w => (w.match(/^\W*with an? (.+?) note\W*$/i) || ['', ''])[1].toLowerCase();
  return { WEEKS, SHORT, LONG, planOf, oftenOf, routine, monday, view, today, names, morning, state, stateOf, self };
})();

/** Notion said no. Trying again without a change will not help, unless later is set. */
class Refused extends Error { constructor(status, why) { super(why); this.status = status; this.later = status === 409 || status === 429 || status >= 500; } }

class Notion {
  /** send(method, path, body) answers {status, body}, and throws without a connection. tasks, projects and events are as Schema.use returns them, or empty. */
  constructor(send, tasks, projects, events, pause = 1200) { Object.assign(this, { send, tasks_: tasks, projects_: projects, events_: events, pause }); }

  /** habits and log as Schema.habits and Schema.log return them, or empty. */
  with(habits, log) { return Object.assign(this, { habits_: habits, log_: log }); }

  async call(method, path, body) {
    const r = await this.send(method, path, body === undefined ? null : JSON.stringify(body)), s = r.status;
    if (s >= 200 && s < 300) return JSON.parse(r.body);
    throw new Refused(s, s === 401 ? 'Notion did not accept the key.' : s === 403 ? 'The Notion key may not do this. Check its permissions in Notion.' : s === 404 ? "Notion can't find this page. Check that the key has access to it."
      : s === 429 ? 'Notion is busy.' : s >= 500 ? 'Notion is not answering.' : 'Notion refused this.');
  }

  /** Every database that the key can open, as Schema keeps it. */
  async bases() {
    const out = [], q = { filter: { property: 'object', value: 'data_source' }, page_size: 100 };
    for (;;) {
      const r = await this.call('POST', 'search', q);
      for (const x of r.results) if (!x.in_trash && x.title) out.push(Schema.base(x));
      if (!r.has_more || out.length >= 400) return out;
      q.start_cursor = r.next_cursor;
    }
  }
  async query(source, filter, sorts, max) {
    const all = [], q = { page_size: Math.min(100, max) };
    if (filter) q.filter = filter;
    if (sorts) q.sorts = sorts;
    for (;;) {
      const r = await this.call('POST', 'data_sources/' + source + '/query', q);
      all.push(...r.results);
      if (!r.has_more || all.length >= max) return all;
      q.start_cursor = r.next_cursor;
    }
  }

  /** Every open task: {id, name, due, end, status, doing, priority, projects, parent, minutes, edited}. doing: in progress, in a list that has no days; one that has them says by its day what is for today. due keeps the time if it has one, and end is when its time is over, if it says so. */
  async tasks() {
    const u = this.tasks_, open = u.kind === 'checkbox' ? [{ property: u.status, checkbox: { equals: false } }] : u.closed.map(c => ({ property: u.status, [u.kind]: { does_not_equal: c } }));
    return (await this.query(u.id, open.length ? { and: open } : null, u.due ? [{ property: u.due, direction: 'ascending' }] : null, 500)).map(p => this.task(p));
  }
  task(page) {
    const u = this.tasks_, st = state(page, u);
    return { id: page.id, name: titled(page, u) || 'Untitled', due: value(page, u.due).date?.start || '', end: timeOf(value(page, u.due).date?.end) ? value(page, u.due).date.end : '', status: st, doing: !u.due && u.doing.includes(st), priority: value(page, u.priority)[u.priorityKind]?.name || '',
      projects: links(page, u.project), parent: links(page, u.parent)[0] || '', minutes: value(page, u.minutes).number || 0, edited: page.last_edited_time || '' };
  }
  /** Every project: {id, name, parent, status, stage, old, order, edited}. parent is the project that it is a part of, or ''. */
  async projects() {
    const u = this.projects_, out = [];
    for (const x of await this.query(u.id, null, null, 500)) { const name = titled(x, u); if (name) out.push(Notion.project(u, { id: x.id, name, parent: links(x, u.parent)[0] || '', edited: x.last_edited_time || '' }, state(x, u))); }
    return out;
  }
  /** Gives a project its status, and what follows from it: stage, old (folded away) and order. */
  static project(u, p, status) {
    const old = Schema.old(u, status), at = Math.max(0, (u.order || []).indexOf(status)), stage = Schema.stage(u, status);
    return Object.assign(p, { status, old, stage, order: old ? 10 + at : stage === 'active' ? 0 : 1 });
  }
  /** When a task of each project was last finished, from the latest hundred: {project: time}. closed: the tasks among them that changed today. */
  async finished() {
    const u = this.tasks_, to = {}, today = iso(new Date());
    this.closed = [];
    if (!u.closed.length) return to;
    const any = u.kind === 'checkbox' ? [{ property: u.status, checkbox: { equals: true } }] : u.closed.map(c => ({ property: u.status, [u.kind]: { equals: c } }));
    for (const p of await this.query(u.id, { or: any }, [{ timestamp: 'last_edited_time', direction: 'descending' }], 100)) {
      if (dayOf(p.last_edited_time) === today) this.closed.push(p.id);
      for (const id of links(p, u.project)) to[id] ??= p.last_edited_time || '';
    }
    return to;
  }
  /** Events of the coming weeks, those still running, and those whose sign-up is still open: {id, name, start, end, status, state, by, place, join}. join is the link of one that is online. */
  async events(today) {
    const u = this.events_, on = (property, k, day) => ({ property, date: { [k]: day } });
    // Notion compares the first day of an event, so one that began up to a month ago is asked for too.
    const soon = { and: [on(u.date, 'on_or_after', plus(today, -31)), on(u.date, 'on_or_before', plus(today, 90))] };
    return (await this.query(u.id, u.by ? { or: [soon, on(u.by, 'on_or_after', today)] } : soon, [{ property: u.date, direction: 'ascending' }], 300)).map(p => {
      const d = value(p, u.date).date, is = u.kind ? state(p, u) : '';
      return { id: p.id, name: titled(p, u) || 'Untitled', start: d?.start || '', end: d?.end || '', status: is, state: Schema.event(u, is), by: value(p, u.by).date?.start || '', place: said(p, u.place, u.placeKind), join: Schema.join(value(p, u.link).url || '', said(p, u.format, u.formatKind)) };
    });
  }

  /** What Notion finds for query, of which pages with this word in their name count. Entries of a database are left out. */
  async pages(query, word) {
    const x = (await this.call('POST', 'search', { query, filter: { property: 'object', value: 'page' }, page_size: 50 })).results;
    return x.filter(p => !p.in_trash && named(p).toLowerCase().includes(word) && !p.parent?.data_source_id).slice(0, 20).map(p => ({ id: p.id, name: named(p) }));
  }
  /** The page behind a pasted link: {id, name}. Notion's search lists a page only some time after the key got access to it; this finds it at once. */
  async page(link) {
    const id = idIn(link.trim().toLowerCase());
    if (!id) throw new Refused(0, 'This is not a link to a Notion page.');
    const p = await this.call('GET', 'pages/' + id);
    return { id: p.id, name: named(p) || 'Untitled' };
  }
  /** The text of a brief: {day, paras: [[{t, id}]]}. A run has an id if it links to a page. The first line can be the day, as 2026-12-26; else it is the day of the last change. */
  async brief(page) {
    const paras = [];
    let day = '', edited = '';
    for (const b of await this.children(page)) {
      const rich = b[b.type]?.rich_text, all = plain(rich).trim();
      if (!all || paras.length >= 12) continue;
      if ((b.last_edited_time || '') > edited) edited = b.last_edited_time;
      if (!paras.length && !day && /^\d{4}-\d\d-\d\d$/.test(all)) { day = all; continue; }
      paras.push(rich.map(r => { const run = { t: r.plain_text || '' }, id = to(r); if (id) run.id = id; else if (r.annotations?.bold) run.named = true; return run; })); // bold: the name of something without a page
    }
    return { day: day || (edited ? iso(new Date(edited)) : ''), paras };
  }

  // ---- General notes: one page, a heading for each day with the newest on top, and a line for each note ----

  /** The latest notes: {id, kind, day, type, time, text, to, name, ask}. type is empty until the note is sorted; to is the page of what it became, and name its name. ask: what the daily run could not decide. */
  async jots(page, today) {
    const out = [];
    let day = '', asked = 0;
    for (const b of await this.children(page, 300)) {
      const d = headingDay(b, today);
      if (d) { day = d; continue; }
      const rich = (b.type || '').startsWith('heading_') ? null : b[b.type]?.rich_text;
      if (!plain(rich).trim()) continue;
      // The link at the end is what the note became. Its name is not part of the note.
      let end = rich.length;
      while (end > 0 && !(rich[end - 1].plain_text || '').trim()) end--;
      let id = end > 1 ? to(rich[end - 1]) : '', away = false, all = plain(rich.slice(0, end)).trim();
      const before = all.slice(0, Math.max(0, all.length - (rich[end - 1].plain_text || '').trim().length)).trim();
      if (id && before.endsWith('→')) { all = before.slice(0, -1).trim(); } else if (end > 1 && before.endsWith('→') && rich[end - 1].href) { all = before.slice(0, -1).trim(); away = true; id = ''; } else id = '';
      const m = all.match(/^(?:([^·]{1,40}) · )?(\d{1,2}:\d\d [ap]m)(?: ·)? ([\s\S]*)$/);
      out.push({ day, type: m?.[1]?.trim() || '', time: m ? m[2] : '', text: m ? m[3].trim() : all, to: id, id: b.id || '', kind: b.type || '', name: id || away ? rich[end - 1].plain_text.trim() : '' });
      if (m?.[1] === 'Unsure' && b.has_children && asked++ < 5) { const under = await this.children(b.id, 1); if (under.length) out[out.length - 1].ask = wordsOf(under[0]).trim(); }
    }
    return out;
  }
  /** Adds a note under the heading of its day. A new day gets its heading above the older ones. */
  async addJot(page, day, time, words, again) {
    const all = await this.children(page), line = item([{ type: 'text', text: { content: time }, annotations: { color: 'gray' } }, ...text(' ' + words)]);
    let above = '';
    for (let i = 0; i < all.length; i++) {
      const d = headingDay(all[i], day);
      if (!d || d > day) { above = all[i].id; continue; }
      if (d < day) break;
      if (again) for (let k = i + 1; k < all.length && !headingDay(all[k], day); k++) if (wordsOf(all[k]).endsWith(time + ' ' + words)) return;
      return this.put(page, [line], all[i].id);
    }
    const n = noon(day);
    return this.put(page, [{ type: 'heading_3', heading_3: { rich_text: text(`${DAYS[n.getDay()]}, ${n.getDate()} ${MONTHS[n.getMonth()]} ${n.getFullYear()}`) } }, line], above);
  }
  /** Writes a general note's line again, sorted as type. to and name: what it became, or '' for one that stays a note. */
  sortJot(block, kind, type, time, words, to, name) {
    const rich = [{ type: 'text', text: { content: type }, annotations: { bold: true } }, { type: 'text', text: { content: ' · ' } }];
    if (time) rich.push({ type: 'text', text: { content: time }, annotations: { color: 'gray' } });
    rich.push(...text((time ? ' ' : '') + words + (to ? ' → ' : '')));
    if (to) rich.push({ type: 'text', text: { content: name.slice(0, 1900), link: { url: 'https://www.notion.so/' + to.replace(/-/g, '') } } });
    return this.call('PATCH', 'blocks/' + block, { [kind || 'bulleted_list_item']: { rich_text: rich } });
  }
  /** Changes the words of a general note. What stands before them, such as its time, and the link after them stay. */
  async reword(block, was, words) {
    const b = await this.call('GET', 'blocks/' + block), rich = b[b.type]?.rich_text || [], all = plain(rich), at = all.lastIndexOf(was);
    if (at < 0) { if (all.includes(words)) return; throw new Refused(400, 'This note was changed in Notion, so its words there stay.'); }
    const part = (from, to) => { const out = []; let k = 0; for (const r of rich) { const t = r.plain_text || '', a = Math.max(0, from - k), z = Math.min(t.length, to - k); k += t.length; if (a >= z) continue; out.push(r.type === 'text' ? { type: 'text', text: { content: t.slice(a, z), ...(r.text?.link ? { link: r.text.link } : {}) }, annotations: r.annotations } : { type: r.type, [r.type]: r[r.type], annotations: r.annotations }); } return out; };
    return this.call('PATCH', 'blocks/' + block, { [b.type]: { rich_text: [...part(0, at), ...text(words), ...part(at + was.length, all.length)] } });
  }
  async gone(method, path, body) { try { await this.call(method, path, body); } catch (e) { if (e.status !== 404) throw e; } }
  dropBlock(block) { return this.gone('DELETE', 'blocks/' + block); }
  /** Deletes what stands under a line, such as the daily run's question. */
  async dropUnder(block) { for (const b of await this.children(block, 20)) await this.dropBlock(b.id); }
  /** Takes a note away from a project's page, if a line there ends with exactly these words. */
  async dropNote(project, words) {
    const s = await this.spot(project), b = s?.under.find(b => { const t = wordsOf(b).trim(); return t === words || t.endsWith(' ' + words) && /^\d{1,2} \w{3} \d{4}.{0,14}$/.test(t.slice(0, -words.length - 1)); });
    if (b) await this.dropBlock(b.id);
  }

  // ---- Habits: a list of them, and a log with an entry for each day on which one was done ----

  /** Every habit, the oldest first: {id, name, often, self, state, made}. */
  async habits() {
    const u = this.habits_;
    return (await this.query(u.id, null, [{ timestamp: 'created_time', direction: 'ascending' }], 100)).map(p => ({ id: p.id, name: titled(p, u), often: said(p, u.often, u.oftenKind), self: Habits.self(said(p, u.self, u.selfKind)), state: Habits.state(said(p, u.state, u.stateKind)), made: p.created_time ? iso(new Date(p.created_time)) : '' })).filter(h => h.name);
  }
  /** The days on which each habit was done since a day: {habit: [day]}. An entry without a link counts for the habit of its name. */
  async ticked(all, since) {
    const u = this.log_, to = {};
    for (const p of await this.query(u.id, { property: u.day, date: { on_or_after: since } }, null, 1000)) {
      const day = value(p, u.day).date?.start?.slice(0, 10), id = this.owner(p, all);
      if (day && id && !(to[id] ??= []).includes(day)) to[id].push(day);
    }
    return to;
  }
  owner(entry, all) { const name = titled(entry, this.log_).toLowerCase(); return links(entry, this.log_.habit)[0] || all.find(h => h.name.trim().toLowerCase() === name)?.id || ''; }
  habit(h) {
    const u = this.habits_, p = {}, put = (k, words) => { if (u[k]) p[u[k]] = told(u[k + 'Kind'], words); };
    put('often', h.often || ''); put('self', h.self ? 'With a ' + h.self[0].toUpperCase() + h.self.slice(1) + ' note' : ''); put('state', Habits.stateOf(h.state));
    return p;
  }
  async newHabit(h, name, at, again) {
    const u = this.habits_;
    if (again) { const was = await this.find(u, name, at); if (was) return was; }
    return (await this.call('POST', 'pages', { parent: { type: 'data_source_id', data_source_id: u.id }, properties: { ...this.habit(h), [u.title]: { title: text(name) } } })).id;
  }
  setHabit(id, h) { return this.call('PATCH', 'pages/' + id, { properties: this.habit(h) }); }
  /** Moves a habit to Notion's trash. Its days stay in the log. */
  dropPage(id) { return this.gone('PATCH', 'pages/' + id, { in_trash: true }); }
  /** Makes the log say that a habit was done on a day, or was not. A repeat does no harm, and neither does a tick on another device. */
  async tick(id, name, day, on, from) {
    const u = this.log_, l = (await this.query(u.id, { property: u.day, date: { equals: day } }, null, 200)).filter(p => this.owner(p, [{ id, name }]) === id);
    if (!on) for (const p of l) await this.dropPage(p.id);
    if (!on || l.length) return;
    const p = { [u.title]: { title: text(name) }, [u.day]: { date: { start: day } } };
    if (u.habit) p[u.habit] = { relation: [{ id }] };
    if (u.from) p[u.from] = told(u.fromKind, from);
    await this.call('POST', 'pages', { parent: { type: 'data_source_id', data_source_id: u.id }, properties: p });
  }
  /** Makes the two lists on a page that the key can open. Answers both as Schema keeps them. */
  async makeHabits(page) {
    const options = (...l) => ({ select: { options: l.map(([name, color]) => ({ name, color })) } });
    const make = async (name, properties) => { const d = await this.call('POST', 'databases', { parent: { type: 'page_id', page_id: page }, title: text(name), is_inline: true, initial_data_source: { properties } }); return Schema.base(await this.call('GET', 'data_sources/' + d.data_sources[0].id)); };
    const list = await make('Habits', { Name: { title: {} }, 'How often': options(['Every day', 'blue'], ['Weekdays', 'green'], ['3 a week', 'yellow']), 'Ticks itself': options(['With a Journal note', 'purple']), State: options(['Active', 'green'], ['Second nature', 'blue'], ['Paused', 'gray']) });
    return [list, await make('Habit log', { Name: { title: {} }, Day: { date: {} }, Habit: { relation: { data_source_id: list.id, type: 'single_property', single_property: {} } }, From: options(['Phone', 'blue'], ['Mac', 'gray'], ['By itself', 'purple']) })];
  }

  /** Puts blocks after another one, or at the top. */
  put(page, children, after) { return this.call('PATCH', 'blocks/' + page + '/children', { children, position: after ? { type: 'after_block', after_block: { id: after } } : { type: 'start' } }); }

  set(id, name, v) { return this.call('PATCH', 'pages/' + id, { properties: { [name]: v } }); }
  setStatus(id, to) { return this.set(id, this.tasks_.status, status(this.tasks_, to)); }
  setStage(id, to) { return this.set(id, this.projects_.status, status(this.projects_, to)); }
  setEvent(id, to) { return this.set(id, this.events_.status, status(this.events_, to)); }
  setDue(id, day, end) { return this.set(id, this.tasks_.due, { date: day ? { start: day, ...(end ? { end } : {}) } : null }); }

  /** The minutes that a task has so far. */
  async minutes(id) { return value(await this.call('GET', 'pages/' + id), this.tasks_.minutes).number || 0; }
  setMinutes(id, n) { return this.set(id, this.tasks_.minutes, { number: n }); }
  /** Gives the tasks database a field for focus time. */
  addMinutes() { return this.call('PATCH', 'data_sources/' + this.tasks_.id, { properties: { Minutes: { type: 'number', number: { format: 'number' } } } }); }

  /** Makes a task. After a lost connection (again), it first looks for the one it may have made. */
  async newTask(name, day, project, parent, at, again) {
    const u = this.tasks_;
    if (again) { const was = await this.find(u, name, at); if (was) return was; }
    const p = { [u.title]: { title: text(name) } };
    if (u.first) p[u.status] = status(u, u.first);
    if (day && u.due) p[u.due] = { date: { start: day } };
    if (project && u.project) p[u.project] = { relation: [{ id: project }] };
    if (parent && u.parent) p[u.parent] = { relation: [{ id: parent }] };
    return (await this.call('POST', 'pages', { parent: { type: 'data_source_id', data_source_id: u.id }, properties: p })).id;
  }
  /** Makes a project, from the database's own template if it has one. st: '' for the usual first one. */
  async newProject(name, st, at, again, zone) {
    const u = this.projects_, first = st || u.first;
    if (again) { const was = await this.find(u, name, at); if (was) { if (st) await this.setStage(was, st); return was; } }
    const p = { [u.title]: { title: text(name) } }, body = { parent: { type: 'data_source_id', data_source_id: u.id }, properties: p };
    if (first) p[u.status] = status(u, first);
    const template = ((await this.call('GET', 'data_sources/' + u.id + '/templates')).templates || []).some(t => t.is_default);
    if (template) body.template = { type: 'default', timezone: zone };
    const made = (await this.call('POST', 'pages', body)).id;
    // The template comes a moment later and can bring its own status, so another one is set again after it.
    if (template && st) { for (let k = 0; k < 5 && !(await this.children(made, 1)).length; k++) await this.wait(); await this.setStage(made, st); }
    return made;
  }
  wait() { return new Promise(r => setTimeout(r, this.pause)); }
  async find(u, name, at) {
    // Notion rounds created times down to the minute.
    const since = new Date(at - 120000).toISOString();
    return (await this.query(u.id, { and: [{ property: u.title, title: { equals: name } }, { timestamp: 'created_time', created_time: { on_or_after: since } }] }, null, 1))[0]?.id;
  }

  async children(id, max = 1000) {
    const all = [];
    for (let next = ''; ;) {
      const r = await this.call('GET', 'blocks/' + id + '/children?page_size=100' + (next && '&start_cursor=' + next));
      all.push(...r.results);
      if (!r.has_more || all.length >= max) return all;
      next = r.next_cursor;
    }
  }
  /** The place for notes in a project: the Thoughts or Notes heading, its parent, and what stands under it. */
  async spot(page) {
    const read = {}, look = async (parent, depth, heading) => {
      const all = read[parent] ??= await this.children(parent), i = all.findIndex(b => (b.type || '').startsWith('heading_') && heading.test(wordsOf(b)));
      if (i >= 0) { let end = i + 1; while (end < all.length && !(all[end].type || '').startsWith('heading_')) end++; return { parent, heading: all[i].id, under: all.slice(i + 1, end) }; }
      if (depth < 3) for (const b of all) if ((b.type || '').startsWith('column')) { const s = await look(b.id, depth + 1, heading); if (s) return s; }
      return null;
    };
    return await look(page, 0, /\bThoughts?\b/i) || await look(page, 0, /^\W*Notes?\W*$/i) || await look(page, 0, /\bNotes?\b/i);
  }
  /** Adds a note under the project's Notes or Thoughts heading, newest first. A page without one gets it at its end. */
  async addNote(project, when, words, fresh, again) {
    let s = await this.spot(project);
    // A new page gets its template a moment after it is made.
    for (let k = 0; fresh && !s && k < 5; k++) { await this.wait(); s = await this.spot(project); }
    if (again && s?.under.some(b => wordsOf(b) === when + ' ' + words)) return;
    const line = item([...text(when).map(t => ({ ...t, annotations: { bold: true } })), ...text(' ' + words)]);
    if (s) await this.put(s.parent, [line], s.heading);
    else await this.call('PATCH', 'blocks/' + project + '/children', { children: [{ type: 'heading_2', heading_2: { rich_text: text('Notes') } }, line] });
  }
  /** The latest notes of a project, as plain words. */
  async notes(project) {
    const out = [], s = await this.spot(project);
    for (const b of s?.under || []) {
      const rich = b[b.type]?.rich_text, all = plain(rich).trim();
      if (!all || out.length >= 10) continue;
      const when = rich[0].annotations?.bold && /^\d{1,2} \w{3} \d{4}, /.test(rich[0].plain_text) ? rich[0].plain_text.trim() : '';
      out.push({ when, text: all.slice(when.length).trim() });
    }
    return out;
  }
}
const value = (page, name) => name && page.properties[name] || {};
const titled = (page, u) => plain(value(page, u.title).title).trim();
const state = (page, u) => u.kind === 'checkbox' ? value(page, u.status).checkbox ? 'Done' : 'Not started' : value(page, u.status)[u.kind]?.name || '';
const said = (page, name, kind) => !kind ? '' : kind === 'rich_text' ? plain(value(page, name).rich_text).trim() : value(page, name)[kind]?.name || '';
const told = (kind, words) => ({ [kind]: kind === 'rich_text' ? text(words) : words ? { name: words } : null });
const links = (page, name) => (value(page, name).relation || []).map(r => r.id);
const status = (u, to) => u.kind === 'checkbox' ? { checkbox: to === u.done } : { [u.kind]: { name: to } };
const named = page => plain(Object.values(page.properties || {}).find(p => p?.type === 'title')?.title).trim();
const wordsOf = block => plain(block[block.type]?.rich_text);
const item = rich_text => ({ type: 'bulleted_list_item', bulleted_list_item: { rich_text } });
/** Rich text in pieces of 1900 characters, since Notion takes 2000 at most. */
function text(s) {
  const out = [];
  for (let i = 0; i < s.length;) { let end = Math.min(s.length, i + 1900); if (end < s.length && /[\uD800-\uDBFF]/.test(s[end - 1])) end--; out.push({ type: 'text', text: { content: s.slice(i, end) } }); i = end; }
  return out;
}
const idIn = link => { const m = (link || '').match(/([0-9a-f]{8})-?([0-9a-f]{4})-?([0-9a-f]{4})-?([0-9a-f]{4})-?([0-9a-f]{12})(?:$|[?#])/); return m ? m.slice(1, 6).join('-') : ''; };
/** The page that a piece of text links to, or ''. */
const to = run => run.mention?.page?.id || idIn(run.href);
/** The day that a heading names, or ''. Without a year it is the last such day. */
function headingDay(block, today) {
  const m = (block.type || '').startsWith('heading_') && wordsOf(block).trim().match(/\b(\d{1,2}) (\p{L}+)(?: (\d{4}))?\s*$/u), month = m ? MONTHS.findIndex(n => n.toLowerCase() === m[2].toLowerCase()) : -1;
  if (month < 0) return '';
  const at = y => { const d = new Date(y, month, +m[1], 12); return d.getMonth() === month ? iso(d) : ''; }, y = +(m[3] || today.slice(0, 4)), d = at(y);
  return !m[3] && d > today ? at(y - 1) : d;
}

/** Decides what the Today card shows. */
const Day = {
  AHEAD: 14, WHOLE: 'All day',
  /** Tasks due today by priority, then ones in progress in a list without days. Ticked ones stay for the day, at the end. */
  tasks(all, today) {
    const by = (a, b) => Schema.rank(a.priority) - Schema.rank(b.priority), open = all.filter(t => !t.doneOn);
    return [...open.filter(t => dayOf(t.due) === today).sort(by), ...open.filter(t => !dayOf(t.due) && t.doing).sort(by), ...all.filter(t => t.doneOn === today)];
  },
  /** Whether a task leaves the day's list to its sub-tasks: one of them is for that day, with a time if the task itself has one. */
  gives: (tasks, t, day) => !t.doneOn && tasks.some(c => c.parent === t.id && !c.doneOn && dayOf(c.due) === day && (!!timeOf(c.due) || dayOf(t.due) !== day || !timeOf(t.due))),
  /**
   * The times set aside for tasks on one day, in order: {id, t, e, name, at, end, done, missed}. One is a task with a time of its own, or an event
   * in the calendar whose description links to a task (e). Without an end, a task counts as missed half an hour after its time.
   */
  sittings(tasks, events, day, now = Date.now()) {
    const l = [];
    for (const t of tasks) if (dayOf(t.due) === day && timeOf(t.due) && (!t.doneOn || t.doneOn === day) && !this.gives(tasks, t, day)) { const at = +timeOf(t.due), end = +timeOf(t.end || '') || 0; l.push({ id: t.id, t, name: t.name, at, end: end > at ? end : 0, done: !!t.doneOn }); }
    for (const e of events) { const t = e.day === day && e.task && tasks.find(t => t.id === e.task); if (t) l.push({ id: e.id, t, e, name: e.name, at: e.at, end: e.end, done: e.done || !!t.doneOn }); }
    for (const x of l) x.missed = !x.done && now >= (x.end || x.at + 18e5);
    return l.sort((a, b) => a.at - b.at);
  },
  /**
   * New times for a day after a task (id) was put before another one (before; '' for the last place). list is what has a time and is still open, in order:
   * {id, at, end, fixed}, fixed for events. The times stay where they are and the tasks change places among them, each with its own length. Nothing
   * begins before now or during an event, and what would overlap moves on. Answers [{id, at, end}] for the ones that change.
   */
  arrange(list, id, before, now = Date.now()) {
    const STEP = 3e5, HALF = 18e5, up = n => Math.ceil(n / STEP) * STEP, soonest = up(now), i0 = list.findIndex(x => x.id === id), was = list[i0], rest = list.filter(x => x.id !== id), k = before ? rest.findIndex(x => x.id === before) : rest.length;
    if (k < 0 || was && k === i0) return [];
    const long = x => x.end > x.at ? x.end - x.at : HALF, me = { id, at: was ? was.at : 0, end: was ? was.end : 0 }, l = [...rest.slice(0, k), me, ...rest.slice(k)].map(x => ({ ...x, long: long(x), to: x.at })), x = l[k], tasks = l.filter(x => !x.fixed);
    let from = k;
    if (was) {
      const slots = list.filter(x => !x.fixed).map(x => x.at), moved = tasks.findIndex((t, i) => t.at !== slots[i]); tasks.forEach((t, i) => { t.to = slots[i]; });
      if (moved >= 0) from = Math.min(k, l.indexOf(tasks[moved]));
      const a = l[k - 1], b = l[k + 1]; if (a?.fixed && x.to < a.to + a.long) x.to = a.to + a.long; if (b?.fixed && x.to + x.long > b.to) x.to = a ? a.to + a.long : b.to - x.long;
    } else { const a = l[k - 1], b = l[k + 1]; x.to = a ? a.to + a.long : b ? b.to - x.long : soonest; }
    // One after the other, and around the events.
    let free = from ? l.slice(0, from).reduce((m, x) => Math.max(m, x.to + x.long), 0) : 0;
    for (const t of l.slice(from)) {
      if (t.fixed) { continue; }
      if (t.to !== t.at || t === x || t.to < free) t.to = up(Math.max(t.to, free, soonest));
      for (const e of l.filter(e => e.fixed)) if (t.to < e.at + e.long && t.to + t.long > e.at && (t.to !== t.at || t === x)) t.to = up(e.at + e.long);
      free = Math.max(free, t.to + t.long);
    }
    return l.filter(t => !t.fixed && t.to !== t.at).map(t => ({ id: t.id, at: t.to, end: t.end > t.at ? t.to + t.long : 0 }));
  },
  late: (t, today) => !t.doneOn && !!dayOf(t.due) && dayOf(t.due) < today,

  /**
   * What stands under Events: {id, name, day, time, at, last, done, join}, from today to two weeks ahead, in order.
   * notion: as Notion.events gives them. mac: {event, name, begin, end, allDay, join}. ticks: {"id/day": …}, what the person ticked.
   * An event of several days stands there once, on the day that comes next, and each of its days is ticked by itself.
   */
  events(notion, mac, ticks, today) {
    const by = new Map(), seen = new Set(), same = r => r.name.trim().toLowerCase() + '/' + r.day;
    const row = (id, name, first, end, from, over) => {
      const last = !end || end < first ? first : end, day = first < today ? today : first;
      if (last < today || day > plus(today, Day.AHEAD)) return null;
      const ticked = id + '/' + day in ticks, timed = from && first === last;
      if (over && !ticked && !(day === today && last === today)) return null;
      return { id, name, day, time: timed ? clock(from) : Day.WHOLE, at: timed ? +from : +new Date(day + 'T00:00:00'), last: day === last, until: last, done: over || ticked };
    };
    for (const e of notion) {
      const first = dayOf(e.start), end = timeOf(e.end);
      if (!first || e.state === 'maybe' || e.state === 'skip') continue;
      const r = row(e.id, e.name, first, end ? iso(new Date(end - 1000)) : dayOf(e.end), timeOf(e.start), e.state === 'done');
      if (r) { by.set(same(r), r); if (r.time !== Day.WHOLE && end > timeOf(e.start)) r.till = +end; r.place = Day.place(e.place, e.join); if (e.join) r.join = e.join; }
    }
    for (const e of mac) {
      const from = new Date(e.begin), r = row('cal-' + e.event, e.name, iso(from), iso(new Date(Math.max(e.begin, e.end - 1))), e.allDay ? null : from, false);
      if (!r || seen.has(r.id)) continue; // one that repeats stands there for its next day only
      seen.add(r.id);
      r.place = Day.place(e.place, e.join);
      if (e.join) r.join = e.join;
      if (r.time !== Day.WHOLE && e.end > e.begin) r.till = e.end;
      if (e.pages?.length && !e.allDay && r.time !== Day.WHOLE) { r.pages = e.pages; r.end = e.end; }
      const twin = by.get(same(r));
      if (!twin) { by.set(same(r), r); continue; }
      // Notion's one stays, and takes over what it has not.
      if (twin.id.startsWith('cal-')) continue;
      if (e.join) twin.join = e.join;
      twin.place ||= r.place;
      if (twin.time === Day.WHOLE && !e.allDay) { twin.time = r.time; twin.at = r.at; twin.till = r.till; }
    }
    return [...by.values()].sort((a, b) => a.day < b.day ? -1 : a.day > b.day ? 1 : a.at - b.at || (a.name < b.name ? -1 : 1));
  },
  /**
   * Every event that begins after now, in order, for the reminder before it: {key, id, name, day, time, starts, last, place}. Unlike the list above it has each time of one that repeats,
   * and one that goes on past midnight has its start. One that is in Notion and in the calendar, with the same name and day, is there once, at Notion's time.
   */
  starts(notion, mac, ticks, now) {
    const by = new Map(), there = new Set(), low = e => e.name.trim().toLowerCase();
    const begin = (e, id, from, to) => {
      const day = iso(from), key = low(e) + '/' + +from, one = !to || iso(new Date(+to - 1000)) <= day;
      if (+from > now && !(id + '/' + day in ticks) && !by.has(key)) by.set(key, { key, id, name: e.name.trim(), day, time: one ? clock(from) : Day.WHOLE, starts: +from, last: one, place: Day.place(e.place, e.join) });
    };
    for (const e of notion) {
      const from = timeOf(e.start), day = dayOf(e.start);
      if (!day || e.state === 'maybe' || e.state === 'skip' || !from && e.state !== 'done') continue;
      there.add(low(e) + '/' + day);
      if (e.state !== 'done') begin(e, e.id, from, timeOf(e.end));
    }
    for (const e of mac) if (!e.allDay && !there.has(low(e) + '/' + iso(new Date(e.begin)))) begin(e, 'cal-' + e.event, new Date(e.begin), new Date(e.end));
    return [...by.values()].sort((a, b) => a.starts - b.starts || (a.name < b.name ? -1 : 1));
  },
  /** The first words of a place that say something: no street, town or link after them. */
  place(text, join) {
    let out = '';
    for (const s of (text || '').replace(/https?:\/\/\S+/g, '').split(/[,\n]/).map(s => s.trim()).filter(Boolean)) { out += (out && ', ') + s; if (out.replace(/[^\p{L}]/gu, '').length > 2) break; }
    return out || (join ? 'online' : '');
  },
  /** Events whose sign-up closes on one of these days, and that the person has not signed up for. */
  closing: (notion, from, till) => notion.filter(e => { const by = dayOf(e.by); return by && by >= from && by <= till && (e.state === 'maybe' || !e.status); }).sort((a, b) => a.by < b.by ? -1 : 1),

  /** Why an active project needs a look: it has no next task, or nothing happened for three weeks. '' if it does not. */
  look(project, tasks, linked, finished, now) {
    if (project.stage !== 'active') return '';
    let moved = project.edited || '', next = false;
    if ((finished[project.id] || '') > moved) moved = finished[project.id];
    for (const t of tasks) {
      if (!(t.projects || []).includes(project.id)) continue;
      if (t.doneOn) { moved = now.toISOString(); continue; } // finished today
      next = true;
      if (t.id.startsWith('new-')) return ''; // just added
      if ((t.edited || '') > moved) moved = t.edited;
    }
    if (linked && !next) return 'No next task';
    const weeks = moved ? Math.floor((now - new Date(moved)) / 6048e5) : 0;
    return weeks >= 3 ? 'Quiet for ' + weeks + ' weeks' : '';
  },
};

/** The day in a few sentences, for when no brief was written in Notion: paragraphs of runs, {t: words, id: what they name}. */
const Brief = {
  write(tasks, events, notion, projects, today) {
    const paras = []; let para = [];
    const run = (t, id) => { if (t) para.push(id ? { t, id } : { t }); }, end = () => { if (para.length) paras.push(para); para = []; }, next = () => { if (para.length) run(' '); };
    const joint = (i, n) => i === 0 ? '' : i === n - 1 ? ' and ' : ', ', count = n => ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'][n] || '' + n, stop = name => /[.!?…]$/.test(name) ? '' : '.';
    const when = d => d === today ? 'today' : d === plus(today, 1) ? 'tomorrow' : 'on ' + DAYS[noon(d).getDay()];
    const names = (l, more = () => '') => l.forEach((x, i) => { run(joint(i, l.length)); run(x.name, x.id); run(more(x)); });
    const due = Day.tasks(tasks, today).filter(t => dayOf(t.due) === today).sort((a, b) => Schema.rank(a.priority) - Schema.rank(b.priority)), late = tasks.filter(t => Day.late(t, today));
    const here = events.filter(e => e.day === today), whole = here.filter(e => e.time === Day.WHOLE), timed = here.filter(e => e.time !== Day.WHOLE), n = due.length;

    // What to do first.
    if (!n) run(!here.length && !late.length ? 'A clear day. Nothing is due.' : 'Nothing is due today.');
    else { const l = due.slice(0, 3); run(n === 1 ? 'One thing matters today: ' : n <= 3 ? count(n) + ' things matter today: ' : count(n) + ' things are due today. Start with '); names(l); run(stop(l[l.length - 1].name)); }
    end();
    // How the day runs.
    if (whole.length) { run('All day: '); names(whole); run(stop(whole[whole.length - 1].name)); }
    if (timed.length) { next(); run(n || whole.length ? 'You also have ' : 'You have '); names(timed, e => ' at ' + e.time.replace(':00', '')); run('.'); }
    if (late.length === 1) { next(); run(late[0].name, late[0].id); run(' is overdue.'); }
    else if (late.length) { next(); run(count(late.length) + ' tasks are overdue', 'overdue'); run('.'); }
    end();
    // What to plan for.
    const near = events.filter(e => e.day > today && e.day <= plus(today, 3)).slice(0, 2);
    if (near.length) { run('Coming up: '); names(near, e => ' ' + when(e.day)); run('.'); }
    const closing = Day.closing(notion, today, plus(today, 6));
    for (const e of closing.slice(0, 2)) { next(); run('Sign-up for '); run(e.name, e.id); run(' closes ' + when(dayOf(e.by)) + '.'); }
    const p = closing.length < 2 && projects.find(p => p.look === 'No next task');
    if (p) { next(); run(p.name, p.id); run(' has no next task.'); }
    end();
    return paras;
  },
  words: para => para.map(r => r.t).join('').trim(),
  /** For a notification: the first sentence, and what comes after it. */
  opening(paras) {
    if (!paras.length) return ['', ''];
    const first = Brief.words(paras[0]), then = paras[1] ? Brief.words(paras[1]) : '', m = first.match(/(?<=[\p{L}\p{N}\p{Pe}\p{Pf}]{3}[.!?])\s+(?=[\p{Lu}\p{N}])/u);
    return m ? [first.slice(0, m.index), first.slice(m.index + m[0].length) + (then && ' ' + then)] : [first, then];
  },
};

/**
 * A day and a time at the start or the end of a task's words: "Pay the rent friday 10am" is "Pay the rent", for Friday at 10.
 * Words in the middle stay as they are. Answers {text, due}: due is '', a day, or a day with its time and zone, as Notion takes it.
 */
function dated(words, now = new Date()) {
  const today = iso(now), all = words.trim(), MON = '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
  const DAY = `(?:today|tonight|tomorrow|tmrw|(?:next |this |on )?(?:sunday|saturday|(?:mon|tues?|wed(?:nes)?|thu(?:rs?)?|fri)(?:day)?)|in \\d{1,2} (?:days?|weeks?)|next week|(?:on )?\\d{1,2}(?:st|nd|rd|th)? ${MON}(?: \\d{4})?|(?:on )?${MON} \\d{1,2}(?:st|nd|rd|th)?(?:,? \\d{4})?)`;
  const TIME = '(?:(?:at )?\\d{1,2}(?:[:.]\\d\\d)? ?[ap]\\.?m\\.?|(?:at )?\\d{1,2}:\\d\\d|at noon|noon)', PART = `(?:${DAY}(?:,? ${TIME})?|${TIME}(?:,? ${DAY})?)`;
  const m = all.match(new RegExp(`^([\\s\\S]*?\\S)[ ,]+(?:by |due )?(${PART})[.!]?$`, 'i')) || (r => r && [r[0], r[2], r[1]])(all.match(new RegExp(`^(${PART})[ ,:]+([\\s\\S]*\\S)$`, 'i')));
  // "4th Jan to 9th is the fair" and "the fair, 4th to 9th Jan" speak of several days, and name no day to do it on.
  if (m && (new RegExp(`^(?:to|till|until|through|[-–]) ?(?:the )?(?:\\d|${DAY}\\b)`, 'i').test(m[1]) || new RegExp(`(?:\\d(?:st|nd|rd|th)?|\\b${DAY}) ?(?:to|till|until|through|[-–])$`, 'i').test(m[1]))) return { text: all, due: '' };
  // "Buy tickets for Friday" names the day, and is not due on it.
  if (!m || /\b(for|from|since|until|till|before|after|about|of|the|next|every|last)$/i.test(m[1])) return { text: all, due: '' };
  const said = m[2].toLowerCase(), t = said.match(new RegExp(TIME, 'i'))?.[0] || '', d = said.replace(t, ' ').replace(/[ ,]+/g, ' ').replace(/^ ?on |^ ?this /, '').trim(), num = +(d.match(/\d+/) || [0])[0];
  let h = -1, min = 0;
  if (/noon/.test(t)) h = 12;
  else if (t) {
    const [, a, b = '0', half = ''] = t.match(/(\d{1,2})(?:[:.](\d\d))? ?([ap])?/); h = +a; min = +b;
    if (min > 59 || (half ? h < 1 || h > 12 : h > 23)) return { text: all, due: '' };
    if (half) h = h % 12 + (half === 'p' ? 12 : 0);
  }
  let day = today;
  const week = DAYS.findIndex(n => new RegExp('^(next )?' + n.slice(0, 3), 'i').test(d)), mon = MONTHS.findIndex(n => new RegExp('(^|\\s)' + n.slice(0, 3), 'i').test(d));
  if (/^(tomorrow|tmrw)/.test(d)) day = plus(today, 1);
  else if (/^in /.test(d)) day = plus(today, num * (/week/.test(d) ? 7 : 1));
  else if (d === 'next week') day = plus(today, (8 - now.getDay()) % 7 || 7);
  else if (/^\d|^[a-z]+ \d/.test(d) && mon >= 0) {
    const y = +(d.match(/\d{4}/) || [0])[0], n = +(d.replace(/\d{4}/, '').match(/\d+/) || [0])[0], at = y => new Date(y, mon, n, 12);
    let x = at(y || now.getFullYear());
    if (!y && iso(x) < today) x = at(now.getFullYear() + 1);
    if (x.getMonth() !== mon) return { text: all, due: '' };
    day = iso(x);
  } else if (week >= 0) day = plus(today, (week - now.getDay() + 7) % 7 || 7);
  else if (!d && h >= 0 && (h < now.getHours() || h === now.getHours() && min <= now.getMinutes())) day = plus(today, 1); // a time alone that is over today means tomorrow
  if (h < 0) return { text: m[1], due: day };
  const x = new Date(day + 'T' + pad(h) + ':' + pad(min) + ':00'), z = -x.getTimezoneOffset();
  return { text: m[1], due: day + 'T' + pad(h) + ':' + pad(min) + ':00' + (z < 0 ? '-' : '+') + pad(Math.floor(Math.abs(z) / 60)) + ':' + pad(Math.abs(z) % 60) };
}

const out = { Schema, Habits, Notion, Refused, Day, Brief, dated, pad, iso, plus, noon, dayOf, timeOf, clock, DAYS, MONTHS };
if (typeof module !== 'undefined') module.exports = out; else Object.assign(globalThis, out);
})();
