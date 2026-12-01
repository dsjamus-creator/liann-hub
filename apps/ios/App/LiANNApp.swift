import SwiftUI
import WebKit
import LiANNCore

@MainActor final class AppModel: ObservableObject {
    let profile: AppProfile
    let api = AccountAPI()
    let web: WebShell
    var recorder: JourneyRecorder?
    @Published var account: AccountSession?
    @Published var trips: [(id: String, title: String)] = []
    @Published var selectedTrip = ""
    @Published var email = ""
    @Published var code = ""
    @Published var message = ""
    @Published var busy = false
    @Published var exportFile: URL?
    init() {
        let file = Bundle.main.url(forResource: "catalogue", withExtension: "json")!
        let profiles = try! JSONDecoder().decode([AppProfile].self, from: Data(contentsOf: file))
        profile = profiles.first { $0.id == Bundle.main.object(forInfoDictionaryKey: "LiANNAppID") as? String }!
        web = WebShell(profile: profile, fixture: ProcessInfo.processInfo.arguments.contains("--container-test"))
        if profile.location {
            do {
                let folder = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
                let queue = try LocationQueue(file: folder.appendingPathComponent("journey-locations-v1.json"))
                recorder = JourneyRecorder(api: api, queue: queue)
            } catch { message = "Journey storage could not be opened. Existing data has been retained; recording is unavailable." }
        }
        Task { await refreshAccount() }
    }
    func perform(_ action: @escaping () async throws -> Void) {
        guard !busy else { return }; busy = true
        Task { do { try await action() } catch { message = error.localizedDescription }; busy = false }
    }
    func refreshAccount() async {
        account = await api.session()
        guard profile.location, account != nil else { return }
        do {
            let result = try await api.call("/api/phrasepath/me")
            let list = result["trips"] as? [[String: Any]] ?? []
            trips = list.compactMap { row in guard let id = row["id"] as? String else { return nil }; return (id, row["title"] as? String ?? "Trip") }
            if !trips.contains(where: { $0.id == selectedTrip }) { selectedTrip = trips.first?.id ?? "" }
        } catch { message = error.localizedDescription }
    }
    func openApp(conversation: Bool = false) async throws {
        var path = profile.url.path
        if profile.location && !selectedTrip.isEmpty { path += "?trip=\(selectedTrip)" + (conversation ? "&conversation=1" : "") }
        let url = try await api.handoff(path); web.load(url)
    }
    func signOut() async throws {
        await recorder?.stop()
        try await api.clear(); account = nil; trips = []; selectedTrip = ""; code = ""
        await web.signOut(); message = "Signed out. Saved local observations and text are retained for their original account."
    }
}

