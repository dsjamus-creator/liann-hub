import Foundation

public struct AppProfile: Codable, Identifiable, Equatable {
    public let id: String
    public let name: String
    public let url: URL
    public let bundle: String
    public let icon: String
    public var location: Bool { id == "phrasepath" }
    public var microphone: Bool { location || id == "alongside" || midi }
    public var camera: Bool { id == "alongside" }
    public var midi: Bool { id == "polyflow" }
    public var nativeAccount: Bool { url.host == WebPolicy.backend.host }
    public init(id: String, name: String, url: URL, bundle: String, icon: String) {
        self.id = id; self.name = name; self.url = url; self.bundle = bundle; self.icon = icon
    }
}

public enum WebPolicy {
    public static let backend = URL(string: "https://lwl-backend-mhgo.onrender.com")!
    public static func sameOrigin(_ a: URL, _ b: URL) -> Bool {
        a.scheme == "https" && b.scheme == "https" && a.host == b.host && (a.port ?? 443) == 443 && (b.port ?? 443) == 443 && a.user == nil && a.password == nil
    }
    public static func navigation(_ url: URL, profile: AppProfile) -> Bool {
        // Allow normal navigation within the app's service; external links use the system browser.
        sameOrigin(url, profile.url) || (profile.id == "hub" && sameOrigin(url, backend))
    }
    public static func media(_ url: URL?, profile: AppProfile, mainFrame: Bool, visible: Bool, video: Bool) -> Bool {
        guard visible, let url, sameOrigin(url, backend), profile.microphone else { return false }
        if profile.location { return mainFrame && !video && (url.path == "/phrasepath" || url.path == "/phrasepath/") }
        if profile.midi { return !video && url.path.hasPrefix("/music-app/polyflow/") }
        return mainFrame && profile.camera && (url.path == "/app" || url.path.hasPrefix("/app/") || url.path.hasPrefix("/classroom"))
    }
    public static func handoff(_ url: URL) -> Bool {
        guard sameOrigin(url, backend), url.path == "/auth/liann/continue", url.query == nil,
              let fragment = url.fragment, fragment.hasPrefix("pass=") else { return false }
        let nonce = String(fragment.dropFirst(5))
        return nonce.range(of: "^[A-Za-z0-9_-]{40,64}$", options: .regularExpression) != nil
    }
    public static func appPath(_ path: String) -> Bool { path.hasPrefix("/") && !path.hasPrefix("//") && !path.contains("\\") && !path.contains("#") }
}

public struct Observation: Codable, Equatable {
    public let clientPointId: String
    public let latitude: Double
    public let longitude: Double
    public let capturedAt: String
    public let accuracyM: Double?
    public let precise: Bool
    public let mock: Bool
    public let ageMs: Double
    public let source: String
    public let quality: String
    public let speedMps: Double?
    public let speedAccuracyMps: Double?
    public let courseDegrees: Double?
    public let altitudeM: Double?
    public init(latitude: Double, longitude: Double, accuracy: Double, precise: Bool, mock: Bool = false, captured: Date, now: Date = Date(), previous: Observation? = nil, speed: Double? = nil, speedAccuracy: Double? = nil, course: Double? = nil, altitude: Double? = nil, verticalAccuracy: Double? = nil) {
        clientPointId = UUID().uuidString.lowercased(); self.latitude = latitude; self.longitude = longitude
        let iso = ISO8601DateFormatter(); iso.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        capturedAt = iso.string(from: captured); accuracyM = accuracy.isFinite && accuracy >= 0 ? accuracy : nil
        speedMps = speed.flatMap { $0.isFinite && $0 >= 0 ? $0 : nil }
        speedAccuracyMps = speedAccuracy.flatMap { $0.isFinite && $0 >= 0 ? $0 : nil }
        courseDegrees = course.flatMap { $0.isFinite && $0 >= 0 && $0 < 360 ? $0 : nil }
        altitudeM = verticalAccuracy != nil && verticalAccuracy!.isFinite && verticalAccuracy! >= 0 ? altitude.flatMap { $0.isFinite ? $0 : nil } : nil
        self.precise = precise; self.mock = mock; ageMs = max(0, now.timeIntervalSince(captured) * 1000); source = "ios_corelocation"
        if !latitude.isFinite || !longitude.isFinite || abs(latitude) > 90 || abs(longitude) > 180 || accuracyM == nil { quality = "invalid" }
        else if mock { quality = "mock" }
        else if !precise { quality = "approximate" }
        else if ageMs > 30000 { quality = "stale" }
        else if accuracy > 100 { quality = "poor_accuracy" }
        else if let p = previous, let before = iso.date(from: p.capturedAt) ?? ISO8601DateFormatter().date(from: p.capturedAt) {
            let seconds = captured.timeIntervalSince(before)
            let rad = Double.pi / 180, dlat = (latitude - p.latitude) * rad, dlon = (longitude - p.longitude) * rad
            let a = pow(sin(dlat / 2), 2) + cos(latitude * rad) * cos(p.latitude * rad) * pow(sin(dlon / 2), 2)
            let metres = 6371000 * 2 * atan2(sqrt(max(0, a)), sqrt(max(0, 1-a)))
            quality = seconds <= 0 ? "duplicate" : metres / seconds > 350 ? "jump" : "accepted"
        } else { quality = "accepted" }
    }
}
