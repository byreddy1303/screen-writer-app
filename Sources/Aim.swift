import AppKit

/// An ordinary window of another app, as the window server lists them.
struct Win: Equatable { var id: Int, pid: pid_t, app: String, frame: CGRect }

/// Finds what the joystick should move. It can be anywhere on the screen, so what lies under it says little. What counts:
/// 1. the window it was set down on, if that isn't the one in use and the pen hasn't touched anything since;
/// 2. otherwise the window in use, at the place where the pen last wrote in it, or in its middle.
final class Aim {
  /// Where the pen last pressed in another app, and where it last made a stroke rather than a tap.
  private(set) var touched: (at: Vec, t: Double)?, wrote: Vec?
  var dropped: (at: Vec, t: Double)?
  private var downAt: (at: Vec, t: Double)?
  private let me = ProcessInfo.processInfo.processIdentifier

  func down(_ p: Vec, _ t: Double) { touched = (p, t); downAt = (p, t) }
  func up(_ p: Vec, _ t: Double) { if let d = downAt, (p - d.at).length > 6 || t - d.t > 140 { wrote = d.at }; downAt = nil }

  /// Every ordinary window on show, the front one first.
  func windows() -> [Win] {
    let all = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]] ?? []
    return all.compactMap { w in
      guard (w[kCGWindowLayer as String] as? Int) == 0, let pid = w[kCGWindowOwnerPID as String] as? pid_t, pid != me, (w[kCGWindowAlpha as String] as? Double ?? 1) > 0.05,
            let b = w[kCGWindowBounds as String] as? NSDictionary, let f = CGRect(dictionaryRepresentation: b as CFDictionary), f.width > 90, f.height > 60 else { return nil }
      return Win(id: w[kCGWindowNumber as String] as? Int ?? 0, pid: pid, app: w[kCGWindowOwnerName as String] as? String ?? "", frame: f)
    }
  }
  static func top(_ p: Vec, _ l: [Win]) -> Win? { l.first { $0.frame.contains(CGPoint(x: p.x, y: p.y)) } }

  /// `knob`: its middle, and how far around it is taken, so that scrolling isn't sent to the knob itself.
  func find(knob: Vec, clear: Double) -> (at: Vec, win: Win?) {
    let l = windows(), front = NSWorkspace.shared.frontmostApplication?.processIdentifier
    if let d = dropped, d.t > (touched?.t ?? -1), let w = Self.top(d.at, l), let f = l.first(where: { $0.pid == front }), w.id != f.id { return (free(d.at, w, l, knob, clear), w) }
    var w: Win?
    if let t = touched, let q = Self.top(t.at, l), front == nil || front == me || q.pid == front { w = q }
    if w == nil { w = l.first { $0.pid == front } ?? Self.top(knob, l) ?? l.first }
    guard let w else { return (knob, nil) }
    if let s = wrote, Self.inside(w, s), Self.top(s, l)?.id == w.id { return (free(s, w, l, knob, clear), w) }
    return (free(Vec(x: w.frame.midX, y: w.frame.midY + min(30, w.frame.height * 0.05)), w, l, knob, clear), w)
  }
  /// Not among the tabs and buttons at the top of a window.
  static func inside(_ w: Win, _ p: Vec) -> Bool { w.frame.insetBy(dx: 4, dy: 8).contains(CGPoint(x: p.x, y: p.y)) && p.y > w.frame.minY + min(84, w.frame.height * 0.25) }

  /// The nearest place to `p` that shows this window, with neither the knob nor another window in the way.
  private func free(_ p: Vec, _ w: Win, _ l: [Win], _ knob: Vec, _ clear: Double) -> Vec {
    let ok = { (q: Vec) in Self.inside(w, q) && (q - knob).length > clear && Self.top(q, l)?.id == w.id }
    if ok(p) { return p }
    for r in [1.0, 2, 3.5, 5] { for a in 0..<8 { let q = p + Vec(x: cos(Double(a) * .pi / 4), y: sin(Double(a) * .pi / 4)) * (r * (clear + 6)); if ok(q) { return q } } }
    for y in [0.5, 0.7, 0.35, 0.85] { for x in [0.5, 0.3, 0.7, 0.15, 0.85] { let q = Vec(x: w.frame.minX + w.frame.width * x, y: w.frame.minY + w.frame.height * y); if ok(q) { return q } } }
    return p
  }
}

/// Sends scrolling and arrow keys to whatever is there, as a mouse and a keyboard would.
enum Post {
  static var allowed: Bool { AXIsProcessTrusted() }
  /// Asks macOS to show its own question, which also puts the joystick in the list in System Settings.
  static func ask() { _ = AXIsProcessTrustedWithOptions([kAXTrustedCheckOptionPrompt.takeUnretainedValue() as String: true] as CFDictionary) }

  /// Right and down are positive. macOS counts the other way.
  static func scroll(_ dx: Int, _ dy: Int, at p: Vec) {
    guard let e = CGEvent(scrollWheelEvent2Source: nil, units: .pixel, wheelCount: 2, wheel1: Int32(clamping: -dy), wheel2: Int32(clamping: -dx), wheel3: 0) else { return }
    // Keys held to open the joystick must not turn scrolling into zooming.
    e.flags = []
    let pen = Spot.pen, away = (pen - p).length > 1.5
    if away { e.location = CGPoint(x: p.x, y: p.y) }
    e.post(tap: .cghidEventTap)
    // Scrolling that is aimed somewhere takes the pointer there. It goes back at once, long before the screen is drawn again.
    if away { CGWarpMouseCursorPosition(CGPoint(x: pen.x, y: pen.y)); CGAssociateMouseAndMouseCursorPosition(1) }
  }
  static func arrow(_ d: Int) {
    for down in [true, false] { guard let e = CGEvent(keyboardEventSource: nil, virtualKey: d > 0 ? 124 : 123, keyDown: down) else { continue }; e.flags = [.maskNumericPad, .maskSecondaryFn]; e.post(tap: .cghidEventTap) }
  }
}
