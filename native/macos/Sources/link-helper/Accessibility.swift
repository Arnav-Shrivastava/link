import AppKit
import ApplicationServices

/// Reads the accessibility tree and gives elements short IDs that last for one snapshot.
final class Accessibility {
    private static let maxElements = 1200
    private static let maxDepth = 40
    private static let roles: [String: String] = [
        "AXButton": "button", "AXCheckBox": "checkbox", "AXComboBox": "combobox", "AXPopUpButton": "combobox",
        "AXTextField": "edit", "AXTextArea": "edit", "AXSearchField": "edit", "AXLink": "link",
        "AXImage": "image", "AXRow": "listitem", "AXList": "list", "AXOutline": "tree", "AXTable": "table",
        "AXMenu": "menu", "AXMenuBar": "menubar", "AXMenuItem": "menuitem", "AXMenuBarItem": "menuitem",
        "AXMenuButton": "splitbutton", "AXProgressIndicator": "progressbar", "AXRadioButton": "radio",
        "AXScrollBar": "scrollbar", "AXSlider": "slider", "AXIncrementor": "spinner", "AXTabGroup": "tablist",
        "AXStaticText": "text", "AXHeading": "text", "AXToolbar": "toolbar", "AXGroup": "group",
        "AXWebArea": "document", "AXWindow": "window", "AXCell": "dataitem", "AXSwitch": "checkbox",
        "AXDisclosureTriangle": "button",
    ]
    private static let structural: Set<String> = ["group", "window", "scrollbar", "image", "unknown"]
    private static let attributes =
        [
            kAXRoleAttribute, kAXSubroleAttribute, kAXTitleAttribute, kAXDescriptionAttribute, kAXValueAttribute,
            kAXPositionAttribute, kAXSizeAttribute, kAXEnabledAttribute, kAXFocusedAttribute, kAXChildrenAttribute,
            kAXPlaceholderValueAttribute,
        ] as CFArray

    private struct Info {
        var role = "unknown", name = ""
        var value: String?
        var bounds = CGRect.zero
        var enabled = true, focused = false, password = false
        var children: [AXUIElement] = []

        func json(id: Int, parent: Int?) -> JSON {
            [
                "id": id, "parentId": parent.map { $0 as Any } ?? NSNull(), "role": role,
                "name": String(name.prefix(300)),
                "value": password ? NSNull() : value.map { String($0.prefix(300)) as Any } ?? NSNull(),
                "bounds": link_helper.json(bounds), "enabled": enabled, "focused": focused,
                "isPassword": password,
            ]
        }
    }

    private let desktop: Desktop
    private var snapshots: [(id: String, elements: [AXUIElement])] = []
    private var next = 1

    init(desktop: Desktop) {
        self.desktop = desktop
        // A frozen app must not freeze Link.
        AXUIElementSetMessagingTimeout(AXUIElementCreateSystemWide(), 3)
    }

    static func requirePermission() throws {
        if !AXIsProcessTrusted() {
            throw HelperError("permission_missing", "Link needs the Accessibility permission.")
        }
    }

    static func window(for record: WindowRecord) -> AXUIElement? {
        let app = AXUIElementCreateApplication(record.pid)
        var value: CFTypeRef?
        guard AXUIElementCopyAttributeValue(app, kAXWindowsAttribute as CFString, &value) == .success,
            let windows = value as? [AXUIElement]
        else { return nil }
        // There is no public link between the two kinds of window, so match by position.
        return windows.first { read($0).bounds.integral == record.bounds.integral } ?? windows.first
    }

    func snapshot(_ window: WindowRecord) throws -> JSON {
        try Accessibility.requirePermission()
        var kept: [AXUIElement] = []
        var items: [JSON] = []
        var truncated = false

        func visit(_ element: AXUIElement, parent: Int?, depth: Int) {
            if kept.count >= Accessibility.maxElements || depth > Accessibility.maxDepth {
                truncated = true
                return
            }
            let info = Accessibility.read(element)
            var current = parent
            let visible = info.bounds.width > 0 && info.bounds.height > 0
            if visible && (!info.name.isEmpty || !Accessibility.structural.contains(info.role)) {
                kept.append(element)
                current = kept.count
                items.append(info.json(id: kept.count, parent: parent))
            }
            for child in info.children { visit(child, parent: current, depth: depth + 1) }
        }

        if let root = Accessibility.window(for: window) {
            visit(root, parent: nil, depth: 0)
        } else {
            truncated = true
        }
        // The menu bar is outside the window but belongs to the same app.
        var bar: CFTypeRef?
        let app = AXUIElementCreateApplication(window.pid)
        if AXUIElementCopyAttributeValue(app, kAXMenuBarAttribute as CFString, &bar) == .success, let bar {
            for item in Accessibility.read(bar as! AXUIElement).children {
                visit(item, parent: nil, depth: Accessibility.maxDepth - 3)
            }
        }

        let id = "s\(next)"
        next += 1
        snapshots.append((id, kept))
        if snapshots.count > 2 { snapshots.removeFirst() }
        return [
            "snapshotId": id, "window": desktop.describe(window), "elements": items, "truncated": truncated,
        ]
    }

