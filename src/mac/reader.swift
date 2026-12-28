import AppKit
import Foundation
import Vision
#if STROKES
import PencilKit
#endif

// Reads handwriting with what macOS has built in. Nothing leaves the Mac, and there is nothing to sign up for.
//
// From macOS 27 it is PencilKit that reads, from the strokes themselves. The work is done by a part of the system that
// answers only the app in front, which is why this is a library inside Kalam. For Chrome it is part of a small app of its
// own (chrome.swift), which comes to the front for as long as the reading takes.
// Meanwhile the strokes are also drawn as a picture, and Vision reads the picture. It errs in other places, so what it
// says helps to choose between the guesses of the first (src/core/guesses.ts). Before 27, over other apps, or when the
// first gives nothing, it is all there is.
//
// STROKES is set by scripts/reader.mjs when the tools it is built with know about macOS 27.

private struct Ask: Decodable {
    /// Each line is a list of strokes, and each stroke is x, y, x, y and so on, in points of an A4 page.
    let lines: [[[Double]]]
}

/// What one line says.
private struct Said: Encodable {
    /// The best reading. Left out where nothing could be read.
    var text: String?
    /// Other readings of the same ink, likeliest first.
    var others: [String]
    /// What a picture of the line seems to say, where the strokes themselves were read.
    var picture: String?
}

private struct Answer: Encodable {
    let lines: [Said]
    /// "strokes" or "picture".
    let by: String
    /// Set where the strokes were asked about and there was no answer at all, not even an empty one.
    var silent: Bool?
}

/// How the strokes are asked about. A question that comes just as an app does to the front, or after it was in the background,
/// is sometimes never answered, or answered with nothing although the strokes are writing, while the next one is answered well.
/// So more of them set out while there is no answer, and nothing is believed only when it has been said more than once.
struct Patience {
    /// When each sets out, in seconds.
    let starts: [Double]
    /// How long the last one is waited for.
    let last: Double
    /// How many have to come back empty before it is believed that nothing can be read.
    let empty: Int
    /// How long the second opinion, from a picture, is waited for.
    let second: Double
}

/// Called from reader.c on a thread of its own, so it may take its time. JSON in, JSON out. The caller frees the answer.
@_cdecl("kalam_read")
public func kalamRead(_ ask: UnsafePointer<CChar>) -> UnsafeMutablePointer<CChar>? {
    let patience = Patience(starts: [0, 1.2, 3], last: 5, empty: 2, second: 1.5)
    guard let said = reading(of: String(cString: ask), patience, once: { _, _ in }) else { return nil }
    return strdup(said)
}

/// The same for the program beside Chrome (chrome.swift). Without `patience` only a picture is read. `once` is called as soon
/// as the strokes have been read, with what they say and which question was answered. After that this app needn't be in front
/// any more, though the pictures may still be being looked at.
func reading(of ask: String, _ patience: Patience?, once: ([String], Int) -> Void) -> String? {
    autoreleasepool {
        guard let asked = try? JSONDecoder().decode(Ask.self, from: Data(ask.utf8)),
              let json = try? JSONEncoder().encode(answer(asked.lines, patience, once)) else { return nil }
        return String(decoding: json, as: UTF8.self)
    }
}

private func answer(_ lines: [[[Double]]], _ patience: Patience?, _ once: ([String], Int) -> Void) -> Answer {
    var silent: Bool?
    #if STROKES
    // PencilKit stops a program that has no name of its own, so ask only from inside an app.
    if #available(macOS 27.0, *), let patience, Bundle.main.bundleIdentifier != nil, NSRunningApplication.current.isActive {
        let pictures = Pictures(of: lines), race = Race()
        run(race, lines, patience)
        // Nothing for one line of several means that it isn't writing. Nothing at all may mean that we were turned away.
        if var said = race.said {
            once(said.map { $0.text ?? "" }, race.leader)
            // Getting ready to read pictures can take long the first time. It is only a second opinion, so it isn't waited for.
            let seen = pictures.wait(seconds: patience.second)
            for n in said.indices { said[n].picture = seen[n] }
            return Answer(lines: said, by: "strokes")
        }
        if race.empty == 0 { silent = true }
    }
    #endif
    var said: [Said] = []
    for line in lines {
        let all = byPicture(line, sure: 0.5)
        said.append(Said(text: all.first, others: Array(all.dropFirst()), picture: nil))
    }
    return Answer(lines: said, by: "picture", silent: silent)
}

