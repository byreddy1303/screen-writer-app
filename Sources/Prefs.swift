import AppKit
import QuartzCore

/// What the person has chosen. Everything is kept the moment it changes.
final class Prefs {
  static let shared = Prefs()
  private let d = UserDefaults.standard
  private init() {
    d.register(defaults: ["boost": 1.0, "reach": 1.0, "size": 1.0, "grab": false, "rails": true, "holdKey": true, "holdMiddle": true, "keptX": 0.0, "keptY": 40.0, "straight": true])
  }
  private func set(_ v: Any, _ k: String) { d.set(v, forKey: k); changed?() }
  var changed: (() -> Void)?

  /// Everything faster or slower together.
  var boost: Double { get { clamp(d.double(forKey: "boost"), 0.25, 4) } set { set(newValue, "boost") } }
  /// How far the pen moves for the whole range of paces.
  var reach: Double { get { clamp(d.double(forKey: "reach"), 0.6, 1.6) } set { set(newValue, "reach") } }
  /// How big the knob is.
  var size: Double { get { clamp(d.double(forKey: "size"), 0.7, 1.6) } set { set(newValue, "size") } }
  /// The page follows the pen, as it does under two fingers on a trackpad.
  var grab: Bool { get { d.bool(forKey: "grab") } set { set(newValue, "grab") } }
  var rails: Bool { get { d.bool(forKey: "rails") } set { set(newValue, "rails") } }
  /// Turn slides with the arrow keys instead of scrolling. Each app keeps its own answer, and `app` is the one in use.
  var app = ""
  var slides: Bool {
    get { (d.stringArray(forKey: "slideApps") ?? []).contains(app) }
    set { var a = (d.stringArray(forKey: "slideApps") ?? []).filter { $0 != app }; if newValue { a.append(app) }; set(a, "slideApps") }
  }
  var holdKey: Bool { get { d.bool(forKey: "holdKey") } set { set(newValue, "holdKey") } }
  var holdMiddle: Bool { get { d.bool(forKey: "holdMiddle") } set { set(newValue, "holdMiddle") } }
  /// The pace last held, for a double tap, also after the app was closed.
  var kept: Vec { get { Vec(x: d.double(forKey: "keptX"), y: d.double(forKey: "keptY")) } set { d.set(newValue.x, forKey: "keptX"); d.set(newValue.y, forKey: "keptY") } }
  /// Where the middle of the knob is, from the bottom left of the main screen.
  var place: NSPoint? {
    get { (d.array(forKey: "place") as? [Double]).flatMap { $0.count == 2 ? NSPoint(x: $0[0], y: $0[1]) : nil } }
    set { d.set(newValue.map { [Double($0.x), Double($0.y)] }, forKey: "place") }
  }
  /// Scrolling goes straight to the window that is moved, not by way of the pointer.
  var straight: Bool { d.bool(forKey: "straight") }
  var welcomed: Bool { get { d.bool(forKey: "welcomed") } set { d.set(newValue, forKey: "welcomed") } }
  func reset() { for k in ["boost", "reach", "size", "grab", "rails", "slideApps", "holdKey", "holdMiddle", "keptX", "keptY"] { d.removeObject(forKey: k) }; changed?() }
}

/// Kalam's colours: green, turmeric and lac red are the three rings, saffron and magenta the woven border.
enum Ink {
  static func rgb(_ h: Int, _ a: Double = 1) -> NSColor { NSColor(srgbRed: Double(h >> 16 & 255) / 255, green: Double(h >> 8 & 255) / 255, blue: Double(h & 255) / 255, alpha: a) }
  static let rings = [rgb(0x2c7d52), rgb(0xe5a21a), rgb(0xb5271f)]
  static let indigo = rgb(0x232f6b), saffron = rgb(0xf0a020), magenta = rgb(0xb0135a), cream = rgb(0xf6ead0), ink = rgb(0x1b2142)
  static let names = ["Read", "Skim", "Fly"]
  static let words = [rgb(0x1f7a4c), rgb(0x96620a), rgb(0xb3261e)]
}

