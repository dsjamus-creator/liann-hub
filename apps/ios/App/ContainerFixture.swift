#if DEBUG
import Foundation
import Network

/// A loopback-only HTTP origin gives the WebKit test its real persistent-storage semantics.
/// loadHTMLString is unsuitable: WebKit may assign it an opaque origin and reject localStorage.
final class ContainerFixture {
    private let listener: NWListener
    private let queue = DispatchQueue(label: "liann.ios.container-fixture")
    private let html: Data
    let url: URL
    init(profileID: String, title: String, ready: @escaping (Result<URL, Error>) -> Void) throws {
        let ids = ["hub", "phrasepath", "phrasepath-notes", "readreveal", "alongside", "polyflow", "pinyin-tiles", "pinyin-puzzle", "mahjong-tones"]
        let port = UInt16(62440 + (ids.firstIndex(of: profileID) ?? 0))
        url = URL(string: "http://localhost:\(port)/")!
        let parameters = NWParameters.tcp
        parameters.requiredLocalEndpoint = .hostPort(host: .ipv4(IPv4Address("127.0.0.1")!), port: NWEndpoint.Port(rawValue: port)!)
        parameters.allowLocalEndpointReuse = true
        listener = try NWListener(using: parameters)
        html = Data("""
        <!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <body style="background:#fbf5e5;color:#304f40;font:20px system-ui;padding:16px">
        <h1>\(title)</h1><p>iOS container test</p>
        <label>Test text<input aria-label="Test text" id="text" style="display:block;width:100%;font:inherit;margin:12px 0"></label>
        <button id="save" style="padding:12px">Save test text</button><button id="reset" style="padding:12px">Reset test text</button><p id="result" role="status"></p>
        <script>
        const text=document.getElementById('text'),result=document.getElementById('result');
        try{const saved=localStorage.getItem('ios-test');if(saved!==null){text.value=saved;result.textContent='Restored from this device'}}catch(e){result.textContent='Storage unavailable: '+e.name}
        document.getElementById('save').onclick=()=>{try{localStorage.setItem('ios-test',text.value);result.textContent='Saved on this device'}catch(e){result.textContent='Storage unavailable: '+e.name}};
        document.getElementById('reset').onclick=()=>{localStorage.removeItem('ios-test');text.value='';result.textContent=''};
        </script>
        """.utf8)
        listener.stateUpdateHandler = { [weak self] state in
            if case .ready = state, let self { ready(.success(self.url)) }
            if case .failed(let error) = state { ready(.failure(error)) }
        }
        listener.newConnectionHandler = { [weak self] connection in
            guard let self else { connection.cancel(); return }
            connection.start(queue: self.queue); self.read(connection)
        }
        listener.start(queue: queue)
    }
    private func read(_ connection: NWConnection, buffered: Data = Data()) {
        connection.receive(minimumIncompleteLength: 1, maximumLength: 16384) { [weak self] data, _, complete, error in
            guard let self else { connection.cancel(); return }
            var request = buffered; if let data { request.append(data) }
            guard error == nil, request.count <= 16384 else { connection.cancel(); return }
            if request.range(of: Data("\r\n\r\n".utf8)) == nil {
                if complete { connection.cancel() } else { self.read(connection, buffered: request) }; return
            }
            let isPage = String(data: request, encoding: .utf8)?.hasPrefix("GET / HTTP/") == true
            let body = isPage ? self.html : Data("Not found".utf8)
            var response = Data("HTTP/1.1 \(isPage ? "200 OK" : "404 Not Found")\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: \(body.count)\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n".utf8)
            response.append(body); connection.send(content: response, completion: .contentProcessed { _ in connection.cancel() })
        }
    }
    deinit { listener.cancel() }
}
#endif
