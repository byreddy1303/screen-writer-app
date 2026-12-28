import SwiftUI

/// Says how it works, and helps with the one permission that macOS wants from anything that scrolls other apps.
final class WelcomeWindow: NSObject, NSWindowDelegate {
  final class State: ObservableObject { @Published var allowed = false }
  private let state = State(), closed: () -> Void
  private lazy var window: NSWindow = {
    let w = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 480, height: 400), styleMask: [.titled, .closable, .fullSizeContentView], backing: .buffered, defer: false)
    w.title = "Joystick"; w.titlebarAppearsTransparent = true; w.titleVisibility = .hidden; w.isReleasedWhenClosed = false; w.delegate = self; w.level = .floating
    let v = NSHostingView(rootView: Welcome(state: state, done: { [weak w] in w?.close() })); w.contentView = v; w.setContentSize(v.fittingSize); w.center(); return w
  }()
  init(_ c: @escaping () -> Void) { closed = c }
  func show(allowed: Bool) {
    state.allowed = allowed
    DispatchQueue.main.async { [self] in if let v = window.contentView { window.setContentSize(v.fittingSize) }; if !window.isVisible { window.center() }; NSApp.activate(ignoringOtherApps: true); window.makeKeyAndOrderFront(nil) }
  }
  func windowWillClose(_ n: Notification) { closed() }
}

struct Top: NSViewRepresentable {
  final class V: NSView { override func draw(_ r: NSRect) { guard let g = NSGraphicsContext.current?.cgContext else { return }; let c = CGPoint(x: bounds.midX, y: bounds.midY), R = bounds.width / 2 - 1; Lacquer.band(g, c, from: R * 0.69, to: R, lit: false); Lacquer.stick(g, c, R * 0.66) } }
  func makeNSView(context: Context) -> V { V() }
  func updateNSView(_ v: V, context: Context) {}
}

struct Welcome: View {
  @ObservedObject var state: WelcomeWindow.State
  let done: () -> Void
  @State private var login = Login.on
  private func serif(_ s: CGFloat) -> Font { NSFont(name: "Eczar-SemiBold", size: s) != nil ? .custom("Eczar-SemiBold", size: s) : .system(size: s, weight: .bold, design: .serif) }
  private let moves = [("Pull", "the middle, and the page goes that way. Farther is faster. Lift the pen to stop."), ("Flick", "it for one step, about half a screen."), ("Tap twice", "and the page goes on by itself. Touch anything to stop it."), ("Drag the band", "round it to put it anywhere. It stays there until you close it.")]
  var body: some View {
    VStack(alignment: .leading, spacing: 20) {
      HStack(spacing: 18) {
        Top().frame(width: 92, height: 92)
        VStack(alignment: .leading, spacing: 2) { Text("Joystick").font(serif(34)); Text("Scrolls whatever you’re reading, at the pace you like.").font(.system(size: 15)).foregroundStyle(.secondary) }
      }
      Grid(alignment: .topLeading, horizontalSpacing: 14, verticalSpacing: 9) {
        ForEach(moves, id: \.0) { m in GridRow { Text(m.0).font(serif(17)).foregroundStyle(Color(nsColor: Ink.magenta)).gridColumnAlignment(.trailing); Text(m.1).font(.system(size: 14)).fixedSize(horizontal: false, vertical: true) } }
      }
      Divider()
      if Login.loose { Text("You opened it from the disk image. Close it, drag it into Applications, and open it from there, or it will be gone when the disk image is.").font(.system(size: 14, weight: .medium)).foregroundStyle(Color(nsColor: Ink.rings[2])).fixedSize(horizontal: false, vertical: true) }
      if state.allowed {
        if !Login.loose { Toggle("Also open it whenever I log in", isOn: Binding(get: { login }, set: { login = Login.set($0) ? $0 : Login.on })).toggleStyle(.checkbox).font(.system(size: 14)) }
        HStack { Label("Ready. It is floating over your other windows.", systemImage: "checkmark.circle.fill").font(.system(size: 14, weight: .medium)).foregroundStyle(Color(nsColor: Ink.rings[0])); Spacer(); Button("Start", action: done).keyboardShortcut(.defaultAction).controlSize(.large) }
      } else {
        VStack(alignment: .leading, spacing: 8) {
          Text("One switch to turn on").font(serif(19))
          Text("macOS asks before any app may scroll another. Open the setting, and turn on **Joystick** in the list. This window will notice by itself.").font(.system(size: 14)).fixedSize(horizontal: false, vertical: true)
          Button("Open the setting") { Post.ask(); if let u = URL(string: "x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility") { NSWorkspace.shared.open(u) } }.keyboardShortcut(.defaultAction).controlSize(.large)
        }
      }
    }.padding(.init(top: 34, leading: 28, bottom: 24, trailing: 28)).frame(width: 480)
  }
}
