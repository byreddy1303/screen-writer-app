import AppKit
// A hand for the tests: moves, presses and holds as a pen would, which says where it is over and over even when it is still.
//   hand "move 100 200; down; glide 100 260 80; hold 2000; up; pos"
var at = CGEvent(source: nil)!.location, button = -1
let src = CGEventSource(stateID: .hidSystemState)
func post(_ t: CGEventType, _ b: CGMouseButton = .left) { let e = CGEvent(mouseEventSource: src, mouseType: t, mouseCursorPosition: at, mouseButton: b)!; e.flags = []; e.post(tap: .cghidEventTap) }
func moved() { button == 0 ? post(.leftMouseDragged) : button == 2 ? post(.otherMouseDragged, .center) : button == 1 ? post(.rightMouseDragged, .right) : post(.mouseMoved) }
func wait(_ ms: Double) { usleep(UInt32(ms * 1000)) }
func flags(_ s: Substring?) -> CGEventFlags { var f: CGEventFlags = []; if s?.contains("ctrl") == true { f.insert(.maskControl) }; if s?.contains("opt") == true { f.insert(.maskAlternate) }; if s?.contains("cmd") == true { f.insert(.maskCommand) }; return f }
for c in CommandLine.arguments[1].split(separator: ";") {
  let w = c.split(separator: " "); guard let what = w.first else { continue }
  let n = w.dropFirst().compactMap { Double($0) }
  switch what {
  case "move": at = CGPoint(x: n[0], y: n[1]); moved(); wait(12)
  case "glide": let a = at, t = Date(); var q = 0.0; while q < 1 { wait(8); q = min(1, Date().timeIntervalSince(t) * 1000 / max(n[2], 1)); at = CGPoint(x: a.x + (n[0] - a.x) * q, y: a.y + (n[1] - a.y) * q); moved() }
  case "hold": let a = at, t = Date(); var i = 0; while Date().timeIntervalSince(t) * 1000 < n[0] { i += 1; at = CGPoint(x: a.x + (n.count > 1 ? n[1] * sin(Double(i) * 1.7) : 0), y: a.y + (n.count > 1 ? n[1] * cos(Double(i) * 2.3) : 0)); moved(); wait(8) }; at = a
  case "wait": wait(n[0])
  case "touching": button = 0     // Goes on where another hand left off.
  case "down": button = w.count > 1 ? (w[1] == "middle" ? 2 : 1) : 0; post(button == 0 ? .leftMouseDown : button == 2 ? .otherMouseDown : .rightMouseDown, button == 0 ? .left : button == 2 ? .center : .right); wait(10)
  case "up": let b = button; button = -1; post(b == 0 ? .leftMouseUp : b == 2 ? .otherMouseUp : .rightMouseUp, b == 0 ? .left : b == 2 ? .center : .right); wait(10)
  case "keydown", "keyup": let e = CGEvent(keyboardEventSource: src, virtualKey: CGKeyCode(n[0]), keyDown: what == "keydown")!; e.flags = flags(w.count > 2 ? w[2] : nil); e.post(tap: .cghidEventTap); wait(10)
  case "pos": let p = CGEvent(source: nil)!.location; print("\(Int(p.x.rounded())) \(Int(p.y.rounded()))")
  case "all":
    for w in CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as! [[String: Any]] { let b = CGRect(dictionaryRepresentation: w[kCGWindowBounds as String] as! NSDictionary as CFDictionary)!; print([w[kCGWindowLayer as String]!, Int(b.minX), Int(b.minY), Int(b.width), Int(b.height), w[kCGWindowOwnerName as String] ?? "", w[kCGWindowNumber as String]!, w[kCGWindowOwnerPID as String]!].map { "\($0)" }.joined(separator: "\t")) }
  case "windows":
    for w in CGWindowListCopyWindowInfo([.optionOnScreenOnly], kCGNullWindowID) as! [[String: Any]] where (w[kCGWindowOwnerName as String] as? String) == "Joystick" { let b = CGRect(dictionaryRepresentation: w[kCGWindowBounds as String] as! NSDictionary as CFDictionary)!; print("\(w[kCGWindowLayer as String]!) \(Int(b.minX)) \(Int(b.minY)) \(Int(b.width)) \(Int(b.height))") }
  default: print("? \(what)")
  }
}
// Whoever leaves at once may take the last thing it did along.
wait(60)
