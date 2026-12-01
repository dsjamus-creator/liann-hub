import Foundation
import CoreMIDI
import WebKit
import LiANNCore

// PolyFlow's existing Web MIDI consumer receives native CoreMIDI input through this limited bridge.
// The bridge accepts no web commands, credentials, file paths or arbitrary JavaScript.
@MainActor final class MIDIAdapter {
    private weak var web: WKWebView?
    private var client = MIDIClientRef(), port = MIDIPortRef()
    private var visible = true
    private var connected = Set<MIDIEndpointRef>()
    private var decoders: [String: MIDIByteDecoder] = [:]
    static func install(configuration: WKWebViewConfiguration) {
        let js = """
        (()=>{if(location.origin!=='https://lwl-backend-mhgo.onrender.com'||!location.pathname.startsWith('/music-app/polyflow/'))return;
        const access=new EventTarget();access.inputs=new Map();access.outputs=new Map();access.sysexEnabled=false;
        const notify=(target,type,data)=>{const e=new Event(type);Object.defineProperties(e,Object.fromEntries(Object.entries(data).map(([k,v])=>[k,{value:v}])));target.dispatchEvent(e);target['on'+type]?.(e)};
        let lastPacket=null;window.__liannMIDIState=()=>lastPacket;
        Object.defineProperty(navigator,'requestMIDIAccess',{value:async(options={})=>{if(options.sysex)throw new DOMException('System exclusive messages are unavailable','NotSupportedError');try{const p=lastPacket||(parent!==window?parent.__liannMIDIState?.():null);if(p)window.__liannMIDI(p)}catch{}return access}});
        window.__liannMIDI=(packet)=>{if(!packet||!Array.isArray(packet.sources))return;lastPacket={sources:packet.sources};for(const frame of document.querySelectorAll('iframe')){try{frame.contentWindow.postMessage({liannMIDI:packet},location.origin)}catch{}}const ids=new Set(packet.sources.map(s=>s.id));for(const [id,input]of access.inputs){if(!ids.has(id)){input.state='disconnected';access.inputs.delete(id);notify(access,'statechange',{port:input})}}
        for(const s of packet.sources){if(!access.inputs.has(s.id)){const input=new EventTarget();Object.assign(input,{id:s.id,name:s.name,manufacturer:'CoreMIDI',type:'input',state:'connected',connection:'open',version:'1',open:async()=>input,close:async()=>input});access.inputs.set(s.id,input);notify(access,'statechange',{port:input})}}
        if(packet.messages){const input=access.inputs.get(packet.id);if(input)for(const bytes of packet.messages)notify(input,'midimessage',{data:new Uint8Array(bytes),receivedTime:performance.now()})}};
        window.addEventListener('message',e=>{if(e.origin===location.origin&&e.source===parent&&e.data?.liannMIDI)window.__liannMIDI(e.data.liannMIDI)});
        })();
        """
        configuration.userContentController.addUserScript(WKUserScript(source: js, injectionTime: .atDocumentStart, forMainFrameOnly: false))
    }
    init(web: WKWebView) {
        self.web = web
        MIDIClientCreateWithBlock("LiANN PolyFlow" as CFString, &client) { [weak self] _ in Task { @MainActor in self?.connect() } }
        MIDIInputPortCreateWithBlock(client, "Piano input" as CFString, &port) { [weak self] packets, source in
            let id = String(UInt(bitPattern: source)); var bytes: [UInt8] = []
            var pointer = UnsafeRawPointer(packets).advanced(by: MemoryLayout<MIDIPacketList>.offset(of: \.packet)!).assumingMemoryBound(to: MIDIPacket.self)
            for _ in 0..<packets.pointee.numPackets {
                let packet = pointer.pointee
                let payload = UnsafeRawPointer(pointer).advanced(by: MemoryLayout<MIDIPacket>.offset(of: \.data)!).assumingMemoryBound(to: UInt8.self)
                bytes += UnsafeBufferPointer(start: payload, count: Int(packet.length))
                pointer = UnsafePointer(MIDIPacketNext(pointer))
            }
            let captured = bytes
            Task { @MainActor in self?.send(id: id, bytes: captured) }
        }
        connect()
    }
    func setVisible(_ value: Bool) { visible = value; if value { connect() } }
    private func sources() -> [[String: String]] {
        (0..<MIDIGetNumberOfSources()).map { index in let endpoint = MIDIGetSource(index); var title: Unmanaged<CFString>?; MIDIObjectGetStringProperty(endpoint, kMIDIPropertyDisplayName, &title); return ["id": String(endpoint), "name": title?.takeRetainedValue() as String? ?? "MIDI input"] }
    }
    func connect() {
        for index in 0..<MIDIGetNumberOfSources() { let endpoint = MIDIGetSource(index); if connected.insert(endpoint).inserted { MIDIPortConnectSource(port, endpoint, UnsafeMutableRawPointer(bitPattern: Int(endpoint))) } }
        send(id: "", bytes: nil)
    }
    private func send(id: String, bytes: [UInt8]?) {
        guard visible, let web, let url = web.url, WebPolicy.sameOrigin(url, WebPolicy.backend), url.path.hasPrefix("/music-app/polyflow/") else { return }
        var packet: [String: Any] = ["sources": sources(), "id": id]
        if let bytes { var decoder = decoders[id] ?? MIDIByteDecoder(); packet["messages"] = decoder.feed(bytes); decoders[id] = decoder }
        guard let data = try? JSONSerialization.data(withJSONObject: packet), let value = String(data: data, encoding: .utf8) else { return }
        web.evaluateJavaScript("window.__liannMIDI?.(\(value))", completionHandler: nil)
    }
    deinit { if port != 0 { MIDIPortDispose(port) }; if client != 0 { MIDIClientDispose(client) } }
}
