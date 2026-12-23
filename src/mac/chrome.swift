import AppKit
import Darwin
import Foundation

// Convert in Chrome. An extension can't read handwriting, but it may start a program on the Mac and talk to it. This is that
// program, together with reader.swift. scripts/chrome.mjs builds it and puts it in its place.
//
// The better of the two readers answers only the app in front, and while someone writes in Chrome, that is Chrome. So the
// program is there twice. Chrome starts the first, which has nothing to show and waits for an answer. The first has macOS
// open the second, which is an app: it comes to the front without anything to be seen, reads the strokes, and hands the front
// back to Chrome, all in a few tenths of a second. What is to be read, and what it says, goes from one to the other in files
// that are deleted at once. Where this doesn't work or isn't wanted, the first reads a picture of the strokes instead.
//
// HANDBACK is set by scripts/chrome.mjs when the tools it is built with know how one app gives way to another (macOS 14).

/// The folder both are in. They leave things for each other on a desk in there, and a few words about how it went.
private let home: URL = Bundle.main.bundleIdentifier == nil
    ? (Bundle.main.executableURL ?? URL(fileURLWithPath: CommandLine.arguments[0])).deletingLastPathComponent()
    : Bundle.main.bundleURL.deletingLastPathComponent()
private let second = home.appendingPathComponent("Kalam Reader.app", isDirectory: true)
private let desk = home.appendingPathComponent("desk", isDirectory: true)
/// There once it has turned out that on this Mac it only works for an app that is also in the Dock.
private let dock = home.appendingPathComponent("dock")
/// There once a copy of the app that had been in the background wasn't answered. Then a new one is started every time.
private let fresh = home.appendingPathComponent("fresh")
/// There, with its date, when macOS wouldn't open the app, or not let it to the front, or turned it away although it was.
private let refused = home.appendingPathComponent("refused")

/// Whether this Mac reads strokes at all. If not, there is nothing to come to the front for.
private let canReadStrokes: Bool = {
    #if STROKES
    if #available(macOS 27.0, *) { return true }
    #endif
    return false
}()

/// The word "hello", surely written. If the strokes of this say nothing, then it isn't the writing that is at fault.
private let hello = #"{"lines":[[[24.7,39.8,24.7,40.8,24.6,42.3,24.7,43.9,24.6,45.7,24.6,47.6,24.7,49.4,24.6,51.3,24.5,53.5,24.5,55.7,24.5,57.7,24.5,59.2,24.5,59.9,24.5,59.7,24.5,58.9,24.5,57.5,24.6,55.8,24.7,54.2,25,53,25.4,52,25.9,51,26.6,50.1,27.2,49.3,27.9,48.7,28.5,48.5,29.1,48.5,29.7,48.7,30.4,49.2,30.9,49.9,31.4,50.7,31.7,51.6,32,52.8,32,54.3,32,55.9,32,57.6,31.9,59,31.9,59.9],[36.5,54.1,37,54.2,37.6,54.1,38.3,54,39,54,39.8,53.9,40.4,53.8,41,53.8,41.6,53.6,42.2,53.5,42.7,53.3,43.1,53.1,43.3,52.7,43.3,52.2,43.1,51.5,43,50.7,42.6,49.9,42.3,49.4,41.9,48.8,41.5,48.5,41.1,48.2,40.6,48,40.2,47.9,39.7,47.9,39.3,48.1,38.7,48.5,38.2,49.1,37.7,49.8,37.1,50.6,36.7,51.5,36.3,52.2,36.1,52.9,36.1,53.8,36.1,54.7,36.1,55.5,36.3,56.2,36.5,57,36.9,57.7,37.3,58.3,37.9,59,38.4,59.6,39,59.9,39.6,60.2,40.3,60,41,59.7,41.8,59.2,42.5,58.7,43.1,58.2,43.5,57.9],[47.6,39.9,47.6,43.9,47.5,47.9,47.5,51.8,47.4,55.9,47.4,59.9],[53,39.9,53,43.8,53,47.9,52.9,51.8,52.9,55.9,52.8,59.9],[61.6,48.4,61.2,48.7,60.6,49,59.8,49.4,59.1,50,58.5,50.5,58.1,51.3,57.8,52.1,57.6,53.1,57.5,54.2,57.4,55.2,57.6,56.2,57.8,57.1,58.1,57.8,58.7,58.6,59.3,59.2,59.9,59.7,60.6,60.1,61.2,60.2,61.9,60.1,62.5,59.7,63.3,59.2,63.9,58.6,64.4,57.8,64.9,57.1,65,56.3,65.1,55.2,65.2,54.2,65.1,53,64.9,52.1,64.6,51.3,64.2,50.5,63.7,49.9,63,49.4,62.3,49,61.8,48.6,61.4,48.5]]]}"#

