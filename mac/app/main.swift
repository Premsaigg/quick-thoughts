// The Mac's part of Quick thoughts: the window at the notch, and what a web page can't do by itself.
// What the app knows and shows is in web/. The page asks here by name (see `answer`), and hears of the Mac through its object `qt`.
import AVFoundation
import Carbon.HIToolbox
import Cocoa
import EventKit
import ServiceManagement
import Speech
import UserNotifications
import WebKit

typealias Reply = (Any?, String?) -> Void

/// A window without a frame that stands over the menu bar. It takes the keyboard without taking the front from the app in use.
final class Panel: NSPanel {
    var page: Page?
    override var canBecomeKey: Bool { true }
    override var canBecomeMain: Bool { false }
    override func constrainFrameRect(_ r: NSRect, to screen: NSScreen?) -> NSRect { r } // macOS would push it below the menu bar
    /// The app has no menu, so the usual shortcuts are answered here.
    override func performKeyEquivalent(with e: NSEvent) -> Bool {
        let flags = e.modifierFlags.intersection([.command, .option, .control, .shift]), key = e.charactersIgnoringModifiers?.lowercased() ?? ""
        guard let page, flags == .command || flags == [.command, .shift] else { return super.performKeyEquivalent(with: e) }
        if flags == .command, let n = Int(key), n > 0 { page.tell("key(\(n - 1))"); return true }
        switch (key, flags == .command) {
        case ("c", true): return NSApp.sendAction(#selector(NSText.copy(_:)), to: page.web, from: self)
        case ("v", true): return NSApp.sendAction(#selector(NSText.paste(_:)), to: page.web, from: self)
        case ("x", true): return NSApp.sendAction(#selector(NSText.cut(_:)), to: page.web, from: self)
        case ("a", true): return NSApp.sendAction(#selector(NSText.selectAll(_:)), to: page.web, from: self)
        case ("z", true): page.web.undoManager?.undo(); return true
        case ("z", false): page.web.undoManager?.redo(); return true
        case (",", true): page.tell("settings()"); return true
        case ("w", true): page.tell("close()"); return true
        default: return super.performKeyEquivalent(with: e)
        }
    }
}

/// What went on since the start, without anything that a person wrote: ~/Library/Logs/Quick thoughts.log. It says why the notch stays quiet, if it ever does.
enum Log {
    static var said = Set<String>(), text = ""
    static let file = FileManager.default.urls(for: .libraryDirectory, in: .userDomainMask)[0].appendingPathComponent("Logs/Quick thoughts.log")
    /// Each thing once.
    static func once(_ what: String, _ more: String = "") {
        guard said.count < 60, said.insert(what).inserted else { return }
        text += "\(Date().formatted(.iso8601)) \(what) \(more)\n"
        try? Data(text.utf8).write(to: file)
    }
}

/// A clear window of the size of the closed shape. It always takes the pointer, while the large one lets it through until the pointer is
/// on the shape. A listener for the whole Mac is not enough: over the notch, macOS may tell it nothing.
final class Door: NSView {
    var page: Page?
    let pane = NSPanel(contentRect: .zero, styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false)
    init(_ page: Page) {
        super.init(frame: .zero)
        self.page = page
        let w = pane
        w.isOpaque = false; w.backgroundColor = .clear; w.hasShadow = false; w.hidesOnDeactivate = false; w.isMovable = false; w.animationBehavior = .none
        w.level = page.panel.level; w.collectionBehavior = page.panel.collectionBehavior
        w.contentView = self
        w.ignoresMouseEvents = false // said outright, it also takes the pointer on clear parts
        addTrackingArea(NSTrackingArea(rect: .zero, options: [.mouseEnteredAndExited, .mouseMoved, .activeAlways, .inVisibleRect], owner: self))
        registerForDraggedTypes([.URL, .string])
    }
    required init?(coder: NSCoder) { nil }
    func place(_ f: NSRect) { if pane.frame != f { pane.setFrame(f, display: true) }; if !pane.isVisible { pane.order(.below, relativeTo: page?.panel.windowNumber ?? 0) } }
    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }
    override func mouseEntered(with e: NSEvent) { Log.once("pointer: its own window"); page?.mouse() }
    override func mouseMoved(with e: NSEvent) { page?.mouse() }
    override func mouseExited(with e: NSEvent) { page?.mouse() }
    override func mouseDown(with e: NSEvent) { page?.mouse(); if page?.open == false { page?.tell("press()") } }
    override func menu(for e: NSEvent) -> NSMenu? {
        let m = NSMenu()
        for (title, action) in [("Settings…", #selector(Web.settings)), ("Quit Quick thoughts", #selector(Web.quit))] { let i = NSMenuItem(title: title, action: action, keyEquivalent: ""); i.target = page?.web; m.addItem(i) }
        return m
    }
    override func draggingEntered(_ s: NSDraggingInfo) -> NSDragOperation { page?.mouse(); return [] } // the page's own view takes it from here
}

/// The app's icon in the menu bar. It is there from the start, also when the page is not.
final class Bar: NSObject, NSMenuDelegate {
    let item = NSStatusBar.system.statusItem(withLength: NSStatusItem.squareLength), menu = NSMenu()
    var tell: (String) -> Void = { _ in }, timer = "", focus = true, tasks: [(id: String, name: String)] = []
    override init() {
        super.init()
        menu.delegate = self
        item.menu = menu
        item.button?.image = Bar.logo()
        item.button?.setAccessibilityLabel("Quick thoughts")
    }
    func menuNeedsUpdate(_ m: NSMenu) {
        m.removeAllItems()
        let add = { (title: String, call: String) in let i = NSMenuItem(title: title, action: #selector(self.chosen), keyEquivalent: ""); i.target = self; i.representedObject = call; m.addItem(i) }
        add("Open", "press()"); add("Write", "hot(-1)"); add("Speak", "talk()")
        let short = { (s: String) in s.count > 44 ? s.prefix(43) + "…" : s }
        if !timer.isEmpty { m.addItem(.separator()); add("Stop: " + short(timer), "stop()") }
        else if focus {
            m.addItem(.separator())
            let h = NSMenuItem(title: "Focus on", action: nil, keyEquivalent: ""); h.isEnabled = false; m.addItem(h); add("Just focus", "focus()")
            for t in tasks { add(short(t.name), "focus(\(quoted(t.id)))") }
        }
        m.addItem(.separator())
        add("Settings…", "settings()"); add("Quit Quick thoughts", "")
    }
    @objc func chosen(_ i: NSMenuItem) { if let c = i.representedObject as? String, !c.isEmpty { tell(c) } else { NSApp.terminate(nil) } }
    /// The logo in one colour. macOS gives it the menu bar's own.
    static func logo() -> NSImage {
        let i = NSImage(size: NSSize(width: 18, height: 18), flipped: true) { _ in
            guard let c = NSGraphicsContext.current?.cgContext else { return false }
            let k = 0.29, at = { (x: Double, y: Double) in CGPoint(x: 9 + (x - 54) * k, y: 9 + (y - 56) * k) }
            c.move(to: at(28, 45)); c.addLine(to: at(28, 41)); c.addQuadCurve(to: at(40, 29), control: at(28, 29)); c.addLine(to: at(68, 29)); c.addQuadCurve(to: at(80, 41), control: at(80, 29)); c.addLine(to: at(80, 45)); c.closePath()
            c.addRect(CGRect(origin: at(28, 49), size: CGSize(width: 52 * k, height: 9 * k)))
            c.move(to: at(28, 62)); c.addLine(to: at(80, 62)); c.addQuadCurve(to: at(68, 73), control: at(80, 73)); c.addLine(to: at(54, 73)); c.addLine(to: at(42, 83)); c.addLine(to: at(42, 73)); c.addLine(to: at(40, 73)); c.addQuadCurve(to: at(28, 62), control: at(28, 73)); c.closePath()
            c.setFillColor(.black); c.fillPath()
            return true
        }
        i.isTemplate = true
        return i
    }
}

/// The page's view. The first click counts, a link or words can be dropped on it, and a right click offers the settings.
final class Web: WKWebView {
    var page: Page?
    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }
    override func willOpenMenu(_ menu: NSMenu, with event: NSEvent) {
        super.willOpenMenu(menu, with: event)
        if page?.open != true { menu.removeAllItems() }
        for i in menu.items where i.identifier?.rawValue == "WKMenuItemIdentifierReload" { menu.removeItem(i) }
        if !menu.items.isEmpty { menu.addItem(.separator()) }
        for (title, action) in [("Settings…", #selector(settings)), ("Quit Quick thoughts", #selector(quit))] {
            let i = NSMenuItem(title: title, action: action, keyEquivalent: "")
            i.target = self
            menu.addItem(i)
        }
    }
    @objc func settings() { page?.tell("settings()") }
    @objc func quit() { NSApp.terminate(nil) }

    private func dropped(_ s: NSDraggingInfo) -> String? {
        let p = s.draggingPasteboard
        if let u = NSURL(from: p) as URL?, u.scheme?.hasPrefix("http") == true { return u.absoluteString }
        return p.string(forType: .string)
    }
    private func own(_ s: NSDraggingInfo) -> Bool { (s.draggingSource as? NSView) === self }
    override func draggingEntered(_ s: NSDraggingInfo) -> NSDragOperation { own(s) ? super.draggingEntered(s) : dropped(s) == nil ? [] : .copy }
    override func draggingUpdated(_ s: NSDraggingInfo) -> NSDragOperation { own(s) ? super.draggingUpdated(s) : dropped(s) == nil ? [] : .copy }
    override func draggingExited(_ s: NSDraggingInfo?) { if let s, own(s) { super.draggingExited(s) } }
    override func prepareForDragOperation(_ s: NSDraggingInfo) -> Bool { own(s) ? super.prepareForDragOperation(s) : true }
    override func performDragOperation(_ s: NSDraggingInfo) -> Bool {
        if own(s) { return super.performDragOperation(s) }
        guard let t = dropped(s) else { return false }
        page?.tell("drop(\(quoted(t)))")
        return true
    }
    override func concludeDragOperation(_ s: NSDraggingInfo?) { if let s, own(s) { super.concludeDragOperation(s) } }
}

/// Text as the page's own language writes it.
func quoted(_ s: String) -> String {
    let d = try! JSONSerialization.data(withJSONObject: [s])
    return String(String(decoding: d, as: UTF8.self).dropFirst().dropLast())
}

final class Page: NSObject, NSApplicationDelegate, NSWindowDelegate, WKScriptMessageHandlerWithReply, WKNavigationDelegate, UNUserNotificationCenterDelegate {
    let panel = Panel(contentRect: .zero, styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false)
    var web: Web!
    lazy var door = Door(self)
    lazy var bar = Bar()
    var ears: [Any?] = []
    var open = false, asking = 0, inside = false, ready = false
    var room = NSSize(width: 1000, height: 640), seen = NSSize(width: 176, height: 32), middle = NSPoint.zero, watch: Timer?
    let files = DispatchQueue(label: "files"), locks = DispatchQueue(label: "key"), store = Store(), days = Days(), voice = Voice(), keys = Keys()

    func applicationDidFinishLaunching(_ n: Notification) {
        Log.once("version \(Bundle.main.infoDictionary?["CFBundleShortVersionString"] ?? "")", ProcessInfo.processInfo.operatingSystemVersionString)
        UserDefaults.standard.register(defaults: ["WebContinuousSpellCheckingEnabled": true])
        let c = WKWebViewConfiguration()
        c.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "mac")
        // Else macOS puts the page to sleep while its window is hidden or covered, and an answer that comes later never reaches it.
        if #available(macOS 14.0, *) { c.preferences.inactiveSchedulingPolicy = .none }
        web = Web(frame: .zero, configuration: c)
        web.page = self
        web.navigationDelegate = self
        web.setValue(false, forKey: "drawsBackground")
        web.registerForDraggedTypes([.URL, .string])
        web.autoresizingMask = [.width, .height]
        panel.page = self
        panel.delegate = self
        panel.isOpaque = false
        panel.backgroundColor = .clear
        panel.hasShadow = false
        panel.level = NSWindow.Level(rawValue: NSWindow.Level.mainMenu.rawValue + 3)
        panel.collectionBehavior = [.canJoinAllSpaces, .stationary, .fullScreenAuxiliary, .ignoresCycle]
        panel.hidesOnDeactivate = false
        panel.isMovable = false
        panel.animationBehavior = .none
        let box = NSView()
        box.addSubview(web)
        panel.contentView = box
        web.frame = box.bounds

        // The pointer's place is also asked for now and then, should no event tell of it.
        let t = Timer(timeInterval: 0.25, repeats: true) { [weak self] _ in if self?.ready == true { self?.mouse() } }
        t.tolerance = 0.1; RunLoop.main.add(t, forMode: .common)

        // The mouse is followed everywhere, since the window is mostly clear and macOS sends clicks on clear parts to what is below.
        let moves: NSEvent.EventTypeMask = [.mouseMoved, .leftMouseDragged]
        ears.append(NSEvent.addGlobalMonitorForEvents(matching: moves) { [weak self] _ in Log.once("pointer: the whole Mac"); self?.mouse() })
        ears.append(NSEvent.addLocalMonitorForEvents(matching: moves) { [weak self] e in self?.mouse(); return e })
        ears.append(NSEvent.addGlobalMonitorForEvents(matching: [.leftMouseDown, .rightMouseDown, .otherMouseDown]) { [weak self] e in self?.pressed(e) })

        let mid = NotificationCenter.default
        mid.addObserver(forName: NSApplication.didChangeScreenParametersNotification, object: nil, queue: .main) { [weak self] _ in self?.look() }
        mid.addObserver(forName: .EKEventStoreChanged, object: days.store, queue: .main) { [weak self] _ in self?.tell("calendar()") }
        NSWorkspace.shared.notificationCenter.addObserver(forName: NSWorkspace.didWakeNotification, object: nil, queue: .main) { [weak self] _ in self?.tell("wake()") }
        UNUserNotificationCenter.current().delegate = self
        bar.tell = { [weak self] c in self?.tell(c) }
        NSApp.servicesProvider = self
        keys.pressed = { [weak self] i in self?.tell(i == Keys.talk - 1 ? "talk()" : "hot(\(i))") }
        voice.heard = { [weak self] t, end in self?.tell("heard(\(quoted(t)),\(end))") }
        voice.deaf = { [weak self] why in self?.tell("deaf(\(quoted(why)))") }
        panel.ignoresMouseEvents = true
        look(); panel.orderFrontRegardless() // clear until the page is ready, and on screen so that the page runs
        web.loadFileURL(folder.appendingPathComponent("index.html"), allowingReadAccessTo: folder)
    }
    let folder = Bundle.main.resourceURL!.appendingPathComponent("web")

    /// A click on the app's icon while it runs.
    func applicationShouldHandleReopen(_ a: NSApplication, hasVisibleWindows: Bool) -> Bool { tell("settings()"); return false }

    func tell(_ call: String) { if ready { web.evaluateJavaScript("void qt." + call) } }

    // The page only ever shows its own files; everything else opens in the browser.
    func webView(_ w: WKWebView, decidePolicyFor a: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) { decisionHandler(a.request.url?.isFileURL == true ? .allow : .cancel) }
    func webViewWebContentProcessDidTerminate(_ w: WKWebView) { Log.once("the page's process ended"); ready = false; open = false; w.reload() }

    // ---- Where the window stands ----

    /// The screen with the pointer on it, and the frame of the one that the window stands on now.
    var used: NSScreen? { NSScreen.screens.first { NSMouseInRect(NSEvent.mouseLocation, $0.frame, false) } }
    var stands = NSRect.zero
    /// Finds the notch on the screen in use. A screen without one gets a small shape in the middle of the menu bar.
    func look() {
        let all = NSScreen.screens
        guard let s = (open ? all.first { $0.frame == stands } : nil) ?? used ?? all.first(where: { $0.safeAreaInsets.top > 0 }) ?? all.first else { return }
        stands = s.frame
        var nw = 180.0, nh = max(24, s.frame.maxY - s.visibleFrame.maxY), x = s.frame.midX, real = false
        if s.safeAreaInsets.top > 0, let l = s.auxiliaryTopLeftArea, let r = s.auxiliaryTopRightArea { nw = r.minX - l.maxX; nh = s.safeAreaInsets.top; x = (l.maxX + r.minX) / 2; real = true }
        middle = NSPoint(x: x, y: s.frame.maxY)
        Log.once("screen \(s.frame) of \(NSScreen.screens.count)", "notch \(real) \(nw) x \(nh) at \(x)")
        place()
        tell("screen({nw:\(nw),nh:\(nh),w:\(s.frame.width),h:\(s.frame.height),real:\(real)})")
    }
    /// The window always has room for the open shape. A window that changed its size with it would stop the page for a moment.
    func place() {
        room = NSSize(width: max(room.width, seen.width + 96), height: max(room.height, seen.height + 60))
        let f = NSRect(x: (middle.x - room.width / 2).rounded(), y: middle.y - room.height, width: room.width, height: room.height)
        if panel.frame != f { panel.setFrame(f, display: true) }
        if ready, !open { door.place(NSRect(x: (middle.x - seen.width / 2).rounded(), y: middle.y - seen.height, width: seen.width, height: seen.height)) }
        mouse()
    }
    /// The mouse on the shape, or gone from it. Outside the shape, the window lets every click through.
    func mouse() {
        guard ready else { return }
        if !open, asking == 0, let s = used, s.frame != stands { look(); return } // it follows the pointer to another screen, which brings it here again
        if asking > 0 { panel.ignoresMouseEvents = true; return } // a question of macOS stands in front
        let slack = inside ? 8.0 : 2.0
        let on = NSRect(x: middle.x - seen.width / 2, y: middle.y - seen.height, width: seen.width, height: seen.height + 4).insetBy(dx: -slack, dy: -slack).contains(NSEvent.mouseLocation)
        if panel.ignoresMouseEvents == on || !solid { panel.ignoresMouseEvents = !on; solid = true }
        if on != inside { inside = on; Log.once("pointer on the notch"); tell("hover(\(on))") }
        // Some moves are never reported, as when a menu is open or something is dragged here.
        let follow = open || inside || NSEvent.pressedMouseButtons != 0
        if follow != (watch != nil) {
            watch?.invalidate()
            watch = follow ? Timer.scheduledTimer(withTimeInterval: 0.1, repeats: true) { [weak self] _ in self?.mouse() } : nil
        }
    }
    /// Said once, even to say no: then macOS gives the window every click on it, on its clear parts too.
    var solid = false
    /// A click that went to another app, the desktop or the menu bar.
    func pressed(_ e: NSEvent) {
        mouse()
        if open, !inside, asking == 0 { tell("close()") } else if !open, inside, e.type == .leftMouseDown { tell("press()") }
    }

    func windowDidResignKey(_ n: Notification) { if open, asking == 0 { tell("close()") } }

    /// Taking the keyboard can hold up the drawing for half a second. When only the pointer came, that waits until the shape stands still.
    func focus(_ on: Bool, soft: Bool = false, quiet: Bool = false) {
        open = on
        defer { mouse() }
        if on, quiet { panel.orderFrontRegardless(); return } // a reminder leaves the keyboard where it is
        if on, soft { DispatchQueue.main.asyncAfter(deadline: .now() + 0.35) { [self] in if open, asking == 0, !panel.isKeyWindow { focus(true) } } }
        else if on { panel.makeKeyAndOrderFront(nil); panel.makeFirstResponder(web) }
        else if panel.isKeyWindow { DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) { [self] in // once the shape is small again, since the window is gone for a moment
            if open || !panel.isKeyWindow { return }
            // This gives the keyboard back to the app in use. After a dialog this app is in front itself, and has to step back.
            if NSWorkspace.shared.frontmostApplication == .current { NSApp.hide(nil); NSApp.unhideWithoutActivation() }
            panel.orderOut(nil); panel.orderFrontRegardless()
        } }
    }

    // ---- What the page asks for ----

    func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage, replyHandler reply: @escaping Reply) {
        guard m.frameInfo.isMainFrame, let a = m.body as? [String: Any], let op = a["op"] as? String else { reply(nil, "no"); return }
        answer(op, a) { v, e in if Thread.isMainThread { reply(v, e) } else { DispatchQueue.main.async { reply(v, e) } } }
    }

    func answer(_ op: String, _ a: [String: Any], _ reply: @escaping Reply) {
        let text = { (k: String) in a[k] as? String ?? "" }, on = a["on"] as? Bool
        switch op {
        case "load": do { reply(try store.load(), nil) } catch { reply(nil, error.localizedDescription) }
        case "save": reply(store.save(text("text")), nil)
        case "aside": store.aside(); reply(nil, nil)
        case "key":
            locks.async { // macOS may ask the person first, and waits
                switch text("do") { case "has": reply(Secret.read() != nil, nil); case "set": reply(Secret.write(text("key")), nil); default: Secret.forget(); reply(true, nil) }
            }
        case "http": files.async { Net.send(text("method"), text("path"), a["body"], a["key"] as? String ?? Secret.read() ?? "", reply) }
        case "capture": files.async { reply(Captures.write(text("dir"), text("name"), text("text")), nil) }
        case "captures": files.async { reply(Captures.others(text("dir"), text("not")), nil) }
        case "guess": files.async { reply(Captures.guess(), nil) }
        case "calendar": days.read(Date(timeIntervalSince1970: (a["from"] as? Double ?? 0) / 1000), a["days"] as? Int ?? 7, reply)
        case "allow":
            asking += 1
            let done = { (ok: Bool) in DispatchQueue.main.async { self.asking -= 1; if self.open { self.focus(true) }; reply(ok, nil) } }
            if text("what") == "calendar" { days.allow(done) } else { UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound]) { ok, _ in done(ok) } }
        case "alert":
            let n = UNMutableNotificationContent()
            n.title = text("title"); n.body = text("body")
            if a["sound"] as? Bool == true { n.sound = .default }
            UNUserNotificationCenter.current().add(UNNotificationRequest(identifier: text("id"), content: n, trigger: nil))
            reply(true, nil)
        case "sound": NSSound(named: "Glass")?.play(); reply(true, nil)
        case "focus": focus(on ?? false, soft: a["soft"] as? Bool ?? false, quiet: a["quiet"] as? Bool ?? false); reply(true, nil)
        case "shape":
            seen = NSSize(width: a["w"] as? Double ?? 176, height: a["h"] as? Double ?? 32)
            place(); reply(true, nil)
        case "open":
            var u = URL(string: text("url")).flatMap { ["https", "http"].contains($0.scheme) ? $0 : nil }
            if a["event"] != nil { u = URL(string: "ical://ekevent/" + (text("event").addingPercentEncoding(withAllowedCharacters: .alphanumerics) ?? "") + "?method=show&options=more") }
            reply(u.map { NSWorkspace.shared.open($0) } ?? false, nil)
        case "folder":
            let p = NSOpenPanel()
            p.canChooseDirectories = true; p.canChooseFiles = false; p.canCreateDirectories = true
            p.message = "Choose the captures folder in Google Drive"; p.prompt = "Choose"
            p.directoryURL = text("dir").isEmpty ? Captures.drives().first : URL(fileURLWithPath: text("dir"))
            asking += 1; panel.alphaValue = 0; panel.ignoresMouseEvents = true
            NSApp.activate(ignoringOtherApps: true)
            p.begin { r in
                self.asking -= 1; self.panel.alphaValue = 1; self.mouse()
                if self.open { self.focus(true) }
                reply(r == .OK ? p.url?.path ?? "" : "", nil)
            }
        case "idle": reply(CGEventSource.secondsSinceLastEventType(.combinedSessionState, eventType: CGEventType(rawValue: ~0)!), nil) // since the last key or click
        case "look": panel.appearance = ["light": NSAppearance.Name.aqua, "dark": .darkAqua][text("theme")].flatMap { NSAppearance(named: $0) }; reply(true, nil)
        case "login":
            if let on { do { try on ? SMAppService.mainApp.register() : SMAppService.mainApp.unregister() } catch { NSLog("login item: %@", error.localizedDescription) } }
            reply(SMAppService.mainApp.status == .enabled, nil)
        case "keys": reply(keys.set(a["hot"] as? Int ?? 0, a["talk"] as? Int ?? 2, a["places"] as? Int ?? 0), nil)
        case "speak":
            if on == true { asking += 1; voice.start { self.asking -= 1; if self.open { self.focus(true) } }; reply(true, nil) } else { voice.stop { reply(true, nil) } }
        case "menu":
            bar.timer = text("timer"); bar.focus = a["focus"] as? Bool ?? true
            bar.tasks = (a["tasks"] as? [[String: Any]] ?? []).compactMap { t in (t["id"] as? String).map { ($0, t["name"] as? String ?? "") } }
            reply(true, nil)
        case "error": Log.once("page: " + String(text("what").prefix(200))); reply(nil, nil)
        case "ready": ready = true; Log.once("the page is ready"); panel.orderFrontRegardless(); look(); reply(true, nil)
        case "quit": reply(true, nil); NSApp.terminate(nil)
        default: reply(nil, "unknown: " + op)
        }
    }

    /// "Add to Quick thoughts" in the Services menu of other apps.
    @objc func addText(_ p: NSPasteboard, userData: String?, error: AutoreleasingUnsafeMutablePointer<NSString>) { if let t = p.string(forType: .string) { tell("drop(\(quoted(t)))") } }

    // ---- Notifications ----

    func userNotificationCenter(_ c: UNUserNotificationCenter, willPresent n: UNNotification, withCompletionHandler done: @escaping (UNNotificationPresentationOptions) -> Void) { done([.banner, .list, .sound]) }
    func userNotificationCenter(_ c: UNUserNotificationCenter, didReceive r: UNNotificationResponse, withCompletionHandler done: @escaping () -> Void) {
        let id = r.notification.request.identifier
        DispatchQueue.main.async { self.tell("tapped(\(quoted(id)))"); done() }
    }
}

/// What the app knows, in one private file.
final class Store {
    let file: URL
    init(_ dir: URL = home) {
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])
        file = dir.appendingPathComponent("state.json")
    }
    /// '' if there is none yet. A file that is there and can't be read is an error, so that nothing is written over it.
    func load() throws -> String { FileManager.default.fileExists(atPath: file.path) ? String(decoding: try Data(contentsOf: file), as: UTF8.self) : "" }
    func save(_ text: String) -> Bool {
        do { try Data(text.utf8).write(to: file, options: .atomic); try? FileManager.default.setAttributes([.posixPermissions: 0o600], ofItemAtPath: file.path); return true } catch { return false }
    }
    func aside() { try? FileManager.default.moveItem(at: file, to: file.deletingLastPathComponent().appendingPathComponent("state-unreadable-\(Int(Date().timeIntervalSince1970)).json")) }
}
#if TEST
let env = ProcessInfo.processInfo.environment
let home = URL(fileURLWithPath: env["QT_HOME"]!), service = "app.quickthoughts.mac.test", api = env["QT_API"]!
#else
let home = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("Quick thoughts"), service = "app.quickthoughts.mac", api = "https://api.notion.com/v1/"
#endif

