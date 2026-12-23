import CoreGraphics
import Foundation

/// Notices the user's own Esc key and mouse while a task runs. An interruption latches: every input
/// method refuses until Link arms the watcher again. Other keys are neither inspected nor recorded.
final class Watcher {
    private let notify: (String) -> Void
    private let lock = NSLock()
    private var tap: CFMachPort?
    private var watchMouse = false, interrupted = false, active = false
    private var interruptedAt = Date.distantPast, lastMove = Date.distantPast
    private var moved = 0.0

    init(notify: @escaping (String) -> Void) { self.notify = notify }

    func set(_ mode: String) throws {
        guard ["off", "escape", "full"].contains(mode) else {
            throw HelperError("invalid_request", "Unknown watch mode.")
        }
        lock.lock()
        defer { lock.unlock() }
        // Arming again must not erase a stop that Link has not heard about yet.
        if interrupted && mode != "off" && Date().timeIntervalSince(interruptedAt) < 0.3 {
            throw HelperError("interrupted", "You interrupted Link.")
        }
        if mode != "off" && tap == nil { try start() }
        if let tap { CGEvent.tapEnable(tap: tap, enable: mode != "off") }
        moved = 0
        watchMouse = mode == "full"
        active = mode != "off"
        interrupted = false
    }

    func throwIfInterrupted() throws {
        lock.lock()
        defer { lock.unlock() }
        if interrupted { throw HelperError("interrupted", "You interrupted Link.") }
        // Without a working Esc key Link must not act at all.
        guard active, let tap, CGEvent.tapIsEnabled(tap: tap) else {
            throw HelperError("interrupted", "Link is not watching for Esc.")
        }
    }

    private func start() throws {
        let types: [CGEventType] = [
            .keyDown, .mouseMoved, .leftMouseDown, .rightMouseDown, .leftMouseDragged, .rightMouseDragged,
            .scrollWheel,
        ]
        let mask = types.reduce(CGEventMask(0)) { $0 | (1 << CGEventMask($1.rawValue)) }
        let callback: CGEventTapCallBack = { _, type, event, context in
            Unmanaged<Watcher>.fromOpaque(context!).takeUnretainedValue().handle(type, event)
            // Always pass the event on: Esc must keep working in the user's apps.
            return Unmanaged.passUnretained(event)
        }
        guard
            let port = CGEvent.tapCreate(
                tap: .cgSessionEventTap, place: .headInsertEventTap, options: .defaultTap,
                eventsOfInterest: mask, callback: callback,
                userInfo: Unmanaged.passUnretained(self).toOpaque())
        else { throw HelperError("permission_missing", "Link could not watch for the Esc key.") }
        tap = port
        CFRunLoopAddSource(CFRunLoopGetMain(), CFMachPortCreateRunLoopSource(nil, port, 0), .commonModes)
    }

    private func handle(_ type: CGEventType, _ event: CGEvent) {
        lock.lock()
        defer { lock.unlock() }
        if type == .tapDisabledByTimeout || type == .tapDisabledByUserInput {
            if active, let tap { CGEvent.tapEnable(tap: tap, enable: true) }
            return
        }
        if event.getIntegerValueField(.eventSourceUserData) == ownInput { return }
        if type == .keyDown {
            if event.getIntegerValueField(.keyboardEventKeycode) == 53 { interrupt("escape_pressed") }
            return
        }
        guard watchMouse, !interrupted else { return }
        if type == .mouseMoved {
            // A desk bump fades out; a deliberate movement adds up.
            if Date().timeIntervalSince(lastMove) > 0.4 { moved = 0 }
            lastMove = Date()
            let x = event.getDoubleValueField(.mouseEventDeltaX), y = event.getDoubleValueField(.mouseEventDeltaY)
            moved += (x * x + y * y).squareRoot()
        } else {
            moved = 24
        }
        if moved >= 24 { interrupt("user_mouse_moved") }
    }

    private func interrupt(_ reason: String) {
        interruptedAt = Date()
        interrupted = true
        notify(reason)
    }
}
