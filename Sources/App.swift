import AppKit
import ServiceManagement

/// The knob's window: where it is, how big, and whether it shows.
final class Knob {
  let window: Floating, view: KnobView
  private(set) var hidden = false
  private var turning = 0.0, faded = false, later: DispatchWorkItem?
  init() {
    let k = CGFloat(Prefs.shared.size), a = KnobView.side(k)
    window = Floating(NSSize(width: a, height: a), clicks: true); view = KnobView(frame: NSRect(x: 0, y: 0, width: a, height: a)); view.k = k; view.slides = Prefs.shared.slides; window.contentView = view
    view.setAccessibilityElement(true); view.setAccessibilityRole(.button); view.setAccessibilityLabel("Joystick")
  }
  var middle: NSPoint { NSPoint(x: window.frame.midX, y: window.frame.midY) }
  var centre: Vec { Spot.fromTop(middle) }
  var radius: Double { Double(KnobView.bandOut * view.k) }

  /// Anywhere on any screen, so long as half of it can still be seen and held.
  func put(_ p: NSPoint) {
    let s = (Spot.nearest(p) ?? NSScreen.screens[0]).frame, f = s.insetBy(dx: 6, dy: 6), q = NSPoint(x: clamp(p.x, f.minX, f.maxX), y: clamp(p.y, f.minY, f.maxY))
    window.setFrameOrigin(NSPoint(x: (q.x - window.frame.width / 2).rounded(), y: (q.y - window.frame.height / 2).rounded())); view.arrange(middle, in: s)
  }
  func home() { let f = (NSScreen.main ?? NSScreen.screens[0]).visibleFrame; put(NSPoint(x: f.maxX - 96, y: f.minY + f.height * 0.38)) }
  func resize(_ k: CGFloat) { let m = middle, a = KnobView.side(k); view.k = k; window.setContentSize(NSSize(width: a, height: a)); view.frame = NSRect(x: 0, y: 0, width: a, height: a); put(m); view.updateTrackingAreas() }
  /// Put away while it is pulled, so that the scrolling reaches what is under it.
  func hide(_ y: Bool) { guard y != hidden else { return }; hidden = y; if y { view.forget(); window.orderOut(nil) } else { window.orderFrontRegardless() } }
  /// Turns a second. Nought sets the painted dots straight.
  func spin(_ s: Double) { if s == 0 || NSWorkspace.shared.accessibilityDisplayShouldReduceMotion { if turning != 0 { turning = 0; view.spin = 0 }; return }; turning -= s * 2 * .pi / 60; view.spin = CGFloat(turning) }
  /// Out of the way while the pen writes.
  func fade(_ y: Bool) {
    later?.cancel(); let w = DispatchWorkItem { [weak self] in guard let self, self.faded != y else { return }; self.faded = y; NSAnimationContext.runAnimationGroup { $0.duration = 0.15; self.window.animator().alphaValue = y ? 0.3 : 1 } }
    later = w; DispatchQueue.main.asyncAfter(deadline: .now() + (y ? 0.12 : 0.7), execute: w)
  }
}

final class App: NSObject, NSApplicationDelegate, KnobOwner {
  private let knob = Knob(), summon = Summon()
  private lazy var driver = Driver(knob)
  private var bar: NSStatusItem?, welcome: WelcomeWindow?, watch: Timer?, monitors: [Any] = [], pen = "not used yet"
  private var p: Prefs { Prefs.shared }