/// The Notion key, in the keychain. The page can store it and use it, but never read it.
enum Secret {
    static let item: [CFString: Any] = [kSecClass: kSecClassGenericPassword, kSecAttrService: service, kSecAttrAccount: "notion"]
    static var known: String?
    static func read() -> String? {
        if let known { return known }
        var out: CFTypeRef?
        #if TEST
        Thread.sleep(forTimeInterval: 8) // as when macOS asks the person first
        #endif
        guard SecItemCopyMatching(item.merging([kSecReturnData: true]) { a, _ in a } as CFDictionary, &out) == errSecSuccess, let d = out as? Data else { return nil }
        known = String(decoding: d, as: UTF8.self)
        return known
    }
    static func write(_ key: String) -> Bool {
        forget()
        let ok = SecItemAdd(item.merging([kSecValueData: Data(key.utf8), kSecAttrLabel: "Quick thoughts, Notion key"]) { a, _ in a } as CFDictionary, nil) == errSecSuccess
        if ok { known = key }
        return ok
    }
    static func forget() { known = nil; SecItemDelete(item as CFDictionary) }
}

/// Notion, and nothing else on the internet.
final class Net: NSObject, URLSessionTaskDelegate {
    static let session: URLSession = {
        let c = URLSessionConfiguration.ephemeral
        c.timeoutIntervalForRequest = 25; c.httpCookieAcceptPolicy = .never
        return URLSession(configuration: c, delegate: Net(), delegateQueue: nil)
    }()
    func urlSession(_ s: URLSession, task: URLSessionTask, willPerformHTTPRedirection r: HTTPURLResponse, newRequest: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) { completionHandler(nil) }
    static func send(_ method: String, _ path: String, _ body: Any?, _ key: String, _ reply: @escaping Reply) {
        guard let u = URL(string: api + path), u.absoluteString.hasPrefix(api), !path.contains("..") else { reply(nil, "address"); return }
        var r = URLRequest(url: u)
        r.httpMethod = method
        r.setValue("Bearer " + key, forHTTPHeaderField: "Authorization")
        r.setValue("2026-03-11", forHTTPHeaderField: "Notion-Version")
        if let body, !(body is NSNull) {
            r.setValue("application/json", forHTTPHeaderField: "Content-Type")
            r.httpBody = (body as? String).map { Data($0.utf8) } ?? (try? JSONSerialization.data(withJSONObject: body))
        }
        session.dataTask(with: r) { d, a, e in
            guard let a = a as? HTTPURLResponse, let d, e == nil else { reply(nil, "offline"); return }
            reply(["status": a.statusCode, "body": String(decoding: d, as: UTF8.self)], nil)
        }.resume()
    }
}

