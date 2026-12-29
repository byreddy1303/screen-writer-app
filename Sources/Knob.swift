import AppKit

/// Turned wood with lac melted on to it, seen from above, as they make it in Etikoppaka. A woven band goes round it.
enum Lacquer {
  /// `spin` turns the painted dots, so that the top is seen to spin while the page goes by itself.
  static func stick(_ g: CGContext, _ c: CGPoint, _ r: CGFloat, spin: CGFloat = 0) {
    func disc(_ k: CGFloat, _ color: NSColor) { g.setFillColor(color.cgColor); g.fillEllipse(in: CGRect(x: c.x - r * k, y: c.y - r * k, width: 2 * r * k, height: 2 * r * k)) }
    func cut(_ k: CGFloat) { g.setStrokeColor(Ink.rgb(0x1b1020, 0.34).cgColor); g.setLineWidth(max(0.6, r * 0.022)); g.strokeEllipse(in: CGRect(x: c.x - r * k, y: c.y - r * k, width: 2 * r * k, height: 2 * r * k)) }
    disc(1, Ink.rings[2]); cut(0.93); cut(0.7); disc(0.68, Ink.rings[1]); cut(0.61); cut(0.42); disc(0.4, Ink.rings[0]); cut(0.33)
    if r > 20 {
      g.saveGState(); g.translateBy(x: c.x, y: c.y); g.rotate(by: spin)
      for i in 0..<10 { let a = CGFloat(i) * .pi / 5, d = r * 0.82; g.setFillColor((i % 2 == 0 ? Ink.cream : Ink.rings[1]).cgColor); let q = r * 0.045; g.fillEllipse(in: CGRect(x: cos(a) * d - q, y: sin(a) * d - q, width: 2 * q, height: 2 * q)) }
      for i in 0..<8 { let a = CGFloat(i) * .pi / 4, d = r * 0.51; g.setFillColor(Ink.rings[2].cgColor); let q = r * 0.032; g.fillEllipse(in: CGRect(x: cos(a) * d - q, y: sin(a) * d - q, width: 2 * q, height: 2 * q)) }
      g.restoreGState()
    }
    disc(0.13, Ink.cream); cut(0.13)
    // Light from the upper left, on every layer alike.
    g.saveGState(); g.addEllipse(in: CGRect(x: c.x - r, y: c.y - r, width: 2 * r, height: 2 * r)); g.clip()
    let up: CGFloat = g.ctm.d < 0 ? -1 : 1, light = CGPoint(x: c.x - r * 0.32, y: c.y + up * r * 0.44)
    let shine = CGGradient(colorsSpace: CGColorSpace(name: CGColorSpace.sRGB), colors: [NSColor(white: 1, alpha: 0.62).cgColor, NSColor(white: 1, alpha: 0.08).cgColor, NSColor(white: 0, alpha: 0.26).cgColor] as CFArray, locations: [0, 0.45, 1])!
    g.drawRadialGradient(shine, startCenter: light, startRadius: 0, endCenter: light, endRadius: r * 1.6, options: [.drawsAfterEndLocation]); g.restoreGState()
  }
  /// The band to hold it by: indigo diamonds on saffron, between two magenta threads.
  static func band(_ g: CGContext, _ c: CGPoint, from r0: CGFloat, to r1: CGFloat, lit: Bool) {
    let ring = CGMutablePath(); ring.addEllipse(in: CGRect(x: c.x - r1, y: c.y - r1, width: 2 * r1, height: 2 * r1)); ring.addEllipse(in: CGRect(x: c.x - r0, y: c.y - r0, width: 2 * r0, height: 2 * r0))
    g.addPath(ring); g.setFillColor((lit ? Ink.rgb(0xffc04d) : Ink.saffron).cgColor); g.fillPath(using: .evenOdd)
    let w = r1 - r0, mid = (r0 + r1) / 2, n = 18
    g.setStrokeColor(Ink.magenta.cgColor); g.setLineWidth(w * 0.14)
    for r in [r0 + w * 0.07, r1 - w * 0.07] { g.strokeEllipse(in: CGRect(x: c.x - r, y: c.y - r, width: 2 * r, height: 2 * r)) }
    func diamond(_ a: CGFloat, _ along: CGFloat, _ across: CGFloat, _ color: NSColor) {
      g.saveGState(); g.translateBy(x: c.x, y: c.y); g.rotate(by: a); g.translateBy(x: mid, y: 0); g.move(to: CGPoint(x: -across, y: 0)); g.addLine(to: CGPoint(x: 0, y: along)); g.addLine(to: CGPoint(x: across, y: 0)); g.addLine(to: CGPoint(x: 0, y: -along)); g.closePath(); g.setFillColor(color.cgColor); g.fillPath(); g.restoreGState()
    }
    for i in 0..<n {
      let a = CGFloat(i) * 2 * .pi / CGFloat(n)
      diamond(a, w * 0.33, w * 0.31, Ink.indigo); diamond(a, w * 0.13, w * 0.12, Ink.cream); diamond(a + .pi / CGFloat(n), w * 0.12, w * 0.11, Ink.magenta)
    }
  }
}