  func applicationDidFinishLaunching(_ n: Notification) {
    knob.view.owner = self
    if let a = p.place { knob.put(a) } else { knob.home() }
    knob.window.orderFrontRegardless()
    driver.refused = { [weak self] in self?.askForLeave() }
    summon.opened = { [weak self] at in self?.driver.press(.key, nil, at) }; summon.closed = { [weak self] in self?.driver.letGo() }; summon.pulled = { [weak self] in self?.driver.pulled ?? false }
    p.changed = { [weak self] in self?.settled() }
    p.app = NSWorkspace.shared.frontmostApplication?.bundleIdentifier ?? ""
    listen(); statusItem(); settled()
    let c = NotificationCenter.default, w = NSWorkspace.shared.notificationCenter
    c.addObserver(forName: NSApplication.didChangeScreenParametersNotification, object: nil, queue: .main) { [weak self] _ in guard let self else { return }; self.driver.halt(); self.knob.put(self.p.place ?? self.knob.middle) }
    for q in [NSWorkspace.didActivateApplicationNotification, NSWorkspace.willSleepNotification, NSWorkspace.screensDidSleepNotification, NSWorkspace.sessionDidResignActiveNotification, NSWorkspace.activeSpaceDidChangeNotification] { w.addObserver(forName: q, object: nil, queue: .main) { [weak self] _ in if self?.driver.going == true { self?.driver.halt() } } }
    // Whether it scrolls or turns slides is remembered for each app by itself.
    w.addObserver(forName: NSWorkspace.didActivateApplicationNotification, object: nil, queue: .main) { [weak self] n in
      guard let self, let a = n.userInfo?[NSWorkspace.applicationUserInfoKey] as? NSRunningApplication, a.processIdentifier != ProcessInfo.processInfo.processIdentifier else { return }
      self.p.app = a.bundleIdentifier ?? ""; self.settled()
    }
    Log.say("ready knob \(knob.centre.x),\(knob.centre.y) allowed \(Post.allowed) window \(knob.window.windowNumber)")
    if !Post.allowed || !p.welcomed || Login.loose { askForLeave() }
  }
  func applicationShouldTerminateAfterLastWindowClosed(_ a: NSApplication) -> Bool { false }
  /// Opened again while it is already on: come to where it can be seen.
  func applicationShouldHandleReopen(_ a: NSApplication, hasVisibleWindows v: Bool) -> Bool { knob.put(knob.middle); knob.window.orderFrontRegardless(); driver.tell("Here I am"); return false }

  /// Only presses, never movements, and only to know where the pen writes. This can't slow the pen down: the app being written in has them already.
  private func listen() {
    if let m = NSEvent.addGlobalMonitorForEvents(matching: [.leftMouseDown, .rightMouseDown], handler: { [weak self] e in
      guard let self else { return }
      if self.driver.going { self.driver.halt() }
      if e.type == .leftMouseDown { self.driver.aim.down(Spot.pen, Driver.now); self.knob.fade(true); if e.subtype == .tabletPoint { self.pen = "a pen, with pressure \(e.pressure > 0 ? "" : "0 ")(\(String(format: "%.2f", e.pressure)))" } else if self.pen == "not used yet" { self.pen = "seen as a mouse" } }
    }) { monitors.append(m) }
    if let m = NSEvent.addGlobalMonitorForEvents(matching: .leftMouseUp, handler: { [weak self] _ in self?.driver.aim.up(Spot.pen, Driver.now); self?.knob.fade(false) }) { monitors.append(m) }
  }
  private func settled() {
    let allowed = Post.allowed
    knob.view.slides = p.slides; knob.view.needsLeave = !allowed
    if abs(knob.view.k - CGFloat(p.size)) > 0.01 { knob.resize(CGFloat(p.size)) }
    summon.useKey(p.holdKey); summon.useMiddle(p.holdMiddle && allowed)
  }

  // MARK: the knob

  func pressed(_ e: NSEvent) { if e.subtype == .tabletPoint { pen = "a pen, with pressure (\(String(format: "%.2f", e.pressure)))" }; driver.press(.knob, e.timestamp * 1000, e.window.map { Spot.fromTop($0.convertPoint(toScreen: e.locationInWindow)) }) }
  func released() { driver.letGo(.knob) }
  func moved(to q: NSPoint, done: Bool) { if driver.going { driver.halt() }; knob.put(q); if done { p.place = knob.middle; driver.aim.dropped = (knob.centre, Driver.now); Log.say("moved to \(knob.centre.x),\(knob.centre.y)") } }
  func close() { Log.say("closed"); NSApp.terminate(nil) }
  func hint(_ s: String?) { driver.hint(s) }
  func swapSlides() { p.slides.toggle(); driver.tell(p.slides ? "Turning slides" : "Scrolling"); Log.say("slides \(p.slides)") }

  // MARK: the one permission it needs

