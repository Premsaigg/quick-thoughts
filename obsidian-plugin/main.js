// Reads captured .md files from the Google Drive folder "Obsidian captures/<subfolder>"
// and the notes in "Obsidian captures/Phone captures.txt", which the Android app writes,
// and brings each one, once, into the vault:
// - with no "Note folder" set, as a line in the daily note of the day it was written
// - with a "Note folder", as a note of its own
// With "Index folders", every new note in them, subfolders included, is also linked in the day's note.
// An entry edited on the phone is changed here too, but only where its text is still as this add-on wrote it.
// It never changes the captured files. In existing notes it only adds lines to daily notes and changes its own entries.
const { Plugin, PluginSettingTab, Setting, Notice, moment, normalizePath } = require('obsidian');
const fs = require('fs'), path = require('path'), os = require('os');

const HEADING = '## Quick thoughts';
const DEFAULTS = { subfolder: 'Journal', source: '', suffix: '', noteFolder: '', indexes: [], known: [], baselined: [], imported: [], phone: {} };

function parse(raw) {
  const m = raw.replace(/\r\n/g, '\n').match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!m) return null;
  const get = k => (m[1].match(new RegExp('^' + k + ': *(.+)$', 'm')) || [])[1];
  const created = moment(get('created'), 'YYYY-MM-DDTHH:mm:ss', true), text = m[2].trim();
  return created.isValid() && text ? { created, type: get('type') || 'note', text } : null;
}

// The Android app's file has one JSON object a line. A line that is cut off by a sync in progress waits for the next look.
function parsePhone(raw, type) {
  const out = [];
  for (const line of raw.split('\n')) {
    let e; try { e = JSON.parse(line); } catch (x) { continue; }
    const created = moment(e?.created, 'YYYY-MM-DDTHH:mm:ss', true), text = String(e?.text ?? '').trim();
    if (e?.id && e.type === type && created.isValid() && text) out.push({ key: 'phone:' + e.id, created, type, text, edited: Number(e.edited) || 0 });
  }
  return out;
}

function entryOf(c) {
  const tag = '#' + c.type.replace(/[^\w-]/g, '');
  const lines = c.text.split('\n');
  return `- **${c.created.format('h:mm a')}** ${tag} ${lines[0]}` + lines.slice(1).map(l => l.trim() ? '\n  ' + l : '\n').join('');
}

