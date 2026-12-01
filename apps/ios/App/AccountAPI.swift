import Foundation
import Security
import LiANNCore

struct AccountSession: Codable {
    var access: String; var refresh: String; var expires: Double
    var service: String; var key: String; var account: String; var email: String
}
enum NativeError: LocalizedError {
    case message(String)
    var errorDescription: String? { if case .message(let value) = self { return value }; return nil }
}
final class NoRedirect: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse, newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) { completionHandler(nil) }
}
actor AccountAPI {
    private let key = "liann-ios-account-v1"
    private var saved: AccountSession?
    private var refreshing: Task<AccountSession, Error>?
    private let network = URLSession(configuration: .ephemeral, delegate: NoRedirect(), delegateQueue: nil)
    init() {
        let query: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: key, kSecReturnData as String: true, kSecMatchLimit as String: kSecMatchLimitOne]
        var result: CFTypeRef?
        if SecItemCopyMatching(query as CFDictionary, &result) == errSecSuccess, let data = result as? Data { saved = try? JSONDecoder().decode(AccountSession.self, from: data) }
    }
    func session() -> AccountSession? { saved }
    private func save(_ session: AccountSession?) throws {
        let query: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: key]
        if let session {
            let data = try JSONEncoder().encode(session)
            let attributes: [String: Any] = [kSecValueData as String: data, kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly]
            var result = SecItemUpdate(query as CFDictionary, attributes as CFDictionary)
            if result == errSecItemNotFound { result = SecItemAdd(query.merging(attributes) { _, b in b } as CFDictionary, nil) }
            guard result == errSecSuccess else { throw NativeError.message("Your account could not be saved securely.") }
        } else { SecItemDelete(query as CFDictionary) }
        saved = session
    }
    func clear() throws { try save(nil) }
    private func json(_ url: URL, method: String = "GET", body: [String: Any]? = nil, token: String? = nil, key: String? = nil) async throws -> [String: Any] {
        guard url.scheme == "https", url.user == nil, url.password == nil else { throw NativeError.message("Invalid service address.") }
        var request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 25)
        request.httpMethod = method; request.setValue("application/json", forHTTPHeaderField: "Accept")
        if let token { request.setValue("Bearer " + token, forHTTPHeaderField: "Authorization") }
        if let key { request.setValue(key, forHTTPHeaderField: "apikey") }
        if let body { request.httpBody = try JSONSerialization.data(withJSONObject: body); request.setValue("application/json", forHTTPHeaderField: "Content-Type") }
        let (data, response) = try await network.data(for: request)
        guard data.count <= 8 * 1024 * 1024, let response = response as? HTTPURLResponse else { throw NativeError.message("Invalid service response.") }
        guard (200..<300).contains(response.statusCode) else { throw NativeError.message("Service returned HTTP \(response.statusCode). Check your sign-in or connection and retry.") }
        return (try JSONSerialization.jsonObject(with: data)) as? [String: Any] ?? [:]
    }
    private func config() async throws -> (String, String) {
        let out = try await json(URL(string: "https://api.pinyintiles.com/v1/auth/config")!)
        guard let a = out["authentication"] as? [String: Any], a["enabled"] as? Bool == true, let base = a["supabaseUrl"] as? String, let key = a["publishableKey"] as? String, let url = URL(string: base), url.scheme == "https", url.host?.hasSuffix(".supabase.co") == true, url.port == nil, url.user == nil, url.password == nil, url.query == nil, url.fragment == nil else { throw NativeError.message("LWL sign-in is unavailable.") }
        return (base.trimmingCharacters(in: CharacterSet(charactersIn: "/")), key)
    }
    func requestCode(_ email: String) async throws {
        let (base, key) = try await config(); _ = try await json(URL(string: base + "/auth/v1/otp")!, method: "POST", body: ["email": email, "create_user": true], key: key)
    }
    func verify(_ email: String, code: String) async throws {
        guard code.range(of: "^[0-9]{6,10}$", options: .regularExpression) != nil else { throw NativeError.message("Enter the code from your email.") }
        let (base, key) = try await config()
        let out = try await json(URL(string: base + "/auth/v1/verify")!, method: "POST", body: ["email": email, "token": code, "type": "email"], key: key)
        guard let access = out["access_token"] as? String, let refresh = out["refresh_token"] as? String else { throw NativeError.message("Incomplete sign-in response.") }
        let me = try await json(WebPolicy.backend.appendingPathComponent("learning/identity"), token: access)
        guard let account = me["account"] as? [String: Any], let id = account["accountId"] as? String, let confirmed = account["email"] as? String else { throw NativeError.message("Your canonical LWL account could not be verified.") }
        try save(AccountSession(access: access, refresh: refresh, expires: Date().timeIntervalSince1970 + (out["expires_in"] as? Double ?? 3600), service: base, key: key, account: id, email: confirmed))
    }
    func token() async throws -> String {
        guard let s = saved else { throw NativeError.message("Sign in to LWL first.") }
        if s.expires > Date().timeIntervalSince1970 + 90 { return s.access }
        if let refreshing { return try await refreshing.value.access }
        let task = Task<AccountSession, Error> {
            let out = try await self.json(URL(string: s.service + "/auth/v1/token?grant_type=refresh_token")!, method: "POST", body: ["refresh_token": s.refresh], key: s.key)
            guard let access = out["access_token"] as? String, let refresh = out["refresh_token"] as? String else { throw NativeError.message("Please sign in again.") }
            var next = s; next.access = access; next.refresh = refresh; next.expires = Date().timeIntervalSince1970 + (out["expires_in"] as? Double ?? 3600); return next
        }
        refreshing = task
        defer { refreshing = nil }
        let next = try await task.value; try save(next); return next.access
    }
    func call(_ path: String, method: String = "GET", body: [String: Any]? = nil, account: String? = nil) async throws -> [String: Any] {
        guard WebPolicy.appPath(path), account == nil || account == saved?.account else { throw NativeError.message("The signed-in account changed. Your queued data is retained.") }
        let access = try await token()
        guard account == nil || account == saved?.account else { throw NativeError.message("The signed-in account changed.") }
        return try await json(URL(string: path, relativeTo: WebPolicy.backend)!.absoluteURL, method: method, body: body, token: access)
    }
    func handoff(_ path: String) async throws -> URL {
        let out = try await call("/learning/session-pass", method: "POST", body: ["next": path])
        guard let value = out["url"] as? String, let url = URL(string: value), WebPolicy.handoff(url) else { throw NativeError.message("Invalid session handoff.") }; return url
    }
}