/// The two ways of counting places on the screen: windows from the bottom left, the pen and scrolling from the top left.
enum Spot {
  static var height: Double { Double(NSScreen.screens.first?.frame.maxY ?? 0) }
  static func fromTop(_ p: NSPoint) -> Vec { Vec(x: Double(p.x), y: height - Double(p.y)) }
  static func fromBottom(_ v: Vec) -> NSPoint { NSPoint(x: v.x, y: height - v.y) }
  /// Where a scroll was last aimed, and where the pointer was before that.
  private static var sent: Vec?, from = Vec(), doubts = 0
  /// Where the pen is. Aimed scrolling takes the pointer along for a moment (macOS 27). If it isn't back yet, the place it left is what counts.
  static var pen: Vec {
    let p = fromTop(NSEvent.mouseLocation)
    if let s = sent, doubts < 8, (p - s).length < 2, (from - s).length > 2 { doubts += 1; return from }
    doubts = 0; from = p; return p
  }
  static func aimed(at p: Vec) { sent = p }
  /// The same for a place that came with an event.
  static func real(_ p: Vec) -> Vec { if let s = sent, (p - s).length < 2, (from - s).length > 2 { return from }; return p }
  /// Nothing is being scrolled any more, so the pointer must be where the pen left it.
  static func settle() { if let s = sent, (fromTop(NSEvent.mouseLocation) - s).length < 2, (from - s).length > 2 { back(to: from) }; sent = nil; doubts = 0 }
  static func back(to p: Vec) { CGWarpMouseCursorPosition(CGPoint(x: p.x, y: p.y)); CGAssociateMouseAndMouseCursorPosition(1) }
  static func screen(at p: NSPoint) -> NSScreen? { NSScreen.screens.first { NSMouseInRect(p, $0.frame, false) } }
  /// The screen that a place is on, or the nearest one.
  static func nearest(_ p: NSPoint) -> NSScreen? {
    screen(at: p) ?? NSScreen.screens.min { a, b in let d = { (f: NSRect) in hypot(max(f.minX - p.x, 0, p.x - f.maxX), max(f.minY - p.y, 0, p.y - f.maxY)) }; return d(a.frame) < d(b.frame) }
  }
}

/// Whether the pen touches, asked of macOS in three ways. A pull that missed the pen's lifting would go on without it, so what is
/// told to a window that moves or hides under the pen isn't enough.
enum Touch {
  private static var seen = false, hover = 0, moved: UInt32 = 0, dragged: UInt32 = 0
  private static func ago(_ t: CGEventType) -> Double { CGEventSource.secondsSinceLastEventType(.combinedSessionState, eventType: t) * 1000 }
  private static func count(_ t: CGEventType) -> UInt32 { CGEventSource.counterForEventType(.combinedSessionState, eventType: t) }
  static func begin() { seen = NSEvent.pressedMouseButtons & 1 != 0; hover = 0; moved = count(.mouseMoved); dragged = count(.leftMouseDragged) }
  /// How many milliseconds ago it was lifted, and how that is known, or nil while it still touches.
  static func lifted() -> (ago: Double, how: String)? {
    // It last came up after it last went down.
    let up = ago(.leftMouseUp); if up < ago(.leftMouseDown) { return (up, "up") }
    if seen, NSEvent.pressedMouseButtons & 1 == 0 { return (0, "button") }
    // It moves as a pen does that isn't touching.
    let m = count(.mouseMoved), d = count(.leftMouseDragged); if d != dragged { hover = 0 } else if m != moved { hover += 1 }
    moved = m; dragged = d
    return hover >= 3 ? (0, "hover") : nil
  }
}

/// A line for every event, when the app is started with --log and a file. For testing.
enum Log {
  private static let file: FileHandle? = {
    guard let i = CommandLine.arguments.firstIndex(of: "--log"), i + 1 < CommandLine.arguments.count else { return nil }
    let p = CommandLine.arguments[i + 1]; FileManager.default.createFile(atPath: p, contents: nil); return FileHandle(forWritingAtPath: p)
  }()
  static var on: Bool { file != nil }
  static func say(_ s: @autoclosure () -> String) { if let f = file { f.write(Data((String(format: "%.3f ", CACurrentMediaTime()) + s() + "\n").utf8)) } }
}