/// A window that floats over everything and never takes the keyboard away from the app being used.
final class Floating: NSPanel {
  init(_ size: NSSize, clicks: Bool) {
    super.init(contentRect: NSRect(origin: .zero, size: size), styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false)
    isOpaque = false; backgroundColor = .clear; hasShadow = false; hidesOnDeactivate = false; isReleasedWhenClosed = false; animationBehavior = .none; isMovable = false; becomesKeyOnlyIfNeeded = true
    // Above full-screen apps and above Kalam's own "Write on screen", on every desktop.
    level = NSWindow.Level(rawValue: Int(CGWindowLevelForKey(.assistiveTechHighWindow)))
    collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .stationary, .ignoresCycle]
    // Left unsaid for the knob: then clicks go through wherever nothing is drawn.
    if !clicks { ignoresMouseEvents = true }
  }
  override var canBecomeKey: Bool { false }
  override var canBecomeMain: Bool { false }
  // It may be put anywhere at all, also half off the screen or under the menu bar.
  override func constrainFrameRect(_ r: NSRect, to s: NSScreen?) -> NSRect { r }
}

protocol KnobOwner: AnyObject {
  func pressed(_ e: NSEvent)
  func released()
  func moved(to p: NSPoint, done: Bool)
  func menu() -> NSMenu
  func close()
  func swapSlides()
  func hint(_ s: String?)
  func askForLeave()
}

/// The knob: the middle is the stick, the woven band is what it is moved by, and three small buttons show when the pen is near.
final class KnobView: NSView {
  enum Part { case stick, band, close, menu, slides, leave }
  weak var owner: KnobOwner?
  var k: CGFloat = 1 { didSet { needsDisplay = true } }
  var spin: CGFloat = 0 { didSet { needsDisplay = true } }
  var slides = false { didSet { needsDisplay = true } }
  var needsLeave = false { didSet { needsDisplay = true } }
  private(set) var near = false { didSet { if near != oldValue { needsDisplay = true } } }
  private var over: Part? { didSet { if over != oldValue { needsDisplay = true; hint() } } }
  private var down: Part?, grip = NSPoint.zero, from = NSPoint.zero, soon: DispatchWorkItem?, carrier: Timer?, carried = false

  static let stickR: CGFloat = 29, bandIn: CGFloat = 30.5, bandOut: CGFloat = 44, buttonR: CGFloat = 11.5
  static func side(_ k: CGFloat) -> CGFloat { ((bandOut * k + 2 * buttonR + 5) * 2).rounded(.up) }
  private var c: CGPoint { CGPoint(x: bounds.midX, y: bounds.midY) }
  /// Where the small buttons are round the knob: to close it, the menu, and slides.
  private static let usual: [CGFloat] = [.pi / 4, 3 * .pi / 4, -.pi / 2]
  private var round = KnobView.usual
  private func spot(_ p: Part) -> CGPoint {
    let a = round[p == .close ? 0 : p == .menu ? 1 : 2], d = Self.bandOut * k + 5
    return CGPoint(x: c.x + cos(a) * d, y: c.y + sin(a) * d)
  }
  /// Near an edge of the screen the buttons gather on the side that shows, each as near as can be to its usual place.
  func arrange(_ at: CGPoint, in f: CGRect) {
    let need = Self.bandOut * k + 5 + Self.buttonR + 2
    let dx: CGFloat = at.x - f.minX < need ? 1 : f.maxX - at.x < need ? -1 : 0, dy: CGFloat = at.y - f.minY < need ? 1 : f.maxY - at.y < need ? -1 : 0
    var best = Self.usual
    if dx != 0 || dy != 0 {
      let m = atan2(dy, dx), s: CGFloat = dx != 0 && dy != 0 ? 0.7 : 0.96, places = [m + s, m, m - s]
      func off(_ a: [CGFloat]) -> CGFloat { var t: CGFloat = 0; for i in 0..<3 { let q = a[i] - Self.usual[i]; t += abs(atan2(sin(q), cos(q))) }; return t }
      best = places; for o in [[0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]] { let a = o.map { places[$0] }; if off(a) < off(best) - 0.001 { best = a } }
    }
    if best != round { round = best; needsDisplay = true }
  }
  /// Without the permission the mark for it takes the place of the button for slides, and always shows.
  private var buttons: [Part] { (near ? [.close, .menu] : []) + (needsLeave ? [.leave] : near || slides ? [.slides] : []) }
  func part(at p: CGPoint) -> Part? {
    for b in buttons { let s = spot(b); if hypot(p.x - s.x, p.y - s.y) <= Self.buttonR + 1.5 { return b } }
    let d = hypot(p.x - c.x, p.y - c.y)
    return d <= Self.stickR * k + 1 ? .stick : d <= Self.bandOut * k + 1 ? .band : nil
  }

