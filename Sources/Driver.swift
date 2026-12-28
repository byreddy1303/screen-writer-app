import AppKit
import QuartzCore

/// Joins the pen, the engine and the page. Between pulls nothing here runs at all.
final class Driver: NSObject, Ground {
  enum Hold: String { case knob, key, middle }
  let aim = Aim(), rings = Rings()
  private(set) lazy var stick = Stick(self)
  private unowned let knob: Knob
  private var hold: Hold?, asked = false, up: Any?, begun = 0.0, target: (at: Vec, win: Win?) = (Vec(), nil), link: CADisplayLink?, activity: NSObjectProtocol?, word: (text: String, until: Double, hint: Bool)?, escape: Any?
  private(set) var pulled = false
  /// For the report: what the last few presses were, and what they moved.
  private(set) var story: [String] = []
  var refused: (() -> Void)?

  init(_ k: Knob) { knob = k; super.init() }
  static var now: Double { CACurrentMediaTime() * 1000 }
  /// An event's own time, if it makes sense.
  private static func when(_ t: Double?) -> Double { let n = now; if let t, t <= n, n - t < 2000 { return t }; return n }

  // MARK: what the engine moves

  var turns: Bool { Prefs.shared.slides }
  var view: Vec {
    guard let f = target.win?.frame else { return Vec(x: 1200, y: 800) }
    return Vec(x: f.width, y: f.height - min(100, f.height * 0.15))      // less its bars
  }
  func move(_ dx: Int, _ dy: Int) { Post.scroll(dx, dy, at: target.at, target.win) }
  func turn(_ d: Int) { Log.say("turn \(d)"); Post.arrow(d) }

  // MARK: pressing and letting go

  /// `t` is when the pen came down, which can be a while before this is reached if the Mac is busy.
  func press(_ h: Hold, _ t: Double? = nil) {
    guard hold == nil else { return }
    guard Post.allowed else { refused?(); return }
    let p = Spot.pen, s = Prefs.shared, f = (Spot.nearest(NSEvent.mouseLocation) ?? NSScreen.screens[0]).frame, top = Spot.fromTop(NSPoint(x: f.minX, y: f.maxY))
    target = h == .knob ? aim.find(knob: knob.centre, clear: knob.radius + 6) : (p, Aim.top(p, aim.windows()))
    stick.feel = Feel(boost: s.boost, reach: s.reach, grab: s.grab, rails: s.rails); stick.kept = s.kept
    begun = Self.when(t); hold = h; pulled = false; asked = h == .knob && NSEvent.pressedMouseButtons & 1 != 0; word = nil
    stick.press(p, begun, Edge(x0: top.x, y0: top.y, x1: top.x + f.width, y1: top.y + f.height))
    Log.say("press \(h.rawValue) at \(p.x),\(p.y) moves \(target.win?.app ?? "nothing") \(target.win?.id ?? 0) at \(target.at.x),\(target.at.y)")
    // The knob is hidden while it is pulled, but the pen's events still come here, with their own time and place.
    if h == .knob, up == nil {
      up = NSEvent.addLocalMonitorForEvents(matching: .leftMouseUp) { [weak self] e in self?.letGo(.knob, e.timestamp * 1000, (e.cgEvent?.location).map { Vec(x: $0.x, y: $0.y) }); return e }
    }
    run()
  }
  func letGo(_ h: Hold? = nil, _ t: Double? = nil, _ at: Vec? = nil) {
    guard let was = hold, h == nil || h == was else { return }
    if let u = up { NSEvent.removeMonitor(u); up = nil }
    hold = nil; stick.move(at.map(Spot.real) ?? Spot.pen)
    let end = max(begun, Self.when(t)), kind = stick.lift(end), what = String(describing: kind)
    if kind == .pull { Prefs.shared.kept = stick.kept }
    knob.hide(false)
    story.append("\(was.rawValue) \(what) \(Int(end - begun)) ms on \(target.win?.app ?? "nothing")"); story = Array(story.suffix(6))
    Log.say("lift \(what) after \(Int(end - begun)) ms at \(Int((stick.pen - stick.centre).length)) px, \(at == nil ? "seen" : "told") \(Int(Self.now - end)) ms late, kept \(stick.kept.x),\(stick.kept.y)")
    if kind == .twice { watchEscape(true) }
    run()
  }
  /// Whatever is moving stands still.
  func halt() { if stick.cruise != nil { Log.say("halt") }; hold = nil; if let u = up { NSEvent.removeMonitor(u); up = nil }; stick.stop(); word = nil; finish() }
  var going: Bool { stick.cruise != nil }

