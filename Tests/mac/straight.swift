import AppKit
// An experiment: can scrolling go straight to one window, without the pointer going there, and under a window that covers it?
//   straight way pid window winX winY x y dy times [cover]
let a = CommandLine.arguments, way = a[1], pid = pid_t(a[2])!, win = Int64(a[3])!, o = CGPoint(x: Double(a[4])!, y: Double(a[5])!), p = CGPoint(x: Double(a[6])!, y: Double(a[7])!), dy = Int32(a[8])!, times = Int(a[9])!, cover = a.count > 10
typealias SetAt = @convention(c) (CGEvent, CGPoint) -> Void
let sky = dlopen("/System/Library/PrivateFrameworks/SkyLight.framework/SkyLight", RTLD_NOW)
let names: [String] = ["CGEventSetWindowLocation", "SLEventSetWindowLocation"]
let setAt: SetAt? = names.compactMap { n -> UnsafeMutableRawPointer? in dlsym(UnsafeMutableRawPointer(bitPattern: -2), n) ?? dlsym(sky, n) }.first.map { unsafeBitCast($0, to: SetAt.self) }
func wheel() -> CGEvent {
  let e = CGEvent(scrollWheelEvent2Source: nil, units: .pixel, wheelCount: 2, wheel1: -dy, wheel2: 0, wheel3: 0)!; e.flags = []; e.location = p; return e
}
func send() {
  let e = wheel(), w = { (f: UInt32) in CGEventField(rawValue: f)! }
  switch way {
  case "none": break
  case "hid": e.post(tap: .cghidEventTap)
  case "session": e.post(tap: .cgSessionEventTap)
  case "annotated": e.post(tap: .cgAnnotatedSessionEventTap)
  case "pid": e.postToPid(pid)
  case "window", "place", "session-window", "annotated-window", "hid-window":
    e.setIntegerValueField(w(91), value: win); e.setIntegerValueField(w(92), value: win)
    if way != "window" { setAt?(e, CGPoint(x: p.x - o.x, y: p.y - o.y)) }
    way == "session-window" ? e.post(tap: .cgSessionEventTap) : way == "annotated-window" ? e.post(tap: .cgAnnotatedSessionEventTap) : way == "hid-window" ? e.post(tap: .cghidEventTap) : e.postToPid(pid)
  case "numbered", "numbered-plain":
    // A wheel's event, with the number of its window written in.
    for f in [UInt32(51), 91, 92] { e.setIntegerValueField(w(f), value: win) }
    if way == "numbered" { setAt?(e, CGPoint(x: p.x - o.x, y: p.y - o.y)) }
    e.postToPid(pid)
  case "made", "made-plain":
    // Begun as a mouse event of that window, and turned into a wheel's.
    let h = CGDisplayBounds(CGMainDisplayID()).height, fr = NSPoint(x: p.x, y: h - p.y)
    guard let n = NSEvent.mouseEvent(with: .mouseMoved, location: fr, modifierFlags: [], timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: Int(win), context: nil, eventNumber: 0, clickCount: 0, pressure: 0), let c = n.cgEvent else { print("no event"); return }
    c.type = .scrollWheel; c.location = p; c.setIntegerValueField(w(91), value: win); c.setIntegerValueField(w(92), value: win); if way == "made" { setAt?(c, CGPoint(x: p.x - o.x, y: p.y - o.y)) }
    for f in [CGEventField.scrollWheelEventDeltaAxis1, .scrollWheelEventPointDeltaAxis1, .scrollWheelEventIsContinuous] { c.setIntegerValueField(f, value: e.getIntegerValueField(f)) }
    c.setDoubleValueField(.scrollWheelEventFixedPtDeltaAxis1, value: e.getDoubleValueField(.scrollWheelEventFixedPtDeltaAxis1)); c.postToPid(pid)
  default: print("? \(way)")
  }
}
let app = NSApplication.shared; app.setActivationPolicy(.accessory)
var panel: NSPanel?
if cover {
  let q = NSPanel(contentRect: NSScreen.main!.frame, styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false)
  q.level = .screenSaver; q.isOpaque = false; q.backgroundColor = NSColor(white: 0.5, alpha: 0.15); q.ignoresMouseEvents = false; q.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary]; q.orderFrontRegardless(); panel = q
}
let start = CGEvent(source: nil)!.location; var far = 0.0, n = 0
DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) {
  Timer.scheduledTimer(withTimeInterval: 1.0 / 60, repeats: true) { t in
    let l = CGEvent(source: nil)!.location; far = max(far, hypot(l.x - start.x, l.y - start.y))
    if n < times { send() }
    n += 1; if n == times + 15 { t.invalidate(); print("\(Int(far)) \(setAt != nil)"); exit(0) }
  }
}
app.run()
