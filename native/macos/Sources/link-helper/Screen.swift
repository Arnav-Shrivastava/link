import AppKit
import ScreenCaptureKit

enum Screen {
    /// Captures one window. Nothing is written to disk. Other windows, Link's included, are left out.
    static func capture(_ window: WindowRecord) throws -> JSON {
        guard CGPreflightScreenCaptureAccess() else {
            throw HelperError("permission_missing", "Link needs the Screen Recording permission.")
        }
        var result: Result<CGImage, Error> = .failure(HelperError("internal", "The screenshot took too long."))
        let done = DispatchSemaphore(value: 0)
        Task {
            do {
                let content = try await SCShareableContent.excludingDesktopWindows(true, onScreenWindowsOnly: true)
                guard let target = content.windows.first(where: { $0.windowID == window.id }) else {
                    throw HelperError("not_found", "That window is no longer open.")
                }
                let filter = SCContentFilter(desktopIndependentWindow: target)
                let settings = SCStreamConfiguration()
                settings.width = Int(window.bounds.width * CGFloat(filter.pointPixelScale))
                settings.height = Int(window.bounds.height * CGFloat(filter.pointPixelScale))
                settings.showsCursor = false
                settings.ignoreShadowsSingleWindow = true
                result = .success(
                    try await SCScreenshotManager.captureImage(contentFilter: filter, configuration: settings))
            } catch {
                result = .failure(error)
            }
            done.signal()
        }
        _ = done.wait(timeout: .now() + 8)
        let image: CGImage
        switch result {
        case .success(let value): image = value
        case .failure(let error as HelperError): throw error
        case .failure: throw HelperError("internal", "macOS refused the screenshot.")
        }
        guard let png = NSBitmapImageRep(cgImage: image).representation(using: .png, properties: [:]) else {
            throw HelperError("internal", "The screenshot could not be read.")
        }
        return ["png": png.base64EncodedString(), "bounds": json(window.bounds)]
    }
}
