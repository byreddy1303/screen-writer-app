import Foundation

/// The joystick's engine. It knows nothing about windows, pens or drawing: it is told where the pen is, and
/// says how far to move. Coordinates grow to the right and down.
struct Vec: Equatable {
  var x = 0.0, y = 0.0
  var length: Double { (x * x + y * y).squareRoot() }
  static func - (a: Vec, b: Vec) -> Vec { Vec(x: a.x - b.x, y: a.y - b.y) }
  static func + (a: Vec, b: Vec) -> Vec { Vec(x: a.x + b.x, y: a.y + b.y) }
  static func * (a: Vec, k: Double) -> Vec { Vec(x: a.x * k, y: a.y * k) }
}
func clamp<T: Comparable>(_ v: T, _ lo: T, _ hi: T) -> T { max(lo, min(hi, v)) }

/// Each ring is ten times the pace of the one inside it. Points a second.
enum Pace {
  static let floor = 4.0, top = 4000.0, dead = 8.0, band = 34.0
  static let edges = [40.0, 400.0, 4000.0]
  static let reach = dead + 3 * band
  /// The pace for a pull of r points. Equal steps of the hand multiply it by equal amounts.
  static func at(_ r: Double) -> Double { r <= dead ? 0 : floor * pow(top / floor, min((r - dead) / (reach - dead), 1)) }
  /// Which ring that is: 0 to read, 1 to skim, 2 to fly, -1 for none.
  static func ring(_ v: Double) -> Int { v <= 0 ? -1 : v <= edges[0] ? 0 : v <= edges[1] ? 1 : 2 }
}

/// What the joystick moves.
protocol Ground: AnyObject {
  /// Slides are turned one at a time, and nothing scrolls.
  var turns: Bool { get }
  /// How big what shows is, for a step and for saying the pace.
  var view: Vec { get }
  func move(_ dx: Int, _ dy: Int)
  func turn(_ d: Int)
}
struct Feel { var boost = 1.0, reach = 1.0, grab = false, rails = true }
/// As far as the pen can go, in the same coordinates.
struct Edge { var x0 = -1e6, y0 = -1e6, x1 = 1e6, y1 = 1e6 }

final class Stick {
  enum Lifted { case pull, flick, tap, twice }
  private static let flickMs = 200.0, flickPx = 16.0, tapMs = 260.0, againMs = 420.0, rampMs = 160.0, onto = 22.0, off = 34.0

  unowned let ground: Ground
  var feel = Feel()
  /// The pace last held, for a double tap.
  var kept = Vec(x: 0, y: 40)
  private(set) var held = false, centre = Vec(), pen = Vec(), pace = 0.0, speed = Vec()
  private(set) var cruise: Vec?
  private var cruised = 0.0, glide: (way: Vec, done: Double, ms: Double)?, brake: (from: Vec, left: Double, all: Double)?
  private var edge = Edge(), smooth = Vec(), last: Double?, was: Vec?, quick = 0.0, far = 0.0, since = 0.0, began = 0.0, tapped = -1e9
  private var rest = Vec(), went = Vec(), phase = 0.0, turned = 0, rail: Character?, past: [(t: Double, v: Vec)] = [], stopped = false

  init(_ g: Ground) { ground = g }
  var busy: Bool { held || glide != nil || brake != nil || cruise != nil }

  // MARK: the pen. Times are in milliseconds.

  func press(_ p: Vec, _ t: Double, _ e: Edge = Edge()) {
    stopped = cruise != nil
    stop()
    held = true; centre = p; pen = p; edge = e; began = t; last = nil; far = 0
    smooth = Vec(); was = nil; quick = 0; since = 0; went = Vec(); phase = 0; turned = 0; rail = nil; past = []; pace = 0
  }
  func move(_ p: Vec) { if held { pen = p } }
  /// Where words are shown beside the knob while nothing moves.
  func rest(at p: Vec) { if !busy { centre = p; pen = p; edge = Edge() } }

  @discardableResult func lift(_ t: Double) -> Lifted {
    guard held else { return .tap }
    held = false
    // Where the pen is, not where the smoothed pull has got to: a flick can be over before the first frame.
    let d = pen - centre, r = pull(d).r, ms = t - began, most = max(far, r)
    if most <= Pace.dead || (ms < Self.flickMs && most < Self.flickPx) {
      let twice = !stopped && ms < Self.tapMs && t - tapped < Self.againMs
      tapped = !stopped && ms < Self.tapMs && !twice ? t : -1e9
      speed = Vec()
      if twice { keep() }
      return twice ? .twice : .tap
    }
    tapped = -1e9
    if ms < Self.flickMs { flick(d); return .flick }
    // The pace a moment before letting go, because the hand moves a little as it lifts.
    let p = past.filter { $0.t < t - 60 && $0.t > t - 320 }
    if !p.isEmpty { kept = p.reduce(Vec()) { $0 + $1.v } * (1 / Double(p.count)) }
    // Slow and middling paces stop dead. Only a fast page is given a few hundredths of a second.
    let ms2 = 60 * clamp((speed.length - 400) / 1600, 0, 1)
    if ms2 > 4 && !ground.turns { brake = (speed, ms2, ms2) } else { speed = Vec() }
    return .pull
  }
  /// Everything stands still, at once.
  func stop() { held = false; glide = nil; brake = nil; cruise = nil; speed = Vec(); rest = Vec() }

