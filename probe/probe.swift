// What does macOS do with scrolling that a program makes? Two processes: one that listens, one that sends.
import AppKit
let args = CommandLine.arguments
func say(_ s: String) { print(s); fflush(stdout) }
func pump(_ s: Double) { RunLoop.main.run(until: Date(timeIntervalSinceNow: s)) }

final class Ear: NSView {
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
func step(_ what: String, _ f: () -> Void) { say("-- \(what)"); f(); pump(0.35) }
step("11 no place given, pointer on A") { scroll(-11).post(tap: .cghidEventTap) }
step("12 place on B, hid") { scroll(-12, at: b).post(tap: .cghidEventTap) }
step("13 place on B, session") { scroll(-13, at: b).post(tap: .cgSessionEventTap) }
step("14 place on B, annotated") { scroll(-14, at: b).post(tap: .cgAnnotatedSessionEventTap) }
step("15 to the process, place on B") { scroll(-15, at: b).postToPid(pid) }
step("16 to the process, place on B, window named") { let e = scroll(-16, at: b); e.setIntegerValueField(CGEventField(rawValue: 91)!, value: wb); e.setIntegerValueField(CGEventField(rawValue: 92)!, value: wb); e.postToPid(pid) }
step("17 place on B with began/ended phases, hid") { for (i, ph) in [Int64(1), 2, 4].enumerated() { let e = scroll(i == 2 ? 0 : -17, at: b); e.setIntegerValueField(.scrollWheelEventScrollPhase, value: ph); e.post(tap: .cghidEventTap) } }
step("18 half a pixel") { let e = scroll(-1); e.setDoubleValueField(.scrollWheelEventPointDeltaAxis1, value: -0.5); e.setDoubleValueField(.scrollWheelEventFixedPtDeltaAxis1, value: -0.05); e.post(tap: .cghidEventTap) }
say("pointer after that \(NSEvent.mouseLocation)")

// A floating panel like the joystick's, over the pointer.
final class Panel: NSPanel { override var canBecomeKey: Bool { false } }
let pn = Panel(contentRect: NSRect(x: A.midX - 60, y: A.midY - 60, width: 120, height: 120), styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false)
pn.isOpaque = false; pn.backgroundColor = .clear; pn.level = NSWindow.Level(rawValue: Int(CGWindowLevelForKey(.assistiveTechHighWindow))); pn.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .stationary, .ignoresCycle]; pn.hidesOnDeactivate = false
final class Dot: Ear { override func draw(_ r: NSRect) { NSColor.systemRed.setFill(); NSBezierPath(ovalIn: bounds.insetBy(dx: 10, dy: 10)).fill() } }
let dot = Dot(frame: NSRect(x: 0, y: 0, width: 120, height: 120)); dot.name = "PANEL"; pn.contentView = dot; pn.orderFrontRegardless(); pump(0.6)
step("21 pointer on the panel") { scroll(-21).post(tap: .cghidEventTap) }
step("22 press on the panel") { mouse(.leftMouseDown, a) }
say("buttons while pressed \(NSEvent.pressedMouseButtons), front app \(NSWorkspace.shared.frontmostApplication?.processIdentifier ?? 0) ear is \(pid)")
step("23 drag on the panel") { mouse(.leftMouseDragged, CGPoint(x: a.x + 5, y: a.y + 5)) }
step("24 scroll while pressed, panel still there") { scroll(-24).post(tap: .cghidEventTap) }
step("25 panel put away while pressed, then scroll") { pn.orderOut(nil); pump(0.1); scroll(-25).post(tap: .cghidEventTap) }
step("26 and with a place on B") { scroll(-26, at: b).post(tap: .cghidEventTap) }
step("27 drag, panel away") { mouse(.leftMouseDragged, CGPoint(x: a.x + 9, y: a.y + 9)) }
step("28 let go, panel away") { mouse(.leftMouseUp, CGPoint(x: a.x + 9, y: a.y + 9)) }
say("buttons after \(NSEvent.pressedMouseButtons)")
pn.orderFrontRegardless(); pump(0.4)
step("31 press at a see-through corner of the panel") { let c = CGPoint(x: a.x - 58, y: a.y - 58); mouse(.leftMouseDown, c); mouse(.leftMouseUp, c) }
pn.ignoresMouseEvents = true; pump(0.3); mouse(.mouseMoved, a); pump(0.2)
step("32 panel told to ignore the mouse, scroll") { scroll(-32).post(tap: .cghidEventTap) }
step("33 the same, place on B") { scroll(-33, at: b).post(tap: .cghidEventTap) }
pn.ignoresMouseEvents = false; pump(0.3)
step("34 pointer far away on the desktop, place on B") { mouse(.mouseMoved, CGPoint(x: 1000, y: 40)); pump(0.2); scroll(-34, at: b).post(tap: .cghidEventTap) }
step("35 place on the panel itself, pointer far away") { scroll(-35, at: a).post(tap: .cghidEventTap) }
step("41 right arrow") { for d in [true, false] { CGEvent(keyboardEventSource: nil, virtualKey: 124, keyDown: d)!.post(tap: .cghidEventTap) } }
say("displaylink \(dot.responds(to: Selector(("displayLinkWithTarget:selector:"))))")
exit(0)
