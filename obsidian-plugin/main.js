// Brings notes from the phone into this vault. Each vault has its own routes: a route takes the notes of one
// capture button in the Android app and, if it names one, of a subfolder of the captures folder in Google Drive.
// The app's notes are in "<captures folder>/Phone captures.txt". A route puts each note, once, either
// - in the daily note of the day it was written: the time, and the text below it, or
// - in its own note, in the route's note folder.
// With "Index folders", every new note in them, subfolders included, is also linked in the day's note, with its text.
// An entry edited or deleted in the app is changed or removed here too, but only where it is still as this add-on wrote it.
// It never changes the captured files. In existing notes it only adds lines to daily notes, and changes or removes its own entries.
const { Plugin, PluginSettingTab, Setting, Notice, moment, normalizePath } = require('obsidian');
const fs = require('fs'), path = require('path'), os = require('os');

const DEFAULTS = { folder: 'Obsidian captures', source: '', suffix: '', show: true };
const lists = () => ({ routes: [], indexes: [], known: [], baselined: [], imported: [], phone: {} });
const low = t => String(t ?? '').trim().toLowerCase();

// A file from a Drive subfolder. Without properties, it counts from when it was last changed.
function parse(raw, type, changed) {
  const m = raw.replace(/\r\n/g, '\n').match(/^(?:---\n([\s\S]*?)\n---\n)?([\s\S]*)$/);
  const get = k => ((m[1] || '').match(new RegExp('^' + k + ': *(.+)$', 'm')) || [])[1];
  const own = moment(get('created'), 'YYYY-MM-DDTHH:mm:ss', true), text = m[2].trim();
  return text ? { created: own.isValid() ? own : moment(changed), type: low(get('type')) || type, text } : null;
}

// The Android app's file has one JSON object a line. A line that is cut off by a sync in progress waits for the next look.
function parsePhone(raw) {
  const out = [];
  for (const line of raw.split('\n')) {
    let e; try { e = JSON.parse(line); } catch (x) { continue; }
    const created = moment(e?.created, 'YYYY-MM-DDTHH:mm:ss', true), text = String(e?.text ?? '').trim();
    if (e?.id && low(e.type) && created.isValid() && text) out.push({ key: 'phone:' + e.id, created, type: low(e.type), text, edited: Number(e.edited) || 0 });
  }
  return out;
}

// The notes that were deleted in an app: it says so in a line of its own, since a note also leaves the file by its age.
function parseGone(raw) {
  const out = [];
  for (const line of raw.split('\n')) {
    let e; try { e = JSON.parse(line); } catch (x) { continue; }
    for (const g of Array.isArray(e?.gone) ? e.gone : []) {
      const created = moment(g?.created, 'YYYY-MM-DDTHH:mm:ss', true);
      if (g?.id && low(g.type) && created.isValid()) out.push({ key: 'phone:' + g.id, created, type: low(g.type) });
    }
  }
  return out;
}

const tagOf = c => '#' + c.type.replace(/[^\p{L}\p{N}_-]+/gu, '-');
const tidy = text => text.split('\n').map(l => l.trim() ? l : '');
// The time, and the text below it. The tag is only for a daily note that takes several routes.
const entryOf = (c, tag) => [`**${c.created.format('h:mm a')}**` + (tag ? ' ' + tagOf(c) : ''), ...tidy(c.text)].join('\n');
// Up to version 2.0, an entry was a bullet with a tag.
const bulletOf = c => tidy(`- **${c.created.format('h:mm a')}** ${tagOf(c)} ${c.text}`).map((l, i) => i && l ? '  ' + l : l).join('\n');

// The line where an entry stands, whole and unchanged, or -1.
function find(note, entry) {
  const lines = note.split('\n'), was = entry.split('\n');
  return lines.findIndex((l, i) => was.every((w, k) => lines[i + k] === w) && !(entry.startsWith('- ') ? /^\s+\S/ : /\S/).test(lines[i + was.length] || ''));
}

// Adds a captured text at the end of the note, but above the lists of links that this add-on keeps there.
function addText(note, entry, headings) {
  const lines = note.split('\n'), at = lines.findIndex(l => headings.includes(l.trim()));
  const above = lines.slice(0, at < 0 ? lines.length : at).join('\n').trimEnd(), below = at < 0 ? '' : '\n' + lines.slice(at).join('\n');
  return (above ? above + '\n\n' : '') + entry + '\n' + below;
}

