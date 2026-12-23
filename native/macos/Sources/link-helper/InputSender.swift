import Carbon.HIToolbox
import CoreGraphics
import Foundation

/// Sends mouse and keyboard input. Every call checks the target and the watcher first.
final class InputSender {
    private let desktop: Desktop, watcher: Watcher
    private let source = CGEventSource(stateID: .privateState)

    private static let modifiers: [String: (code: Int, flag: CGEventFlags)] = [
        "ctrl": (kVK_Control, .maskControl), "shift": (kVK_Shift, .maskShift),
        "alt": (kVK_Option, .maskAlternate), "meta": (kVK_Command, .maskCommand),
    ]
    private static let named: [String: Int] = [
        "enter": kVK_Return, "escape": kVK_Escape, "tab": kVK_Tab, "space": kVK_Space,
        "backspace": kVK_Delete, "delete": kVK_ForwardDelete, "insert": kVK_Help, "home": kVK_Home,
        "end": kVK_End, "pageup": kVK_PageUp, "pagedown": kVK_PageDown, "up": kVK_UpArrow,
        "down": kVK_DownArrow, "left": kVK_LeftArrow, "right": kVK_RightArrow,
        "f1": kVK_F1, "f2": kVK_F2, "f3": kVK_F3, "f4": kVK_F4, "f5": kVK_F5, "f6": kVK_F6,
        "f7": kVK_F7, "f8": kVK_F8, "f9": kVK_F9, "f10": kVK_F10, "f11": kVK_F11, "f12": kVK_F12,
    ]
    /// Key positions on a US layout.
    private static let characters: [String: Int] = [
        "a": 0, "s": 1, "d": 2, "f": 3, "h": 4, "g": 5, "z": 6, "x": 7, "c": 8, "v": 9, "b": 11, "q": 12,
        "w": 13, "e": 14, "r": 15, "y": 16, "t": 17, "1": 18, "2": 19, "3": 20, "4": 21, "6": 22, "5": 23,
        "=": 24, "9": 25, "7": 26, "-": 27, "8": 28, "0": 29, "]": 30, "o": 31, "u": 32, "[": 33, "i": 34,
        "p": 35, "l": 37, "j": 38, "'": 39, "k": 40, ";": 41, "\\": 42, ",": 43, "/": 44, "n": 45, "m": 46,
        ".": 47, "`": 50,
    ]

    init(desktop: Desktop, watcher: Watcher) {
        self.desktop = desktop
        self.watcher = watcher
    }

    func click(_ window: WindowRecord, _ point: CGPoint, button: String, count: Int) throws {
        guard ["left", "right"].contains(button), (1...2).contains(count) else {
            throw HelperError("invalid_request", "Unknown button or click count.")
        }
        let right = button == "right"
        try desktop.requireAt(window, point)
        try move(to: point)
        // Hovering can open or move things, so check again right before pressing.
        try desktop.requireAt(window, point)
        for number in 1...count {
            try watcher.throwIfInterrupted()
            mouse(right ? .rightMouseDown : .leftMouseDown, point, clicks: number, right: right)
            Thread.sleep(forTimeInterval: 0.02)
            mouse(right ? .rightMouseUp : .leftMouseUp, point, clicks: number, right: right)
            Thread.sleep(forTimeInterval: 0.05)
        }
    }

    func drag(_ window: WindowRecord, from: CGPoint, to: CGPoint) throws {
        try desktop.requireAt(window, from)
        try desktop.requireAt(window, to)
        try move(to: from)
        try watcher.throwIfInterrupted()
        mouse(.leftMouseDown, from)
        var last = from
        defer { mouse(.leftMouseUp, last) }
        for step in 1...24 {
            Thread.sleep(forTimeInterval: 0.012)
            try watcher.throwIfInterrupted()
            let part = CGFloat(step) / 24
            last = CGPoint(x: from.x + (to.x - from.x) * part, y: from.y + (to.y - from.y) * part)
            mouse(.leftMouseDragged, last)
        }
        Thread.sleep(forTimeInterval: 0.06)
    }

