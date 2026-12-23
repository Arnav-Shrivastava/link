import AppKit

// One JSON request per line on stdin, one response per line on stdout. See
// src/shared/helper-protocol.ts for the format. Diagnostics never contain screen content.

let version = 1
let arguments = CommandLine.arguments
guard arguments.count == 3, arguments[1] == "--owner", let owner = pid_t(arguments[2]) else {
    FileHandle.standardError.write(Data("link-helper is started by Link.\n".utf8))
    exit(2)
}

let outputQueue = DispatchQueue(label: "output")
func write(_ message: JSON) {
    var full = message
    full["v"] = version
    guard var data = try? JSONSerialization.data(withJSONObject: full) else { return }
    data.append(0x0A)
    outputQueue.async { FileHandle.standardOutput.write(data) }
}

let desktop = Desktop(owner: owner)
let watcher = Watcher { write(["event": $0]) }
let accessibility = Accessibility(desktop: desktop)
let sender = InputSender(desktop: desktop, watcher: watcher)
let apps = Apps()

func handle(_ method: String, _ p: JSON) throws -> JSON {
    func window() throws -> WindowRecord { try desktop.require(try p.text("handle")) }
    func point(_ x: String = "x", _ y: String = "y") throws -> CGPoint {
        CGPoint(x: try p.int(x), y: try p.int(y))
    }
    switch method {
    case "hello": return ["platform": "macos", "elevated": geteuid() == 0]
    case "permissions":
        return [
            "accessibility": AXIsProcessTrusted() ? "granted" : "missing",
            "screen_recording": CGPreflightScreenCaptureAccess() ? "granted" : "missing",
        ]
    case "activeWindow": return ["window": desktop.active().map { desktop.describe($0) as Any } ?? NSNull()]
    case "listWindows": return ["windows": desktop.ordinary().map(desktop.describe)]
    case "listApps": return apps.list()
    case "launchApp": try apps.launch(try p.text("id"))
    case "focusWindow": try desktop.focus(try window())
    case "capture": return try Screen.capture(try window())
    case "tree": return try accessibility.snapshot(try window())
    case "inspect":
        guard let target = p["target"] as? JSON else {
            throw HelperError("invalid_request", "Missing target.")
        }
        return try accessibility.inspect(target)
    case "watch": try watcher.set(try p.text("mode"))
    case "click":
        try sender.click(try window(), try point(), button: try p.text("button"), count: try p.int("count"))
    case "drag": try sender.drag(try window(), from: try point("fromX", "fromY"), to: try point("toX", "toY"))
    case "scroll":
        try sender.scroll(try window(), try point(), deltaX: try p.int("deltaX"), deltaY: try p.int("deltaY"))
    case "type": try sender.type(try window(), try p.text("text"))
    case "keys":
        guard let keys = p["keys"] as? [String] else { throw HelperError("invalid_request", "Missing keys.") }
        try sender.press(try window(), keys)
    default: throw HelperError("invalid_request", "Unknown method.")
    }
    return [:]
}

func respond(to line: String) {
    var id = 0
    func fail(_ code: String, _ message: String) {
        if id > 0 { write(["id": id, "ok": false, "error": ["code": code, "message": message]]) }
    }
    do {
        guard let request = try? JSONSerialization.jsonObject(with: Data(line.utf8)) as? JSON else { return }
        id = try request.int("id")
        guard try request.int("v") == version else {
            throw HelperError("invalid_request", "Unknown protocol version.")
        }
        guard let parameters = request["params"] as? JSON else {
            throw HelperError("invalid_request", "Missing params.")
        }
        write(["id": id, "ok": true, "result": try handle(try request.text("method"), parameters)])
    } catch let error as HelperError {
        fail(error.code, error.message)
    } catch {
        fail("internal", "Something went wrong.")
    }
}

// Requests run off the main thread, which must stay free to notice the Esc key.
Thread {
    while let line = readLine() { respond(to: line) }
    outputQueue.sync {}
    exit(0)
}.start()

let app = NSApplication.shared
app.setActivationPolicy(.prohibited)
app.run()
