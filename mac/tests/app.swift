// The real window with the real page, driven from inside. Only in the build for tests; run it with tests/app.sh.
import Cocoa
import WebKit

func test(_ p: Page) {
    print("key stored:", Secret.write("made-up")); Secret.known = nil; fflush(stdout)
    Task { @MainActor in
        @MainActor func fail(_ why: String) -> Never { print("FAILED:", why); fflush(stdout); exit(1) }
        @MainActor func wait(_ ms: Int) async { try? await Task.sleep(nanoseconds: UInt64(ms) * 1_000_000) }
        @MainActor func js(_ s: String) async -> String { await withCheckedContinuation { c in p.web.evaluateJavaScript("String(" + s + ")") { v, e in c.resume(returning: v as? String ?? "\(e as Any)") } } }
        @MainActor func until(_ what: String, _ ok: () async -> Bool) async { for _ in 0..<300 { if await ok() { print("ok", what); fflush(stdout); return }; await wait(100) }; await shot("failed"); fail(what + " | " + (await js("JSON.stringify({mode,page,line:line.value,message:core.message,queue:core.s.queue})"))) }
        @MainActor func ask(_ op: String, _ a: [String: Any] = [:]) async -> Any? { await withCheckedContinuation { c in p.answer(op, a) { v, e in c.resume(returning: e.map { "error " + $0 } ?? v) } } }
        @MainActor func shot(_ name: String) async {
            guard let dir = env["SHOTS"] else { return }
            await wait(450)
            let t = Process(); t.executableURL = URL(fileURLWithPath: "/usr/sbin/screencapture"); t.arguments = ["-x", dir + "/" + name + ".png"]
            try? t.run(); for _ in 0..<50 where t.isRunning { await wait(100) }; if t.isRunning { t.terminate() }
            if let i = try? await p.web.takeSnapshot(configuration: nil), let d = i.tiffRepresentation, let b = NSBitmapImageRep(data: d) { try? b.representation(using: .png, properties: [:])?.write(to: URL(fileURLWithPath: dir + "/" + name + "-page.png")) }
        }
        @MainActor func key(_ s: String, _ code: UInt16 = 0, _ f: NSEvent.ModifierFlags = []) {
            for t in [NSEvent.EventType.keyDown, .keyUp] { NSApp.postEvent(NSEvent.keyEvent(with: t, location: .zero, modifierFlags: f, timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: p.panel.windowNumber, context: nil, characters: s, charactersIgnoringModifiers: s, isARepeat: false, keyCode: code)!, atStart: false) }
        }
        @MainActor func click(_ sel: String) async {
            let at = (await js("(r => (r.x + r.width / 2) + ',' + (r.y + r.height / 2))(document.querySelector('\(sel)').getBoundingClientRect())")).split(separator: ",").compactMap { Double($0) }
            guard at.count == 2 else { fail("no " + sel) }
            for t in [NSEvent.EventType.leftMouseDown, .leftMouseUp] { NSApp.postEvent(NSEvent.mouseEvent(with: t, location: NSPoint(x: at[0], y: p.panel.frame.height - at[1]), modifierFlags: [], timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: p.panel.windowNumber, context: nil, eventNumber: 0, clickCount: 1, pressure: 1)!, atStart: false) }
        }
        CGWarpMouseCursorPosition(CGPoint(x: 300, y: 600))
        let folder = env["QT_HOME"]! + "/captures", mine = folder + "/Phone captures Mac.txt"
        @MainActor func written() -> String { (try? String(contentsOfFile: mine, encoding: .utf8)) ?? "" }

        // The page is not spoken to here, since that would wake it.
        for _ in 0..<60 where !p.ready { await wait(100) }
        if !p.ready || Secret.known != nil { fail("the page waits for the key") }
        print("ok the page starts before macOS hands out the key"); fflush(stdout)
        await until("and goes on once it has the key") { ((try? String(contentsOf: home.appendingPathComponent("state.json"), encoding: .utf8)) ?? "").contains("Call the bank") }
        await until("it reads Notion through the app") { await js("core.s.tasks.map(t => t.name)") == "Call the bank" }
        let screen = NSScreen.screens[0].frame
        await until("the window stands at the top, in the middle") { abs(p.panel.frame.maxY - screen.maxY) < 1 && abs(p.panel.frame.midX - p.middle.x) <= 1 && p.panel.isVisible }
        await shot("closed")

        // The shortcut, as macOS delivers it
        await until("the shortcuts are taken") { await js("String(taken)") == "false,false" }
        let finder = NSRunningApplication.runningApplications(withBundleIdentifier: "com.apple.finder").first
        print("note: in front is", NSWorkspace.shared.frontmostApplication?.bundleIdentifier ?? "none", "and active is", NSApp.isActive)
        await until("Finder is in front") {
            // macOS may refuse a program that is not in front itself, so the system is asked too.
            finder?.activate(options: .activateIgnoringOtherApps); let t = Process(); t.executableURL = URL(fileURLWithPath: "/usr/bin/open"); t.arguments = ["-b", "com.apple.finder"]; try? t.run(); t.waitUntilExit(); await wait(300)
            return NSWorkspace.shared.frontmostApplication?.bundleIdentifier == "com.apple.finder" } // macOS 15 can still call this app active, though Finder has the menu bar
        let space = CGEvent(keyboardEventSource: nil, virtualKey: 49, keyDown: true)!; space.flags = .maskAlternate; space.post(tap: .cghidEventTap)
        await wait(800)
        if await js("mode") == "closed" { print("note: this Mac lets no program press keys, so the shortcut is called by hand"); p.keys.pressed(-1) }
        await until("the shortcut opens the line, with the keyboard") { let m = await js("mode"), at = await js("document.activeElement.id"); return m == "line" && at == "line" && p.panel.isKeyWindow }
        let front = { NSWorkspace.shared.frontmostApplication?.bundleIdentifier ?? "none" }
        print("note: in front is", front(), "and active is", NSApp.isActive, "policy", NSApp.activationPolicy().rawValue)
        await until("without taking the front from the app in use") { front() == "com.apple.finder" }
        for c in "A line from the Mac" { key(String(c)) }
        await until("typing reaches the line") { await js("line.value") == "A line from the Mac" }
        key("2", 19, .command)
        await until("command and 2 choose Thought") { await js("now().name") == "Thought" }
        await shot("line")
        key("\r", 36)
        await until("Return writes it to the folder") { written().contains(#""text":"A line from the Mac""#) && written().contains(#""type":"thought""#) }
        await wait(500); print("note: closed, in front is", front(), "and active is", NSApp.isActive)
        await until("and closes") { await js("mode") == "closed" && !p.panel.isKeyWindow }
        await shot("saved")
        // The shortcut for speaking. The microphone itself is left out: a Mac without a person can't allow it.
        _ = await js("(window.speak_ = speak, speak = () => { window.spoke = 1; }, 1)")
        space.flags = [.maskAlternate, .maskShift]; space.post(tap: .cghidEventTap); await wait(800)
        if await js("mode") == "closed" { print("note: the shortcut for speaking is called by hand"); p.keys.pressed(Keys.talk - 1) }
        await until("the shortcut for speaking opens the line and listens") { let s = await js("String(window.spoke)"), m = await js("mode"); return s == "1" && m == "line" && p.panel.isKeyWindow }
        _ = await js("(speak = speak_, close(), 1)"); await until("and the line closes again") { await js("mode") == "closed" }

        // WebKit sizes some boxes in its own way, so each page is looked through for words without room
        @MainActor func whole(_ page: String) async { await wait(250); let bad = await js("[...document.querySelectorAll('#n *')].filter(e => e.offsetParent && [...e.childNodes].some(c => c.nodeType === 3 && c.data.trim()) && !/SCRIPT|STYLE|OPTION/.test(e.tagName)).filter(e => { const g = document.createRange(); g.selectNodeContents(e); const t = g.getBoundingClientRect(), r = e.getBoundingClientRect(); return r.width < 3 || getComputedStyle(e).display !== 'inline' && t.width > r.width + 1.5; }).map(e => e.innerText + ' in ' + e.parentNode.className).join(' | ')"); if bad.isEmpty { print("ok no word is cut on", page) } else { await shot("failed"); fail("cut on " + page + ": " + bad) } }

        // The board
        await click("#strip")
        await until("a click opens the board") { await js("mode") == "board" && p.panel.isKeyWindow }
        await until("it opens on the one thing now") { await js("document.querySelector('.fb .who b').innerText") == "Call the bank" }
        await shot("open"); await whole("the first page"); await click(".who"); await until("a click on the name opens the tasks") { await js("String(document.querySelectorAll('.menu').length)") == "1" }; await shot("choose"); await whole("the list of tasks"); key("\u{1b}", 53); await until("and Escape closes them") { let n = await js("String(document.querySelectorAll('.menu').length)"), m = await js("mode"); return n == "0" && m == "board" }
        for (k, c) in [("f", "focus"), ("p", "projects"), ("c", "capture")] { key(k); await until("the key " + k + " opens " + c) { await js("card") == c }; await shot(c); await whole(c) }
        await until("the field of Capture has the keyboard") { await js("document.activeElement.id") == "line" }
        key("\u{1b}", 53); await until("Escape leaves the field") { await js("document.activeElement.id") != "line" }
        key("t"); await until("the key t opens today") { await js("card") == "today" }; await shot("today"); await whole("today"); for q in ["soon", "habits"] { _ = await js("(go('today', '\(q)'), 1)"); await wait(200); await shot(q); await whole(q) }; _ = await js("(go('today', 'day'), 1)")
        // Four sessions with long names: each name stands whole on its card, in WebKit too
        let names = "['Choose which ideas to keep for spring','Comment on the app review and pick a design','Start the plan for the garden','Set the priorities for the week']"
        await until("long names stand whole on their cards") { await js("(core.s.alerts.task = '', core.mac.events = \(names).map((name, i) => ({ event: 'n' + i, name, begin: +new Date(today() + 'T0' + (6 + i) + ':00:00'), end: +new Date(today() + 'T0' + (6 + i) + ':50:00'), calendar: 'k', pages: ['a'] })), core.tell(), [...document.querySelectorAll('.dy_ .it .n')].filter(e => { const t = e.firstChild.getBoundingClientRect(), r = e.getBoundingClientRect(); return e.innerText.length > 25 && t.height >= 30 && t.right <= r.right + 1 && t.bottom <= r.bottom + 1; }).length)") == "4" }
        await shot("names"); _ = await js("(core.mac.events = [], core.tell(), 1)")
        await until("the sound at the end of a session is there") { await js("(window.heard_ ??= (native('sound').then(v => { window.heard_ = v; }), 'waiting'))") == "true" }
        await click("#tabs button:nth-child(1)"); await until("and one on Capture") { await js("card") == "capture" }
        await click(".fil button:nth-child(2)"); await until("and one on a folder") { await js("sub.capture") == "journal" }
        await until("the phone's note is there") { await js("document.body.innerText.includes('Written on the phone')") == "true" }
        await shot("board")
        await click("#tabs button:nth-child(2)"); await until("back on Today") { await js("card") == "today" }
        await click("#state"); await until("a click on the bar gives the notch to writing") { await js("mode + document.activeElement.id") == "lineline" }; await shot("writing"); key("a", 0, .shift); await until("a letter") { let m = await js("mode"), t = await js("line.value"); return m == "line" && t.lowercased() == "a" }
        NSPasteboard.general.clearContents(); NSPasteboard.general.setString("pasted words", forType: .string)
        key("a", 0, .command); await wait(200); key("v", 9, .command)
        await until("command A and V work") { await js("line.value") == "pasted words" }
        key("\u{1b}", 53); await until("Escape goes back to the page") { await js("mode") == "board" }
        key("\u{1b}", 53); await until("then to the first view") { let m = await js("mode"), c = await js("card"); return m == "board" && c == "" }
        key("\u{1b}", 53)
        await until("Escape closes, and keeps a draft") { let m = await js("mode"), d = await js("core.s.draft"); return m == "closed" && d == "pasted words" }
        _ = await js("core.set('draft', '')")
        // The icon in the menu bar
        @MainActor func choose(_ title: String) { let m = p.bar.menu; p.bar.menuNeedsUpdate(m); if let i = m.items.firstIndex(where: { $0.title == title }) { m.performActionForItem(at: i) } else { fail("no " + title + " in the menu") } }
        await until("the icon stands in the menu bar") { p.bar.item.button?.window != nil && p.bar.item.isVisible }
        choose("Call the bank")
        await until("the menu starts a session on a task") { await js("timer && timer.name") == "Call the bank" && !p.bar.timer.isEmpty }
        choose("Open")
        await until("the menu opens the board, with the timer on it") { let m = await js("mode"), t = await js("document.querySelector('.fb').innerText"); return m == "board" && t.contains("Call the bank") && p.panel.isKeyWindow }
        await shot("timer")
        _ = await js("(timer.since -= 5 * 60000, timer.from -= 5 * 60000, 1)")
        choose("Stop: Call the bank")
        await until("the menu stops it, and it asks what got done") { let m = await js("mode"), at = await js("document.activeElement.id"); return m == "end" && at == "line" && p.bar.timer.isEmpty }
        for c in "Paid" { key(String(c)) }
        await until("the answer reaches the line") { await js("line.value") == "Paid" }
        await shot("ending")
        key("\r", 36)
        await until("Return ends the session") { let m = await js("mode"), f = await js("core.s.focus.minutes"); return m == "closed" && f == "5" }
        choose("Settings…")
        await until("the settings open") { await js("mode") == "settings" }
        await shot("settings"); await whole("the settings")
        // Another window takes the keyboard
        let w = NSWindow(contentRect: NSRect(x: 100, y: 100, width: 200, height: 100), styleMask: [.titled], backing: .buffered, defer: false)
        w.isReleasedWhenClosed = false; NSApp.activate(ignoringOtherApps: true); w.makeKeyAndOrderFront(nil)
        await until("it closes when another window is used") { await js("mode") == "closed" }
        w.close()
        NSApp.activate(ignoringOtherApps: true); p.keys.pressed(-1)
        await until("it opens while this app is in front") { let m = await js("mode"); return m == "line" && p.panel.isKeyWindow && front() != "com.apple.finder" }
        key("\u{1b}", 53)
        await until("and steps back when it closes") { front() == "com.apple.finder" && p.panel.isVisible }

        // The evening reminder comes down by itself, and leaves the keyboard where it is
        _ = await js("(core.pick('habits', 'here'), core.add({ kind: 'habit', text: 'Read', often: 'Every day' }), 1)"); await until("a habit is there") { await js("left_().length") == "1" }
        _ = await js("(core.drop(), 1)"); await until("the reminder comes down") { let m = await js("mode"); return m == "left" && p.panel.isVisible }
        await wait(700); await shot("reminder"); print("note: reminder, in front is", front(), "and the keyboard is here:", p.panel.isKeyWindow); await until("and does not take the keyboard") { !p.panel.isKeyWindow && front() == "com.apple.finder" }
        await click(".rem button:nth-child(1)"); await until("a click ticks the habit") { await js("left_().length") == "0" }; await until("and then it goes") { await js("mode") == "closed" }

        // A real pointer, through the whole of macOS
        @MainActor func point(_ x: Double, _ y: Double, _ kinds: [CGEventType] = [.mouseMoved]) async { for k in kinds { CGEvent(mouseEventSource: nil, mouseType: k, mouseCursorPosition: CGPoint(x: x, y: y), mouseButton: .left)?.post(tap: .cghidEventTap); await wait(60) } }
        let x = Double(p.middle.x), press: [CGEventType] = [.mouseMoved, .leftMouseDown, .leftMouseUp]
        _ = await js("(core.set('hover', false), 1)")
        await point(300, 600); await wait(300)
        await until("the pointer is seen on the notch") { await point(x, 8); return await js("over") == "true" }
        await point(x, 8, press)
        await until("a real click opens the board") { await js("mode") == "board" }
        await wait(500); await shot("pointer")
        await point(x, 100); await wait(700)
        await until("it stays while the pointer is on it") { await js("mode") == "board" }
        await point(x, 740, press)
        await until("a click outside closes it") { await js("mode") == "closed" }
        p.tell("settings()"); await until("the settings again") { await js("mode") == "settings" }
        await point(x, 200); await wait(200); await point(x, 740)
        await until("they close when the pointer leaves") { await js("mode") == "closed" }
        p.keys.pressed(-1); await until("the shortcut, with the pointer elsewhere") { await js("mode") == "line" }
        await wait(900); await until("stays open") { await js("mode") == "line" }
        await point(10, 740, press)
        await until("and closes with a click outside") { await js("mode") == "closed" }
        _ = await js("(back = false, core.set('hover', true), 1)")
        await point(x, 740); await wait(300)
        _ = await js("(window.frames_ = [], (function f(t) { const w = document.getElementById('n').getBoundingClientRect(); frames_.push([Math.round(t), Math.round(w.width), Math.round(w.height)]); if (frames_.length < 200) requestAnimationFrame(f); })(performance.now()), 1)")
        // The test Macs ask for less motion and get none; here the growing itself is measured, and what holds up the app's main thread.
        print("less motion:", await js("matchMedia('(prefers-reduced-motion:reduce)').matches"))
        _ = await js("(document.head.appendChild(document.createElement('style')).textContent = '#n{transition:width .28s cubic-bezier(.2,.9,.25,1),height .28s cubic-bezier(.2,.9,.25,1)!important}', 1)")
        let held = Held(); held.start()
        let frame = p.panel.frame
        await point(x, 8)
        // How evenly it grows: the gaps between the frames that the page draws, from the first to the last size
        await until("resting on the notch opens the board") { await js("mode") == "board" }
        await wait(900); print("frames", await js("JSON.stringify(frames_.filter((f, i, l) => i && l[i - 1][1] < l.at(-1)[1] && f[1] > 180 || l[i + 1]?.[1] > 180 && f[1] < 200).concat([['gaps over 40 ms']], frames_.flatMap((f, i, l) => i && f[0] - l[i - 1][0] > 40 ? [[l[i - 1][0], f[0] - l[i - 1][0]]] : [])))"))
        print("held up, ms after the pointer came:", held.stop())
        await until("the window keeps its size") { p.panel.frame == frame }
        await point(x, 200); await wait(200); await point(x, 740)
        await until("leaving closes it") { await js("mode") == "closed" }
        await point(x, 8); await point(300, 600); await wait(500)
        await until("brushing past does nothing") { await js("mode") == "closed" }
        await point(x, 8); await until("open once more") { await js("mode") == "board" }
        await wait(400); await point(x, 60); await click("#line"); await until("a click on the field") { await js("document.activeElement.id") == "line" }; for c in "Stay" { key(String(c)) }
        await until("words on the line") { await js("line.value") == "Stay" }
        await point(x, 740)
        await until("leaving closes it, and keeps the draft") { let m = await js("mode"), d = await js("core.s.draft"); return m == "closed" && d == "Stay" }

        // The same when macOS tells nothing of the pointer, as over a real notch
        p.ears.forEach { if let e = $0 { NSEvent.removeMonitor(e) } }
        _ = await js("(core.set('hover', false), core.set('draft', ''), 1)"); await wait(400)
        await point(300, 600); await wait(600); await point(x, 8)
        await until("the pointer is seen without the listeners") { await js("over") == "true" }
        await point(x, 8, press); await until("and a click opens the board") { await js("mode") == "board" }
        await point(x, 200); await wait(300); await point(x, 740)
        await until("and leaving closes it") { await js("mode") == "closed" }
        await wait(500); print("log:", (try? String(contentsOf: Log.file, encoding: .utf8)) ?? "none")

        // What the page asks the Mac for
        await until("the key is kept in the keychain") { let a = await ask("key", ["do": "set", "key": "made-up"]) as? Bool; Secret.known = nil; let b = await ask("key", ["do": "has"]) as? Bool; return a == true && b == true }
        _ = await ask("key", ["do": "forget"])
        await until("and forgotten") { await ask("key", ["do": "has"]) as? Bool == false }
        await until("a folder that is gone is said") { await ask("capture", ["dir": "/nowhere", "name": "Phone captures Mac.txt", "text": ""]) as? String == "gone" }
        await until("no other file can be written") { await ask("capture", ["dir": folder, "name": "Other.txt", "text": ""]) as? String == "name" }
        await until("no other address can be asked") { (await ask("http", ["method": "GET", "path": "../x"]) as? String)?.hasPrefix("error") == true }
        await until("the calendar answers") { (await ask("calendar", ["from": Date().timeIntervalSince1970 * 1000, "days": 7]) as? [String: Any])?["allowed"] is Bool }
        await until("the task of a session is found") { let a = "00112233445566778899aabbccddeeff"; return Days.pages("1. Look https://claude.ai/x/\(a)\nTask: https://app.notion.com/p/\(a)\n<a href=\"https://www.notion.so/me/Sand-the-boards-\(a)?pvs=4\">x</a>") == [a, a] && Days.pages(nil).isEmpty }
        await until("the links of calls are found") { Days.join([nil, "Room 4", "Join: https://meet.google.com/abc-defg-hij\nBye"]) == "https://meet.google.com/abc-defg-hij" && Days.join(["https://example.com"]) == "" }
        await until("everything is stored") { (try? p.store.load())?.contains("A line from the Mac") == true }
        await until("a broken file is put aside") { let s = Store(URL(fileURLWithPath: env["QT_HOME"]! + "/other")); _ = s.save("{"); s.aside(); return (try? s.load()) == "" }
        print("app ok"); fflush(stdout); exit(0)
    }
}

/// Asks the main thread for an answer again and again, and notes when it took long.
final class Held: @unchecked Sendable {
    private var on = true, long: [String] = []
    private let begin = ProcessInfo.processInfo.systemUptime
    func start() {
        Thread.detachNewThread { [self] in
            while on { let t = ProcessInfo.processInfo.systemUptime; DispatchQueue.main.sync {}; let d = ProcessInfo.processInfo.systemUptime - t; if d > 0.04 { long.append("\(Int((t - begin) * 1000))+\(Int(d * 1000))") }; Thread.sleep(forTimeInterval: 0.005) }
        }
    }
    func stop() -> [String] { on = false; return long }
}