  /// One step: two fifths of the screen, or one slide.
  func flick(_ d: Vec) {
    speed = Vec()
    let s = feel.grab ? -1.0 : 1.0, up = abs(d.y) >= abs(d.x), way = up ? d.y : d.x
    if ground.turns { if turned == 0 { ground.turn(s * way > 0 ? 1 : -1) }; return }
    // However hard the flick, the page ends exactly one step from where it was.
    let by = 0.4 * (up ? ground.view.y : ground.view.x) * s * (way > 0 ? 1 : -1)
    glide = (Vec(x: up ? 0 : by - went.x, y: up ? by - went.y : 0), 0, 220); rest = Vec()
  }
  /// Go on by itself at the pace last held.
  func keep() { cruise = kept; cruised = 0; rest = Vec(); phase = 0 }

  // MARK: the pull

  /// The pull as it counts: near an edge the rings are squeezed into the room there is.
  func pull(_ p: Vec) -> (r: Double, squeeze: Double) {
    let r = p.length
    guard r > 0 else { return (0, 1) }
    let ux = p.x / r, uy = p.y / r
    let x = ux > 0 ? (edge.x1 - centre.x) / ux : ux < 0 ? (edge.x0 - centre.x) / ux : .infinity, y = uy > 0 ? (edge.y1 - centre.y) / uy : uy < 0 ? (edge.y0 - centre.y) / uy : .infinity
    let k = clamp(max(0, min(x, y)) - 3, 40, Pace.reach * feel.reach) / Pace.reach
    return (r / k, k)
  }
  /// Straight up, down or across when the pull is nearly so, and free otherwise.
  private func aim(_ d: Vec) -> Vec {
    let a = abs(d.x), b = abs(d.y), slant = atan2(min(a, b), max(a, b)) * 180 / .pi, up = b >= a, main: Character = up ? "y" : "x"
    if !feel.rails { rail = nil } else if rail == nil { if slant < Self.onto { rail = main } } else if rail != main || slant > Self.off { rail = slant < Self.onto ? main : nil }
    if let rail { return rail == "y" ? Vec(x: 0, y: d.y > 0 ? 1 : -1) : Vec(x: d.x > 0 ? 1 : -1, y: 0) }
    return d * (1 / max(d.length, 1e-9))
  }

  // MARK: every frame

  /// Returns true while there is more to do.
  @discardableResult func frame(_ t: Double) -> Bool {
    let dt = last.map { clamp(t - $0, 0, 50) } ?? 1000.0 / 60, s = dt / 1000
    last = t
    if held { steer(t, dt, s) }
    else if var g = glide {
      let e = { (q: Double) in 1 - pow(1 - q, 3) }, before = g.done
      g.done = min(1, g.done + dt / g.ms); go(g.way * (e(g.done) - e(before))); glide = g.done >= 1 ? nil : g
    } else if var b = brake {
      b.left -= dt; speed = b.from * (max(0, b.left) / b.all); go(speed * s)
      if b.left <= 0 { brake = nil; speed = Vec() } else { brake = b }
    } else if let c = cruise {
      cruised += dt; speed = c * min(1, cruised / 300)
      if ground.turns { leaf(speed, s) } else { go(speed * s) }
    }
    if !busy { last = nil }
    return busy
  }

  private func steer(_ t: Double, _ dt: Double, _ s: Double) {
    // The centre is on a leash: past the rim it comes along, so turning back slows the page at once.
    var d = pen - centre
    let r = d.length, long = Pace.reach * feel.reach + 12
    if r > long { let by = d * (1 - long / r); centre = centre + by; d = d - by }
    // A hand shakes. Held still, that is smoothed away; moved with purpose, it is followed closely.
    let v = (d - (was ?? d)).length / max(s, 0.001)
    was = d; quick += 0.3 * (v - quick)
    smooth = smooth + (d - smooth) * (1 - exp(-2 * .pi * (2.6 + 0.02 * quick) * s))
    let p = pull(smooth).r
    far = max(far, p); pace = Pace.at(p) * feel.boost
    guard pace > 0 else { speed = Vec(); since = 0; rail = nil; phase = 0; if !ground.turns { turned = 0 }; return }
    since += dt
    let q = min(1, since / Self.rampMs), way = feel.grab ? -1.0 : 1.0
    speed = aim(smooth) * (pace * q * q * (3 - 2 * q) * way)
    past.append((t, speed)); if past.count > 90 { past.removeFirst() }
    if ground.turns { if p > Pace.dead + 6 { leaf(speed * (pace / max(speed.length, 1e-9)), s) } } else { go(speed * s) }
  }

  /// What is less than a page can move by is kept for the next frame, or slow paces would not move it at all.
  private func go(_ d: Vec) {
    rest = rest + d
    let x = rest.x.rounded(.towardZero), y = rest.y.rounded(.towardZero)
    guard x != 0 || y != 0 else { return }
    rest.x -= x; rest.y -= y
    if held { went.x += x; went.y += y }
    ground.move(Int(x), Int(y))
  }
  /// Slides are turned as many a second as screens would pass. The first goes at once.
  private func leaf(_ v: Vec, _ s: Double) {
    let d = abs(v.y) >= abs(v.x) ? v.y : v.x, way = d > 0 ? 1 : -1
    guard d != 0 else { return }
    if held && way != turned { turned = way; phase = 0; ground.turn(way); return }
    phase += abs(d) / max(ground.view.y, 1) * s
    if phase >= 1 { phase -= 1; ground.turn(way) }
  }
}
