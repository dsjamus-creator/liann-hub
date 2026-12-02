import XCTest
@testable import Hub

final class MockAccountProtocol: URLProtocol {
    static let lock = NSLock()
    static var held: MockAccountProtocol?
    static var holdPath = ""
    static var expectation: XCTestExpectation?
    static var expires = 3600
    override class func canInit(with request: URLRequest) -> Bool { true }
    override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }
    override func startLoading() {
        Self.lock.lock(); let hold = request.url!.path == Self.holdPath
        if hold { Self.held = self }; let expectation = Self.expectation; Self.lock.unlock()
        if hold { expectation?.fulfill(); return }
        respond()
    }
    override func stopLoading() {}
    func respond() {
        let path = request.url!.path
        let result: [String: Any]
        if path == "/v1/auth/config" { result = ["authentication": ["enabled": true, "supabaseUrl": "https://qa.supabase.co", "publishableKey": "qa-publishable"]] }
        else if path == "/auth/v1/verify" || path == "/auth/v1/token" { result = ["access_token": "qa-access", "refresh_token": "qa-refresh", "expires_in": Self.expires] }
        else { result = ["account": ["accountId": "11111111-1111-4111-8111-111111111111", "email": "qa@example.test"], "trips": []] }
        let data = try! JSONSerialization.data(withJSONObject: result)
        client?.urlProtocol(self, didReceive: HTTPURLResponse(url: request.url!, statusCode: 200, httpVersion: nil, headerFields: ["Content-Type": "application/json"])!, cacheStoragePolicy: .notAllowed)
        client?.urlProtocol(self, didLoad: data); client?.urlProtocolDidFinishLoading(self)
    }
    static func hold(_ path: String, until expectation: XCTestExpectation) { lock.lock(); holdPath = path; held = nil; self.expectation = expectation; lock.unlock() }
    static func release() { lock.lock(); let request = held; held = nil; holdPath = ""; expectation = nil; lock.unlock(); request?.respond() }
}

final class AccountIsolationTests: XCTestCase {
    func testLateRefreshAndDataCannotRestoreSignedOutAccount() async throws {
        let configuration = URLSessionConfiguration.ephemeral; configuration.protocolClasses = [MockAccountProtocol.self]
        let api = AccountAPI(configuration: configuration, service: "liann-ios-qa-" + UUID().uuidString)
        MockAccountProtocol.expires = -1
        try await api.verify("qa@example.test", code: "123456")
        let refresh = expectation(description: "Refresh started")
        MockAccountProtocol.hold("/auth/v1/token", until: refresh)
        let pending = Task { try await api.call("/api/phrasepath/me") }
        await fulfillment(of: [refresh], timeout: 5)
        try await api.clear(); MockAccountProtocol.release()
        do { _ = try await pending.value; XCTFail("A late refresh must not restore the signed-out account") } catch {}
        let afterRefresh = await api.session(); XCTAssertNil(afterRefresh)

        MockAccountProtocol.expires = 3600
        try await api.verify("qa@example.test", code: "123456")
        let data = expectation(description: "Private data request started")
        MockAccountProtocol.hold("/api/phrasepath/me", until: data)
        let late = Task { try await api.call("/api/phrasepath/me") }
        await fulfillment(of: [data], timeout: 5)
        try await api.clear(); MockAccountProtocol.release()
        do { _ = try await late.value; XCTFail("A late private response must not cross a sign-out boundary") } catch {}
        let afterData = await api.session(); XCTAssertNil(afterData)
    }
}
