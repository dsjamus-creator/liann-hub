import SwiftUI
import WebKit
import LiANNCore

@MainActor final class WebShell: NSObject, ObservableObject, WKNavigationDelegate, WKUIDelegate, WKDownloadDelegate {
    let profile: AppProfile
    let view: WKWebView
    @Published var message = ""
    @Published var exportFile: URL?
    private var downloadFiles: [ObjectIdentifier: URL] = [:]
    private var visible = true
    private let fixture: Bool
    #if DEBUG
    private var fixtureServer: ContainerFixture?
    #endif
    private var resumeURL: URL?
    private var midi: MIDIAdapter?
    init(profile: AppProfile, fixture: Bool = false) {
        self.profile = profile
        #if DEBUG
        self.fixture = fixture
        #else
        self.fixture = false
        #endif
        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = .default()
        configuration.allowsInlineMediaPlayback = true
        configuration.mediaTypesRequiringUserActionForPlayback = [.audio, .video]
        if profile.midi { MIDIAdapter.install(configuration: configuration) }
        view = WKWebView(frame: .zero, configuration: configuration)
        super.init(); view.navigationDelegate = self; view.uiDelegate = self
        view.allowsBackForwardNavigationGestures = true
        if #available(iOS 16.4, *) { view.isInspectable = false }
        if profile.midi { midi = MIDIAdapter(web: view) }
        if self.fixture {
            #if DEBUG
            do {
                fixtureServer = try ContainerFixture(profileID: profile.id, title: profile.name) { [weak self] result in
                    Task { @MainActor in
                        switch result {
                        case .success(let url): self?.view.load(URLRequest(url: url))
                        case .failure: self?.message = "The isolated test page could not start."
                        }
                    }
                }
            } catch { message = "The isolated test page could not start." }
            #endif
        } else { load(profile.url) }
    }
    func load(_ url: URL) { guard WebPolicy.navigation(url, profile: profile) else { message = "This address is outside this app."; return }; message = ""; view.load(URLRequest(url: url)) }
    func background() {
        visible = false
        view.setMicrophoneCaptureState(.none) {}
        view.setCameraCaptureState(.none) {}
        view.evaluateJavaScript("window.dispatchEvent(new Event('phrasepath-native-background'));document.querySelectorAll('audio,video').forEach(v=>v.pause());", completionHandler: nil)
        midi?.setVisible(false)
    }
    func foreground() { visible = true; midi?.setVisible(true) }
    func signOut() async {
        background()
        // Invalidate this app's web authentication, retaining its IndexedDB outbox and user documents.
        let cookies = await view.configuration.websiteDataStore.httpCookieStore.allCookies()
        for cookie in cookies { await view.configuration.websiteDataStore.httpCookieStore.deleteCookie(cookie) }
        load(profile.url); foreground()
    }
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url else { decisionHandler(.cancel); return }
        #if DEBUG
        if fixture, let local = fixtureServer?.url, url.scheme == "http", url.host == "localhost", url.port == local.port, url.path == "/" { decisionHandler(.allow); return }
        #endif
        if action.shouldPerformDownload { decisionHandler(.download); return }
        if action.targetFrame?.isMainFrame == false { decisionHandler(.allow); return }
        if WebPolicy.navigation(url, profile: profile) { decisionHandler(.allow) }
        else { decisionHandler(.cancel); if url.scheme == "https" || url.scheme == "mailto" { UIApplication.shared.open(url) } }
    }
    func webView(_ webView: WKWebView, decidePolicyFor response: WKNavigationResponse, decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) { decisionHandler(response.canShowMIMEType ? .allow : .download) }
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) { if (error as NSError).code != NSURLErrorCancelled { message = "Could not open the app. Check your connection and tap Reload. Saved local data is retained." } }
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) { midi?.connect() }
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = action.request.url { if WebPolicy.navigation(url, profile: profile) { load(url) } else if url.scheme == "https" { UIApplication.shared.open(url) } }; return nil
    }
    func webView(_ webView: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin, initiatedByFrame frame: WKFrameInfo, type: WKMediaCaptureType, decisionHandler: @escaping (WKPermissionDecision) -> Void) {
        let video = type != .microphone
        let allowed = origin.protocol == "https" && origin.host == WebPolicy.backend.host && (origin.port == 0 || origin.port == 443) && WebPolicy.navigation(webView.url ?? profile.url, profile: profile) && WebPolicy.media(frame.request.url, profile: profile, mainFrame: frame.isMainFrame, visible: visible && UIApplication.shared.applicationState == .active, video: video)
        decisionHandler(allowed ? .prompt : .deny)
    }
    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) { self.message = message; completionHandler() }
    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        guard let root = view.window?.rootViewController else { completionHandler(false); return }
        let alert = UIAlertController(title: profile.name, message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "Cancel", style: .cancel) { _ in completionHandler(false) }); alert.addAction(UIAlertAction(title: "Confirm", style: .default) { _ in completionHandler(true) }); root.present(alert, animated: true)
    }
    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) { download.delegate = self }
    func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) { download.delegate = self }
    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename: String, completionHandler: @escaping (URL?) -> Void) {
        let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        do { try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true); let file = folder.appendingPathComponent((suggestedFilename as NSString).lastPathComponent); downloadFiles[ObjectIdentifier(download)] = file; completionHandler(file) } catch { completionHandler(nil); message = "The export could not be saved." }
    }
    func downloadDidFinish(_ download: WKDownload) { exportFile = downloadFiles.removeValue(forKey: ObjectIdentifier(download)) }
    func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) { downloadFiles.removeValue(forKey: ObjectIdentifier(download)); message = "Download failed. Retry when connected." }
}
struct WebContent: UIViewRepresentable {
    @ObservedObject var shell: WebShell
    func makeUIView(context: Context) -> WKWebView { shell.view }
    func updateUIView(_ uiView: WKWebView, context: Context) {}
}
struct ShareSheet: UIViewControllerRepresentable {
    let file: URL
    func makeUIViewController(context: Context) -> UIActivityViewController { UIActivityViewController(activityItems: [file], applicationActivities: nil) }
    func updateUIViewController(_ controller: UIActivityViewController, context: Context) {}
}
