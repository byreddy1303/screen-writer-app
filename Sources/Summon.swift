import AppKit
import Carbon.HIToolbox

/// Opens the joystick right under the pen while a key or the pen's middle button is held, wherever the knob is.
final class Summon {
  /// The place is where the button went down. A key has none.
  var opened: ((Vec?) -> Void)?, closed: (() -> Void)?
  /// Called when the button came up again without a pull: it was an ordinary click, and is passed on.
  var pulled: () -> Bool = { false }
  private var key: EventHotKeyRef?, handler: EventHandlerRef?, tap: CFMachPort?, source: CFRunLoopSource?, holding = false
  private static let ours: Int64 = 0x4a4f59

  /// Control, option and J. macOS tells when it comes up as well, which it doesn't for ordinary keys held with command.
  func useKey(_ on: Bool) {
    if handler == nil {
      var kinds = [EventTypeSpec(eventClass: OSType(kEventClassKeyboard), eventKind: UInt32(kEventHotKeyPressed)), EventTypeSpec(eventClass: OSType(kEventClassKeyboard), eventKind: UInt32(kEventHotKeyReleased))]
      InstallEventHandler(GetApplicationEventTarget(), { _, e, me in
        let s = Unmanaged<Summon>.fromOpaque(me!).takeUnretainedValue()
        GetEventKind(e) == UInt32(kEventHotKeyPressed) ? s.opened?(nil) : s.closed?(); return noErr
      }, 2, &kinds, Unmanaged.passUnretained(self).toOpaque(), &handler)
    }
    if on, key == nil { RegisterEventHotKey(UInt32(kVK_ANSI_J), UInt32(controlKey | optionKey), EventHotKeyID(signature: 0x4a4f5953, id: 1), GetApplicationEventTarget(), 0, &key) }
    if !on, let k = key { UnregisterEventHotKey(k); key = nil }
  }

  /// Only presses of the middle button pass through here. The pen's strokes never do, so writing isn't slowed down.
  func useMiddle(_ on: Bool) {
    if on, tap == nil {
      let mask = [CGEventType.otherMouseDown, .otherMouseUp, .otherMouseDragged].reduce(CGEventMask(0)) { $0 | (1 << CGEventMask($1.rawValue)) }
      guard let t = CGEvent.tapCreate(tap: .cgSessionEventTap, place: .headInsertEventTap, options: .defaultTap, eventsOfInterest: mask, callback: { _, type, e, me in
        Unmanaged<Summon>.fromOpaque(me!).takeUnretainedValue().heard(type, e) ? nil : Unmanaged.passUnretained(e)
      }, userInfo: Unmanaged.passUnretained(self).toOpaque()) else { Log.say("no tap"); return }
      tap = t; source = CFMachPortCreateRunLoopSource(nil, t, 0); CFRunLoopAddSource(CFRunLoopGetMain(), source, .commonModes); CGEvent.tapEnable(tap: t, enable: true)
    } else if !on, let t = tap {
      CGEvent.tapEnable(tap: t, enable: false); CFRunLoopRemoveSource(CFRunLoopGetMain(), source, .commonModes); CFMachPortInvalidate(t); tap = nil; source = nil; holding = false
    }
  }
  /// True when the event is ours, and no other app should see it.
  private func heard(_ type: CGEventType, _ e: CGEvent) -> Bool {
    if type == .tapDisabledByTimeout || type == .tapDisabledByUserInput { if let t = tap { CGEvent.tapEnable(tap: t, enable: true) }; return false }
    guard e.getIntegerValueField(.mouseEventButtonNumber) == 2, e.getIntegerValueField(.eventSourceUserData) != Self.ours else { return false }
    switch type {
    case .otherMouseDown: holding = true; opened?(Vec(x: e.location.x, y: e.location.y)); return true
    case .otherMouseUp:
      guard holding else { return false }
      holding = false
      let click = !pulled(); closed?()
      if click { let p = e.location; for t in [CGEventType.otherMouseDown, .otherMouseUp] { let c = CGEvent(mouseEventSource: nil, mouseType: t, mouseCursorPosition: p, mouseButton: .center); c?.setIntegerValueField(.eventSourceUserData, value: Self.ours); c?.post(tap: .cgSessionEventTap) } }
      return true
    default: return holding
    }
  }
}