// MARK: - From the strokes

#if STROKES
/// Several questions about the same lines. The first that gets an answer leads, and the others stop.
private final class Race: @unchecked Sendable {
    private let lock = NSLock()
    private var ahead = -1
    private var nothing = 0
    private var all: [Said]?
    private var at = Date()
    private func safely<T>(_ body: () -> T) -> T {
        lock.lock()
        defer { lock.unlock() }
        return body()
    }

    /// Which question has been answered, or -1.
    var leader: Int { safely { ahead } }
    /// How many have come back empty.
    var empty: Int { safely { nothing } }
    /// What all the lines say.
    var said: [Said]? { safely { all } }
    /// How long ago the leader last finished a line, in seconds.
    var quiet: Double { safely { Date().timeIntervalSince(at) } }

    func goesOn(_ n: Int) -> Bool { safely { ahead < 0 || ahead == n } }
    func heard(_ n: Int, _ text: String?) {
        lock.lock()
        defer { lock.unlock() }
        if ahead < 0 && text != nil { ahead = n }
        if ahead == n { at = Date() }
    }
    func ends(_ n: Int, _ lines: [Said]) {
        lock.lock()
        defer { lock.unlock() }
        if ahead == n {
            all = lines
        } else if ahead < 0 {
            nothing += 1
        }
    }
}

/// Runs a race, and comes back when it has been won or there is no point in waiting any longer.
@available(macOS 27.0, *)
private func run(_ race: Race, _ lines: [[[Double]]], _ patience: Patience) {
    let began = Date()
    var questions: [Task<Void, Never>] = []
    while race.said == nil {
        if race.leader >= 0 {
            // It has begun to answer. A line takes about half a second.
            if race.quiet > 6 { break }
        } else {
            if race.empty >= patience.empty { break }
            let now = Date().timeIntervalSince(began), n = questions.count
            if n < patience.starts.count {
                // The next one sets out when it is time, or at once when all before it came back empty.
                if now >= patience.starts[n] || race.empty == n {
                    questions.append(Task.detached(priority: .userInitiated) { await question(n, lines, race) })
                }
            } else if now > (patience.starts.last ?? 0) + patience.last {
                break
            }
        }
        usleep(4000)
    }
    for one in questions { one.cancel() }
}

@available(macOS 27.0, *)
private func question(_ n: Int, _ lines: [[[Double]]], _ race: Race) async {
    // English first, because the lettering that the words are set in has only Latin letters.
    let languages = [Locale.Language(identifier: "en")] + Locale.preferredLanguages.map { Locale.Language(identifier: $0) }
    var said: [Said] = []
    for line in lines {
        if !race.goesOn(n) { return }
        let recognizer = PKStrokeRecognizer(preferredLanguages: languages)
        await recognizer.updateDrawing(drawing(of: line))
        let best: String? = await recognizer.recognizedText()
        race.heard(n, best)
        // All that it thought of, one to a line.
        let all: String? = await recognizer.indexableContent
        let others: [String] = (all ?? "").split(separator: "\n").map { String($0) }
        said.append(Said(text: best, others: others, picture: nil))
    }
    race.ends(n, said)
}

@available(macOS 27.0, *)
private func drawing(of line: [[Double]]) -> PKDrawing {
    let ink = PKInk(.pen, color: NSColor.black), began = Date()
    var clock: Double = 0
    var strokes: [PKStroke] = []
    for stroke in line where stroke.count >= 2 {
        let start = clock
        var points: [PKStrokePoint] = []
        for i in stride(from: 0, to: stroke.count - 1, by: 2) {
            let x = stroke[i], y = stroke[i + 1]
            // A page keeps no times, so the pen is taken to have moved at an ordinary pace.
            if i > 0 { clock += max(0.004, hypot(x - stroke[i - 2], y - stroke[i - 1]) / 300) }
            points.append(PKStrokePoint(
                location: CGPoint(x: x, y: y), timeOffset: clock - start, size: CGSize(width: 2, height: 2),
                opacity: 1, force: 1, azimuth: 0, altitude: CGFloat.pi / 2))
        }
        strokes.append(PKStroke(ink: ink, path: PKStrokePath(controlPoints: points, creationDate: began.addingTimeInterval(start))))
        clock += 0.15
    }
    return PKDrawing(strokes: strokes)
}
#endif

