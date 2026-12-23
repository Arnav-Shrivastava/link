// swift-tools-version:5.9
import PackageDescription

let package = Package(
    name: "link-helper",
    platforms: [.macOS(.v14)],
    targets: [
        .executableTarget(
            name: "link-helper",
            linkerSettings: [
                .linkedFramework("ApplicationServices"),
                .linkedFramework("AppKit"),
                .linkedFramework("Carbon"),
                .linkedFramework("ScreenCaptureKit"),
            ]
        )
    ]
)