  func askForLeave() {
    if welcome == nil { welcome = WelcomeWindow(ask: { [weak self] in self?.openSetting() }, closed: { [weak self] in self?.welcome = nil; if Post.allowed { self?.p.welcomed = true } }) }
    welcome?.show(allowed: Post.allowed)
    guard watch == nil, !Post.allowed else { return }
    // macOS doesn't say when the switch is turned on, so look now and then until it is.
    var n = 0
    watch = Timer.scheduledTimer(withTimeInterval: 0.8, repeats: true) { [weak self] t in
      if Post.allowed { t.invalidate(); self?.watch = nil; self?.settled(); self?.welcome?.show(allowed: true); self?.driver.tell("Ready"); Log.say("allowed"); return }
      n += 1; if n % 4 == 0, n < 1500 { Self.askAfresh() }
    }
  }
  private var opened = false
  private func openSetting() {
    // From macOS 15 on an app is in the list as soon as it is opened, and macOS's own question would only lie over the list. The second time it is asked all the same, in case.
    if opened || ProcessInfo.processInfo.operatingSystemVersion.majorVersion < 15 { Post.ask() }
    opened = true
    if let u = URL(string: "x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility") { NSWorkspace.shared.open(u) }
    driver.tell("Turn on Joystick in the list", 8000)
  }
  /// macOS can go on giving an app that is running the answer it had at first. If a fresh copy is told that the switch is on, start again.
  private static func askAfresh() {
    let c = Process(); c.executableURL = Bundle.main.executableURL; c.arguments = ["--allowed"]
    c.terminationHandler = { c in
      guard c.terminationStatus == 0 else { return }
      DispatchQueue.main.async {
        guard !Post.allowed else { return }
        Log.say("starting again")
        let s = Process(); s.executableURL = URL(fileURLWithPath: "/bin/sh")
        // For a moment macOS can think that the one that just ended still runs, and then it opens nothing. So see that it is there, and try again if not.
        let wait = """
        p=$1; a=$2; shift 2
        while kill -0 $p 2>/dev/null; do sleep 0.1; done
        for i in 1 2 3 4 5 6 7 8; do sleep 0.4; open "$a" --args "$@"; sleep 0.8; pgrep -qx Joystick && exit 0; done
        """
        s.arguments = ["-c", wait, "sh", String(ProcessInfo.processInfo.processIdentifier), Bundle.main.bundlePath] + CommandLine.arguments.dropFirst()
        do { try s.run(); NSApp.terminate(nil) } catch {}
      }
    }
    try? c.run()
  }

  // MARK: the menu, on the knob and in the menu bar