  override var isOpaque: Bool { false }
  override func acceptsFirstMouse(for e: NSEvent?) -> Bool { true }
  override func hitTest(_ p: NSPoint) -> NSView? { bounds.contains(convert(p, from: superview)) ? self : nil }
  override func updateTrackingAreas() {
    super.updateTrackingAreas(); trackingAreas.forEach(removeTrackingArea)
    addTrackingArea(NSTrackingArea(rect: bounds, options: [.mouseEnteredAndExited, .mouseMoved, .activeAlways], owner: self))
  }
  /// What the pen is over, said beside the knob when it stays there a moment. The system's own tips would open beneath the knob.
  private func hint() {
    soon?.cancel(); soon = nil; owner?.hint(nil)
    guard down == nil, let p = over else { return }
    let s: String
    switch p {
    case .close: s = "Close the joystick"
    case .menu: s = "Settings"
    case .slides: s = slides ? "Turning slides. Press to scroll" : "Scrolling. Press to turn slides"
    case .band: s = "Drag to put it anywhere"
    case .leave: s = "One switch to turn on first"
    case .stick: return
    }
    let w = DispatchWorkItem { [weak self] in self?.owner?.hint(s) }; soon = w; DispatchQueue.main.asyncAfter(deadline: .now() + 0.5, execute: w)
  }

  override func mouseEntered(with e: NSEvent) { near = true; over = part(at: convert(e.locationInWindow, from: nil)) }
  override func mouseMoved(with e: NSEvent) { near = true; over = part(at: convert(e.locationInWindow, from: nil)) }
  override func mouseExited(with e: NSEvent) { if down == nil { near = false; over = nil } }

  override func mouseDown(with e: NSEvent) {
    let p = convert(e.locationInWindow, from: nil); down = part(at: p); over = down; hint()
    if e.modifierFlags.contains(.control) { return showMenu(e) }
    if down == .stick { owner?.pressed(e) }
    if let w = window, down != nil, down != .stick { from = w.convertPoint(toScreen: e.locationInWindow); grip = NSPoint(x: w.frame.midX - from.x, y: w.frame.midY - from.y); carry() }
  }
  /// The knob goes where the pen goes for as long as it is down. A window that moves under the pen can miss what the pen does, so it is looked at instead.
  private func carry() {
    carrier?.invalidate(); carried = false; Touch.begin()
    let t = Timer(timeInterval: 1.0 / 120, repeats: true) { [weak self] t in
      guard let self else { return t.invalidate() }
      if Touch.lifted() != nil { self.setDown(); return }
      let m = NSEvent.mouseLocation, far = hypot(m.x - self.from.x, m.y - self.from.y)
      // Dragged by one of its buttons it comes along just the same.
      if !self.carried, far > (self.down == .band ? 1 : 7) { self.carried = true; self.down = .band; self.over = .band }
      if self.carried { self.owner?.moved(to: NSPoint(x: m.x + self.grip.x, y: m.y + self.grip.y), done: false) }
    }
    carrier = t; RunLoop.main.add(t, forMode: .common)
  }
  private func setDown() {
    carrier?.invalidate(); carrier = nil
    guard carried, let w = window else { return }
    carried = false; down = nil; owner?.moved(to: NSPoint(x: w.frame.midX, y: w.frame.midY), done: true)
  }
  override func mouseUp(with e: NSEvent) {
    if carried { let m = NSEvent.mouseLocation; owner?.moved(to: NSPoint(x: m.x + grip.x, y: m.y + grip.y), done: false) }
    let was = carried ? nil : down
    setDown(); down = nil
    if was == .stick { owner?.released() }
    let now = part(at: convert(e.locationInWindow, from: nil)); if now == nil { near = false; over = nil }
    guard let was, was == now else { return }
    if was == .close { owner?.close() }; if was == .slides { owner?.swapSlides() }; if was == .menu { showMenu(e) }; if was == .leave { owner?.askForLeave() }
  }
  override func rightMouseDown(with e: NSEvent) { showMenu(e) }
  private func showMenu(_ e: NSEvent) { down = nil; guard let m = owner?.menu() else { return }; m.popUp(positioning: nil, at: NSPoint(x: spot(.menu).x + 14, y: spot(.menu).y), in: self) }
  /// The pull hides the window, so what the pen was doing here is over.
  func forget() { down = nil; near = false; over = nil }

