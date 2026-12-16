// Een JSON-waarde zonder vast model. De app bewaart rijen zoals de web-app ze schreef: velden die de app niet
// kent (een foto bij een maaltijd, een merkteken van een toestel) blijven zo staan wanneer een rij opnieuw
// bewaard wordt.
import Foundation

enum JSON: Codable, Equatable, Sendable {
    case null
    case bool(Bool)
    case getal(Double)
    case tekst(String)
    case lijst([JSON])
    case object([String: JSON])

    init(from decoder: Decoder) throws {
        let c = try decoder.singleValueContainer()
        if c.decodeNil() { self = .null }
        else if let b = try? c.decode(Bool.self) { self = .bool(b) }
        else if let d = try? c.decode(Double.self) { self = .getal(d) }
        else if let s = try? c.decode(String.self) { self = .tekst(s) }
        else if let l = try? c.decode([JSON].self) { self = .lijst(l) }
        else { self = .object(try c.decode([String: JSON].self)) }
    }

    func encode(to encoder: Encoder) throws {
        var c = encoder.singleValueContainer()
        switch self {
        case .null: try c.encodeNil()
        case .bool(let b): try c.encode(b)
        case .getal(let d):
            // Hele getallen als geheel getal schrijven: de server eist dat voor herhalingen en setnummers.
            if d == d.rounded(), abs(d) < 1e15 { try c.encode(Int64(d)) } else { try c.encode(d) }
        case .tekst(let s): try c.encode(s)
        case .lijst(let l): try c.encode(l)
        case .object(let o): try c.encode(o)
        }
    }

    subscript(sleutel: String) -> JSON {
        get { if case .object(let o) = self { return o[sleutel] ?? .null }; return .null }
        set {
            var o: [String: JSON] = [:]
            if case .object(let bestaand) = self { o = bestaand }
            o[sleutel] = newValue
            self = .object(o)
        }
    }

    /// Een veld weghalen uit een object.
    mutating func wis(_ sleutel: String) { if case .object(var o) = self { o.removeValue(forKey: sleutel); self = .object(o) } }
    func heeft(_ sleutel: String) -> Bool { object?[sleutel] != nil }

    var tekst: String? { if case .tekst(let s) = self { return s }; return nil }
    var lijst: [JSON] { if case .lijst(let l) = self { return l }; return [] }
    var object: [String: JSON]? { if case .object(let o) = self { return o }; return nil }
    var isNull: Bool { self == .null }
    var bool: Bool? { if case .bool(let b) = self { return b }; return nil }

    /// Een getal, ook als het als tekst bewaard is ("76,5"): het dagboek van de web-app bewaart wat in het veld stond.
    var getal: Double? {
        switch self {
        case .getal(let d): return d
        case .tekst(let s):
            let schoon = s.trimmingCharacters(in: .whitespaces).replacingOccurrences(of: ",", with: ".")
            return schoon.isEmpty ? nil : Double(schoon)
        default: return nil
        }
    }

    /// Een id van een rij: een getal in de databank, soms als tekst.
    var idTekst: String? {
        switch self {
        case .getal(let d): return String(Int64(d))
        case .tekst(let s): return s
        default: return nil
        }
    }

    static func van(_ getal: Double?) -> JSON { getal.map { .getal($0) } ?? .null }
    static func van(_ tekst: String?) -> JSON { tekst.map { .tekst($0) } ?? .null }
}

extension JSON: ExpressibleByStringLiteral, ExpressibleByDictionaryLiteral, ExpressibleByArrayLiteral, ExpressibleByBooleanLiteral, ExpressibleByNilLiteral, ExpressibleByIntegerLiteral, ExpressibleByFloatLiteral {
    init(stringLiteral value: String) { self = .tekst(value) }
    init(dictionaryLiteral elements: (String, JSON)...) { self = .object(Dictionary(elements, uniquingKeysWith: { $1 })) }
    init(arrayLiteral elements: JSON...) { self = .lijst(elements) }
    init(booleanLiteral value: Bool) { self = .bool(value) }
    init(nilLiteral: ()) { self = .null }
    init(integerLiteral value: Int) { self = .getal(Double(value)) }
    init(floatLiteral value: Double) { self = .getal(value) }
}
