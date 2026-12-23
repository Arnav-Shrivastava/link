import AppKit
import CoreGraphics

struct WindowRecord {
    let id: CGWindowID
    let pid: pid_t
    let title: String
    let app: String
    let bounds: CGRect
    let layer: Int
}

/// Finds windows and decides whether input may go to them. Coordinates are global points with the
/// origin at the top left of the main display, which is what CGEvent and Accessibility use.
final class Desktop {
    private let owner: pid_t
    /// These show system password and permission prompts. Link must never act on them.
    private static let systemPrompts: Set<String> = [
        "com.apple.SecurityAgent", "com.apple.loginwindow", "com.apple.LocalAuthentication.UIAgent",
        "com.apple.coreautha", "com.apple.UserNotificationCenter", "com.apple.universalAccessAuthWarn",
        "com.apple.accessibility.universalAccessAuthWarn", "com.apple.systempreferences.AuthenticationServices",
    ]

    init(owner: pid_t) { self.owner = owner }

    /// On-screen windows, front to back.
    func onScreen() -> [WindowRecord] {
        let options: CGWindowListOption = [.optionOnScreenOnly, .excludeDesktopElements]
        let list = CGWindowListCopyWindowInfo(options, kCGNullWindowID) as? [[String: Any]] ?? []
        return list.compactMap { item in
            guard let id = item[kCGWindowNumber as String] as? CGWindowID,
                let pid = item[kCGWindowOwnerPID as String] as? pid_t,
                let raw = item[kCGWindowBounds as String] as? NSDictionary,
                let bounds = CGRect(dictionaryRepresentation: raw),
                (item[kCGWindowAlpha as String] as? Double ?? 1) > 0
            else { return nil }
            return WindowRecord(
                id: id, pid: pid, title: item[kCGWindowName as String] as? String ?? "",
                app: item[kCGWindowOwnerName as String] as? String ?? "unknown",
                bounds: bounds, layer: item[kCGWindowLayer as String] as? Int ?? 0)
        }
    }

    func ordinary() -> [WindowRecord] {
        onScreen().filter { window in
            window.layer == 0 && window.pid != owner && window.bounds.width > 40
                && window.bounds.height > 40
                && NSRunningApplication(processIdentifier: window.pid)?.activationPolicy == .regular
        }
    }

    func active() -> WindowRecord? { ordinary().first }

    func require(_ handle: String) throws -> WindowRecord {
        guard let id = CGWindowID(handle), let window = onScreen().first(where: { $0.id == id }) else {
            throw HelperError("not_found", "That window is no longer open.")
        }
        return window
    }

    func describe(_ window: WindowRecord) -> JSON {
        [
            "handle": String(window.id), "title": window.title.isEmpty ? window.app : window.title,
            "appName": window.app, "processId": Int(window.pid), "bounds": json(window.bounds),
            "elevated": isProtected(window.pid),
        ]
    }

    /// True for system prompts, other users' processes, and whenever macOS will not say.
    func isProtected(_ pid: pid_t) -> Bool {
        if let id = NSRunningApplication(processIdentifier: pid)?.bundleIdentifier,
            Desktop.systemPrompts.contains(id)
        {
            return true
        }
        var info = kinfo_proc()
        var size = MemoryLayout<kinfo_proc>.stride
        var name: [Int32] = [CTL_KERN, KERN_PROC, KERN_PROC_PID, pid]
        guard sysctl(&name, 4, &info, &size, nil, 0) == 0, size > 0 else { return true }
        return info.kp_eproc.e_ucred.cr_uid != getuid()
    }

    func requireAllowed(_ pid: pid_t) throws {
        if pid == owner {
            throw HelperError("blocked_own_window", "Link does not act on its own windows.")
        }
        if isProtected(pid) {
            throw HelperError("blocked_elevated_window", "That is a protected system window.")
        }
    }

    func window(at point: CGPoint) -> WindowRecord? {
        onScreen().first { $0.bounds.contains(point) && !isClickThrough($0) }
    }

    /// Link's overlay covers the screen but lets clicks through, so it does not count.
    private func isClickThrough(_ window: WindowRecord) -> Bool {
        window.pid == owner && window.layer >= Int(CGWindowLevelForKey(.screenSaverWindow))
    }

    func requireAt(_ expected: WindowRecord, _ point: CGPoint) throws {
        guard let actual = window(at: point) else {
            throw HelperError("target_changed", "There is no window at that point.")
        }
        try requireAllowed(actual.pid)
        if actual.id != expected.id && actual.pid != expected.pid {
            throw HelperError("target_changed", "Another window is covering the target.")
        }
    }

    func requireForeground(_ expected: WindowRecord) throws {
        guard let front = NSWorkspace.shared.frontmostApplication?.processIdentifier else {
            throw HelperError("target_changed", "No window has focus.")
        }
        try requireAllowed(front)
        if front != expected.pid { throw HelperError("target_changed", "Another window took focus.") }
    }

    func focus(_ window: WindowRecord) throws {
        try requireAllowed(window.pid)
        if let element = Accessibility.window(for: window) {
            AXUIElementPerformAction(element, kAXRaiseAction as CFString)
        }
        for _ in 0..<10 {
            if NSWorkspace.shared.frontmostApplication?.processIdentifier == window.pid { return }
            NSRunningApplication(processIdentifier: window.pid)?.activate()
            Thread.sleep(forTimeInterval: 0.08)
        }
        throw HelperError("target_changed", "macOS did not let Link switch to that window.")
    }
}
