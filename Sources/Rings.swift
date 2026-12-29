import AppKit

/// What shows while the pen pulls: the three rings, the stick, and the pace in words.
final class RingsView: NSView {
  var stick: Stick?
  /// Where the centre of the rings is in this view, and what may be drawn on, both in the engine's coordinates (from the top left).
  var origin = Vec(), screen = Edge()
  var say: (name: String, rest: String, ring: Int)?
  var showsRings = false
  /// Without the rings, how far the words are from the middle of the knob, so as not to cover its buttons.
  var apart = 64.0
  static let half: CGFloat = 270
  override var isFlipped: Bool { true }
  override var isOpaque: Bool { false }

  private var dark: Bool { effectiveAppearance.bestMatch(from: [.aqua, .darkAqua]) == .darkAqua }
  private func here(_ v: Vec) -> CGPoint { CGPoint(x: v.x - origin.x, y: v.y - origin.y) }

  /// The outline at so many points from the centre, squeezed where the screen's edge is near.
  private func outline(_ s: Stick, _ r: Double) -> CGPath {
    let p = CGMutablePath(), c = s.centre
    for i in 0..<96 { let a = Double(i) / 96 * 2 * .pi, u = Vec(x: cos(a), y: sin(a)), q = here(c + u * (s.pull(u).squeeze * r)); i == 0 ? p.move(to: q) : p.addLine(to: q) }
    p.closeSubpath(); return p
  }
  /// How far the rim is from the centre, straight up (-1) or down (1).
  func rim(_ s: Stick, _ way: Double) -> Double { s.pull(Vec(x: 0, y: way)).squeeze * Pace.reach }

  override func draw(_ dirty: NSRect) {
    guard let g = NSGraphicsContext.current?.cgContext, let s = stick else { return }
    if showsRings {
      let edges = (0...3).map { outline(s, Pace.dead + Pace.band * Double($0)) }, on = say?.ring ?? -1
      for i in [2, 1, 0] {
        g.addPath(edges[i + 1]); g.addPath(edges[i]); g.setFillColor(Ink.rings[i].withAlphaComponent(i == on ? 0.5 : 0.17).cgColor); g.fillPath(using: .evenOdd)
        g.addPath(edges[i + 1]); g.setStrokeColor(NSColor(white: 1, alpha: 0.85).cgColor); g.setLineWidth(3); g.strokePath()
        g.addPath(edges[i + 1]); g.setStrokeColor(Ink.rings[i].cgColor); g.setLineWidth(i == on ? 2.5 : 1.5); g.strokePath()
      }
      g.addPath(edges[0]); g.setFillColor(Ink.cream.cgColor); g.fillPath(); g.addPath(edges[0]); g.setStrokeColor(Ink.ink.withAlphaComponent(0.5).cgColor); g.setLineWidth(1); g.strokePath()
      let c = here(s.centre), p = here(s.pen)
      // The rod, with a light edge so that it shows on a black slide as well.
      g.setLineCap(.round)
      for (w, q) in [(7.5, NSColor(white: 1, alpha: 0.7)), (5, Ink.ink.withAlphaComponent(0.85))] as [(CGFloat, NSColor)] { g.setStrokeColor(q.cgColor); g.setLineWidth(w); g.move(to: c); g.addLine(to: p); g.strokePath() }
      Lacquer.stick(g, p, 14)
    }
    if let t = say { label(g, s, t) }
  }
  private func label(_ g: CGContext, _ s: Stick, _ t: (name: String, rest: String, ring: Int)) {
    let light = [Ink.rgb(0x5ec48f), Ink.rgb(0xf0b43c), Ink.rgb(0xff8577)], ink = dark ? Ink.rgb(0xece9e2) : Ink.ink
    let serif = NSFont(name: "Eczar-SemiBold", size: 18) ?? NSFont.systemFont(ofSize: 16, weight: .bold)
    let a = NSMutableAttributedString(string: t.name, attributes: [.font: serif, .foregroundColor: t.ring < 0 ? ink : dark ? light[t.ring] : Ink.words[t.ring]])
    if !t.rest.isEmpty { a.append(NSAttributedString(string: "  " + t.rest, attributes: [.font: NSFont.systemFont(ofSize: 14, weight: .medium), .foregroundColor: ink])) }
    let z = a.size(), w = z.width + 28, h: CGFloat = 34, up = s.centre.y - (showsRings ? rim(s, -1) + 12 : apart) - Double(h)
    // Above the rings, or below them near the top of the screen; never over the screen's sides.
    let y = up > screen.y0 + 4 ? up : s.centre.y + (showsRings ? rim(s, 1) + 12 : apart), x = clamp(s.centre.x - Double(w) / 2, screen.x0 + 6, max(screen.x0 + 6, screen.x1 - Double(w) - 6))
    let o = here(Vec(x: x, y: y)), box = CGRect(x: o.x, y: o.y, width: w, height: h), path = CGPath(roundedRect: box, cornerWidth: 10, cornerHeight: 10, transform: nil)
    g.saveGState(); g.setShadow(offset: CGSize(width: 0, height: 3), blur: 9, color: NSColor(white: 0, alpha: 0.35).cgColor); g.addPath(path); g.setFillColor((dark ? Ink.rgb(0x232942) : Ink.rgb(0xfdfefc)).cgColor); g.fillPath(); g.restoreGState()
    a.draw(at: NSPoint(x: o.x + 14, y: o.y + (h - z.height) / 2))
  }
}

/// The window the rings are in. The pen, clicks and scrolling all go through it to what lies beneath.
final class Rings {
  let window = Floating(NSSize(width: RingsView.half * 2, height: RingsView.half * 2), clicks: false), view = RingsView(frame: NSRect(x: 0, y: 0, width: RingsView.half * 2, height: RingsView.half * 2))
  init() { window.contentView = view }
  var apart: Double { get { view.apart } set { view.apart = newValue } }
  private var words: (say: String, at: Vec)?, drawn = ""
  func show(_ s: Stick, rings: Bool, say: (name: String, rest: String, ring: Int)?, screen: Edge) {
    // Words alone are drawn once, and again only when they change.
    let now: (String, Vec)? = rings ? nil : ("\(say?.name ?? "")|\(say?.rest ?? "")|\(apart)", s.centre)
    if let a = now, let b = words, a.0 == b.say, a.1 == b.at { return }
    words = now
    // A pen held still asks for nothing new.
    let same = "\(Int(s.centre.x * 2)),\(Int(s.centre.y * 2)),\(Int((s.pen.x * 2).rounded())),\(Int((s.pen.y * 2).rounded()))|\(say?.name ?? "")|\(say?.rest ?? "")|\(screen.x0),\(screen.y0),\(screen.x1),\(screen.y1)"
    if rings, same == drawn, window.isVisible { return }
    drawn = rings ? same : ""
    let h = Double(RingsView.half), o = Vec(x: (s.centre.x - h).rounded(), y: (s.centre.y - h).rounded())
    view.stick = s; view.origin = o; view.screen = screen; view.say = say; view.showsRings = rings; view.needsDisplay = true
    let at = Spot.fromBottom(Vec(x: o.x, y: o.y + 2 * h))
    if window.frame.origin != at { window.setFrameOrigin(at) }
    if !window.isVisible { window.orderFrontRegardless() }
  }
  func hide() { words = nil; drawn = ""; if window.isVisible { window.orderOut(nil) } }
}
