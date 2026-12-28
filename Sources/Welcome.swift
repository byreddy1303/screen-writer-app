import SwiftUI

/// Says how it works, and helps with the one permission that macOS wants from anything that scrolls other apps.
final class WelcomeWindow: NSObject, NSWindowDelegate {
  final class State: ObservableObject { @Published var allowed = false }
  private let state = State(), ask: () -> Void, closed: () -> Void
  private lazy var window: NSWindow = {
    let w = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 480, height: 400), styleMask: [.titled, .closable, .fullSizeContentView], backing: .buffered, defer: false)
    w.title = "Joystick"; w.titlebarAppearsTransparent = true; w.titleVisibility = .hidden; w.isReleasedWhenClosed = false; w.delegate = self
    let v = NSHostingView(rootView: Welcome(state: state, ask: { [weak self] in self?.ask() }, done: { [weak w] in w?.close() })); v.safeAreaRegions = []; w.contentView = v; w.setContentSize(v.fittingSize); w.center(); return w
  }()
  init(ask a: @escaping () -> Void, closed c: @escaping () -> Void) { ask = a; closed = c }
  func show(allowed: Bool) {
    state.allowed = allowed
    DispatchQueue.main.async { [self] in if let v = window.contentView { window.setContentSize(v.fittingSize) }; if !window.isVisible { window.center() }; NSApp.activate(ignoringOtherApps: true); window.makeKeyAndOrderFront(nil); window.orderFrontRegardless() }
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
  let ask: () -> Void, done: () -> Void
  @State private var login = Login.on
  private func serif(_ s: CGFloat) -> Font { NSFont(name: "Eczar-SemiBold", size: s) != nil ? .custom("Eczar-SemiBold", size: s) : .system(size: s, weight: .bold, design: .serif) }
  /// Lighter on a dark window, to be read as easily.
  @Environment(\.colorScheme) private var scheme
  private var accent: Color { Color(nsColor: scheme == .dark ? Ink.rgb(0xff8fc0) : Ink.magenta) }
  private let moves = [("Pull", "the middle, and the page goes that way. Farther is faster. Lift the pen to stop."), ("Flick", "it for one step, about half a screen."), ("Tap twice", "and the page goes on by itself. Touch anything to stop it."), ("Drag the band", "round it to put it anywhere. It stays there until you close it.")]
  var body: some View {
    VStack(alignment: .leading, spacing: 20) {
      HStack(spacing: 18) {
        Top().frame(width: 92, height: 92)
        VStack(alignment: .leading, spacing: 2) { Text("Joystick").font(serif(34)); Text("Scrolls whatever you’re reading, at the pace you like.").font(.system(size: 15)).foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true) }
      }
      VStack(alignment: .leading, spacing: 10) {
        ForEach(moves, id: \.0) { m in
          HStack(alignment: .firstTextBaseline, spacing: 14) { Text(m.0).font(serif(17)).foregroundStyle(accent).frame(width: 114, alignment: .trailing); Text(m.1).font(.system(size: 14)).fixedSize(horizontal: false, vertical: true).frame(maxWidth: .infinity, alignment: .leading) }
        }
      }
      Divider()
      if Login.loose { Text("You opened it from the disk image. Close it, drag it into Applications, and open it from there, or it will be gone when the disk image is.").font(.system(size: 14, weight: .medium)).foregroundStyle(Color(nsColor: scheme == .dark ? Ink.rgb(0xff8577) : Ink.words[2])).fixedSize(horizontal: false, vertical: true) }
      if state.allowed {
        if !Login.loose { Toggle("Also open it whenever I log in", isOn: Binding(get: { login }, set: { login = Login.set($0) ? $0 : Login.on })).toggleStyle(.checkbox).font(.system(size: 14)) }
        HStack { Label("Ready. It is floating over your other windows.", systemImage: "checkmark.circle.fill").font(.system(size: 14, weight: .medium)).foregroundStyle(Color(nsColor: scheme == .dark ? Ink.rgb(0x5ec48f) : Ink.words[0])); Spacer(); Button("Start", action: done).keyboardShortcut(.defaultAction).controlSize(.large) }
      } else {
        VStack(alignment: .leading, spacing: 8) {
          Text("One switch to turn on").font(serif(19))
          Text("macOS asks before any app may scroll another. Open the setting, and turn on **Joystick** in the list. The joystick notices by itself.").font(.system(size: 14)).fixedSize(horizontal: false, vertical: true)
          Button("Open the setting", action: ask).keyboardShortcut(.defaultAction).controlSize(.large)
        }
      }
    }.padding(.init(top: 34, leading: 28, bottom: 24, trailing: 28)).frame(width: 480)
  }
}
