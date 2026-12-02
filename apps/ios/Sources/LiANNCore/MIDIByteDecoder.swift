import Foundation

public struct MIDIByteDecoder {
    private var running: UInt8?
    private var status: UInt8?
    private var data: [UInt8] = []
    private var sysex = false
    public init() {}
    public mutating func feed(_ bytes: [UInt8]) -> [[UInt8]] {
        var result: [[UInt8]] = []
        for byte in bytes {
            if byte >= 0xf8 { result.append([byte]); continue }
            if byte == 0xf0 { sysex = true; running = nil; status = nil; data = []; continue }
            if byte == 0xf7 { sysex = false; continue }
            if sysex { continue }
            if byte >= 0x80 {
                data = []; status = byte; running = byte < 0xf0 ? byte : nil
                if byte == 0xf6 { result.append([byte]); status = nil }
                continue
            }
            guard let current = status ?? running else { continue }
            let expected: Int
            if current < 0xf0 { expected = current & 0xf0 == 0xc0 || current & 0xf0 == 0xd0 ? 1 : 2 }
            else { expected = current == 0xf2 ? 2 : current == 0xf1 || current == 0xf3 ? 1 : 0 }
            guard expected > 0 else { continue }
            data.append(byte)
            if data.count == expected { result.append([current] + data); data = []; status = running }
        }
        return result
    }
}