// Adds a link at the end of the heading's section, or starts that section at the end of the note.
function addLink(note, link, heading) {
  const lines = note.split('\n'), at = lines.findIndex(l => l.trim() === heading);
  if (lines.includes(link.split('\n').pop())) return note;
  if (at < 0) return (note.trim() ? note.replace(/\s+$/, '') + '\n\n' : '') + heading + '\n' + link + '\n';
  let end = lines.findIndex((l, i) => i > at && /^#{1,2} /.test(l));
  if (end < 0) end = lines.length;
  let last = end;
  while (last > at + 1 && !lines[last - 1].trim()) last--;
  lines.splice(last, 0, ...(link.includes('\n') && last > at + 1 ? ['', link] : [link]));
  return lines.join('\n').replace(/\n*$/, '\n');
}

// Puts the new text in place of the old one, in the form that the entry has. Null if the old one is not there exactly, or has text added to it.
function replaceEntry(note, was, now) {
  for (const form of [c => entryOf(c), c => entryOf(c, true), bulletOf]) {
    const old = form(was), at = find(note, old);
    if (at < 0) continue;
    const lines = note.split('\n');
    lines.splice(at, old.split('\n').length, ...form(now).split('\n'));
    return lines.join('\n');
  }
  return null;
}

// Takes out the first of these entries that is there whole and unchanged, with the empty line that set it apart. Null if none is.
function cut(note, forms) {
  for (const was of forms) {
    const at = find(note, was);
    if (at < 0) continue;
    const lines = note.split('\n');
    lines.splice(at, was.split('\n').length);
    const above = at ? lines[at - 1] : '';
    if (!(lines[at] || '').trim() && (!above.trim() || /^#{1,6} /.test(above))) lines.splice(at, 1);
    return lines.join('\n');
  }
  return null;
}

// A capture's own note, as this add-on makes it.
const noteOf = c => `---\ntype: ${c.type}\ncreated: ${c.created.format('YYYY-MM-DDTHH:mm:ss')}\n---\n${c.text}\n`;

// Puts the new text in place of the old body, and keeps the properties above it. Null if the body was changed.
function replaceBody(note, old, text) {
  const head = (note.match(/^---\n[\s\S]*?\n---\n/) || [''])[0];
  return note.slice(head.length).trim() === old ? head + text + '\n' : null;
}

// "My Drive" of each Google account that Google Drive for desktop has on this computer.
async function drives() {
  const cloud = path.join(os.homedir(), 'Library', 'CloudStorage');
  const mac = (await fs.promises.readdir(cloud).catch(() => [])).filter(n => n.startsWith('GoogleDrive-')).map(n => path.join(cloud, n, 'My Drive'));
  if (process.platform !== 'win32') return mac;
  const found = [];
  for (const l of 'GHIJKLMNOPQRSTUVWXYZDEF') { const p = l + ':\\My Drive'; if (await fs.promises.access(p).then(() => true, () => false)) found.push(p); }
  return found;
}
// A subfolder's name can't lead out of the captures folder.
function inside(base, sub) {
  const p = path.resolve(base, sub);
  if (p !== path.resolve(base) && !p.startsWith(path.resolve(base) + path.sep)) throw new Error('"' + sub + '" is not in the captures folder');
  return p;
}
const phoneFiles = async base => (await fs.promises.readdir(base).catch(() => [])).filter(n => /^Phone captures.*\.txt$/.test(n));

module.exports = class QuickThoughtsFeed extends Plugin {
  async onload() {
    this.settings = Object.assign({}, DEFAULTS, lists(), await this.loadData());
    // Up to version 1.4, a vault had one subfolder, called Journal or anything else for thoughts.
    if (this.settings.subfolder !== undefined) {
      const { subfolder, noteFolder, source } = this.settings;
      this.settings.routes = [{ name: subfolder === 'Journal' ? 'Journal' : 'Thought', drive: subfolder, noteFolder: noteFolder || '' }];
      if (source) this.settings.source = path.dirname(source);
      this.settings.imported = this.settings.imported.map(k => k.startsWith('phone:') ? k : subfolder + '/' + k);
      delete this.settings.subfolder; delete this.settings.noteFolder;
      await this.saveData(this.settings);
    }
    this.days = new Map(); // the day of each note made since Obsidian opened
    this.addCommand({ id: 'import-now', name: 'Add new captures now', callback: () => this.run(true) });
    this.addSettingTab(new FeedSettings(this.app, this));
    // A note moved or renamed in Obsidian stays known, so it is not listed twice.
    this.registerEvent(this.app.vault.on('rename', (f, old) => {
      const i = this.settings.known.indexOf(old);
      const mine = Object.values(this.settings.phone).filter(r => r.path === old);
      for (const r of mine) r.path = f.path;
      if (i >= 0) this.settings.known[i] = f.path;
      if (i >= 0 || mine.length) this.saveData(this.settings);
    }));
    this.app.workspace.onLayoutReady(() => this.run(false));
    this.registerInterval(window.setInterval(() => this.run(false), 5 * 60 * 1000));
    this.registerDomEvent(window, 'focus', () => this.run(false));
  }

  // The captures folder: the path in the settings, else the one in the first Google Drive on this computer that has it.
  async source() {
    if (this.settings.source) return this.settings.source;
    for (const d of await drives()) {
      const p = path.join(d, this.settings.folder);
      try { await fs.promises.access(p); return p; } catch (e) { /* try the next account */ }
    }
    throw new Error('the "' + this.settings.folder + '" folder is not in Google Drive on this computer');
  }

  // Makes the captures folder in Google Drive, and a subfolder for each route that names one. What is there already stays.
  async makeDrive() {
    let base = await this.source().catch(() => null);
    if (!base) {
      const all = await drives();
      if (all.length !== 1) throw new Error(all.length ? 'there are several Google Drives here; make the folder in one of them' : 'Google Drive for desktop is not on this computer');
      base = path.join(all[0], this.settings.folder);
    }
    for (const p of [base, ...this.settings.routes.filter(r => r.drive).map(r => inside(base, r.drive))]) await fs.promises.mkdir(p, { recursive: true });
    return base;
  }

  // The names of the app's buttons that no route in this vault takes.
  async others() {
    const base = await this.source().catch(() => null), found = new Set();
    for (const f of base ? await phoneFiles(base) : []) for (const c of parsePhone(await fs.promises.readFile(path.join(base, f), 'utf8').catch(() => ''))) found.add(c.type);
    return [...found].filter(t => !this.settings.routes.some(r => low(r.name) === t));
  }

  async dailyPath(day) {
    let s = {};
    const file = normalizePath(this.app.vault.configDir + '/daily-notes.json');
    if (await this.app.vault.adapter.exists(file)) s = JSON.parse(await this.app.vault.adapter.read(file));
    return normalizePath((s.folder || '') + '/' + day.format(s.format || 'YYYY-MM-DD') + this.settings.suffix + '.md');
  }

  async makeFolder(dir) {
    let at = '';
    for (const part of dir.split('/')) {
      at = at ? at + '/' + part : part;
      if (!(await this.app.vault.adapter.exists(at))) await this.app.vault.createFolder(at);
    }
  }

  // Saves a capture as a note named after its first words. Run twice, it finds the note it already made.
  async makeNote(c, dir) {
    const text = noteOf(c);
    const words = c.text.replace(/[\\/:*?"<>|#^[\]]/g, ' ').trim().split(/\s+/).slice(0, 8).join(' ').slice(0, 60).replace(/^\.+|[. ]+$/g, '');
    const name = words || c.type;
    await this.makeFolder(dir);
    for (const n of [name, name + ' ' + c.created.format('YYYY-MM-DD HHmmss')]) {
      const p = normalizePath(dir + '/' + n + '.md'), file = this.app.vault.getAbstractFileByPath(p);
      if (file && (await this.app.vault.read(file)) === text) return p;
      if (!file && !(await this.app.vault.adapter.exists(p))) { this.days.set(p, c.created); await this.app.vault.create(p, text); return p; }
    }
    throw new Error('a note with this name already exists');
  }

  // Changes an entry that was edited on the phone. False if it was changed or removed in Obsidian, which then stays as it is.
  async change(c, was) {
    const p = was.path || await this.dailyPath(c.created);
    const file = p && this.app.vault.getAbstractFileByPath(p);
    if (!file) {
      if (p && await this.app.vault.adapter.exists(p)) throw new Error(p + ' is still loading');
      return false;
    }
    let done = false;
    await this.app.vault.process(file, note => {
      const now = was.path ? replaceBody(note, was.text, c.text) : replaceEntry(note, { ...c, text: was.text }, c);
      done = now !== null;
      return done ? now : note;
    });
    return done;
  }

  // Removes what this add-on wrote for a note that was deleted in the app: its entry in the daily note, or its own note, which goes
  // to the computer's trash, and the link to that. False if it was changed in Obsidian or another note links to it: then it all stays.
  async remove(c) {
    const day = await this.dailyPath(c.created), daily = this.app.vault.getAbstractFileByPath(day), file = c.path && this.app.vault.getAbstractFileByPath(c.path);
    for (const [p, f] of [[day, daily], [c.path, file]]) if (p && !f && await this.app.vault.adapter.exists(p)) throw new Error(p + ' is still loading');
    if (c.path && !file) return true;
    let forms = [entryOf(c), entryOf(c, true), bulletOf(c)];
    if (file) {
      if ((await this.app.vault.read(file)).trim() !== noteOf(c).trim()) return false;
      forms = [];
      for (const { folder } of this.settings.indexes) if (file.path.startsWith(folder + '/')) for (const show of [true, false]) forms.push(await this.lineOf(file, day, c.created, folder, show));
      for (const [from, to] of Object.entries(this.app.metadataCache.resolvedLinks || {})) {
        if (!to[file.path] || from === file.path) continue;
        if (from !== day || to[file.path] > 1 || !daily || cut(await this.app.vault.read(daily), forms) === null) return false;
      }
    }
    let done = !!file;
    if (daily) await this.app.vault.process(daily, note => { const now = cut(note, forms); if (now !== null) done = true; return now ?? note; });
    if (file) {
      await this.app.vault.trash(file, true);
      this.settings.known = this.settings.known.filter(p => p !== c.path); // another note may get this name
      this.days.delete(c.path);
    }
    return done;
  }

  // The line in the daily note for a new note.
  async lineOf(f, p, day, root, show) {
    const folder = f.path.slice(root.length + 1).split('/').slice(0, -1).join('/');
    const link = (sub = '') => this.app.fileManager.generateMarkdownLink(f, p, sub), time = `**${day.format('h:mm a')}**`, where = folder ? ' in ' + folder : '';
    if (!show) return `- ${time} ${link()}${where}`;
    // The text itself stays in its note, and shows here as it is there at any time, under the note's name.
    // Of a book or article, only its highlights show, which come without the name.
    const part = ((await this.app.vault.read(f).catch(() => '')).match(/^#{1,6} +(Highlights) *$/im) || [])[1];
    return part ? `${time} ${link()}${where}\n!${link('#' + part)}` : `${time}${where}\n!${link()}`;
  }

  // Links every note that is new in an index folder in its day's note, under that folder's heading.
  // The first look at a folder only remembers what is there already, so old notes are not listed.
  async index() {
    const all = this.app.vault.getMarkdownFiles();
    for (const { folder: root, heading } of this.settings.indexes) {
      const files = all.filter(f => f.path.startsWith(root + '/'));
      const known = new Set(this.settings.known);
      if (!this.settings.baselined.includes(root)) {
        for (const f of files) if (!known.has(f.path)) this.settings.known.push(f.path);
        this.settings.since = this.settings.since || Date.now();
        this.settings.baselined.push(root);
        await this.saveData(this.settings);
        continue;
      }
      for (const f of files) {
        // A note still called "Untitled" waits until it has a name.
        if (known.has(f.path) || /^Untitled( \d+)?$/.test(f.basename)) continue;
        const made = this.app.metadataCache.getFileCache(f)?.frontmatter?.created;
        const own = moment(String(made ?? ''), 'YYYY-MM-DDTHH:mm:ss', true);
        const day = this.days.get(f.path) || (own.isValid() ? own : moment(f.stat.ctime >= this.settings.since ? f.stat.ctime : Date.now()));
        const p = await this.dailyPath(day), dailyDir = p.split('/').slice(0, -1).join('/');
        if (!f.path.startsWith(dailyDir + '/')) {
          const line = await this.lineOf(f, p, day, root, this.settings.show);
          await this.write(p, n => addLink(n, line, '## ' + heading));
        }
        this.settings.known.push(f.path);
        await this.saveData(this.settings);
      }
    }
  }

  // Changes a note with what add makes of its text, or makes the note.
  async write(p, add) {
    const file = this.app.vault.getAbstractFileByPath(p);
    if (file) return this.app.vault.process(file, add);
    if (await this.app.vault.adapter.exists(p)) throw new Error(p + ' is still loading');
    const dir = p.split('/').slice(0, -1).join('/');
    if (dir) await this.makeFolder(dir);
    return this.app.vault.create(p, add(''));
  }
  // Adds a captured text to the note of its day. One that is there already, in the old form or the new, is not added again.
  async addCapture(c) {
    const entry = entryOf(c, this.settings.routes.filter(r => !r.noteFolder).length > 1), headings = this.settings.indexes.map(i => '## ' + i.heading);
    await this.write(await this.dailyPath(c.created), note => [entry, entryOf(c), entryOf(c, true), bulletOf(c)].some(e => find(note, e) >= 0) ? note : addText(note, entry, headings));
  }

  async run(loud) {
    if (this.busy) return;
    this.busy = true;
    let added = 0, changed = 0, kept = 0, removed = 0, left = 0, failed = 0;
    try {
      // Remember existing notes before the first capture arrives, so that it counts as new.
      await this.index();
      if (!this.settings.routes.length) { if (loud) new Notice('Quick thoughts feed: add a route in the settings first'); return; }
      const base = await this.source(), seen = new Set(this.settings.imported), waiting = [], gone = new Map(), phone = new Map(); // of an entry that is in two files, the last edit counts
      for (const route of this.settings.routes) {
        if (!route.drive) continue;
        const dir = inside(base, route.drive);
        for (const n of (await fs.promises.readdir(dir).catch(() => [])).filter(n => n.endsWith('.md') && !seen.has(route.drive + '/' + n)).sort())
          waiting.push({ key: route.drive + '/' + n, route, read: async () => parse(await fs.promises.readFile(path.join(dir, n), 'utf8'), low(route.name), (await fs.promises.stat(path.join(dir, n))).mtime) });
      }
      for (const n of await phoneFiles(base)) {
        try {
          const raw = await fs.promises.readFile(path.join(base, n), 'utf8');
          for (const c of parseGone(raw)) gone.set(c.key, c);
          for (const c of parsePhone(raw)) {
            c.route = this.settings.routes.find(r => low(r.name) === c.type);
            if (c.route && (!phone.has(c.key) || phone.get(c.key).edited < c.edited)) phone.set(c.key, c);
          }
        } catch (e) { failed++; console.warn('Quick thoughts feed:', n, e); }
      }
      const notes = this.settings.phone;
      let noted = false;
      for (const c of gone.values()) {
        phone.delete(c.key);
        const was = notes[c.key];
        if (!was) continue; // not taken by this vault, or done before
        try {
          if (await this.remove({ ...c, ...was })) removed++; else left++;
          delete notes[c.key];
          noted = true;
        } catch (e) { failed++; console.warn('Quick thoughts feed:', c.key, e); }
      }
      for (const c of phone.values()) {
        if (!seen.has(c.key)) { waiting.push({ key: c.key, route: c.route, read: async () => c }); continue; }
        const was = notes[c.key];
        // Added by version 1.3, which did not remember what it wrote.
        if (!was) { notes[c.key] = { text: c.text, edited: c.edited }; noted = true; continue; }
        if (c.edited <= was.edited) continue;
        try {
          if (c.text !== was.text) { if (await this.change(c, was)) changed++; else kept++; }
          notes[c.key] = { ...was, text: c.text, edited: c.edited };
          noted = true;
        } catch (e) { failed++; console.warn('Quick thoughts feed:', c.key, e); }
      }
      if (noted) await this.saveData(this.settings);
      for (const w of waiting) {
        try {
          const c = await w.read();
          if (!c) throw new Error('empty');
          let p;
          if (w.route.noteFolder) p = await this.makeNote(c, w.route.noteFolder);
          else await this.addCapture(c);
          this.settings.imported.push(w.key);
          if (phone.has(w.key)) notes[w.key] = { text: c.text, edited: c.edited, path: p };
          await this.saveData(this.settings);
          added++;
        } catch (e) { failed++; console.warn('Quick thoughts feed:', w.key, e); }
      }
      if (added) await this.index();
      if (added) new Notice(`Added ${added} captured ${added === 1 ? 'note' : 'notes'}`);
      if (changed) new Notice(`Changed ${changed} ${changed === 1 ? 'note' : 'notes'} edited on the phone`);
      if (kept) new Notice(`${kept} ${kept === 1 ? 'note' : 'notes'} edited on the phone ${kept === 1 ? 'was' : 'were'} also changed here, so the text here stays`);
      if (removed) new Notice(`Removed ${removed} ${removed === 1 ? 'note' : 'notes'} deleted in the app`);
      if (left) new Notice(`${left} ${left === 1 ? 'note' : 'notes'} deleted in the app ${left === 1 ? 'was' : 'were'} changed or linked here, so ${left === 1 ? 'it stays' : 'they stay'} in this vault`);
      if (loud && !added && !changed && !kept && !removed && !left && !failed) new Notice('No new captures');
      if (loud && failed) new Notice(`${failed} could not be added. It will be tried again.`);
    } catch (e) {
      console.warn('Quick thoughts feed:', e);
      if (loud || !this.warned) new Notice('Quick thoughts feed: ' + e.message);
      this.warned = true;
    } finally { this.busy = false; }
  }
};

class FeedSettings extends PluginSettingTab {
  constructor(app, plugin) { super(app, plugin); this.plugin = plugin; }
  display() {
    const el = this.containerEl, p = this.plugin, s = p.settings, save = () => p.saveData(s), clean = v => v.trim().replace(/^\/+|\/+$/g, '');
    el.empty();
    new Setting(el).setName('Routes').setHeading().setDesc('Each route takes the notes of one button in the Quick thoughts app. Use the same name here as there. Another vault can have its own routes.')
      .addButton(b => b.setButtonText('Add a route').onClick(async () => { s.routes.push({ name: '', drive: '', noteFolder: '' }); await save(); this.display(); }));
    for (const r of s.routes) {
      const title = new Setting(el).setName(r.name || 'New route').setHeading()
        .addExtraButton(b => b.setIcon('trash').setTooltip('Remove this route').onClick(async () => { s.routes.splice(s.routes.indexOf(r), 1); await save(); this.display(); }));
      new Setting(el).setName('Button name').setDesc('As in the app.')
        .addText(t => t.setPlaceholder('Journal').setValue(r.name).onChange(async v => { r.name = v.trim(); title.setName(r.name || 'New route'); await save(); }));
      new Setting(el).setName('Note folder').setDesc('A folder in this vault, where each note gets its own file. Leave empty to add notes to the daily note.')
        .addText(t => t.setPlaceholder('Daily note').setValue(r.noteFolder).onChange(async v => { r.noteFolder = clean(v); await save(); }));
      new Setting(el).setName('Drive subfolder').setDesc('Optional. Markdown files in this subfolder of the captures folder are brought in too.')
        .addText(t => t.setPlaceholder('None').setValue(r.drive).onChange(async v => { r.drive = clean(v); await save(); }));
    }
    const more = el.createDiv();
    p.others().then(names => { for (const n of names) new Setting(more).setName('"' + n + '" is on your phone, but this vault does not take it')
      .addButton(b => b.setButtonText('Take it').onClick(async () => { s.routes.push({ name: n, drive: '', noteFolder: '' }); await save(); this.display(); })); });

    new Setting(el).setName('Google Drive').setHeading();
    new Setting(el).setName('Captures folder').setDesc('Its name in My Drive. The app saves "Phone captures.txt" there.')
      .addText(t => t.setValue(s.folder).onChange(async v => { s.folder = clean(v) || DEFAULTS.folder; await save(); }))
      .addButton(b => b.setButtonText('Make the folders').setTooltip('Makes this folder and the subfolders of your routes').onClick(async () => {
        try { new Notice('Ready: ' + await p.makeDrive()); } catch (e) { new Notice('Quick thoughts feed: ' + e.message); }
      }));
    new Setting(el).setName('Captures folder path').setDesc('Leave empty to find it in Google Drive for desktop. Set the full path if it is anywhere else.')
      .addText(t => t.setValue(s.source).onChange(async v => { s.source = v.trim(); await save(); }));

    new Setting(el).setName('Daily notes').setHeading();
    new Setting(el).setName('Index folders').setDesc('One per line, as "folder = heading". New notes in these folders and their subfolders are linked in the daily note.')
      .addTextArea(t => t.setValue(s.indexes.map(i => i.folder + ' = ' + i.heading).join('\n')).onChange(async v => {
        s.indexes = v.split('\n').map(l => l.split('=').map(x => x.trim())).filter(l => l[0] && l[1]).map(l => ({ folder: clean(l[0]), heading: l[1] }));
        await save();
      }));
    new Setting(el).setName('Show their text').setDesc('The daily note shows the text of each new note, not only a link to it. If the note has a heading "Highlights", it shows that part.')
      .addToggle(t => t.setValue(s.show).onChange(async v => { s.show = v; await save(); }));
    new Setting(el).setName('Separate note ending').setDesc('Leave empty to add to the daily note itself. With " captures", they go in a note of their own beside it.')
      .addText(t => t.setValue(s.suffix).onChange(async v => { s.suffix = v.trim() ? ' ' + v.trim() : ''; await save(); }));
  }
}
