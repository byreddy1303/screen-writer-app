import AppKit

let app = NSApplication.shared, delegate = App()
app.delegate = delegate
app.setActivationPolicy(.accessory)
app.run()