/// The captures folder, which Google Drive carries to the phone and Obsidian reads.
enum Captures {
    static func isOne(_ n: String) -> Bool { n.hasPrefix("Phone captures") && n.hasSuffix(".txt") }
    static func write(_ dir: String, _ name: String, _ text: String) -> String {
        var folder: ObjCBool = false
        guard isOne(name), !name.contains("/") else { return "name" }
        guard FileManager.default.fileExists(atPath: dir, isDirectory: &folder), folder.boolValue else { return "gone" }
        let url = URL(fileURLWithPath: dir).appendingPathComponent(name)
        // Written into the file that is there: a new file in its place could be another one to Google Drive, and the phone would lose it.
        do {
            guard FileManager.default.fileExists(atPath: url.path) else { try Data(text.utf8).write(to: url, options: .atomic); return "" }
            let f = try FileHandle(forWritingTo: url), d = Data(text.utf8)
            defer { try? f.close() }
            try f.write(contentsOf: d); try f.truncate(atOffset: UInt64(d.count)); try f.synchronize()
            return ""
        } catch { return error.localizedDescription }
    }
    static func others(_ dir: String, _ not: String) -> [[String: String]] {
        ((try? FileManager.default.contentsOfDirectory(atPath: dir)) ?? []).filter { isOne($0) && $0 != not }.sorted().compactMap { n in (try? String(contentsOf: URL(fileURLWithPath: dir).appendingPathComponent(n), encoding: .utf8)).map { ["name": n, "text": $0] } }
    }
    static func drives() -> [URL] {
        let cloud = FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Library/CloudStorage")
        return ((try? FileManager.default.contentsOfDirectory(at: cloud, includingPropertiesForKeys: nil)) ?? []).filter { $0.lastPathComponent.hasPrefix("GoogleDrive-") }.map { $0.appendingPathComponent("My Drive") }.filter { FileManager.default.fileExists(atPath: $0.path) }
    }
    /// The folder that the phone's file is in, or ''.
    static func guess() -> String {
        var look = drives().map { ($0, 0) }, n = 0
        while !look.isEmpty, n < 400 {
            let (dir, depth) = look.removeFirst(); n += 1
            guard let l = try? FileManager.default.contentsOfDirectory(at: dir, includingPropertiesForKeys: [.isDirectoryKey], options: .skipsHiddenFiles) else { continue }
            if l.contains(where: { isOne($0.lastPathComponent) }) { return dir.path }
            if depth < 3 { look += l.filter { (try? $0.resourceValues(forKeys: [.isDirectoryKey]))?.isDirectory == true }.map { ($0, depth + 1) } }
        }
        return ""
    }
}