@main
enum Program {
    @MainActor private static let front = Front()

    @MainActor static func main() {
        if Bundle.main.bundleIdentifier == nil {
            if CommandLine.arguments.contains("--test") { test() }
            serve()
        }
        let app = NSApplication.shared
        app.setActivationPolicy(.accessory)
        app.delegate = front
        app.run()
    }
}

/// How a reading was come by, taken from the answer itself.
private struct By: Decodable { let by: String; let silent: Bool? }
private func how(_ said: String?) -> By? {
    guard let said else { return nil }
    return try? JSONDecoder().decode(By.self, from: Data(said.utf8))
}
private func byStrokes(_ said: String?) -> Bool { how(said)?.by == "strokes" }
private func wasSilent(_ said: String?) -> Bool { how(said)?.silent == true }

/// A few words on how it went, in case that has to be found out one day. Never what was written.
private func note(_ words: String) {
    let file = home.appendingPathComponent("reader.log")
    let line = Data("\(ISO8601DateFormatter().string(from: Date())) \(words)\n".utf8)
    guard let log = try? FileHandle(forWritingTo: file), let size = try? log.seekToEnd(), size < 100_000 else {
        try? line.write(to: file)
        return
    }
    try? log.write(contentsOf: line)
    try? log.close()
}

// MARK: - The first: between Chrome and the app

/// What comes from Chrome. It also has the lines, which reader.swift takes from the same text.
private struct Asked: Decodable {
    let id: Int
    /// Nothing may come to the front, because the page could take that for leaving it.
    let quiet: Bool?
}