// Adds the entry at the end of the heading's section, or starts that section at the end of the note.
function addEntry(note, entry, heading = HEADING) {
  const lines = note.split('\n'), at = lines.findIndex(l => l.trim() === heading);
  if (at < 0) return (note.trim() ? note.replace(/\s+$/, '') + '\n\n' : '') + heading + '\n' + entry + '\n';
  let end = lines.findIndex((l, i) => i > at && /^#{1,2} /.test(l));
  if (end < 0) end = lines.length;
  let last = end;
  while (last > at + 1 && !lines[last - 1].trim()) last--;
  lines.splice(last, 0, entry);
  return lines.join('\n').replace(/\n*$/, '\n');
}

// Puts the new entry in place of the old one. Null if the old one is not there exactly, or has lines added under it.
function replaceEntry(note, old, entry) {
  const lines = note.split('\n'), was = old.split('\n');
  const at = lines.findIndex((l, i) => was.every((w, k) => lines[i + k] === w));
  if (at < 0 || /^\s+\S/.test(lines[at + was.length] || '')) return null;
  lines.splice(at, was.length, ...entry.split('\n'));
  return lines.join('\n');
}

// Puts the new text in place of the old body, and keeps the properties above it. Null if the body was changed.
function replaceBody(note, old, text) {
  const head = (note.match(/^---\n[\s\S]*?\n---\n/) || [''])[0];
  return note.slice(head.length).trim() === old ? head + text + '\n' : null;
}

module.exports = class QuickThoughtsFeed extends Plugin {
  async onload() {
    this.settings = Object.assign({}, DEFAULTS, { indexes: [], known: [], baselined: [], imported: [], phone: {} }, await this.loadData());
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

  // The captures folder: the path in the settings, else the first Google Drive account that has it.
  async source() {
    if (this.settings.source) return this.settings.source;
    const cloud = path.join(os.homedir(), 'Library', 'CloudStorage');
    const drives = (await fs.promises.readdir(cloud).catch(() => [])).filter(n => n.startsWith('GoogleDrive-'));
    for (const d of drives) {
      const p = path.join(cloud, d, 'My Drive', 'Obsidian captures', this.settings.subfolder);
      try { await fs.promises.access(p); return p; } catch (e) { /* try the next account */ }
    }
    throw new Error('the "Obsidian captures" folder is not in Google Drive on this Mac');
  }

  async dailyPath(day) {
    let s = {};
    const file = normalizePath(this.app.vault.configDir + '/daily-notes.json');
    if (await this.app.vault.adapter.exists(file)) s = JSON.parse(await this.app.vault.adapter.read(file));
    return normalizePath((s.folder ?? 'Daily') + '/' + day.format(s.format || 'YYYY-MM-DD') + this.settings.suffix + '.md');
  }

  async makeFolder(dir) {
    let at = '';
    for (const part of dir.split('/')) {
      at = at ? at + '/' + part : part;
      if (!(await this.app.vault.adapter.exists(at))) await this.app.vault.createFolder(at);
    }
  }

  // Saves a capture as a note named after its first words. Run twice, it finds the note it already made.
  async makeNote(c) {
    const text = `---\ntype: ${c.type}\ncreated: ${c.created.format('YYYY-MM-DDTHH:mm:ss')}\n---\n${c.text}\n`;
    const words = c.text.replace(/[\\/:*?"<>|#^[\]]/g, ' ').trim().split(/\s+/).slice(0, 8).join(' ').slice(0, 60).replace(/^\.+|[. ]+$/g, '');
    const name = words || 'Thought', dir = this.settings.noteFolder;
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
    const p = this.settings.noteFolder ? was.path : await this.dailyPath(c.created);
    const file = p && this.app.vault.getAbstractFileByPath(p);
    if (!file) {
      if (p && await this.app.vault.adapter.exists(p)) throw new Error(p + ' is still loading');
      return false;
    }
    let done = false;
    await this.app.vault.process(file, note => {
      const now = this.settings.noteFolder ? replaceBody(note, was.text, c.text) : replaceEntry(note, entryOf({ ...c, text: was.text }), entryOf(c));
      done = now !== null;
      return done ? now : note;
    });
    return done;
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
          const folder = f.path.slice(root.length + 1).split('/').slice(0, -1).join('/');
          await this.write(p, `- **${day.format('h:mm a')}** ${this.app.fileManager.generateMarkdownLink(f, p)}${folder ? ' in ' + folder : ''}`, '## ' + heading);
        }
        this.settings.known.push(f.path);
        await this.saveData(this.settings);
      }
    }
  }

  async write(p, entry, heading = HEADING) {
    const file = this.app.vault.getAbstractFileByPath(p);
    if (file) return this.app.vault.process(file, note => note.includes(entry) ? note : addEntry(note, entry, heading));
    if (await this.app.vault.adapter.exists(p)) throw new Error(p + ' is still loading');
    const dir = p.split('/').slice(0, -1).join('/');
    if (dir) await this.makeFolder(dir);
    return this.app.vault.create(p, addEntry('', entry, heading));
  }

  async run(loud) {
    if (this.busy) return;
    this.busy = true;
    let added = 0, changed = 0, kept = 0, failed = 0;
    try {
      // Remember existing notes before the first capture arrives, so that it counts as new.
      await this.index();
      const src = await this.source(), seen = new Set(this.settings.imported);
      const waiting = [];
      for (const n of (await fs.promises.readdir(src)).filter(n => n.endsWith('.md') && !seen.has(n)).sort())
        waiting.push({ key: n, read: async () => parse(await fs.promises.readFile(path.join(src, n), 'utf8')) });
      const top = path.dirname(src), type = this.settings.subfolder === 'Journal' ? 'journal' : 'thought';
      const phone = new Map(); // of an entry that is in two files, the last edit counts
      for (const n of (await fs.promises.readdir(top)).filter(n => /^Phone captures.*\.txt$/.test(n))) {
        try {
          for (const c of parsePhone(await fs.promises.readFile(path.join(top, n), 'utf8'), type))
            if (!phone.has(c.key) || phone.get(c.key).edited < c.edited) phone.set(c.key, c);
        } catch (e) { failed++; console.warn('Quick thoughts feed:', n, e); }
      }
      const notes = this.settings.phone;
      let noted = false;
      for (const c of phone.values()) {
        if (!seen.has(c.key)) { waiting.push({ key: c.key, read: async () => c }); continue; }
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
          if (!c) throw new Error('not a capture');
          let p;
          if (this.settings.noteFolder) p = await this.makeNote(c);
          else await this.write(await this.dailyPath(c.created), entryOf(c));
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
      if (loud && !added && !changed && !kept && !failed) new Notice('No new captures');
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
    const el = this.containerEl, p = this.plugin;
    el.empty();
    new Setting(el).setName('Captures subfolder').setDesc('Journal or Info brain')
      .addText(t => t.setValue(p.settings.subfolder).onChange(async v => { p.settings.subfolder = v.trim(); await p.saveData(p.settings); }));
    new Setting(el).setName('Note folder').setDesc('Save each capture as its own note here. Leave empty to add captures as lines in the daily note.')
      .addText(t => t.setValue(p.settings.noteFolder).onChange(async v => { p.settings.noteFolder = v.trim().replace(/^\/+|\/+$/g, ''); await p.saveData(p.settings); }));
    new Setting(el).setName('Index folders').setDesc('One per line, as "folder = heading". New notes in these folders and their subfolders are linked in the daily note.')
      .addTextArea(t => t.setValue(p.settings.indexes.map(i => i.folder + ' = ' + i.heading).join('\n')).onChange(async v => {
        p.settings.indexes = v.split('\n').map(l => l.split('=').map(x => x.trim())).filter(l => l[0] && l[1]).map(l => ({ folder: l[0].replace(/^\/+|\/+$/g, ''), heading: l[1] }));
        await p.saveData(p.settings);
      }));
    new Setting(el).setName('Separate note ending').setDesc('Leave empty to add to the daily note itself. With " captures", they go in a note of their own beside it.')
      .addText(t => t.setValue(p.settings.suffix).onChange(async v => { p.settings.suffix = v.trim() ? ' ' + v.trim() : ''; await p.saveData(p.settings); }));
    new Setting(el).setName('Captures folder path').setDesc('Leave empty to find it in Google Drive')
      .addText(t => t.setValue(p.settings.source).onChange(async v => { p.settings.source = v.trim(); await p.saveData(p.settings); }));
  }
}
