import AppKit

// Asked by a copy of itself that is already running, which macOS may have given an old answer.
if CommandLine.arguments.contains("--allowed") { exit(Post.allowed ? 0 : 1) }

let app = NSApplication.shared, delegate = App()
app.delegate = delegate
app.setActivationPolicy(.accessory)
app.run()