// MARK: - From a picture

/// What pictures of the lines say, read on a thread of their own meanwhile.
private final class Pictures: @unchecked Sendable {
    private let reading = DispatchGroup()
    private let lock = NSLock()
    private var said: [Int: String] = [:]

    init(of lines: [[[Double]]]) {
        DispatchQueue.global(qos: .userInitiated).async(group: reading) {
            for n in 0..<lines.count {
                guard let text = byPicture(lines[n], sure: 0.3).first else { continue }
                self.lock.lock()
                self.said[n] = text
                self.lock.unlock()
            }
        }
    }

    /// What has been read by then, by the number of its line.
    func wait(seconds: Double) -> [Int: String] {
        _ = reading.wait(timeout: .now() + seconds)
        lock.lock()
        defer { lock.unlock() }
        return said
    }
}

/// What a picture of a line says, likeliest first. Vision is at 1 when it is sure and about 0.3 when it is guessing.
private func byPicture(_ line: [[Double]], sure: Float) -> [String] {
    guard let drawn = picture(of: line) else { return [] }
    let request = VNRecognizeTextRequest()
    request.recognitionLevel = .accurate
    request.usesLanguageCorrection = true
    request.recognitionLanguages = ["en-US"]
    do { try VNImageRequestHandler(cgImage: drawn, options: [:]).perform([request]) } catch { return [] }
    var parts: [(x: CGFloat, texts: [String])] = []
    for found in request.results ?? [] {
        let guesses = found.topCandidates(4)
        guard let best = guesses.first, best.confidence >= sure else { continue }
        parts.append((x: found.boundingBox.minX, texts: guesses.map { $0.string }))
    }
    parts.sort { $0.x < $1.x }
    var said: [String] = []
    for n in 0..<4 {
        // Where one part has no more guesses, its best stands in.
        let row: [String] = parts.map { part in n < part.texts.count ? part.texts[n] : part.texts[0] }
        let text = row.joined(separator: " ")
        if !text.isEmpty && !said.contains(text) { said.append(text) }
    }
    return said
}

/// The strokes in black on white, large enough to be read well.
private func picture(of line: [[Double]]) -> CGImage? {
    let paths: [[CGPoint]] = line.map { s in stride(from: 0, to: s.count - 1, by: 2).map { CGPoint(x: s[$0], y: s[$0 + 1]) } }
    let all = paths.flatMap { $0 }
    guard let left = all.map({ $0.x }).min(), let right = all.map({ $0.x }).max(),
          let top = all.map({ $0.y }).min(), let bottom = all.map({ $0.y }).max() else { return nil }
    let margin: CGFloat = 20, w = right - left + 2 * margin, h = bottom - top + 2 * margin, k = min(3, 6000 / max(w, h))
    let wide = Int((w * k).rounded(.up)), tall = Int((h * k).rounded(.up))
    guard let c = CGContext(
        data: nil, width: wide, height: tall, bitsPerComponent: 8, bytesPerRow: 0,
        space: CGColorSpaceCreateDeviceGray(), bitmapInfo: CGImageAlphaInfo.none.rawValue) else { return nil }
    c.setFillColor(gray: 1, alpha: 1)
    c.fill(CGRect(x: 0, y: 0, width: wide, height: tall))
    // A page is measured downwards from its top, and a picture upwards from its foot.
    c.translateBy(x: 0, y: CGFloat(tall))
    c.scaleBy(x: k, y: -k)
    c.translateBy(x: margin - left, y: margin - top)
    c.setStrokeColor(gray: 0, alpha: 1)
    c.setLineWidth(2)
    c.setLineCap(.round)
    c.setLineJoin(.round)
    for path in paths {
        guard let first = path.first else { continue }
        c.move(to: first)
        for p in path.dropFirst() { c.addLine(to: p) }
        c.strokePath()
    }
    return c.makeImage()
}