    /// Reads the current state of a target immediately before Link acts on it.
    func inspect(_ target: JSON) throws -> JSON {
        try Accessibility.requirePermission()
        var element: AXUIElement?
        var window: WindowRecord?
        var covered = false
        switch try target.text("by") {
        case "element":
            let id = try target.int("id"), key = try target.text("snapshotId")
            guard let list = snapshots.first(where: { $0.id == key })?.elements, id >= 1, id <= list.count
            else { throw HelperError("stale_snapshot", "The screen changed since Link last looked.") }
            element = list[id - 1]
            let bounds = Accessibility.read(list[id - 1]).bounds
            if bounds.isEmpty { throw HelperError("stale_snapshot", "That item is no longer visible.") }
            window = desktop.window(at: CGPoint(x: bounds.midX, y: bounds.midY))
            covered = window == nil
        case "point":
            let point = CGPoint(x: try target.int("x"), y: try target.int("y"))
            window = desktop.window(at: point)
            if let pid = window?.pid {
                AXUIElementCopyElementAtPosition(
                    AXUIElementCreateApplication(pid), Float(point.x), Float(point.y), &element)
            }
        case "focus":
            let front = NSWorkspace.shared.frontmostApplication?.processIdentifier
            window = desktop.onScreen().first { $0.pid == front && $0.layer == 0 }
            element = Accessibility.focused()
        default:
            throw HelperError("invalid_request", "Unknown target.")
        }
        let id = (target["id"] as? Int) ?? 1
        return [
            "element": element.map { Accessibility.read($0).json(id: id, parent: nil) as Any } ?? NSNull(),
            "window": window.map { desktop.describe($0) as Any } ?? NSNull(),
            "covered": covered,
        ]
    }

    /// Refuses when a password field has focus, and when that cannot be checked.
    static func requireNoPasswordFocus() throws {
        guard let element = focused() else {
            throw HelperError("blocked_password_field", "Link could not check which field has focus.")
        }
        if read(element).password {
            throw HelperError("blocked_password_field", "Link does not type into password fields.")
        }
    }

    private static func focused() -> AXUIElement? {
        guard let pid = NSWorkspace.shared.frontmostApplication?.processIdentifier else { return nil }
        var value: CFTypeRef?
        let app = AXUIElementCreateApplication(pid)
        guard AXUIElementCopyAttributeValue(app, kAXFocusedUIElementAttribute as CFString, &value) == .success,
            let value
        else { return nil }
        return (value as! AXUIElement)
    }

    private static func read(_ element: AXUIElement) -> Info {
        var info = Info()
        var raw: CFArray?
        guard AXUIElementCopyMultipleAttributeValues(element, attributes, AXCopyMultipleAttributeOptions(), &raw)
            == .success, let values = raw as? [AnyObject], values.count == 11
        else { return info }
        let role = values[0] as? String ?? "", subrole = values[1] as? String ?? ""
        info.role = roles[role] ?? "unknown"
        info.password = subrole == (kAXSecureTextFieldSubrole as String)
        let names = [values[2], values[3], values[10]].compactMap { $0 as? String }
        info.name = names.first { !$0.isEmpty } ?? ""
        if let text = values[4] as? String {
            if info.role == "text" && info.name.isEmpty { info.name = text } else { info.value = text }
        } else if ["checkbox", "radio"].contains(info.role), let number = values[4] as? NSNumber {
            info.value = number.intValue == 0 ? "off" : "on"
        }
        if info.password { info.value = nil }
        var origin = CGPoint.zero, size = CGSize.zero
        if CFGetTypeID(values[5]) == AXValueGetTypeID() {
            AXValueGetValue(values[5] as! AXValue, .cgPoint, &origin)
        }
        if CFGetTypeID(values[6]) == AXValueGetTypeID() {
            AXValueGetValue(values[6] as! AXValue, .cgSize, &size)
        }
        info.bounds = CGRect(origin: origin, size: size)
        info.enabled = values[7] as? Bool ?? true
        info.focused = values[8] as? Bool ?? false
        info.children = values[9] as? [AXUIElement] ?? []
        return info
    }
}
