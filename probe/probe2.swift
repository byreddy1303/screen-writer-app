// What does macOS do with scrolling that a program makes? Two processes: one that listens, one that sends.
import AppKit
import QuartzCore
let args = CommandLine.arguments
func say(_ s: String) { print(s); fflush(stdout) }
func pump(_ s: Double) { RunLoop.main.run(until: Date(timeIntervalSinceNow: s)) }

class Ear: NSView {
  var name = ""
  override var acceptsFirstResponder: Bool { true }
  override func scrollWheel(with e: NSEvent) { say("\(name) scroll dy=\(e.scrollingDeltaY) dx=\(e.scrollingDeltaX) precise=\(e.hasPreciseScrollingDeltas) phase=\(e.phase.rawValue) flags=\(e.modifierFlags.rawValue) win=\(e.windowNumber) at=\(e.locationInWindow)") }
  override func mouseDown(with e: NSEvent) { say("\(name) down") }
  override func mouseDragged(with e: NSEvent) { say("\(name) dragged") }
  override func mouseUp(with e: NSEvent) { say("\(name) up") }
  override func otherMouseDown(with e: NSEvent) { say("\(name) other down \(e.buttonNumber)") }
  override func keyDown(with e: NSEvent) { say("\(name) key \(e.keyCode)") }
  override func draw(_ r: NSRect) { NSColor.systemTeal.setFill(); bounds.fill(); (name as NSString).draw(at: NSPoint(x: 20, y: 20), withAttributes: [.font: NSFont.systemFont(ofSize: 40)]) }
}
func window(_ name: String, _ f: NSRect) -> NSWindow {
  let w = NSWindow(contentRect: f, styleMask: [.titled], backing: .buffered, defer: false); let v = Ear(frame: NSRect(origin: .zero, size: f.size)); v.name = name; w.contentView = v; w.title = name; w.isReleasedWhenClosed = false; w.makeKeyAndOrderFront(nil); return w
}
let app = NSApplication.shared
let H = NSScreen.screens[0].frame.height
let A = NSRect(x: 60, y: 100, width: 400, height: 400), B = NSRect(x: 520, y: 100, width: 400, height: 400)
func top(_ r: NSRect) -> CGPoint { CGPoint(x: r.midX, y: H - r.midY) }

if args.count > 1, args[1] == "ear" {
  app.setActivationPolicy(.regular)
  let a = window("A", A), b = window("B", B); app.activate(ignoringOtherApps: true)
  say("ear ready pid=\(getpid()) A=\(a.windowNumber) B=\(b.windowNumber) screen=\(NSScreen.screens.map { $0.frame }) scale=\(NSScreen.screens[0].backingScaleFactor)")
  Timer.scheduledTimer(withTimeInterval: 45, repeats: false) { _ in exit(0) }
  app.run()
}

// The sender.
app.setActivationPolicy(.accessory)
let pid = pid_t(args[2])!, wa = Int64(args[3])!, wb = Int64(args[4])!
say("trusted=\(AXIsProcessTrusted()) mayPost=\(CGPreflightPostEventAccess())")
func scroll(_ d: Int32, at p: CGPoint? = nil) -> CGEvent { let e = CGEvent(scrollWheelEvent2Source: nil, units: .pixel, wheelCount: 2, wheel1: d, wheel2: 0, wheel3: 0)!; if let p { e.location = p }; e.flags = []; return e }
func mouse(_ t: CGEventType, _ p: CGPoint, _ b: CGMouseButton = .left) { CGEvent(mouseEventSource: nil, mouseType: t, mouseCursorPosition: p, mouseButton: b)!.post(tap: .cghidEventTap) }
let a = top(A), b = top(B)
mouse(.mouseMoved, a); pump(0.5); say("cursor \(NSEvent.mouseLocation) wanted \(a) buttons \(NSEvent.pressedMouseButtons)")
func step(_ what: String, _ f: () -> Void) { say("-- \(what)"); f(); pump(0.25) }
func pointer() -> String { let n = NSEvent.mouseLocation, c = CGEvent(source: nil)!.location; return "NSEvent \(Int(n.x)),\(Int(H - n.y)) CGEvent \(Int(c.x)),\(Int(c.y))" }
let priv = CGEventSource(stateID: .privateState), sess = CGEventSource(stateID: .combinedSessionState), hid = CGEventSource(stateID: .hidSystemState)
func make(_ d: Int32, _ src: CGEventSource?, _ p: CGPoint?) -> CGEvent { let e = CGEvent(scrollWheelEvent2Source: src, units: .pixel, wheelCount: 2, wheel1: d, wheel2: 0, wheel3: 0)!; if let p { e.location = p }; e.flags = []; return e }
var n: Int32 = 50
func variant(_ what: String, _ post: (Int32) -> Void) {
  mouse(.mouseMoved, a); pump(0.25); n += 1
  step("\(n) \(what)") { post(-n) }
  say("   pointer was on A (\(Int(a.x)),\(Int(a.y))), now \(pointer())")
  step("   then one with no place given") { make(-1000 - n, nil, nil).post(tap: .cghidEventTap) }
}
variant("hid tap, no source") { make($0, nil, b).post(tap: .cghidEventTap) }
variant("session tap, no source") { make($0, nil, b).post(tap: .cgSessionEventTap) }
variant("hid tap, private source") { make($0, priv, b).post(tap: .cghidEventTap) }
variant("session tap, private source") { make($0, priv, b).post(tap: .cgSessionEventTap) }
variant("session tap, session source") { make($0, sess, b).post(tap: .cgSessionEventTap) }
variant("session tap, hid source") { make($0, hid, b).post(tap: .cgSessionEventTap) }
variant("window named, pointer's own place, session") { let e = make($0, nil, nil); e.setIntegerValueField(CGEventField(rawValue: 91)!, value: wb); e.setIntegerValueField(CGEventField(rawValue: 92)!, value: wb); e.post(tap: .cgSessionEventTap) }
variant("to the process, private source") { make($0, priv, b).postToPid(pid) }
variant("to the process, session source, window named") { let e = make($0, sess, b); for f in [51, 91, 92] { e.setIntegerValueField(CGEventField(rawValue: UInt32(f))!, value: wb) }; e.postToPid(pid) }
variant("hid tap, then the pointer is put back") { make($0, nil, b).post(tap: .cghidEventTap); CGWarpMouseCursorPosition(a) }
// Is the pointer seen to jump? Ask for its place as fast as possible while scrolling is sent for a while.
for (name, tap, src) in [("session", CGEventTapLocation.cgSessionEventTap, priv), ("hid", .cghidEventTap, nil)] as [(String, CGEventTapLocation, CGEventSource?)] {
  mouse(.mouseMoved, a); pump(0.3); var seen: [String: Int] = [:]; let t0 = CACurrentMediaTime(); var k = 0
  while CACurrentMediaTime() - t0 < 1 { let t = CACurrentMediaTime() - t0; if t * 60 > Double(k) { k += 1; make(-2, src, b).post(tap: tap); mouse(.leftMouseDragged, a) }; seen[pointer(), default: 0] += 1 }
  say("one second of \(name) while a pen keeps saying A: \(seen)")
}
exit(0)
