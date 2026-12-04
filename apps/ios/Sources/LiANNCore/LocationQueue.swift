import Foundation

public struct JourneyBatch: Codable, Identifiable, Equatable {
    public let id: String
    public let account: String
    public let trip: String
    public var started = false
    public var closed = false
    public var ended = false
    public var points: [Observation] = []
    public var acknowledged: Set<String> = []
    public init(account: String, trip: String) { id = UUID().uuidString.lowercased(); self.account = account; self.trip = trip }
    public var pending: [Observation] { points.filter { !acknowledged.contains($0.clientPointId) } }
}

// A single actor serializes every mutation. Commit to an atomic protected file before acknowledging a fix.
// Points remain exportable after upload; only an explicit acknowledged ID marks a point uploaded.
public actor LocationQueue {
    private let file: URL
    private var rows: [JourneyBatch]
    public init(file: URL) throws {
        self.file = file
        rows = FileManager.default.fileExists(atPath: file.path) ? try JSONDecoder().decode([JourneyBatch].self, from: Data(contentsOf: file)) : []
    }
    private func commit(_ next: [JourneyBatch]) throws {
        try FileManager.default.createDirectory(at: file.deletingLastPathComponent(), withIntermediateDirectories: true)
        let data = try JSONEncoder().encode(next)
        #if os(iOS)
        try data.write(to: file, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
        var value = URLResourceValues(); value.isExcludedFromBackup = true; var url = file; try url.setResourceValues(value)
        #else
        try data.write(to: file, options: .atomic)
        #endif
        rows = next
    }
    public func all(account: String) -> [JourneyBatch] { rows.filter { $0.account == account } }
    public func begin(account: String, trip: String) throws -> JourneyBatch {
        let batch = JourneyBatch(account: account, trip: trip); try commit(rows + [batch]); return batch
    }
    public func append(_ point: Observation, session: String, account: String) throws {
        var next = rows; guard let i = next.firstIndex(where: { $0.id == session && $0.account == account && !$0.closed }) else { throw QueueError.wrongSession }
        guard !next[i].points.contains(where: { $0.clientPointId == point.clientPointId }) else { return }
        next[i].points.append(point); try commit(next)
    }
    public func markStarted(_ session: String, account: String) throws { try mutate(session, account: account) { $0.started = true } }
    public func close(_ session: String, account: String) throws { try mutate(session, account: account) { $0.closed = true } }
    public func markEnded(_ session: String, account: String) throws { try mutate(session, account: account) { $0.ended = true } }
    public func recoverAfterLaunch() throws {
        var next = rows; for i in next.indices { next[i].closed = true }; try commit(next)
    }
    public func acknowledge(_ ids: [String], session: String, account: String, sent: [String]) throws {
        guard Set(ids) == Set(sent), ids.count == Set(ids).count else { throw QueueError.incompleteAcknowledgement }
        try mutate(session, account: account) { row in row.acknowledged.formUnion(ids.filter { id in row.points.contains { $0.clientPointId == id } }) }
    }
    private func mutate(_ session: String, account: String, _ change: (inout JourneyBatch) -> Void) throws {
        var next = rows; guard let i = next.firstIndex(where: { $0.id == session && $0.account == account }) else { throw QueueError.wrongSession }
        change(&next[i]); try commit(next)
    }
    public enum QueueError: Error { case wrongSession, incompleteAcknowledgement }
}