  override func draw(_ r: NSRect) {
    guard let g = NSGraphicsContext.current?.cgContext else { return }
    g.saveGState(); g.setShadow(offset: CGSize(width: 0, height: -2), blur: 6, color: NSColor(white: 0, alpha: 0.35).cgColor); g.setFillColor(Ink.saffron.cgColor)
    let R = Self.bandOut * k; g.fillEllipse(in: CGRect(x: c.x - R + 0.5, y: c.y - R + 0.5, width: 2 * R - 1, height: 2 * R - 1)); g.restoreGState()
    Lacquer.band(g, c, from: Self.bandIn * k, to: R, lit: over == .band || down == .band)
    Lacquer.stick(g, c, Self.stickR * k, spin: spin)
    if over == .stick { g.setStrokeColor(NSColor(white: 1, alpha: 0.8).cgColor); g.setLineWidth(1.5); let q = Self.stickR * k - 1; g.strokeEllipse(in: CGRect(x: c.x - q, y: c.y - q, width: 2 * q, height: 2 * q)) }
    for b in buttons { button(g, b) }
  }
  private func button(_ g: CGContext, _ p: Part) {
    let s = spot(p), r = Self.buttonR, lit = over == p || p == .leave
    g.saveGState(); g.setShadow(offset: CGSize(width: 0, height: -1), blur: 3, color: NSColor(white: 0, alpha: 0.4).cgColor); g.setFillColor((lit ? Ink.magenta : Ink.rgb(0xfdfefc)).cgColor); g.fillEllipse(in: CGRect(x: s.x - r, y: s.y - r, width: 2 * r, height: 2 * r)); g.restoreGState()
    let ink = (lit ? NSColor.white : Ink.ink).cgColor; g.setStrokeColor(ink); g.setFillColor(ink); g.setLineWidth(2); g.setLineCap(.round); g.setLineJoin(.round)
    switch p {
    case .close: for q in [CGFloat(1), -1] { g.move(to: CGPoint(x: s.x - 3.6, y: s.y - 3.6 * q)); g.addLine(to: CGPoint(x: s.x + 3.6, y: s.y + 3.6 * q)) }; g.strokePath()
    case .menu: for i in -1...1 { g.fillEllipse(in: CGRect(x: s.x + CGFloat(i) * 4.6 - 1.5, y: s.y - 1.5, width: 3, height: 3)) }
    case .slides:
      if slides { g.setLineWidth(1.7); g.stroke(CGRect(x: s.x - 5.5, y: s.y - 3.8, width: 11, height: 7.6)); g.move(to: CGPoint(x: s.x - 1.2, y: s.y + 1.9)); g.addLine(to: CGPoint(x: s.x + 1.6, y: s.y)); g.addLine(to: CGPoint(x: s.x - 1.2, y: s.y - 1.9)); g.closePath(); g.fillPath() }
      else { g.setLineWidth(1.8); for q in [CGFloat(1), -1] { g.move(to: CGPoint(x: s.x - 3, y: s.y + 2.4 * q)); g.addLine(to: CGPoint(x: s.x, y: s.y + 5.6 * q)); g.addLine(to: CGPoint(x: s.x + 3, y: s.y + 2.4 * q)) }; g.strokePath() }
    case .leave: g.setLineWidth(2.6); g.move(to: CGPoint(x: s.x, y: s.y + 5.2)); g.addLine(to: CGPoint(x: s.x, y: s.y - 0.4)); g.strokePath(); g.fillEllipse(in: CGRect(x: s.x - 1.6, y: s.y - 6.4, width: 3.2, height: 3.2))
    default: break
    }
  }
}