  private func statusItem() {
    let i = NSStatusBar.system.statusItem(withLength: NSStatusItem.squareLength)
    // The joystick from above, pulled a little.
    let q = NSImage(size: NSSize(width: 18, height: 18), flipped: false) { _ in
      NSColor.black.set(); let ring = NSBezierPath(ovalIn: NSRect(x: 1.7, y: 1.7, width: 14.6, height: 14.6)); ring.lineWidth = 1.5; ring.stroke(); NSBezierPath(ovalIn: NSRect(x: 7, y: 7, width: 6.8, height: 6.8)).fill(); return true
    }
    q.isTemplate = true; q.accessibilityDescription = "Joystick"; i.button?.image = q
    let m = NSMenu(); m.delegate = self; i.menu = m; bar = i
  }
  func menu() -> NSMenu { let m = NSMenu(); fill(m); return m }
  fileprivate func fill(_ m: NSMenu) {
    m.removeAllItems(); m.autoenablesItems = false
    func add(_ to: NSMenu, _ t: String, on: Bool = false, _ f: @escaping () -> Void) { let i = Item(t, f); i.state = on ? .on : .off; to.addItem(i) }
    func sub(_ t: String, _ f: (NSMenu) -> Void) { let s = NSMenu(); s.autoenablesItems = false; f(s); let i = NSMenuItem(title: t, action: nil, keyEquivalent: ""); i.submenu = s; m.addItem(i) }
    let p = self.p, near = { (a: Double, b: Double) in abs(a - b) < 0.01 }
    if !Post.allowed { add(m, "Turn on the permission it needs…") { [weak self] in self?.askForLeave() }; m.addItem(.separator()) }
    add(m, "Scroll", on: !p.slides) { [weak self] in if p.slides { self?.swapSlides() } }
    add(m, "Turn slides", on: p.slides) { [weak self] in if !p.slides { self?.swapSlides() } }
    m.addItem(.separator())
    sub("Which way it goes") { s in add(s, "Pull where you want to go", on: !p.grab) { p.grab = false }; add(s, "The page follows the pen", on: p.grab) { p.grab = true } }
    sub("Pace") { s in for (t, v) in [("Much slower", 0.4), ("Slower", 0.65), ("Normal", 1), ("Faster", 1.5), ("Much faster", 2.3)] { add(s, t, on: near(p.boost, v)) { p.boost = v } } }
    sub("Length of the pull") { s in for (t, v) in [("Short", 0.7), ("Normal", 1), ("Long", 1.4)] { add(s, t, on: near(p.reach, v)) { p.reach = v } } }
    sub("Size of the knob") { s in for (t, v) in [("Small", 0.75), ("Normal", 1), ("Large", 1.35)] { add(s, t, on: near(p.size, v)) { p.size = v } } }
    add(m, "Hold to straight lines", on: p.rails) { p.rails.toggle() }
    sub("Open it under the pen") { s in add(s, "While Control-Option-J is held", on: p.holdKey) { p.holdKey.toggle() }; add(s, "While the pen’s middle button is held", on: p.holdMiddle) { p.holdMiddle.toggle() } }
    m.addItem(.separator())
    add(m, "Open when I log in", on: Login.on) { [weak self] in if !Login.set(!Login.on) { self?.driver.tell("macOS refused. Put Joystick in Applications first", 3500) } }
    add(m, "Bring it to the pointer") { [weak self] in guard let self else { return }; self.knob.put(NSEvent.mouseLocation); p.place = self.knob.middle }
    add(m, "How it works…") { [weak self] in self?.askForLeave() }
    add(m, "Copy a report for Claude") { [weak self] in guard let self else { return }; NSPasteboard.general.clearContents(); NSPasteboard.general.setString(self.report(), forType: .string); self.driver.tell("Copied") }
    m.addItem(.separator())
    add(m, "Close the joystick") { [weak self] in self?.close() }
  }
  func report() -> String {
    let v = Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "?"
    return ["Joystick \(v) on macOS \(ProcessInfo.processInfo.operatingSystemVersionString)", "Screens: " + NSScreen.screens.map { "\(Int($0.frame.width))×\(Int($0.frame.height)) at \($0.backingScaleFactor)×, \($0.maximumFramesPerSecond) Hz" }.joined(separator: "; "), "Permission: \(Post.allowed ? "on" : "off")", "Knob at \(Int(knob.centre.x)),\(Int(knob.centre.y)), size ×\(p.size)",
      "Settings: \(p.grab ? "page follows the pen" : "pull where you want to go"), pace ×\(p.boost), pull ×\(p.reach), straight lines \(p.rails ? "on" : "off"), \(p.slides ? "turning slides" : "scrolling"), key \(p.holdKey ? "on" : "off"), middle button \(p.holdMiddle ? "on" : "off")", "Pen: \(pen)", "Last presses: " + (driver.story.isEmpty ? "none" : driver.story.joined(separator: "; "))].joined(separator: "\n")
  }
}
extension App: NSMenuDelegate { func menuNeedsUpdate(_ m: NSMenu) { fill(m) } }

/// Whether macOS opens the joystick when the person logs in.
enum Login {
  static var on: Bool { SMAppService.mainApp.status == .enabled }
  static func set(_ y: Bool) -> Bool {
    do { if y { try SMAppService.mainApp.register() } else { try SMAppService.mainApp.unregister() } } catch { Log.say("login refused \(error.localizedDescription)") }
    Log.say("login \(on)"); return on == y
  }
  /// Opened from the disk image, or from a copy that macOS keeps out of the way, it would be gone tomorrow.
  static var loose: Bool { let p = Bundle.main.bundlePath; return p.hasPrefix("/Volumes/") || p.contains("/AppTranslocation/") }
}

/// A menu item that does what it is given.
final class Item: NSMenuItem {
  private let act: () -> Void
  init(_ t: String, _ f: @escaping () -> Void) { act = f; super.init(title: t, action: #selector(go), keyEquivalent: ""); target = self; isEnabled = true }
  required init(coder: NSCoder) { fatalError() }
  @objc private func go() { act() }
}
