import CoreGraphics
import Foundation

typealias JSON = [String: Any]

/// A refusal or failure with one of the codes in src/shared/helper-protocol.ts.
struct HelperError: Error {
    let code: String
    let message: String
    init(_ code: String, _ message: String) {
        self.code = code
        self.message = message
    }
}

extension Dictionary where Key == String, Value == Any {
    func int(_ name: String) throws -> Int {
        guard let value = self[name] as? NSNumber, CFGetTypeID(value) != CFBooleanGetTypeID(),
            value.doubleValue == value.doubleValue.rounded()
        else { throw HelperError("invalid_request", "Missing or invalid: \(name).") }
        return value.intValue
    }

    func text(_ name: String) throws -> String {
        guard let value = self[name] as? String else {
            throw HelperError("invalid_request", "Missing or invalid: \(name).")
        }
        return value
    }
}

func json(_ rect: CGRect) -> JSON {
    [
        "x": Int(rect.minX.rounded()), "y": Int(rect.minY.rounded()),
        "width": max(0, Int(rect.width.rounded())), "height": max(0, Int(rect.height.rounded())),
    ]
}

/// Marks input that Link generates, so it is not mistaken for the user's.
let ownInput: Int64 = 0x4C49_4E4B
