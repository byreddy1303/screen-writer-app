import AppKit
// Draws the app's icon at every size macOS asks for, and the pictures used to check the drawing by eye.
let out = CommandLine.arguments[1]
func png(_ w: Int, _ h: Int, _ to: String, _ f: (CGContext) -> Void) {
  let g = CGContext(data: nil, width: w, height: h, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
  g.interpolationQuality = .high; f(g); try! NSBitmapImageRep(cgImage: g.makeImage()!).representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: to))
}
func icon(_ g: CGContext, _ s: CGFloat) {
  let u = s / 1024, box = CGRect(x: 100 * u, y: 100 * u, width: 824 * u, height: 824 * u), path = CGPath(roundedRect: box, cornerWidth: 186 * u, cornerHeight: 186 * u, transform: nil)
  g.saveGState(); g.setShadow(offset: CGSize(width: 0, height: -10 * u), blur: 24 * u, color: NSColor(white: 0, alpha: 0.3).cgColor); g.addPath(path); g.setFillColor(Ink.indigo.cgColor); g.fillPath(); g.restoreGState()
  g.saveGState(); g.addPath(path); g.clip()
  let sky = CGGradient(colorsSpace: CGColorSpace(name: CGColorSpace.sRGB), colors: [Ink.rgb(0x3b4a94).cgColor, Ink.rgb(0x1a2352).cgColor] as CFArray, locations: [0, 1])!
  g.drawLinearGradient(sky, start: CGPoint(x: 0, y: box.maxY), end: CGPoint(x: 0, y: box.minY), options: [])
  g.setFillColor(NSColor(white: 0, alpha: 0.28).cgColor); g.fillEllipse(in: CGRect(x: s / 2 - 330 * u, y: s / 2 - 362 * u, width: 676 * u, height: 660 * u)); g.restoreGState()
  let c = CGPoint(x: s / 2, y: s / 2); Lacquer.band(g, c, from: 232 * u, to: 336 * u, lit: false); Lacquer.stick(g, c, 224 * u)
}
let set = out + "/Joystick.iconset"; try! FileManager.default.createDirectory(atPath: set, withIntermediateDirectories: true)
for s in [16, 32, 128, 256, 512] { png(s, s, "\(set)/icon_\(s)x\(s).png") { icon($0, CGFloat(s)) }; png(2 * s, 2 * s, "\(set)/icon_\(s)x\(s)@2x.png") { icon($0, CGFloat(2 * s)) } }
// The window of the disk image: the joystick on the left, Applications on the right.
for k in [1, 2] {
  png(620 * k, 400 * k, "\(out)/window\(k == 2 ? "@2x" : "").png") { g in
    g.scaleBy(x: CGFloat(k), y: CGFloat(k)); g.setFillColor(Ink.rgb(0xe3eae4).cgColor); g.fill(CGRect(x: 0, y: 0, width: 620, height: 400))
    for y in [CGFloat(0), 388] { g.setFillColor(Ink.saffron.cgColor); g.fill(CGRect(x: 0, y: y, width: 620, height: 12)); g.setFillColor(Ink.magenta.cgColor); g.fill(CGRect(x: 0, y: y, width: 620, height: 1.6)); g.fill(CGRect(x: 0, y: y + 10.4, width: 620, height: 1.6))
      for i in 0..<39 { let x = CGFloat(i) * 16 + 8; for (r, c) in [(CGFloat(3.6), Ink.indigo), (1.6, Ink.cream)] { g.move(to: CGPoint(x: x - r, y: y + 6)); g.addLine(to: CGPoint(x: x, y: y + 6 + r)); g.addLine(to: CGPoint(x: x + r, y: y + 6)); g.addLine(to: CGPoint(x: x, y: y + 6 - r)); g.closePath(); g.setFillColor(c.cgColor); g.fillPath() } } }
    g.setStrokeColor(Ink.magenta.cgColor); g.setFillColor(Ink.magenta.cgColor); g.setLineWidth(5); g.setLineCap(.round); g.move(to: CGPoint(x: 268, y: 205)); g.addLine(to: CGPoint(x: 338, y: 205)); g.strokePath(); g.move(to: CGPoint(x: 354, y: 205)); g.addLine(to: CGPoint(x: 332, y: 218)); g.addLine(to: CGPoint(x: 332, y: 192)); g.closePath(); g.fillPath()
    let n = NSGraphicsContext(cgContext: g, flipped: false); NSGraphicsContext.saveGraphicsState(); NSGraphicsContext.current = n
    let a = NSAttributedString(string: "Drag Joystick onto Applications, then open it from there", attributes: [.font: NSFont.systemFont(ofSize: 15, weight: .medium), .foregroundColor: Ink.ink]); a.draw(at: NSPoint(x: 310 - a.size().width / 2, y: 330)); NSGraphicsContext.restoreGraphicsState()
  }
}
