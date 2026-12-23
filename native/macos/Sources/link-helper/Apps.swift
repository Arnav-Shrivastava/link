import AppKit

/// Lists and starts installed apps.
final class Apps {
    private var known: [String: URL] = [:]

    func list() -> JSON {
        let home = FileManager.default.homeDirectoryForCurrentUser
        let folders = [
            URL(fileURLWithPath: "/Applications"), URL(fileURLWithPath: "/Applications/Utilities"),
            URL(fileURLWithPath: "/System/Applications"), URL(fileURLWithPath: "/System/Applications/Utilities"),
            home.appendingPathComponent("Applications"),
        ]
        known = [:]
        for folder in folders {
            let items = (try? FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil)) ?? []
            for item in items where item.pathExtension == "app" { known[item.path] = item }
        }
        known["/System/Library/CoreServices/Finder.app"] = URL(
            fileURLWithPath: "/System/Library/CoreServices/Finder.app")
        return ["apps": known.map { ["id": $0.key, "name": $0.value.deletingPathExtension().lastPathComponent] }]
    }

    func launch(_ id: String) throws {
        // Only apps that were listed: this must never become a way to run commands.
        if known.isEmpty { _ = list() }
        guard let url = known[id] else { throw HelperError("not_found", "That app is not installed.") }
        NSWorkspace.shared.openApplication(at: url, configuration: NSWorkspace.OpenConfiguration())
    }
}