    func scroll(_ window: WindowRecord, _ point: CGPoint, deltaX: Int, deltaY: Int) throws {
        try desktop.requireAt(window, point)
        try move(to: point)
        for _ in 0..<min(20, max(abs(deltaX), abs(deltaY))) {
            try watcher.throwIfInterrupted()
            let event = CGEvent(
                scrollWheelEvent2Source: source, units: .line, wheelCount: 2,
                wheel1: Int32(-3 * deltaY.signum()), wheel2: Int32(-3 * deltaX.signum()), wheel3: 0)
            post(event)
            Thread.sleep(forTimeInterval: 0.025)
        }
    }

    func type(_ window: WindowRecord, _ text: String) throws {
        for (index, character) in text.replacingOccurrences(of: "\r\n", with: "\n").enumerated() {
            try watcher.throwIfInterrupted()
            try desktop.requireForeground(window)
            try requireNoSecureInput()
            // Pages can move focus while Link types, so do not check only once.
            if index % 16 == 0 { try Accessibility.requireNoPasswordFocus() }
            if character == "\n" {
                tap(kVK_Return)
            } else if character == "\t" {
                tap(kVK_Tab)
            } else {
                let units = Array(String(character).utf16)
                for down in [true, false] {
                    let event = CGEvent(keyboardEventSource: source, virtualKey: 0, keyDown: down)
                    event?.flags = []
                    event?.keyboardSetUnicodeString(stringLength: units.count, unicodeString: units)
                    post(event)
                }
            }
            Thread.sleep(forTimeInterval: 0.006)
        }
    }

    func press(_ window: WindowRecord, _ keys: [String]) throws {
        guard (1...4).contains(keys.count) else {
            throw HelperError("invalid_request", "Press one to four keys.")
        }
        var flags: CGEventFlags = []
        var codes: [Int] = []
        for key in keys {
            if let modifier = InputSender.modifiers[key] {
                flags.insert(modifier.flag)
            } else if let code = InputSender.named[key] ?? InputSender.characters[key] {
                codes.append(code)
            } else {
                throw HelperError("invalid_request", "Unknown key.")
            }
        }
        if codes.isEmpty { codes = keys.compactMap { InputSender.modifiers[$0]?.code } }
        try desktop.requireForeground(window)
        try requireNoSecureInput()
        if !keys.allSatisfy({ ["escape", "tab"].contains($0) }) {
            try Accessibility.requireNoPasswordFocus()
        }
        try watcher.throwIfInterrupted()
        for code in codes { tap(code, flags: flags) }
    }

    /// macOS turns this on while any app shows a password field.
    private func requireNoSecureInput() throws {
        if IsSecureEventInputEnabled() {
            throw HelperError("blocked_secure_input", "A password field is active, so Link will not type.")
        }
    }

    private func move(to point: CGPoint) throws {
        try watcher.throwIfInterrupted()
        mouse(.mouseMoved, point)
        Thread.sleep(forTimeInterval: 0.03)
    }

    private func tap(_ code: Int, flags: CGEventFlags = []) {
        for down in [true, false] {
            let event = CGEvent(keyboardEventSource: source, virtualKey: CGKeyCode(code), keyDown: down)
            event?.flags = flags
            post(event)
            Thread.sleep(forTimeInterval: 0.012)
        }
    }

    private func mouse(_ type: CGEventType, _ point: CGPoint, clicks: Int = 1, right: Bool = false) {
        let event = CGEvent(
            mouseEventSource: source, mouseType: type, mouseCursorPosition: point,
            mouseButton: right ? .right : .left)
        if type != .mouseMoved { event?.setIntegerValueField(.mouseEventClickState, value: Int64(clicks)) }
        post(event)
    }

    private func post(_ event: CGEvent?) {
        event?.setIntegerValueField(.eventSourceUserData, value: ownInput)
        event?.post(tap: .cghidEventTap)
    }
}