  /// A few words beside the knob, for a moment.
  func tell(_ s: String, _ ms: Double = 1500) { word = (s, Self.now + ms, false); run() }
  /// What a button does, for as long as the pen stays on it.
  func hint(_ s: String?) { if let s { guard hold == nil, !going else { return }; word = (s, Self.now + 4000, true); run() } else if word?.hint == true { word = nil } }

  // MARK: every frame of the screen

  private func run() {
    guard link == nil else { return }
    let l = (Spot.nearest(NSEvent.mouseLocation) ?? NSScreen.screens[0]).displayLink(target: self, selector: #selector(tick))
    l.add(to: .main, forMode: .common); link = l
    // Nothing may slow this down while it moves, and the screen stays on while the page goes by itself.
    activity = ProcessInfo.processInfo.beginActivity(options: [.userInitiatedAllowingIdleSystemSleep, .latencyCritical, .idleDisplaySleepDisabled], reason: "Scrolling")
    tick(l)
  }
  private func finish() {
    link?.invalidate(); link = nil; Spot.settle(); rings.hide(); knob.hide(false); knob.spin(0); watchEscape(false)
    if let a = activity { ProcessInfo.processInfo.endActivity(a); activity = nil }
  }
  @objc private func tick(_ l: CADisplayLink) {
    let t = l.timestamp > 0 ? l.timestamp * 1000 : Self.now
    if let h = hold {
      // The pen is up, but its event hasn't come. macOS knows how long ago that was, however late this frame is.
      if h == .knob, asked, NSEvent.pressedMouseButtons & 1 == 0 { letGo(nil, Self.now - 1000 * CGEventSource.secondsSinceLastEventType(.combinedSessionState, eventType: .leftMouseUp)) } else { stick.move(Spot.pen) }
    }
    let more = stick.frame(t)
    show(t)
    if !more, hold == nil, word == nil { finish() }
  }
  private func show(_ t: Double) {
    let e = screenOf(stick.centre)
    if stick.held {
      if !pulled, (stick.pen - stick.centre).length > Pace.dead * 0.75 || hold != .knob || Self.now - begun > 260 { pulled = (stick.pen - stick.centre).length > Pace.dead * 0.75; if hold == .knob { knob.hide(true) } }
      guard knob.hidden || hold != .knob else { return }
      let v = turns && stick.pace > 0 ? stick.pace : stick.speed.length, r = Pace.ring(v / Prefs.shared.boost)
      rings.show(stick, rings: true, say: r < 0 ? ("Pull", "", -1) : (Ink.names[r], Self.words(v, view.y, turns), r), screen: e)
      if (stick.pen - stick.centre).length > Pace.dead * 0.75 { pulled = true }
    } else if let c = stick.cruise {
      knob.spin(1.2 + 2.2 * log10(max(c.length, 4) / 4))
      rings.apart = knob.radius + 20
      let said = "Going on: " + Self.words(c.length, view.y, turns)
      rings.show(stick, rings: false, say: (said, "touch to stop", Pace.ring(c.length / Prefs.shared.boost)), screen: e)
    } else if let w = word {
      if Self.now > w.until { word = nil; rings.hide() } else { stick.rest(at: knob.centre); rings.apart = knob.radius + 20; rings.show(stick, rings: false, say: (w.text, "", -1), screen: screenOf(knob.centre)) }
    } else { rings.hide() }
  }
  private func screenOf(_ v: Vec) -> Edge {
    let f = (Spot.nearest(Spot.fromBottom(v)) ?? NSScreen.screens[0]).visibleFrame, a = Spot.fromTop(NSPoint(x: f.minX, y: f.maxY)); return Edge(x0: a.x, y0: a.y, x1: a.x + f.width, y1: a.y + f.height)
  }
  /// A pace in words: how long a whole screen takes to pass.
  static func words(_ v: Double, _ h: Double, _ slides: Bool) -> String {
    let s = h / max(v, 0.01), what = slides ? "slide" : "screen"
    return s >= 90 ? "a \(what) in \(Int((s / 60).rounded())) min" : s >= 9.5 ? "a \(what) in \(Int(s.rounded())) s" : s >= 1 ? String(format: "a \(what) in %.1f s", s) : String(format: "%.1f \(what)s a second", 1 / s)
  }
  /// The escape key stops a page that goes by itself. Keys are listened to only as long as it does.
  private func watchEscape(_ on: Bool) {
    if on, escape == nil { escape = NSEvent.addGlobalMonitorForEvents(matching: .keyDown) { [weak self] e in if e.keyCode == 53 { self?.halt() } } }
    if !on, let e = escape { NSEvent.removeMonitor(e); escape = nil }
  }
}
