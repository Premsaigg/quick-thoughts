// The page in a browser, with a pretend Mac behind it. Run: node mac/tests/page.js   (SHOTS=folder keeps pictures)
const { chromium } = require('playwright'), assert = require('assert'), eq = assert.deepStrictEqual, path = require('path');
const at = n => { const d = new Date(2026, 11, 27 + n); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const st = (...n) => n.map(([name, group]) => ({ name, group })), T = (id, name, due = '', projects = [], x = {}) => ({ id, name, due, projects, status: 'Not started', priority: '', parent: '', edited: '2026-12-26T10:00:00Z', ...x }), P = (id, name, status, stage, x = {}) => ({ id, name, status, stage, old: false, order: stage === 'active' ? 0 : 1, edited: '2026-12-26T10:00:00Z', ...x });
const STATE = { met: true, inbox: '/x/Obsidian captures', looked: Date.UTC(2026, 11, 27, 12), picks: { tasks: 't', projects: 'p', events: 'e', brief: 'b1', notes: 'n1' }, briefs: [{ id: 'b1', name: 'Daily brief' }], notePages: [{ id: 'n1', name: 'Notes' }],
  bases: [{ id: 't', name: 'Tasks', props: [{ name: 'Name', type: 'title' }, { name: 'Status', type: 'status', options: st(['Not started', 'todo'], ['Done', 'closed']) }, { name: 'Due date', type: 'date' }, { name: 'Made on', type: 'date' }, { name: 'Projects', type: 'relation', to: 'p' }] }, { id: 'p', name: 'Projects', props: [{ name: 'Name', type: 'title' }, { name: 'Status', type: 'status', options: st(['Idea', 'todo'], ['Planned', 'todo'], ['Active', 'doing'], ['Paused', 'doing'], ['Finished', 'closed'], ['Dropped', 'closed']) }] }, { id: 'e', name: 'Events', props: [{ name: 'Name', type: 'title' }, { name: 'Date', type: 'date' }] }],
  tasks: [T('a', 'Call the bank', at(0) + 'T18:30:00'), T('b', 'Send the form', at(0)), T('c', 'Book the train', at(0)), T('w', 'Water the plants', at(0), [], { doneOn: at(0) }), T('o', 'Order seeds', at(1)), T('m', 'Measure the beds', at(2), ['g']), T('l', 'Pack the tent', '', ['r'])],
  projects: [P('g', 'Garden plan', 'Active', 'active'), P('r', 'Trip in March', 'Active', 'active'), P('s', 'Reading list', 'Planned', 'planned'), P('i', 'Weekend pottery class', 'Idea', 'idea'), P('z', 'Old shelf', 'Finished', 'finished', { old: true, order: 14 })],
  events: [{ id: 'e1', name: 'Dentist', start: at(2) + 'T11:00:00', end: '', state: 'open', status: '', by: '' }], jots: [{ day: at(0), type: '', time: '5:12 pm', text: 'Gift idea: the blue teapot', to: '' }, { day: at(0), type: '', time: '9:12 am', text: 'Ask about the warranty', to: '' }, { day: at(-1), type: 'Task', time: '6:20 pm', text: 'Renew the library card', to: 'o' }],
  brief: { day: at(0), paras: [[{ t: 'A light Sunday. ' }, { t: 'Call the bank', id: 'a' }, { t: ' before 6:30, then dinner with Asha at 7. The ' }, { t: 'Garden plan', id: 'g' }, { t: ' has waited nine days.' }]] },
  entries: [{ id: '1', type: 'journal', created: at(0) + 'T13:10:00', text: 'Lunch by the lake, and a long talk.\nThe second line.' }, { id: '3', type: 'journal', created: at(-1) + 'T21:40:00', text: 'Finished the shelf at last.' }] };
(async () => {
  const b = await chromium.launch(), shots = process.env.SHOTS;
  const mk = async (state = STATE, o = {}, screen = { nw: 184, nh: 32, w: 1470, h: 956, real: true }) => {
    const c = await b.newContext({ viewport: { width: 1200, height: 640 }, deviceScaleFactor: 2, timezoneId: 'Asia/Kolkata', colorScheme: 'dark', ...o }), p = await c.newPage(); p.errs = []; p.setDefaultTimeout(5000);
    p.on('pageerror', e => p.errs.push(e.message)); p.on('console', m => m.type() === 'error' && p.errs.push(m.text()));
    await p.clock.install({ time: new Date('2026-12-27T12:16:00Z') });
    await p.addInitScript(([s, inbox]) => {
      window.calls = []; window.wrote = {}; window.answers = { key: { has: !!s.bases } };
      const N = { load: () => JSON.stringify(s), save: a => (window.kept = a.text, true), key: a => a.do === 'has' ? !!s.bases : true, capture: a => (wrote[a.name] = a.text, ''), captures: () => ['{"id":"9","type":"thought","created":"2026-12-27T11:20:00","text":"A good map leaves things out."}'],
        calendar: () => ({ allowed: true, calendars: [{ id: 'k', name: 'Personal' }, { id: 'h', name: 'Holidays' }], events: [{ event: 'd', name: 'Dinner with Asha', begin: +new Date('2026-12-27T19:00:00'), end: +new Date('2026-12-27T21:00:00'), calendar: 'k' }, { event: 'q', name: 'Call with Ravi', begin: +new Date('2026-12-27T17:50:00'), end: +new Date('2026-12-27T18:10:00'), calendar: 'k', join: 'https://meet.example/x' }] }),
        http: a => { if (a.path.startsWith('blocks/g/')) return { status: 200, body: JSON.stringify({ results: [{ id: 'h', type: 'heading_2', heading_2: { rich_text: [{ plain_text: 'Notes' }] } }, { id: 'x', type: 'bulleted_list_item', bulleted_list_item: { rich_text: [{ plain_text: '24 Dec 2026, 5:11 pm', annotations: { bold: true } }, { plain_text: ' Tomatoes on the south wall this time.' }] } }] }) }; throw new Error('offline'); },
        login: a => !!a.on, allow: () => true, guess: () => '', keys: () => true };
      window.fake = async (op, a = {}) => { calls.push({ ...a, op }); return N[op]?.(a); };
      document.addEventListener('DOMContentLoaded', () => { document.body.style.background = 'linear-gradient(120deg,#e8a27c,#5a86c9 45%,#7d6bd0)'; });
    }, [state]);
    await p.goto('file://' + path.resolve(__dirname, '../web/index.html')); await p.waitForFunction(() => typeof qt !== 'undefined' && qt.ready, null, { timeout: 5000 }).catch(e => { throw new Error(p.errs.join('\n') || e); }); await p.evaluate(s => qt.screen(s), screen); await p.clock.runFor(400); return p;
  };
  const shot = async (p, n) => { await p.clock.runFor(400); await p.waitForTimeout(260); if (shots) await p.screenshot({ path: shots + '/' + n + '.png' }); };
  const last = (p, op) => p.evaluate(op => calls.filter(c => c.op === op).pop(), op), queue = p => p.evaluate(() => core.s.queue.map(({ kind, text, day, type, stage, project, task }) => JSON.parse(JSON.stringify({ kind, text, day, type, stage, project, task })))), strip = p => p.locator('#strip').innerText().then(t => t.replace(/\s+/g, ' ').trim());
  // nothing may be cut off or lie outside the shape
  const fits = async (p, n) => { await p.clock.runFor(400); await p.waitForTimeout(260); const bad = await p.evaluate(() => { const z = document.getElementById('clip').getBoundingClientRect(); return [...document.querySelectorAll('#open button,#open textarea,#open small,#open .cd')].filter(e => { const r = e.getBoundingClientRect(); return r.width && (r.right > z.right + 1 || r.left < z.left - 1 || !e.closest('.bd') && r.bottom > z.bottom + 1); }).map(e => e.outerHTML.slice(0, 90)); }); eq(bad, [], n); };

  // Each part has its own page, and they run side by side.
  await Promise.all([async () => { let p = await mk();
  // closed: the next thing with a time stands beside the notch
  eq(await strip(p), 'Call with Ravi 5:50 pm'); await shot(p, 'closed'); { const s = await last(p, 'shape'); assert(s.w > 184 + 24 && s.w < 600 && s.h === 32, JSON.stringify(s)); }
  // from the keyboard: the line, a place by its key, Return
  await p.evaluate(() => qt.hot(-1)); await shot(p, 'line'); await fits(p, 'line'); eq(await p.evaluate(() => [mode, document.activeElement.id]), ['line', 'line']); eq(await p.locator('#places .on').count(), 0);
  await p.keyboard.type('The book says habits need a place, not only a time.'); eq(await p.locator('#places .on').innerText().then(t => t.replace(/\s+/g, ' ')), '⌘1 Journal'); await p.evaluate(() => qt.key(1)); await shot(p, 'writing'); await p.keyboard.press('Enter'); await p.clock.runFor(100);
  eq(await p.evaluate(() => mode), 'closed'); eq(await strip(p), 'Saved as Thought.'); await shot(p, 'saved'); { const e = await p.evaluate(() => wrote['Phone captures Mac.txt'].trim().split('\n').map(JSON.parse).pop()); eq([e.type, e.text], ['thought', 'The book says habits need a place, not only a time.']); }
  // a key for one place opens there; Tab goes on; Shift and Return start a new line
  await p.evaluate(() => qt.hot(2)); await p.clock.runFor(300); eq(await p.locator('#places .on').innerText().then(t => t.replace(/\s+/g, ' ')), '⌘3 Task'); await p.keyboard.press('Tab'); await p.keyboard.type('one'); await p.keyboard.press('Shift+Enter'); await p.keyboard.type('two'); await fits(p, 'two lines'); await p.keyboard.press('Escape'); await p.clock.runFor(300);
  // closed with words on it, it keeps them
  eq(await strip(p), 'Draft 5:50 pm'); await shot(p, 'draft'); await p.evaluate(() => qt.hot(-1)); eq(await p.inputValue('#line'), 'one\ntwo'); await p.keyboard.press('Enter'); await p.clock.runFor(100); eq((await queue(p)).pop(), { kind: 'jot', text: 'one\ntwo' }); await p.clock.runFor(1600); eq(await strip(p), 'Kept until it can be sent.'); await p.clock.runFor(3000);
  }, async () => { let p;
  // a click opens the board; it closes when the mouse leaves, but not with words on the line
  p = await mk(); await p.click('#strip'); await shot(p, 'board'); await fits(p, 'board'); eq(await p.locator('.cd .hd span').allInnerTexts(), ['Today', 'Notes', 'Capture', 'Projects', 'Coming up']);
  { const h = await p.evaluate(() => ['notes', 'projects'].map(k => document.querySelector(`[data-card=${k}]`).getBoundingClientRect().height)); eq(Math.round(h[0] / (h[0] + h[1]) * 10), 6); }
  await p.evaluate(() => qt.hover(false)); await p.clock.runFor(600); eq(await p.evaluate(() => mode), 'closed'); await p.click('#strip'); await p.clock.runFor(400);
  await p.keyboard.type('Pay the rent friday 10am'); await p.evaluate(() => { qt.key(2); qt.hover(false); }); await p.clock.runFor(900); eq(await p.evaluate(() => mode), 'board'); await shot(p, 'task'); eq(await p.locator('.hi').getAttribute('data-card'), 'soon'); eq(await p.locator('.new').innerText().then(t => t.replace(/\s+/g, ' ').trim()), 'Pay the rent Fri, 10:00 am');
  await p.keyboard.press('Enter'); await p.clock.runFor(100); eq((await queue(p)).pop(), { kind: 'task', text: 'Pay the rent', day: '2027-01-01T10:00:00+05:30' }); eq(await p.inputValue('#line'), ''); assert(await p.locator('[data-card=soon]', { hasText: 'Pay the rent' }).count());
  // ticks, days, the focus timer, joining a call
  await p.getByRole('checkbox', { name: 'Book the train' }).click(); eq((await queue(p)).pop(), { kind: 'status', task: 'c' }); eq(await p.locator('.r.did', { hasText: 'Book the train' }).count(), 1);
  await p.locator('.n', { hasText: 'Send the form' }).click(); await p.locator('.chips button', { hasText: 'Tomorrow' }).click(); eq((await queue(p)).pop(), { kind: 'due', task: 'b', day: '2026-12-28' }); await p.getByText('Join').click(); eq((await last(p, 'open')).url, 'https://meet.example/x'); await p.click('#strip');
  await p.clock.runFor(400); await p.waitForTimeout(260); await p.mouse.move(5, 5); await p.locator('.r', { hasText: 'Call the bank' }).first().hover(); await p.getByLabel('Start the focus timer for Call the bank').click(); await p.clock.runFor(61000); assert(/^Call the bank 2[34]:\d\d$/.test(await strip(p))); await shot(p, 'timer'); await p.getByLabel('Pause').click(); const t = await strip(p); await p.clock.runFor(5000); eq(await strip(p), t); eq(await p.evaluate(() => mode), 'closed'); await p.getByLabel('Go on').click(); await p.clock.runFor(24 * 60000 + 5000); eq(await strip(p), 'Call the bank Time is up'); eq((await last(p, 'alert')).body, 'Call the bank'); await p.clock.runFor(61000);
  }, async () => { let p;
  // cards grow, with the others on the left
  p = await mk(); await p.click('#strip'); await p.locator('.br [role=button]', { hasText: 'Garden plan' }).click(); await p.clock.runFor(100); await shot(p, 'projects'); await fits(p, 'projects'); eq(await p.evaluate(() => document.querySelector('.mini').getBoundingClientRect().left < document.querySelector('.big').getBoundingClientRect().left), true); assert(await p.getByText('Tomatoes on the south wall').isVisible());
  await p.click('#line'); await p.keyboard.type('Fix the tap tomorrow'); await p.evaluate(() => qt.key(2)); eq(await p.locator('#pill').innerText(), 'Task in Garden plan'); await p.keyboard.press('Enter'); await p.clock.runFor(50); eq((await queue(p)).pop(), { kind: 'task', text: 'Fix the tap', day: '2026-12-28', project: 'g' });
  await p.locator('.r', { hasText: 'Weekend pottery' }).locator('.n').click(); await p.getByText('Make it a project').click(); eq((await queue(p)).pop(), { kind: 'stage', task: 'i' });
  await p.locator('.mini', { hasText: 'Capture' }).click(); await p.clock.runFor(50); await shot(p, 'capture'); await fits(p, 'capture');
  // an entry of this Mac can be changed here, one from the phone can't
  await p.locator('.e', { hasText: 'Lunch by the lake' }).click(); eq(await p.locator('#pill').innerText(), '↩ Save changes'); await shot(p, 'edit'); await p.fill('#line', 'Lunch by the sea'); await p.keyboard.press('Enter'); await p.clock.runFor(100); assert(await p.evaluate(() => wrote['Phone captures Mac.txt'].includes('Lunch by the sea'))); eq(await p.inputValue('#line'), '');
  await p.locator('.e', { hasText: 'Finished the shelf' }).click(); await p.getByText('Delete', { exact: true }).click(); await p.getByText('Click again to delete').click(); await p.clock.runFor(100); assert(!await p.evaluate(() => wrote['Phone captures Mac.txt'].includes('shelf'))); await p.locator('.chips button', { hasText: 'Thought' }).click(); eq(await p.locator('.big .e').first().evaluate(e => e.tagName), 'DIV');
  for (const [n, c] of [['Notes', 'notes'], ['Coming up', 'soon'], ['Today', 'today']]) { await p.locator(`.mini[data-card=${c}]`).click(); await shot(p, c); await fits(p, c); }
  await p.keyboard.press('Escape'); eq(await p.locator('.board').count(), 1);
  // the settings
  await p.click('#gear'); await p.clock.runFor(50); await shot(p, 'settings'); await fits(p, 'settings');
  await p.getByRole('switch', { name: 'Show what is next' }).click(); eq(await p.evaluate(() => core.s.next), false); await p.getByRole('radio', { name: 'Forest' }).click(); eq(await p.evaluate(() => document.documentElement.dataset.cover), '1'); await p.getByRole('radio', { name: 'Blue' }).click();
  for (const [n, c] of [['Notion', 'connect'], ['Morning brief', 'alerts'], ['New folder', 'folders'], ['Personal', 'calendars'], ['Shortcuts', 'mac']]) { await p.locator('.set .n', { hasText: n }).first().click(); await shot(p, 's-' + c); await fits(p, c); if (c === 'alerts') { await p.getByRole('switch', { name: 'Morning brief' }).click(); eq(await p.evaluate(() => core.s.alerts), { brief: '07:00' }); eq((await last(p, 'allow')).what, 'alerts'); } if (c === 'folders') { await p.getByLabel('New folder').fill('Dreams'); await p.keyboard.press('Enter'); eq(await p.evaluate(() => S.buttons), ['Journal', 'Thought', 'Dreams']); } if (c === 'mac') { await p.locator('.chips button', { hasText: '⌃⌥ Space' }).click(); eq((await last(p, 'keys')).hot, 1); } await p.keyboard.press('Escape'); }
  await p.locator('.set .n', { hasText: /^Notes$/ }).click(); await p.locator('.big .n', { hasText: 'Tasks' }).first().click(); eq(await p.locator('.big .n').allInnerTexts(), ['‹ Back', 'Tasks', 'Projects', 'None']); eq(p.errs, []);
  }, async () => { let p;
  // an answer that arrives does not take away what is being written
  p = await mk({}); eq(await p.evaluate(() => mode + page), 'settingsconnect'); await shot(p, 'first'); await fits(p, 'first'); await p.getByLabel('Paste your Notion key').fill('abc'); await p.evaluate(() => core.tell()); eq(await p.getByLabel('Paste your Notion key').inputValue(), 'abc');
  }, async () => { let p;
  // the light look, no notch, a drop, an empty board, a narrow screen
  p = await mk(STATE, { colorScheme: 'light' }); await p.click('#strip'); await shot(p, 'light'); p = await mk({ met: true }, {}, { nw: 180, nh: 24, w: 1000, h: 700, real: false }); eq(await strip(p), 'Call with Ravi 5:50 pm'); await p.evaluate(() => qt.drop('https://example.com')); eq(await p.inputValue('#line'), 'https://example.com'); await p.keyboard.press('ArrowDown'); await shot(p, 'empty'); await fits(p, 'empty'); eq(p.errs, []);
  }, async () => { let p;
  // opened by the mouse alone, if a person wants that; a brush past the notch does nothing
  p = await mk({ ...STATE, hover: true }); await p.evaluate(() => { qt.hover(true); qt.hover(false); }); await p.clock.runFor(700); eq(await p.evaluate(() => mode), 'closed'); await p.evaluate(() => qt.hover(true)); await p.clock.runFor(250); eq(await p.evaluate(() => mode), 'board');
  }].map(f => f()));
  await b.close(); console.log('page ok');
})().catch(e => { console.error(e); process.exit(1); });