/// Every message is its length in four bytes and then JSON, both ways. Chrome closes the line when it needs nothing more.
@MainActor private func serve() -> Never {
    while let head = take(4) {
        var size = 0
        for (n, byte) in head.enumerated() { size += Int(byte) << (8 * n) }
        guard size > 0, size < 64_000_000, let message = take(size) else { break }
        let asked = try? JSONDecoder().decode(Asked.self, from: message)
        let ask = String(decoding: message, as: UTF8.self)
        var said: String?
        if canReadStrokes, asked?.quiet != true, let chrome = browser() { said = inFront(ask, before: chrome) }
        if said == nil { said = reading(of: ask, nil, once: { _, _ in }) }
        let turnedAway = canReadStrokes && !byStrokes(said) && asked?.quiet != true && FileManager.default.fileExists(atPath: refused.path)
        // The app's answer is put into this one as it is.
        var answer = said ?? #"{"lines":[],"by":"nothing"}"#
        if turnedAway { answer = String(answer.dropLast()) + #","refused":true}"# }
        give(#"{"id":\#(asked?.id ?? 0),"said":\#(answer)}"#)
    }
    exit(0)
}

/// So many bytes from Chrome, or nil once there are no more.
private func take(_ size: Int) -> Data? {
    var all = [UInt8](repeating: 0, count: size)
    var have = 0
    while have < size {
        let got = all.withUnsafeMutableBytes { Darwin.read(0, $0.baseAddress! + have, size - have) }
        if got <= 0 { return nil }
        have += got
    }
    return Data(all)
}
private func give(_ json: String) {
    let text = Data(json.utf8)
    var all = Data()
    for n in 0..<4 { all.append(UInt8((text.count >> (8 * n)) & 255)) }
    all.append(text)
    FileHandle.standardOutput.write(all)
}

/// The browser that wants to know, if it is in front. No other app is ever made to give way.
@MainActor private func browser() -> NSRunningApplication? {
    // What is in front is only kept up to date while there is time for it.
    RunLoop.main.run(until: Date().addingTimeInterval(0.01))
    guard let front = NSWorkspace.shared.frontmostApplication else { return nil }
    if front.processIdentifier == getppid() { return front }
    let name = front.bundleIdentifier ?? ""
    // A formula is asked about again at once, and then the app may still be in front. It knows whom to give way to.
    let known = ["com.kalyan.kalam.reader", "com.google.Chrome", "org.chromium.", "com.brave.Browser", "com.microsoft.edgemac", "company.thebrowser.", "com.vivaldi.", "com.operasoftware."]
    return known.contains(where: { name.hasPrefix($0) }) ? front : nil
}

/// Wait for a few milliseconds, and let macOS get done what it wants to do meanwhile.
@MainActor private func moment() {
    RunLoop.main.run(until: Date().addingTimeInterval(0.002))
    usleep(6000)
}

/// Have the app read it in front. Nil if it can't be opened. `patience` is how often to look whether it has come.
@MainActor private func inFront(_ ask: String, before: NSRunningApplication, patience: Int = 500) -> String? {
    let files = FileManager.default
    // It was turned away not long ago, so the front isn't taken again for nothing.
    if let since = (try? files.attributesOfItem(atPath: refused.path))?[.modificationDate] as? Date, Date().timeIntervalSince(since) < 600 { return nil }
    try? files.createDirectory(at: desk, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])
    let name = "\(Int(Date().timeIntervalSince1970 * 1000))-\(getpid())-\(before.processIdentifier)"
    let asked = desk.appendingPathComponent(name + ".ask"), seen = desk.appendingPathComponent(name + ".seen"), said = desk.appendingPathComponent(name + ".said")
    defer { for file in [asked, seen, said, desk.appendingPathComponent(name + ".again")] { try? files.removeItem(at: file) } }
    do { try Data(ask.utf8).write(to: asked, options: .atomic) } catch { return nil }
    var taken = false
    for attempt in 1...2 where !taken {
        if attempt == 1 {
            let how = NSWorkspace.OpenConfiguration()
            how.activates = true
            how.addsToRecentItems = false
            NSWorkspace.shared.openApplication(at: second, configuration: how, completionHandler: nil)
        } else {
            // Another way to the same thing, and with a new copy of the app.
            note("The app didn't come, so it is opened another way.")
            let open = Process()
            open.executableURL = URL(fileURLWithPath: "/usr/bin/open")
            open.arguments = ["-n", second.path]
            try? open.run()
        }
        for _ in 0..<patience {
            if files.fileExists(atPath: seen.path) || files.fileExists(atPath: said.path) { taken = true; break }
            moment()
        }
    }
    guard taken else {
        note("The app didn't come at all.")
        try? Data().write(to: refused)
        return nil
    }
    for _ in 0..<5000 {
        if let text = try? String(contentsOf: said, encoding: .utf8), !text.isEmpty { return text }
        moment()
    }
    note("The app took too long.")
    return nil
}

/// Whether it works on this Mac, with whatever is in front standing in for Chrome. More than once, because the first time takes
/// longer, and because it has to work after the app has been in the background as well, for a moment and for a while.
@MainActor private func test() -> Never {
    let files = FileManager.default
    for file in [dock, fresh] { try? files.removeItem(at: file) }
    let given = CommandLine.arguments.last.flatMap { try? String(contentsOfFile: $0, encoding: .utf8) }
    for rest in [0.7, 0.7, 5.0, 0.7] {
        try? files.removeItem(at: refused)
        let front = NSWorkspace.shared.frontmostApplication, began = Date()
        var said: String?
        // The first time an app is opened, macOS looks at it more closely.
        if let front { said = inFront(given ?? hello, before: front, patience: 2000) }
        let took = Int(Date().timeIntervalSince(began) * 1000)
        RunLoop.main.run(until: Date().addingTimeInterval(rest))
        let now = NSWorkspace.shared.frontmostApplication
        print("before: \(front?.localizedName ?? "nothing"); after: \(now?.localizedName ?? "nothing"); \(took) ms; dock: \(files.fileExists(atPath: dock.path))")
        print("said: \(said ?? "nothing")")
    }
    print("picture: \(reading(of: given ?? hello, nil, once: { _, _ in }) ?? "nothing")")
    exit(0)
}

// MARK: - The second: an app that is only ever in front for a moment

/// A window is part of being in front. This one is a single clear dot.
private final class Dot: NSWindow {
    override var canBecomeKey: Bool { true }
    override var canBecomeMain: Bool { true }
    // A key pressed just now was meant for the page. It is lost, but at least the Mac doesn't beep.
    override func keyDown(with event: NSEvent) {}
}

@MainActor
private final class Front: NSObject, NSApplicationDelegate {
    private var dot: NSWindow?
    private var working = false
    private var last = Date()
    private let started = Date()
    /// Goes up with every reading, so that what was left to do after one doesn't get in the way of the next.
    private var turn = 0
    /// Which app was in front before this one.
    private var before: pid_t = 0
    /// How it came to the front, for the notes.
    private var way = ""

    func applicationDidFinishLaunching(_ notification: Notification) {
        let dot = Dot(contentRect: NSRect(x: 0, y: 0, width: 1, height: 1), styleMask: [.borderless], backing: .buffered, defer: false)
        dot.isReleasedWhenClosed = false
        dot.isOpaque = false
        dot.backgroundColor = .clear
        dot.hasShadow = false
        dot.ignoresMouseEvents = true
        // It goes wherever the front is, also over an app that fills the screen, so that macOS never slides to another space.
        dot.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .stationary, .ignoresCycle]
        self.dot = dot
        begin()
        Task { @MainActor in
            // What was left behind, if a program stopped half way, and the app itself when it hasn't been needed for a while.
            while true {
                self.tidy()
                try? await Task.sleep(nanoseconds: 60_000_000_000)
                if !self.working && Date().timeIntervalSince(self.last) > 3600 { NSApp.terminate(nil) }
            }
        }
    }
    func applicationDidBecomeActive(_ notification: Notification) { begin() }
    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        begin()
        return false
    }

    private func begin() {
        guard !working else { return }
        working = true
        Task { @MainActor in
            await self.work()
            self.working = false
        }
    }

    private func work() async {
        var asked = false
        repeat {
            while let job = next() {
                asked = true
                last = Date()
                if job.before != getpid() { before = job.before }
                let said = await read(job)
                try? Data(said.utf8).write(to: mark(job, "said"), options: .atomic)
                note("\(byStrokes(said) ? "Strokes" : "A picture"), \(Int(Date().timeIntervalSince(last) * 1000)) ms, \(way)")
                // After a formula there is another question straight away, unless the front has been handed back already.
                for _ in 0..<12 where NSApp.isActive && !waiting() { try? await Task.sleep(nanoseconds: 12_000_000) }
            }
            // It may also have come to the front for nothing, as when somebody opens it. Then macOS says who is next.
            if asked { handBack() } else { NSApp.hide(nil) }
            for _ in 0..<20 where NSApp.isActive && !waiting() { try? await Task.sleep(nanoseconds: 15_000_000) }
        } while waiting()
        if NSApp.activationPolicy() == .regular { NSApp.setActivationPolicy(.accessory) }
        // It must never stay in front. When an app is gone, macOS goes back to the one before it.
        if NSApp.isActive { note("The front couldn't be handed back, so the app quits.") }
        if NSApp.isActive || (asked && FileManager.default.fileExists(atPath: fresh.path)) { NSApp.terminate(nil) }
    }

    // MARK: What is on the desk

    private func waiting() -> Bool { !asks().isEmpty }
    private func asks() -> [String] {
        ((try? FileManager.default.contentsOfDirectory(atPath: desk.path)) ?? []).filter { $0.hasSuffix(".ask") }.sorted()
    }
    private struct Job { let name: String; let ask: String; let before: pid_t }
    private func mark(_ job: Job, _ kind: String) -> URL { desk.appendingPathComponent("\(job.name).\(kind)") }
    private func next() -> Job? {
        for file in asks() {
            let name = String(file.dropLast(4)), seen = desk.appendingPathComponent(name + ".seen")
            // Moved, not just read, so that no other copy of this app takes it as well.
            do { try FileManager.default.moveItem(at: desk.appendingPathComponent(file), to: seen) } catch { continue }
            guard let ask = try? String(contentsOf: seen, encoding: .utf8) else { continue }
            return Job(name: name, ask: ask, before: pid_t(name.split(separator: "-").last.map { String($0) } ?? "") ?? 0)
        }
        return nil
    }
    private func tidy() {
        for file in (try? FileManager.default.contentsOfDirectory(atPath: desk.path)) ?? [] {
            let at = desk.appendingPathComponent(file)
            if let since = (try? FileManager.default.attributesOfItem(atPath: at.path))?[.modificationDate] as? Date, Date().timeIntervalSince(since) > 120 {
                try? FileManager.default.removeItem(at: at)
            }
        }
    }

    // MARK: Reading

    /// Whether macOS has answered this copy of the app before.
    private var warm = false
    private var since = Date()
    private var patience: Patience {
        // The first answer takes longer, because what is needed for it has to be loaded.
        if !warm { return Patience(starts: [0, 1, 2], last: 2, empty: 2, second: 2.5) }
        // After that a line takes about a tenth of a second, so it needn't be long until the next question sets out.
        return Patience(starts: [0, 0.12, 0.3, 0.6, 1], last: 0.7, empty: 2, second: 1.5)
    }
    private func learn(_ which: Int) {
        way += ", answer \(which + 1) after \(Int(Date().timeIntervalSince(since) * 1000)) ms"
        warm = true
    }

    private func read(_ job: Job) async -> String {
        turn += 1
        var shown = FileManager.default.fileExists(atPath: dock.path)
        if shown { NSApp.setActivationPolicy(.regular) }
        guard await comeForward() else {
            note("It couldn't come to the front.")
            try? Data().write(to: refused)
            return await hear(job.ask, nil)
        }
        shown = shown || NSApp.activationPolicy() == .regular
        var said = await hear(job.ask, patience)
        // Not in front any more means that somebody has moved on to another app. That says nothing about the next time.
        if !byStrokes(said) && NSApp.isActive {
            // Either the strokes are no writing, or macOS doesn't answer this app. A word that is surely writing tells which it is.
            var heard = false
            if !wasSilent(said) { heard = byStrokes(await hear(hello, patience, leave: false)) }
            if !heard && NSApp.isActive {
                // A new copy of the app has always been answered, so that is tried before anything else, once.
                let old = warm || Date().timeIntervalSince(started) > 10
                if old && !FileManager.default.fileExists(atPath: mark(job, "again").path) { startOver(job) }
                if !shown {
                    // Perhaps only an app that is in the Dock is answered.
                    shown = true
                    NSApp.setActivationPolicy(.regular)
                    if await comeForward() { heard = byStrokes(await hear(hello, patience, leave: false)) }
                }
            }
            if heard {
                said = await hear(job.ask, patience)
            } else if NSApp.isActive {
                note("Turned away, although in front.")
                try? Data().write(to: refused)
            }
        }
        if shown && byStrokes(said) { try? Data().write(to: dock) }
        return said
    }

    /// Leave the question to a new copy of this app, and from now on have a new one each time.
    private func startOver(_ job: Job) {
        note("Not heard, so a new copy of the app takes over.")
        let files = FileManager.default
        for file in [fresh, mark(job, "again")] { try? Data().write(to: file) }
        do { try files.moveItem(at: mark(job, "seen"), to: mark(job, "ask")) } catch { return }
        let open = Process()
        open.executableURL = URL(fileURLWithPath: "/usr/bin/open")
        open.arguments = ["-n", Bundle.main.bundleURL.path]
        do { try open.run() } catch {
            try? files.moveItem(at: mark(job, "ask"), to: mark(job, "seen"))
            return
        }
        open.waitUntilExit()
        exit(0)
    }

    /// The app itself hears of it before the rest of macOS does, and reader.swift goes by the latter.
    private var isInFront: Bool { NSApp.isActive && NSRunningApplication.current.isActive }
    /// Being opened can bring an app to the front, but not when the one that opens it isn't in front itself. Chrome's helper
    /// never is. So the app asks for it, first in the usual way, then in an older one, and at last with a place in the Dock,
    /// without which newer versions of macOS sometimes don't listen.
    private func comeForward() async -> Bool {
        place()
        way = "in front when opened"
        for n in 0..<60 {
            if isInFront { return true }
            if !NSApp.isActive {
                switch n {
                case 1, 14, 44: ask()
                case 7, 50: insist()
                case 20 where NSApp.activationPolicy() == .accessory:
                    NSApp.setActivationPolicy(.regular)
                    dot?.makeKeyAndOrderFront(nil)
                case 21, 32: ask()
                default: break
                }
                if n > 0 { way = "in front after \(n * 15) ms\(NSApp.activationPolicy() == .regular ? ", in the Dock" : "")" }
            }
            try? await Task.sleep(nanoseconds: 15_000_000)
        }
        way = isInFront ? way : "not in front"
        return isInFront
    }
    private func ask() { NSApp.activate(ignoringOtherApps: true) }
    private func insist() {
        typealias ToFront = @convention(c) (UnsafePointer<UInt32>, UInt32) -> Int32
        guard let found = dlsym(UnsafeMutableRawPointer(bitPattern: -2), "SetFrontProcessWithOptions") else { return }
        // Two numbers that stand for whoever asks.
        let me: [UInt32] = [0, 2]
        _ = unsafeBitCast(found, to: ToFront.self)(me, 1)
    }
    /// The dot goes in a corner of the screen where the pointer is.
    private func place() {
        NSApp.unhide(nil)
        let mouse = NSEvent.mouseLocation
        if let screen = NSScreen.screens.first(where: { NSMouseInRect(mouse, $0.frame, false) }) ?? NSScreen.main {
            dot?.setFrameOrigin(screen.frame.origin)
        }
        dot?.makeKeyAndOrderFront(nil)
    }

    /// Has the lines read on another thread, from a picture alone if there is no `patience`. The front is handed back as soon as it
    /// isn't needed for that any more.
    private func hear(_ ask: String, _ patience: Patience?, leave: Bool = true) async -> String {
        since = Date()
        return await withCheckedContinuation { (done: CheckedContinuation<String, Never>) in
            DispatchQueue.global(qos: .userInitiated).async {
                let said = reading(of: ask, patience) { texts, which in
                    // Something in it may be a formula. Then its words will be asked about one by one.
                    let signs = CharacterSet(charactersIn: "=+*/()^<>|~\\")
                    let more = texts.contains(where: { $0.rangeOfCharacter(from: signs) != nil })
                    Task { @MainActor in
                        self.learn(which)
                        if leave && !more { self.handBack() }
                    }
                }
                done.resume(returning: said ?? #"{"lines":[],"by":"nothing"}"#)
            }
        }
    }

    private func handBack() {
        guard NSApp.isActive else { return }
        #if HANDBACK
        if #available(macOS 14.0, *), let app = NSRunningApplication(processIdentifier: before) {
            NSApp.yieldActivation(to: app)
            app.activate(from: NSRunningApplication.current, options: [])
        }
        #endif
        // With a window still there, macOS could choose this app when another one is closed.
        dot?.orderOut(nil)
        let now = turn
        Task { @MainActor in
            // An app that hides gives way to the one before it. That is a second way, if the first wasn't heard.
            #if HANDBACK
            try? await Task.sleep(nanoseconds: 60_000_000)
            #endif
            guard now == self.turn else { return }
            if NSApp.isActive { NSApp.hide(nil) }
            if NSApp.activationPolicy() == .regular { NSApp.setActivationPolicy(.accessory) }
        }
    }
}
