import XCTest
@testable import LiANNCore

final class CoreTests: XCTestCase {
    let phrase = AppProfile(id: "phrasepath", name: "PhrasePath", url: URL(string: "https://lwl-backend-mhgo.onrender.com/phrasepath")!, bundle: "com.lwliann.phrasepath.ios.qa", icon: "")
    func testMediaCannotEscapeOwnerPlanner() {
        XCTAssertTrue(WebPolicy.media(phrase.url, profile: phrase, mainFrame: true, visible: true, video: false))
        for url in ["http://lwl-backend-mhgo.onrender.com/phrasepath", "https://lwl-backend-mhgo.onrender.com.evil.test/phrasepath", "https://lwl-backend-mhgo.onrender.com/readreveal", "https://lwl-backend-mhgo.onrender.com:444/phrasepath"] {
            XCTAssertFalse(WebPolicy.media(URL(string: url), profile: phrase, mainFrame: true, visible: true, video: false))
        }
        XCTAssertFalse(WebPolicy.media(phrase.url, profile: phrase, mainFrame: false, visible: true, video: false))
        XCTAssertFalse(WebPolicy.media(phrase.url, profile: phrase, mainFrame: true, visible: false, video: false))
        XCTAssertFalse(WebPolicy.media(phrase.url, profile: phrase, mainFrame: true, visible: true, video: true))
    }
    func testMIDIPacketRunningStatusAndSplitMessages() {
        var decoder = MIDIByteDecoder()
        XCTAssertEqual(decoder.feed([0x90, 60, 100, 64, 110, 0x80, 60]), [[0x90, 60, 100], [0x90, 64, 110]])
        XCTAssertEqual(decoder.feed([0, 0xf8, 0xf0, 1, 2, 3, 0xf7, 0x90, 65, 90]), [[0x80, 60, 0], [0xf8], [0x90, 65, 90]])
        XCTAssertEqual(decoder.feed([0xc0, 12, 0xd0, 80]), [[0xc0, 12], [0xd0, 80]])
    }
    func testHandoffRejectsCredentialAndOriginConfusion() {
        XCTAssertTrue(WebPolicy.handoff(URL(string: "https://lwl-backend-mhgo.onrender.com/auth/liann/continue#pass=" + String(repeating: "x", count: 43))!))
        XCTAssertFalse(WebPolicy.handoff(URL(string: "https://evil.test/auth/liann/continue#pass=" + String(repeating: "x", count: 43))!))
        XCTAssertFalse(WebPolicy.appPath("//evil.test")); XCTAssertFalse(WebPolicy.appPath("/\\evil.test"))
    }
    func testQualityRetainsApproximateAndZeroPositions() {
        let now = Date()
        XCTAssertEqual(Observation(latitude: 0, longitude: 0, accuracy: 5, precise: true, captured: now).quality, "accepted")
        XCTAssertEqual(Observation(latitude: 38, longitude: -0.5, accuracy: 800, precise: false, captured: now).quality, "approximate")
        XCTAssertEqual(Observation(latitude: 38, longitude: -0.5, accuracy: 5, precise: true, captured: now.addingTimeInterval(-60)).quality, "stale")
        XCTAssertEqual(Observation(latitude: 91, longitude: 0, accuracy: 5, precise: true, captured: now).quality, "invalid")
        let moving = Observation(latitude: 0, longitude: 0, accuracy: 5, precise: true, captured: now, speed: 20, speedAccuracy: 1, course: 45, altitude: -20, verticalAccuracy: 5)
        XCTAssertEqual(moving.speedMps, 20); XCTAssertEqual(moving.courseDegrees, 45); XCTAssertEqual(moving.altitudeM, -20)
        let invalid = Observation(latitude: 0, longitude: 0, accuracy: 5, precise: true, captured: now, speed: -1, course: -1)
        XCTAssertNil(invalid.speedMps); XCTAssertNil(invalid.courseDegrees)
    }
    func testOfflineQueueRecoveryAckAndIsolation() async throws {
        let file = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString).appendingPathComponent("fixes.json")
        defer { try? FileManager.default.removeItem(at: file.deletingLastPathComponent()) }
        let q = try LocationQueue(file: file), a = try await q.begin(account: "A", trip: "trip")
        let point = Observation(latitude: 0, longitude: 0, accuracy: 5, precise: true, captured: Date())
        try await q.append(point, session: a.id, account: "A")
        do { try await q.append(point, session: a.id, account: "B"); XCTFail("cross-account write") } catch {}
        do { try await q.acknowledge([], session: a.id, account: "A", sent: [point.clientPointId]); XCTFail("partial ack") } catch {}
        let recovered = try LocationQueue(file: file)
        let before = await recovered.all(account: "A"); XCTAssertEqual(before[0].pending, [point])
        let other = await recovered.all(account: "B"); XCTAssertTrue(other.isEmpty)
        try await recovered.recoverAfterLaunch(); try await recovered.markStarted(a.id, account: "A")
        try await recovered.acknowledge([point.clientPointId], session: a.id, account: "A", sent: [point.clientPointId])
        let after = await recovered.all(account: "A"); XCTAssertTrue(after[0].closed); XCTAssertTrue(after[0].pending.isEmpty); XCTAssertEqual(after[0].points, [point])
    }
}