@main struct LiANNApp: App {
    @StateObject private var model = AppModel()
    @Environment(\.scenePhase) private var phase
    var body: some Scene {
        WindowGroup {
            ContentView(model: model)
                .tint(Color(red: 0.19, green: 0.31, blue: 0.25))
                .onChange(of: phase) { value in if value == .active { model.web.foreground(); Task { await model.recorder?.flush() } } else { model.web.background() } }
        }
    }
}
struct ContentView: View {
    @ObservedObject var model: AppModel
    @ObservedObject var shell: WebShell
    @State private var tab = 0
    init(model: AppModel) { self.model = model; shell = model.web }
    var body: some View {
        TabView(selection: $tab) {
            NavigationStack {
                VStack(spacing: 0) {
                    if !shell.message.isEmpty { Text(shell.message).font(.footnote).padding().accessibilityIdentifier("web-message") }
                    WebContent(shell: shell).accessibilityIdentifier("app-web-content")
                }
                .navigationTitle(model.profile.name).navigationBarTitleDisplayMode(.inline)
                .toolbar { ToolbarItemGroup(placement: .navigationBarTrailing) {
                    Button { shell.view.goBack() } label: { Image(systemName: "chevron.backward") }.accessibilityLabel("Back")
                    Button { shell.view.reload() } label: { Image(systemName: "arrow.clockwise") }.accessibilityLabel("Reload")
                    if model.profile.id == "hub" { Button { shell.load(URL(string: "https://app.lwliann.com/#downloads")!) } label: { Image(systemName: "square.and.arrow.down") }.accessibilityLabel("Downloads") }
                } }
            }.tabItem { Label(model.profile.id == "hub" ? "Hub" : "App", systemImage: "square.grid.2x2") }.tag(0)
            if model.profile.location, let recorder = model.recorder {
                JourneyView(model: model, recorder: recorder, tab: $tab).tabItem { Label("Journey", systemImage: "location") }.tag(1)
            }
            if model.profile.nativeAccount {
                NavigationStack { Form {
                    if let account = model.account {
                        Section("LWL account") { Text(account.email); Button("Open signed-in app") { model.perform { try await model.openApp(); tab = 0 } }; Button("Sign out", role: .destructive) { model.perform { try await model.signOut() } } }
                    } else {
                        Section("Use your existing LWL account") {
                            TextField("Email", text: $model.email).textInputAutocapitalization(.never).keyboardType(.emailAddress).autocorrectionDisabled()
                            Button("Send email code") { model.perform { try await model.api.requestCode(model.email.trimmingCharacters(in: .whitespacesAndNewlines)); model.message = "Enter the code from your email." } }
                            TextField("Email code", text: $model.code).keyboardType(.numberPad).textContentType(.oneTimeCode)
                            Button("Sign in") { model.perform { try await model.api.verify(model.email.trimmingCharacters(in: .whitespacesAndNewlines), code: model.code); await model.refreshAccount(); try await model.openApp(); model.code = ""; tab = 0 } }
                        }
                        Section { Text("Use the email associated with your Google, Microsoft or email LWL account. The native email code verifies the same canonical account. Institutional sign-in and membership require separate verification.").font(.footnote) }
                    }
                    if !model.message.isEmpty { Text(model.message).accessibilityIdentifier("account-message") }
                }.disabled(model.busy).navigationTitle("Account") }.tabItem { Label("Account", systemImage: "person.crop.circle") }.tag(2)
            }
        }
        .sheet(isPresented: Binding(get: { shell.exportFile != nil || model.exportFile != nil }, set: { if !$0 { shell.exportFile = nil; model.exportFile = nil } })) { if let file = shell.exportFile ?? model.exportFile { ShareSheet(file: file) } }
    }
}
struct JourneyView: View {
    @ObservedObject var model: AppModel
    @ObservedObject var recorder: JourneyRecorder
    @Binding var tab: Int
    var body: some View {
        NavigationStack { Form {
            Section("Trip") {
                if model.account == nil { Text("Sign in from the Account tab to load your trips.") }
                Picker("Trip", selection: $model.selectedTrip) { ForEach(model.trips, id: \.id) { trip in Text(trip.title).tag(trip.id) } }.disabled(recorder.recording)
                Button("Refresh trips") { Task { await model.refreshAccount() } }.disabled(recorder.recording)
            }
            Section("Journey recording") {
                Text(recorder.status); if !recorder.accuracy.isEmpty { Text(recorder.accuracy).font(.footnote) }
                Text("\(recorder.queued) observations waiting to upload").font(.footnote)
                if recorder.starting { Button("Cancel starting", role: .cancel) { Task { await recorder.stop() } } }
                else if recorder.recording { Button("Stop recording", role: .destructive) { Task { await recorder.stop() } } }
                else { Button("Start recording") { Task { await recorder.start(trip: model.selectedTrip) } }.disabled(model.selectedTrip.isEmpty) }
                Button("Retry upload") { Task { await recorder.flush() } }
                Button("Export original observations") { model.perform { model.exportFile = try await recorder.export() } }
            }
            Section("Live conversation") {
                Text("Automatic language detection, two-way transcription and translation. No audio recording is saved. Completed text is private to this trip and the location you confirm.").font(.footnote)
                Button("Translate at this location") { model.perform { try await model.openApp(conversation: true); tab = 0 } }.disabled(model.selectedTrip.isEmpty)
            }
            Section { Text("Start recording while the app is open. iOS can continue an active journey in the background with its location indicator. Force-quitting, revoked permissions or a device restart can stop recording; reopen the app to check. Approximate fixes are retained as approximate observations.").font(.footnote) }
        }.navigationTitle("Journey") }
    }
}
