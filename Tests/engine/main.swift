import Foundation
// Holds the engine to what the tested one did with the same pulls, and checks how slides turn.
struct Pull: Decodable { var boost, reach: Double, grab, rails: Bool, edge: [Double], steps: [[Any2]], log: [[Double]] }
enum Any2: Decodable { case s(String), n(Double); init(from d: Decoder) throws { let c = try d.singleValueContainer(); if let v = try? c.decode(Double.self) { self = .n(v) } else { self = .s(try c.decode(String.self)) } }; var n: Double { if case .n(let v) = self { return v }; return 0 }; var s: String { if case .s(let v) = self { return v }; return "" } }
final class Page: Ground { var turns = false, view = Vec(x: 1200, y: 800), log: [(Int, Int)] = [], slides: [Int] = []; func move(_ x: Int, _ y: Int) { log.append((x, y)) }; func turn(_ d: Int) { slides.append(d) } }
var bad = 0
func check(_ ok: Bool, _ what: String) { print(ok ? "ok   " : "FAIL ", what); if !ok { bad += 1 } }
let pulls = try! JSONDecoder().decode([Pull].self, from: Data(contentsOf: URL(fileURLWithPath: CommandLine.arguments[1]))), names = ["pull", "flick", "tap", "twice"]
var moves = 0, off = 0, kinds = 0
for (i, p) in pulls.enumerated() {
  let g = Page(), s = Stick(g); s.feel = Feel(boost: p.boost, reach: p.reach, grab: p.grab, rails: p.rails)
  for q in p.steps { let t = q[3].n
    switch q[0].s {
    case "press": s.press(Vec(x: q[1].n, y: q[2].n), t, Edge(x0: p.edge[0], y0: p.edge[1], x1: p.edge[2], y1: p.edge[3]))
    case "move": s.move(Vec(x: q[1].n, y: q[2].n))
    case "lift": let k = s.lift(t); if String(describing: k) != names[Int(q[1].n)] { kinds += 1; print("pull \(i): \(k), not \(names[Int(q[1].n)])") }
    case "keep": s.stop(); s.keep()
    default: s.frame(t)
    } }
  let a = g.log.reduce((0, 0)) { ($0.0 + $1.0, $0.1 + $1.1) }, b = p.log.reduce((0.0, 0.0)) { ($0.0 + $1[0], $0.1 + $1[1]) }
  moves += p.log.count; if abs(Double(a.0) - b.0) > 1 || abs(Double(a.1) - b.1) > 1 || abs(g.log.count - p.log.count) > 2 { off += 1; print("pull \(i): went \(a) in \(g.log.count), not \(b) in \(p.log.count)") }
}
check(off == 0, "\(pulls.count) pulls and \(moves) moves are the same as the tested engine's"); check(kinds == 0, "every pull, flick, tap and double tap is taken for the same")
func slides(_ d: Vec, _ ms: Double) -> (Page, Stick, Double) { let g = Page(); g.turns = true; let s = Stick(g); var t = 0.0; s.press(Vec(), t); while t < ms { t += 1000 / 60; s.move(d); s.frame(t) }; s.lift(t); for _ in 0..<30 { t += 1000 / 60; s.frame(t) }; return (g, s, t) }
check(slides(Vec(x: 0, y: 110), 5000).0.slides.count == 25, "a full pull turns 5 slides a second: \(slides(Vec(x: 0, y: 110), 5000).0.slides.count) in 5 s")
check(slides(Vec(x: 60, y: 0), 100).0.slides == [1], "a flick to the right is the next slide"); check(slides(Vec(x: -60, y: 5), 100).0.slides == [-1], "a flick to the left is the one before"); check(slides(Vec(x: 30, y: 0), 3000).0.slides == [1], "a small pull turns one and waits"); check(slides(Vec(x: 0, y: 110), 1500).0.log.isEmpty, "and nothing scrolls")
exit(bad == 0 ? 0 : 1)