/// This Mac's Calendar. It is only read.
final class Days {
    let store = EKEventStore()
    var allowed: Bool {
        let s = EKEventStore.authorizationStatus(for: .event)
        if #available(macOS 14, *) { return s == .fullAccess }
        return s == .authorized
    }
    func allow(_ done: @escaping (Bool) -> Void) {
        if #available(macOS 14, *) { store.requestFullAccessToEvents { ok, _ in done(ok) } } else { store.requestAccess(to: .event) { ok, _ in done(ok) } }
    }
    func read(_ from: Date, _ days: Int, _ reply: @escaping Reply) {
        guard allowed else { reply(["allowed": false, "calendars": [Any](), "events": [Any]()], nil); return }
        DispatchQueue.global(qos: .userInitiated).async { [store] in
            let cals = store.calendars(for: .event), to = Calendar.current.date(byAdding: .day, value: days, to: from)!, today = Calendar.current.startOfDay(for: Date())
            let l = store.events(matching: store.predicateForEvents(withStart: from, end: to, calendars: nil)).filter { e in
                // A birthday is only worth knowing on the day.
                e.status != .canceled && (e.calendar.type != .birthday || Calendar.current.isDate(e.startDate, inSameDayAs: today))
            }
            reply(["allowed": true, "calendars": cals.map { ["id": $0.calendarIdentifier, "name": $0.title, "account": $0.source?.title ?? ""] },
                "events": l.map { e in ["event": e.calendarItemIdentifier, "name": e.title ?? "", "begin": e.startDate.timeIntervalSince1970 * 1000, "end": e.endDate.timeIntervalSince1970 * 1000, "allDay": e.isAllDay, "calendar": e.calendar.calendarIdentifier, "place": e.location ?? "", "join": Days.join([e.url?.absoluteString, e.location, e.notes]), "pages": Days.pages(e.notes)] as [String: Any] }], nil)
        }
    }
    /// The Notion pages that a description links to: an event that names a task there is time set aside for it. Nothing else of the description is read.
    static func pages(_ notes: String?) -> [String] {
        guard let n = notes, let r = try? NSRegularExpression(pattern: #"https://(?:[a-z0-9-]+\.)*notion\.(?:so|com|site)/[^\s<>"')\]]*?([0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12})"#, options: .caseInsensitive) else { return [] }
        return r.matches(in: n, range: NSRange(n.startIndex..., in: n)).compactMap { Range($0.range(at: 1), in: n).map { n[$0].replacingOccurrences(of: "-", with: "").lowercased() } }
    }
    /// The link of a video call, from where calendars put it.
    static func join(_ places: [String?]) -> String {
        for p in places { if let p, let r = p.range(of: #"https://(meet\.google\.com/[a-z]|([a-z0-9-]+\.)?zoom\.us/(j|my|w)/|teams\.(microsoft|live)\.com/(l/)?meet|[a-z0-9-]+\.webex\.com/)[^\s<>"'\\)]*"#, options: [.regularExpression, .caseInsensitive]) { return String(p[r]) } }
        return ""
    }
}

/// Speech to text, on this Mac itself where it can.
final class Voice {
    var heard: (String, Bool) -> Void = { _, _ in }, deaf: (String) -> Void = { _ in }
    private var engine: AVAudioEngine?, request: SFSpeechAudioBufferRecognitionRequest?, task: SFSpeechRecognitionTask?, done = "", last = "", ended: (() -> Void)?, turn = 0

    func start(_ asked: @escaping () -> Void) {
        turn += 1; let t = turn
        SFSpeechRecognizer.requestAuthorization { s in
            AVCaptureDevice.requestAccess(for: .audio) { mic in
                DispatchQueue.main.async {
                    asked()
                    guard t == self.turn else { return }
                    if s != .authorized || !mic { self.deaf("Allow the microphone and speech under System Settings, Privacy & Security."); return }
                    self.listen()
                }
            }
        }
    }
    private func listen() {
        guard let r = SFSpeechRecognizer() ?? SFSpeechRecognizer(locale: Locale(identifier: "en-US")), r.isAvailable else { deaf("Speech is not available on this Mac now."); return }
        let e = AVAudioEngine(), q = SFSpeechAudioBufferRecognitionRequest(), f = e.inputNode.outputFormat(forBus: 0), t = turn
        guard f.sampleRate > 0, f.channelCount > 0 else { deaf("No microphone was found."); return }
        q.shouldReportPartialResults = true; q.addsPunctuation = true; q.requiresOnDeviceRecognition = r.supportsOnDeviceRecognition
        done = ""; last = ""
        e.inputNode.installTap(onBus: 0, bufferSize: 1024, format: f) { b, _ in q.append(b) }
        do { e.prepare(); try e.start() } catch { e.inputNode.removeTap(onBus: 0); deaf("The microphone could not start."); return }
        engine = e; request = q
        task = r.recognitionTask(with: q) { res, err in DispatchQueue.main.async { if t == self.turn { self.result(res?.bestTranscription.formattedString, res?.isFinal ?? false, err != nil) } } }
    }
    private func result(_ text: String?, _ final: Bool, _ failed: Bool) {
        if let text, !text.isEmpty {
            // After a pause, macOS can begin again with an empty text. What came before is kept.
            if last.count > 8, text.count < last.count / 2 { done += last + " " }
            last = text
            heard(done + last, final)
        }
        if final || failed { let mine = ended != nil; finish(); if !mine { deaf("") } }
    }
    private func finish() {
        turn += 1
        if let engine { engine.inputNode.removeTap(onBus: 0); engine.stop() }
        task?.cancel(); engine = nil; task = nil; request = nil
        let e = ended; ended = nil; e?()
    }
    /// Answers once the last words are there, or after a second.
    func stop(_ then: @escaping () -> Void) {
        guard let engine, ended == nil else { turn += 1; then(); return }
        ended = then
        engine.inputNode.removeTap(onBus: 0); engine.stop(); request?.endAudio()
        self.engine = nil
        let t = turn
        DispatchQueue.main.asyncAfter(deadline: .now() + 1) { if t == self.turn { self.finish() } }
    }
}

/// The shortcuts that work from any app.
final class Keys {
    var pressed: (Int) -> Void = { _ in }
    private var set: [EventHotKeyRef] = []
    static let hot = [optionKey, controlKey | optionKey, shiftKey | optionKey, optionKey | cmdKey]
    static let talk = 100 // the number of the shortcut for speaking
    static let digits = [kVK_ANSI_1, kVK_ANSI_2, kVK_ANSI_3, kVK_ANSI_4, kVK_ANSI_5, kVK_ANSI_6, kVK_ANSI_7, kVK_ANSI_8, kVK_ANSI_9]
    init() {
        var kind = EventTypeSpec(eventClass: OSType(kEventClassKeyboard), eventKind: UInt32(kEventHotKeyPressed))
        InstallEventHandler(GetApplicationEventTarget(), { _, e, me in
            var id = EventHotKeyID()
            GetEventParameter(e, EventParamName(kEventParamDirectObject), EventParamType(typeEventHotKeyID), nil, MemoryLayout<EventHotKeyID>.size, nil, &id)
            Unmanaged<Keys>.fromOpaque(me!).takeUnretainedValue().pressed(Int(id.id) - 1)
            return noErr
        }, 1, &kind, Unmanaged.passUnretained(self).toOpaque(), nil)
    }
    /// The shortcuts for writing and for speaking, and one for each place. The first two answer false if another app has them.
    func set(_ hot: Int, _ talk: Int, _ places: Int) -> [Bool] {
        set.forEach { UnregisterEventHotKey($0) }; set = []
        let ok = [(hot, 0), (talk, Keys.talk)].map { add(kVK_Space, Keys.hot[min(max(0, $0.0), Keys.hot.count - 1)], $0.1) }
        for (i, k) in Keys.digits.prefix(max(0, places)).enumerated() { _ = add(k, controlKey | optionKey, i + 1) }
        return ok
    }
    private func add(_ key: Int, _ mods: Int, _ id: Int) -> Bool {
        var ref: EventHotKeyRef?
        guard RegisterEventHotKey(UInt32(key), UInt32(mods), EventHotKeyID(signature: 0x5154_4854, id: UInt32(id)), GetApplicationEventTarget(), 0, &ref) == noErr, let ref else { return false }
        set.append(ref)
        return true
    }
}

let app = NSApplication.shared, page = Page()
app.delegate = page
app.setActivationPolicy(.accessory)
#if TEST
test(page)
#endif
app.run()
