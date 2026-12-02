import Foundation
import CoreLocation
import Network
import UIKit
import LiANNCore

@MainActor final class JourneyRecorder: NSObject, ObservableObject, CLLocationManagerDelegate {
    @Published var recording = false
    @Published var starting = false
    @Published var status = "Recording is off."
    @Published var queued = 0
    @Published var accuracy: String = ""
    private let location = CLLocationManager()
    private let api: AccountAPI
    private let queue: LocationQueue
    private var batch: JourneyBatch?
    private var previous: Observation?
    private var captureWork: Task<Void, Never>?
    private var flushing = false
    private var ready = false
    private var startGeneration = 0
    private var timer: Timer?
    private let monitor = NWPathMonitor()
    init(api: AccountAPI, queue: LocationQueue) {
        self.api = api; self.queue = queue
        super.init(); location.delegate = self
        location.desiredAccuracy = kCLLocationAccuracyBest; location.distanceFilter = 20; location.activityType = .otherNavigation
        location.pausesLocationUpdatesAutomatically = false; location.showsBackgroundLocationIndicator = true
        monitor.pathUpdateHandler = { [weak self] p in if p.status == .satisfied { Task { @MainActor in await self?.flush() } } }
        monitor.start(queue: DispatchQueue(label: "liann.network"))
        Task { do { try await queue.recoverAfterLaunch(); ready = true; await flush() } catch { status = "Saved journey data could not be opened. Recording is stopped." } }
        timer = Timer.scheduledTimer(withTimeInterval: 20, repeats: true) { [weak self] _ in Task { @MainActor in await self?.flush() } }
    }
    func start(trip: String) async {
        guard ready, UIApplication.shared.applicationState == .active, !recording, !starting, let s = await api.session() else { status = "Sign in and start recording while the app is open."; return }
        guard location.authorizationStatus == .authorizedWhenInUse || location.authorizationStatus == .authorizedAlways else { location.requestWhenInUseAuthorization(); status = "Allow location access, then tap Start recording again."; return }
        startGeneration += 1; let run = startGeneration; starting = true
        defer { if run == startGeneration { starting = false } }
        do {
            await flush()
            let existing = await queue.all(account: s.account)
            guard !existing.contains(where: { !$0.ended }) else { throw NativeError.message("Upload the previous recording before starting another. Its data remains on this device.") }
            let b = try await queue.begin(account: s.account, trip: trip); batch = b
            // Start must be acknowledged online so browser and phone cannot both own a trip recording.
            _ = try await api.call("/api/phrasepath/trips/\(trip)/native/start", method: "POST", body: ["accountId": s.account, "sessionId": b.id, "build": "ios-0.1.0-test.1", "source": "ios_corelocation"], account: s.account)
            guard run == startGeneration, await api.session()?.account == s.account, UIApplication.shared.applicationState == .active else { try await queue.close(b.id, account: s.account); if batch?.id == b.id { batch = nil }; await flush(); return }
            try await queue.markStarted(b.id, account: s.account); batch = b; previous = nil
            location.allowsBackgroundLocationUpdates = true; location.startUpdatingLocation(); recording = true
            status = "Recording journey locations. Audio is never recorded."
        } catch { if run == startGeneration { let failure = error.localizedDescription; await stop(); status = failure } }
    }
    func stop() async {
        startGeneration += 1; starting = false
        location.stopUpdatingLocation(); location.allowsBackgroundLocationUpdates = false; recording = false
        await captureWork?.value; captureWork = nil
        if let b = batch { do { try await queue.close(b.id, account: b.account) } catch { status = "Could not close the recording. Queued locations are retained." } }
        batch = nil; previous = nil; status = "Recording stopped. Uploading saved observations when connected."; await flush()
    }
    func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        if recording && manager.authorizationStatus != .authorizedAlways && manager.authorizationStatus != .authorizedWhenInUse { Task { await stop() }; status = "Location permission changed; recording stopped." }
    }
    func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard recording, let b = batch else { return }
        let precise = manager.accuracyAuthorization == .fullAccuracy
        var observations: [Observation] = []
        for fix in locations {
            let observation = Observation(latitude: fix.coordinate.latitude, longitude: fix.coordinate.longitude, accuracy: fix.horizontalAccuracy, precise: precise, mock: fix.sourceInformation?.isSimulatedBySoftware ?? false, captured: fix.timestamp, previous: previous, speed: fix.speed, speedAccuracy: fix.speedAccuracy, course: fix.course, altitude: fix.altitude, verticalAccuracy: fix.verticalAccuracy)
            if observation.quality == "accepted" { previous = observation }
            accuracy = "\(precise ? "Precise" : "Approximate") · ±\(Int(max(0, fix.horizontalAccuracy))) m · \(fix.timestamp.formatted(date: .omitted, time: .standard))"
            observations.append(observation)
        }
        let preceding = captureWork
        captureWork = Task {
            await preceding?.value
            do { for observation in observations { try await queue.append(observation, session: b.id, account: b.account) }; Task { await flush() } }
            catch {
                if batch?.id == b.id {
                    location.stopUpdatingLocation(); recording = false
                    Task { await stop(); status = "Location storage failed. Recording stopped to protect your saved journey." }
                }
            }
        }
    }
    func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) { status = "Location unavailable. Previously saved observations are retained." }
    func flush() async {
        guard ready, !flushing, let account = await api.session()?.account else { return }; flushing = true
        let task = UIApplication.shared.beginBackgroundTask(withName: "Upload saved locations")
        defer { flushing = false; if task != .invalid { UIApplication.shared.endBackgroundTask(task) } }
        do {
            let batches = await queue.all(account: account)
            for var b in batches where !b.ended {
                guard await api.session()?.account == account else { return }
                if !b.started {
                    _ = try await api.call("/api/phrasepath/trips/\(b.trip)/native/start", method: "POST", body: ["accountId": account, "sessionId": b.id, "build": "ios-0.1.0-test.1", "source": "ios_corelocation"], account: account)
                    try await queue.markStarted(b.id, account: account)
                }
                while !b.pending.isEmpty {
                    let sent = Array(b.pending.prefix(50)), data = try JSONEncoder().encode(sent)
                    let out = try await api.call("/api/phrasepath/trips/\(b.trip)/native/\(b.id)/observations", method: "POST", body: ["accountId": account, "observations": try JSONSerialization.jsonObject(with: data)], account: account)
                    guard let ids = out["acknowledged"] as? [String] else { throw NativeError.message("The server did not acknowledge the observations.") }
                    try await queue.acknowledge(ids, session: b.id, account: account, sent: sent.map(\.clientPointId)); b.acknowledged.formUnion(ids)
                }
                if b.closed {
                    _ = try await api.call("/api/phrasepath/trips/\(b.trip)/native/\(b.id)/end", method: "POST", body: ["accountId": account], account: account)
                    try await queue.markEnded(b.id, account: account)
                }
            }
            let rows = await queue.all(account: account); queued = rows.reduce(0) { $0 + $1.pending.count }
        } catch { let rows = await queue.all(account: account); queued = rows.reduce(0) { $0 + $1.pending.count }; status = "\(queued) observations kept on this device. Retry upload when connected to the original account." }
    }
    func export() async throws -> URL {
        guard let account = await api.session()?.account else { throw NativeError.message("Sign in to export your own recordings.") }
        let rows = await queue.all(account: account), file = FileManager.default.temporaryDirectory.appendingPathComponent("PhrasePath-locations-\(UUID().uuidString).json")
        let encoder = JSONEncoder(); encoder.outputFormatting = [.prettyPrinted, .sortedKeys]
        try encoder.encode(rows).write(to: file, options: [.atomic, .completeFileProtection]); return file
    }
}
