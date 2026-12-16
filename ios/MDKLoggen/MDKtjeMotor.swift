// De motor van het MDK'tje: tekent de SVG-tekst van een stand (MDKtjeTekening.swift) met de stijl en de bewegingen
// van de web-app (mdktje.css, letterlijk in MDKtjeGegevens.swift). Geen webview: de app leest zelf het kleine stuk
// SVG en CSS dat het figuurtje gebruikt en tekent het met Core Graphics.
//  - SVG: g, path, rect, circle, ellipse; transform, de klassen en een inline stijl
//  - CSS: klassen, afstammelingen, :nth-child en :nth-of-type; vulling, lijn, dekking, transform(-origin),
//    animation (met vertraging, richting en vulling), @keyframes met transform, opacity en stroke-dashoffset
// "Minder beweging" (de @media-regel onderaan mdktje.css) zit in `teken(... stil:)`.
import Foundation
import CoreGraphics

struct MDKtjeKleur: Equatable {
    var r: CGFloat, g: CGFloat, b: CGFloat
    init?(_ tekst: String) {
        let t = tekst.trimmingCharacters(in: .whitespaces)
        guard t.hasPrefix("#"), t.count == 7, let n = UInt32(t.dropFirst(), radix: 16) else { return nil }
        r = CGFloat((n >> 16) & 0xff) / 255; g = CGFloat((n >> 8) & 0xff) / 255; b = CGFloat(n & 0xff) / 255
    }
    var cg: CGColor { CGColor(srgbRed: r, green: g, blue: b, alpha: 1) }
}

/// Eén stap van een CSS-transform.
enum MDKtjeFunctie: Equatable {
    case verplaats(CGFloat, CGFloat)
    case draai(CGFloat)            // graden
    case schaal(CGFloat, CGFloat)
    case scheefY(CGFloat)          // graden

    var soort: Int { switch self { case .verplaats: return 0; case .draai: return 1; case .schaal: return 2; case .scheefY: return 3 } }

    func pasToe(_ c: CGContext) {
        switch self {
        case .verplaats(let x, let y): c.translateBy(x: x, y: y)
        case .draai(let g): c.rotate(by: g * .pi / 180)
        case .schaal(let x, let y): c.scaleBy(x: x, y: y)
        case .scheefY(let g): c.concatenate(CGAffineTransform(a: 1, b: tan(g * .pi / 180), c: 0, d: 1, tx: 0, ty: 0))
        }
    }
    static func tussen(_ a: MDKtjeFunctie, _ b: MDKtjeFunctie, _ t: CGFloat) -> MDKtjeFunctie {
        func m(_ x: CGFloat, _ y: CGFloat) -> CGFloat { x + (y - x) * t }
        switch (a, b) {
        case (.verplaats(let ax, let ay), .verplaats(let bx, let by)): return .verplaats(m(ax, bx), m(ay, by))
        case (.draai(let x), .draai(let y)): return .draai(m(x, y))
        case (.schaal(let ax, let ay), .schaal(let bx, let by)): return .schaal(m(ax, bx), m(ay, by))
        case (.scheefY(let x), .scheefY(let y)): return .scheefY(m(x, y))
        default: return t < 0.5 ? a : b
        }
    }
    /// Twee lijsten mengen. Zelfde opbouw: stap per stap. Anders: beide herleid tot verplaatsen, draaien, schalen.
    static func meng(_ a: [MDKtjeFunctie], _ b: [MDKtjeFunctie], _ t: CGFloat) -> [MDKtjeFunctie] {
        if a.count == b.count, zip(a, b).allSatisfy({ $0.soort == $1.soort }) { return zip(a, b).map { tussen($0, $1, t) } }
        return zip(herleid(a), herleid(b)).map { tussen($0, $1, t) }
    }
    private static func herleid(_ lijst: [MDKtjeFunctie]) -> [MDKtjeFunctie] {
        var x: CGFloat = 0, y: CGFloat = 0, g: CGFloat = 0, sx: CGFloat = 1, sy: CGFloat = 1, k: CGFloat = 0
        for f in lijst {
            switch f {
            case .verplaats(let a, let b): x += a; y += b
            case .draai(let a): g += a
            case .schaal(let a, let b): sx *= a; sy *= b
            case .scheefY(let a): k += a
            }
        }
        return [.verplaats(x, y), .draai(g), .schaal(sx, sy), .scheefY(k)]
    }
}

/// Hulpjes om CSS-waarden te lezen.
enum MDKtjeCSS {
    /// Het einde van het haakje dat op `open` begint (de plaats van de sluitende haak).
    static func sluit(_ t: [Character], _ open: Int) -> Int {
        var diep = 0, i = open
        while i < t.count {
            if t[i] == "(" { diep += 1 } else if t[i] == ")" { diep -= 1; if diep == 0 { return i } }
            i += 1
        }
        return t.count - 1
    }
    /// Splitsen op een teken, maar niet binnen haakjes.
    static func splits(_ tekst: String, op teken: Character) -> [String] {
        var delen: [String] = [], nu = "", diep = 0
        for c in tekst {
            if c == "(" { diep += 1 } else if c == ")" { diep -= 1 }
            if c == teken && diep == 0 { delen.append(nu); nu = "" } else { nu.append(c) }
        }
        delen.append(nu)
        return delen
    }
    /// var(--naam, standaard) vervangen door de waarde van de variabele.
    static func vervangVars(_ tekst: String, _ vars: [String: String]) -> String {
        var uit = tekst, rondes = 0
        while let plek = uit.range(of: "var("), rondes < 20 {
            rondes += 1
            let t = Array(uit), begin = uit.distance(from: uit.startIndex, to: plek.lowerBound), open = begin + 3, eind = sluit(t, open)
            let binnen = String(t[(open + 1)..<eind]), delen = splits(binnen, op: ",")
            let naam = delen[0].trimmingCharacters(in: .whitespaces)
            let standaard = delen.count > 1 ? delen.dropFirst().joined(separator: ",").trimmingCharacters(in: .whitespaces) : ""
            uit = String(t[0..<begin]) + (vars[naam] ?? standaard) + String(t[(eind + 1)...])
        }
        return uit
    }
    /// Een getal met of zonder eenheid (px, deg, s), of een eenvoudige calc(a*b) of calc(a + b).
    static func getal(_ tekst: String) -> CGFloat {
        var t = tekst.trimmingCharacters(in: .whitespaces)
        while t.hasPrefix("calc(") && t.hasSuffix(")") { t = String(t.dropFirst(5).dropLast()) }
        var som: CGFloat = 0
        for term in t.components(separatedBy: " + ") {
            var product: CGFloat = 1
            for factor in term.split(separator: "*") { product *= kaal(String(factor)) }
            som += product
        }
        return som
    }
    private static func kaal(_ tekst: String) -> CGFloat {
        var t = tekst.trimmingCharacters(in: .whitespaces)
        if t.hasPrefix("calc(") || t.hasPrefix("(") { return getal(t.hasPrefix("(") ? String(t.dropFirst().dropLast()) : t) }
        for eenheid in ["deg", "px", "ms", "s", "%"] where t.hasSuffix(eenheid) { t = String(t.dropLast(eenheid.count)); break }
        if t.hasPrefix(".") { t = "0" + t } else if t.hasPrefix("-.") { t = "-0" + t.dropFirst() }
        return CGFloat(Double(t) ?? 0)
    }
    /// Een tijd in seconden ("3.6s", ".46s", "-1.2s").
    static func tijd(_ tekst: String) -> Double? {
        let t = tekst.trimmingCharacters(in: .whitespaces)
        guard t.hasSuffix("s"), !t.hasSuffix("ms") else { return nil }
        var kern = String(t.dropLast())
        if kern.hasPrefix(".") { kern = "0" + kern } else if kern.hasPrefix("-.") { kern = "-0" + kern.dropFirst() }
        return Double(kern)
    }
    /// Een transform als lijst van stappen. `none` of leeg geeft een lege lijst.
    static func transform(_ tekst: String) -> [MDKtjeFunctie] {
        let t = Array(tekst.trimmingCharacters(in: .whitespaces))
        var uit: [MDKtjeFunctie] = [], i = 0
        while i < t.count {
            guard let open = t[i...].firstIndex(of: "(") else { break }
            let naam = String(t[i..<open]).trimmingCharacters(in: .whitespaces), eind = sluit(t, open)
            let binnen = String(t[(open + 1)..<eind])
            // In een SVG-attribuut staan de waarden met een spatie ertussen, in CSS met een komma.
            let delen = binnen.contains(",") || binnen.contains("calc(") ? splits(binnen, op: ",") : binnen.split(separator: " ").map(String.init)
            let w = delen.map(getal)
            switch naam {
            case "translate": uit.append(.verplaats(w.first ?? 0, w.count > 1 ? w[1] : 0))
            case "translateX": uit.append(.verplaats(w.first ?? 0, 0))
            case "translateY": uit.append(.verplaats(0, w.first ?? 0))
            case "scale": uit.append(.schaal(w.first ?? 1, w.count > 1 ? w[1] : (w.first ?? 1)))
            case "scaleX": uit.append(.schaal(w.first ?? 1, 1))
            case "scaleY": uit.append(.schaal(1, w.first ?? 1))
            case "rotate": uit.append(.draai(w.first ?? 0))
            case "skewY": uit.append(.scheefY(w.first ?? 0))
            default: break
            }
            i = eind + 1
        }
        return uit
    }
}

/// Het verloop van een beweging tussen twee sleutelbeelden (animation-timing-function).
struct MDKtjeCurve: Equatable {
    var x1: Double, y1: Double, x2: Double, y2: Double
    var lineair = false
    static let ease = MDKtjeCurve(x1: 0.25, y1: 0.1, x2: 0.25, y2: 1)
    static let lijn = MDKtjeCurve(x1: 0, y1: 0, x2: 1, y2: 1, lineair: true)
    init(x1: Double, y1: Double, x2: Double, y2: Double, lineair: Bool = false) { self.x1 = x1; self.y1 = y1; self.x2 = x2; self.y2 = y2; self.lineair = lineair }
    init?(_ tekst: String) {
        switch tekst {
        case "ease": self = .ease
        case "linear": self = .lijn
        case "ease-in": self.init(x1: 0.42, y1: 0, x2: 1, y2: 1)
        case "ease-out": self.init(x1: 0, y1: 0, x2: 0.58, y2: 1)
        case "ease-in-out": self.init(x1: 0.42, y1: 0, x2: 0.58, y2: 1)
        default:
            guard tekst.hasPrefix("cubic-bezier("), tekst.hasSuffix(")") else { return nil }
            let w = tekst.dropFirst(13).dropLast().split(separator: ",").map { Double(MDKtjeCSS.getal(String($0))) }
            guard w.count == 4 else { return nil }
            self.init(x1: w[0], y1: w[1], x2: w[2], y2: w[3])
        }
    }
    func waarde(_ x: Double) -> Double {
        if lineair || x <= 0 || x >= 1 { return min(1, max(0, x)) }
        func bez(_ t: Double, _ a: Double, _ b: Double) -> Double { let u = 1 - t; return 3 * u * u * t * a + 3 * u * t * t * b + t * t * t }
        var laag = 0.0, hoog = 1.0, t = x
        for _ in 0..<24 {
            let nu = bez(t, x1, x2)
            if abs(nu - x) < 1e-5 { break }
            if nu < x { laag = t } else { hoog = t }
            t = (laag + hoog) / 2
        }
        return bez(t, y1, y2)
    }
}

/// Eén lopende animatie op één element: de sleutelbeelden met de variabelen van dat element al ingevuld.
final class MDKtjeAnimatie {
    enum Richting { case gewoon, omgekeerd, heenEnWeer, weerEnHeen }
    struct Stand { var transform: [MDKtjeFunctie]?; var dekking: CGFloat?; var streep: CGFloat? }

    let duur: Double, vertraging: Double, curve: MDKtjeCurve, oneindig: Bool, richting: Richting, beide: Bool
    private var transformen: [(Double, [MDKtjeFunctie])] = []
    private var dekkingen: [(Double, CGFloat)] = []
    private var strepen: [(Double, CGFloat)] = []

    init(sleutelbeelden: String, vars: [String: String], duur: Double, vertraging: Double, curve: MDKtjeCurve, oneindig: Bool, richting: Richting, beide: Bool,
         basisTransform: [MDKtjeFunctie], basisDekking: CGFloat) {
        self.duur = max(0.001, duur); self.vertraging = vertraging; self.curve = curve; self.oneindig = oneindig; self.richting = richting; self.beide = beide
        let t = Array(MDKtjeCSS.vervangVars(sleutelbeelden, vars))
        var i = 0
        while i < t.count {
            guard let open = t[i...].firstIndex(of: "{"), let dicht = t[open...].firstIndex(of: "}") else { break }
            let plekken: [Double] = String(t[i..<open]).split(separator: ",").compactMap {
                let s = $0.trimmingCharacters(in: .whitespaces)
                if s == "from" { return 0 }
                if s == "to" { return 1 }
                return s.hasSuffix("%") ? (Double(s.dropLast()) ?? 0) / 100 : nil
            }
            for decl in MDKtjeCSS.splits(String(t[(open + 1)..<dicht]), op: ";") {
                guard let dubbel = decl.firstIndex(of: ":") else { continue }
                let naam = decl[..<dubbel].trimmingCharacters(in: .whitespaces), waarde = decl[decl.index(after: dubbel)...].trimmingCharacters(in: .whitespaces)
                for p in plekken {
                    switch naam {
                    case "transform": transformen.append((p, MDKtjeCSS.transform(waarde)))
                    case "opacity": dekkingen.append((p, MDKtjeCSS.getal(waarde)))
                    case "stroke-dashoffset": strepen.append((p, MDKtjeCSS.getal(waarde)))
                    default: break
                    }
                }
            }
            i = dicht + 1
        }
        // Ontbreekt het begin of het einde, dan telt daar de gewone stijl van het element.
        func vulAan<W>(_ lijst: inout [(Double, W)], _ basis: W) {
            guard !lijst.isEmpty else { return }
            lijst.sort { $0.0 < $1.0 }
            if lijst[0].0 > 0 { lijst.insert((0, basis), at: 0) }
            if lijst[lijst.count - 1].0 < 1 { lijst.append((1, basis)) }
        }
        vulAan(&transformen, basisTransform); vulAan(&dekkingen, basisDekking); vulAan(&strepen, 0)
    }

    /// Waar de animatie staat op tijdstip `t` (seconden sinds het beeld er staat). nil = de gewone stijl geldt.
    func stand(op t: Double) -> Stand? {
        let lokaal = t - vertraging
        var deel: Double, beurt = 0.0
        if lokaal < 0 { guard beide else { return nil }; deel = 0 }
        else if oneindig { beurt = (lokaal / duur).rounded(.down); deel = lokaal / duur - beurt }
        else if lokaal >= duur { guard beide else { return nil }; deel = 1 }
        else { deel = lokaal / duur }
        let oneven = Int(beurt) % 2 == 1
        switch richting {
        case .gewoon: break
        case .omgekeerd: deel = 1 - deel
        case .heenEnWeer: if oneven { deel = 1 - deel }
        case .weerEnHeen: if !oneven { deel = 1 - deel }
        }
        return Stand(transform: waarde(transformen, deel) { MDKtjeFunctie.meng($0, $1, CGFloat($2)) },
                     dekking: waarde(dekkingen, deel) { $0 + ($1 - $0) * CGFloat($2) },
                     streep: waarde(strepen, deel) { $0 + ($1 - $0) * CGFloat($2) })
    }
    private func waarde<W>(_ lijst: [(Double, W)], _ p: Double, _ meng: (W, W, Double) -> W) -> W? {
        guard !lijst.isEmpty else { return nil }
        // Het laatste sleutelbeeld op of voor p, en het eerste erna.
        var i = 0
        while i + 1 < lijst.count && lijst[i + 1].0 <= p { i += 1 }
        if i + 1 >= lijst.count { return lijst[i].1 }
        let a = lijst[i], b = lijst[i + 1], lengte = b.0 - a.0
        if lengte <= 0 { return b.1 }
        return meng(a.1, b.1, curve.waarde((p - a.0) / lengte))
    }
}

/// Het stijlblad: de regels en de sleutelbeelden uit mdktje.css.
final class MDKtjeStijlblad {
    struct Deel { var soort: String?; var klassen: [String] = []; var nthKind: Int?; var nthSoort: Int? }
    struct Regel { var keten: [Deel]; var gewicht: Int; var volgorde: Int; var decls: [(String, String)] }
    private(set) var regels: [Regel] = []
    private(set) var sleutelbeelden: [String: String] = [:]

    static let gedeeld = MDKtjeStijlblad(css: MDKtjeGegevens.css)

    init(css bron: String) {
        // Commentaar weg.
        var css = "", rest = Substring(bron)
        while let begin = rest.range(of: "/*") {
            css += rest[..<begin.lowerBound]
            guard let eind = rest[begin.upperBound...].range(of: "*/") else { rest = ""; break }
            rest = rest[eind.upperBound...]
        }
        css += rest
        let t = Array(css)
        var i = 0, volgorde = 0
        func blokEinde(_ open: Int) -> Int {
            var diep = 0, j = open
            while j < t.count { if t[j] == "{" { diep += 1 } else if t[j] == "}" { diep -= 1; if diep == 0 { return j } }; j += 1 }
            return t.count - 1
        }
        while i < t.count {
            guard let open = t[i...].firstIndex(of: "{") else { break }
            let kop = String(t[i..<open]).trimmingCharacters(in: .whitespacesAndNewlines), eind = blokEinde(open)
            let binnen = String(t[(open + 1)..<eind])
            i = eind + 1
            if kop.hasPrefix("@keyframes") { sleutelbeelden[kop.dropFirst(10).trimmingCharacters(in: .whitespaces)] = binnen; continue }
            if kop.hasPrefix("@") { continue }   // @media (minder beweging): zit in de tekenaar
            let decls = Self.decls(binnen)
            for selector in kop.split(separator: ",") {
                let keten = selector.split(whereSeparator: { $0 == " " || $0 == "\n" }).map { Self.deel(String($0)) }
                guard !keten.isEmpty else { continue }
                let gewicht = keten.reduce(0) { $0 + ($1.klassen.count + ($1.nthKind == nil ? 0 : 1) + ($1.nthSoort == nil ? 0 : 1)) * 100 + ($1.soort == nil ? 0 : 1) }
                regels.append(Regel(keten: keten, gewicht: gewicht, volgorde: volgorde, decls: decls)); volgorde += 1
            }
        }
    }
    static func decls(_ tekst: String) -> [(String, String)] {
        MDKtjeCSS.splits(tekst, op: ";").compactMap { decl in
            guard let dubbel = decl.firstIndex(of: ":") else { return nil }
            let naam = decl[..<dubbel].trimmingCharacters(in: .whitespacesAndNewlines), waarde = decl[decl.index(after: dubbel)...].trimmingCharacters(in: .whitespacesAndNewlines)
            return naam.isEmpty ? nil : (naam, waarde.replacingOccurrences(of: "!important", with: "").trimmingCharacters(in: .whitespaces))
        }
    }
    private static func deel(_ tekst: String) -> Deel {
        var deel = Deel()
        let t = Array(tekst)
        var i = 0, soort = ""
        while i < t.count, t[i] != ".", t[i] != ":" { soort.append(t[i]); i += 1 }
        if !soort.isEmpty && soort != "*" { deel.soort = soort }
        while i < t.count {
            let teken = t[i]; i += 1
            var woord = ""
            while i < t.count, t[i] != ".", t[i] != ":" { woord.append(t[i]); i += 1 }
            if teken == "." { deel.klassen.append(woord) }
            else if woord.hasPrefix("nth-child("), let n = Int(woord.dropFirst(10).dropLast()) { deel.nthKind = n }
            else if woord.hasPrefix("nth-of-type("), let n = Int(woord.dropFirst(12).dropLast()) { deel.nthSoort = n }
        }
        return deel
    }
}

/// Eén element van de tekening.
final class MDKtjeKnoop {
    let soort: String
    let klassen: [String]
    let attr: [String: String]
    var kinderen: [MDKtjeKnoop] = []
    weak var ouder: MDKtjeKnoop?
    var nthKind = 1, nthSoort = 1

    // De berekende stijl.
    var pad: CGPath?
    var padLengte: CGFloat = 0
    var evenOneven = false
    var attrTransform: [MDKtjeFunctie] = []
    var vul: MDKtjeKleur? = MDKtjeKleur("#000000")
    var lijn: MDKtjeKleur?
    var lijnDikte: CGFloat = 1
    var kapRond = false, hoekRond = false
    var dekking: CGFloat = 1
    var oorsprong = CGPoint.zero
    var vast: [MDKtjeFunctie] = []
    var gestreept = false
    var vars: [String: String] = [:]
    var animatie: MDKtjeAnimatie?
    /// Bij "minder beweging" staat dit element anders (de @media-regel van mdktje.css).
    var stilDekking: CGFloat?

    init(soort: String, attr: [String: String]) {
        self.soort = soort; self.attr = attr
        klassen = (attr["class"] ?? "").split(separator: " ").map(String.init)
    }

    func past(_ deel: MDKtjeStijlblad.Deel) -> Bool {
        if let s = deel.soort, s != soort { return false }
        if let n = deel.nthKind, n != nthKind { return false }
        if let n = deel.nthSoort, n != nthSoort { return false }
        return deel.klassen.allSatisfy(klassen.contains)
    }
    func past(_ keten: [MDKtjeStijlblad.Deel]) -> Bool {
        guard let laatste = keten.last, past(laatste) else { return false }
        var i = keten.count - 2, voorouder = ouder
        while i >= 0 {
            guard let v = voorouder else { return false }
            if v.past(keten[i]) { i -= 1 }
            voorouder = v.ouder
        }
        return true
    }
}

/// Eén beeld: een stand of een overgang, klaar om te tekenen.
final class MDKtjeBeeld {
    let wortel: MDKtjeKnoop?
    /// Het vak van de tekening is 64 op 64; het figuur mag erbuiten komen (een hoed, confetti).
    static let vak: CGFloat = 64

    init(svg: String, stijlblad: MDKtjeStijlblad = .gedeeld) {
        let lezer = Lezer()
        let parser = XMLParser(data: Data(svg.utf8))
        parser.delegate = lezer
        parser.parse()
        wortel = lezer.wortel
        if let wortel { Self.nummer(wortel); Self.stijl(wortel, stijlblad) }
    }
    convenience init(stand: MDKtjeStand, draagt: MDKtjeDraagt? = nil) { self.init(svg: MDKtjeTekening.standSvg(stand, draagt: draagt)) }

    private final class Lezer: NSObject, XMLParserDelegate {
        var wortel: MDKtjeKnoop?
        var stapel: [MDKtjeKnoop] = []
        func parser(_ parser: XMLParser, didStartElement naam: String, namespaceURI: String?, qualifiedName: String?, attributes: [String: String] = [:]) {
            let knoop = MDKtjeKnoop(soort: naam, attr: attributes)
            if let ouder = stapel.last { knoop.ouder = ouder; ouder.kinderen.append(knoop) } else { wortel = knoop }
            stapel.append(knoop)
        }
        func parser(_ parser: XMLParser, didEndElement naam: String, namespaceURI: String?, qualifiedName: String?) { _ = stapel.popLast() }
    }

    private static func nummer(_ knoop: MDKtjeKnoop) {
        var perSoort: [String: Int] = [:]
        for (i, kind) in knoop.kinderen.enumerated() {
            kind.nthKind = i + 1
            perSoort[kind.soort, default: 0] += 1
            kind.nthSoort = perSoort[kind.soort]!
            nummer(kind)
        }
    }

    /// De stijl van een element: wat het erft, de regels die erop passen (zwaarste en laatste wint), de inline stijl.
    private static func stijl(_ k: MDKtjeKnoop, _ blad: MDKtjeStijlblad) {
        if let o = k.ouder { k.vul = o.vul; k.lijn = o.lijn; k.lijnDikte = o.lijnDikte; k.kapRond = o.kapRond; k.hoekRond = o.hoekRond; k.vars = o.vars }
        var decls: [(String, String)] = []
        for regel in blad.regels.filter({ k.past($0.keten) }).sorted(by: { ($0.gewicht, $0.volgorde) < ($1.gewicht, $1.volgorde) }) { decls += regel.decls }
        if let inline = k.attr["style"] { decls += MDKtjeStijlblad.decls(inline) }
        // Eerst de variabelen, dan de rest (een waarde kan een variabele van hetzelfde element gebruiken).
        for (naam, waarde) in decls where naam.hasPrefix("--") { k.vars[naam] = waarde }
        var aNaam: String?, aDuur = 0.0, aVertraging = 0.0, aCurve = MDKtjeCurve.ease, aOneindig = false, aRichting = MDKtjeAnimatie.Richting.gewoon, aBeide = false
        func richting(_ woord: String) -> MDKtjeAnimatie.Richting? {
            switch woord { case "normal": return .gewoon; case "reverse": return .omgekeerd; case "alternate": return .heenEnWeer; case "alternate-reverse": return .weerEnHeen; default: return nil }
        }
        for (naam, ruw) in decls where !naam.hasPrefix("--") {
            let waarde = MDKtjeCSS.vervangVars(ruw, k.vars)
            switch naam {
            case "fill": k.vul = MDKtjeKleur(waarde)
            case "stroke": k.lijn = MDKtjeKleur(waarde)
            case "stroke-width": k.lijnDikte = MDKtjeCSS.getal(waarde)
            case "stroke-linecap": k.kapRond = waarde == "round"
            case "stroke-linejoin": k.hoekRond = waarde == "round"
            case "stroke-dasharray": k.gestreept = true
            case "opacity": k.dekking = MDKtjeCSS.getal(waarde)
            case "transform-origin":
                let delen = waarde.split(separator: " ").map { MDKtjeCSS.getal(String($0)) }
                if delen.count >= 2 { k.oorsprong = CGPoint(x: delen[0], y: delen[1]) }
            case "transform": k.vast = MDKtjeCSS.transform(waarde)
            case "animation":
                // De korte vorm zet alles opnieuw.
                aNaam = nil; aDuur = 0; aVertraging = 0; aCurve = .ease; aOneindig = false; aRichting = .gewoon; aBeide = false
                var tijden = 0
                for woord in MDKtjeCSS.splits(waarde, op: " ") where !woord.isEmpty {
                    if woord == "none" { aNaam = nil }
                    else if let t = MDKtjeCSS.tijd(woord) { if tijden == 0 { aDuur = t } else { aVertraging = t }; tijden += 1 }
                    else if woord == "infinite" { aOneindig = true }
                    else if woord == "both" || woord == "forwards" || woord == "backwards" { aBeide = true }
                    else if let r = richting(woord) { aRichting = r }
                    else if let c = MDKtjeCurve(woord) { aCurve = c }
                    else { aNaam = woord }
                }
            case "animation-delay": aVertraging = MDKtjeCSS.tijd(waarde) ?? aVertraging
            case "animation-name": aNaam = waarde
            case "animation-direction": aRichting = richting(waarde) ?? aRichting
            default: break
            }
        }
        if let aNaam, let beelden = blad.sleutelbeelden[aNaam] {
            k.animatie = MDKtjeAnimatie(sleutelbeelden: beelden, vars: k.vars, duur: aDuur, vertraging: aVertraging, curve: aCurve, oneindig: aOneindig, richting: aRichting, beide: aBeide,
                                        basisTransform: k.vast, basisDekking: k.dekking)
        }
        // Minder beweging: van de zzz blijft er één staan; de tweede arm van de groet blijft weg.
        if k.klassen.contains("mdktje-z") { k.stilDekking = 1 }
        if k.klassen.contains("mdktje-a-groet-op") { k.stilDekking = 0 }

        if let t = k.attr["transform"] { k.attrTransform = MDKtjeCSS.transform(t) }
        k.evenOneven = k.attr["fill-rule"] == "evenodd"
        func w(_ naam: String) -> CGFloat { MDKtjeCSS.getal(k.attr[naam] ?? "0") }
        switch k.soort {
        case "path": if let d = k.attr["d"] { k.pad = MDKtjePad.lees(d) }
        case "rect":
            let vak = CGRect(x: w("x"), y: w("y"), width: w("width"), height: w("height")), rx = min(w("rx"), vak.width / 2, vak.height / 2)
            k.pad = rx > 0 ? CGPath(roundedRect: vak, cornerWidth: rx, cornerHeight: rx, transform: nil) : CGPath(rect: vak, transform: nil)
        case "circle":
            // Begint rechts en loopt met de klok mee, zoals een cirkel in SVG (van belang voor de ring die volloopt).
            let p = CGMutablePath(); p.addArc(center: CGPoint(x: w("cx"), y: w("cy")), radius: w("r"), startAngle: 0, endAngle: 2 * .pi, clockwise: false); p.closeSubpath(); k.pad = p
        case "ellipse": k.pad = CGPath(ellipseIn: CGRect(x: w("cx") - w("rx"), y: w("cy") - w("ry"), width: 2 * w("rx"), height: 2 * w("ry")), transform: nil)
        default: break
        }
        if k.gestreept, let pad = k.pad { k.padLengte = MDKtjePad.lengte(pad) }
        for kind in k.kinderen { stijl(kind, blad) }
    }

    /// Teken het beeld. `grootte` is de zijde van het vak (64 eenheden); `t` het aantal seconden dat het beeld er
    /// staat; `stil` = minder beweging: alles in zijn gewone stand, zonder animatie.
    func teken(in c: CGContext, grootte: CGFloat, t: Double, stil: Bool) {
        guard let wortel else { return }
        c.saveGState()
        c.scaleBy(x: grootte / Self.vak, y: grootte / Self.vak)
        teken(wortel, c, t, stil)
        c.restoreGState()
    }
    private func teken(_ k: MDKtjeKnoop, _ c: CGContext, _ t: Double, _ stil: Bool) {
        var dekking = k.dekking, functies = k.vast, streep: CGFloat = 0
        if stil { if let d = k.stilDekking { dekking = d } }
        else if let stand = k.animatie?.stand(op: t) {
            if let f = stand.transform { functies = f }
            if let d = stand.dekking { dekking = d }
            if let s = stand.streep { streep = s }
        }
        dekking = min(1, max(0, dekking))
        if dekking < 0.004 { return }
        c.saveGState()
        for f in k.attrTransform { f.pasToe(c) }
        if !functies.isEmpty {
            c.translateBy(x: k.oorsprong.x, y: k.oorsprong.y)
            for f in functies { f.pasToe(c) }
            c.translateBy(x: -k.oorsprong.x, y: -k.oorsprong.y)
        }
        let laag = dekking < 0.996
        if laag { c.setAlpha(dekking); c.beginTransparencyLayer(auxiliaryInfo: nil) }
        if let pad = k.pad {
            if let vul = k.vul { c.addPath(pad); c.setFillColor(vul.cg); c.fillPath(using: k.evenOneven ? .evenOdd : .winding) }
            if let lijn = k.lijn, k.lijnDikte > 0, !(k.gestreept && streep >= 0.999) {
                c.addPath(pad); c.setStrokeColor(lijn.cg); c.setLineWidth(k.lijnDikte)
                c.setLineCap(k.kapRond ? .round : .butt); c.setLineJoin(k.hoekRond ? .round : .miter)
                // stroke-dasharray:1 op een pad met lengte 1: het pad tekent zich van begin tot einde.
                if k.gestreept, k.padLengte > 0 { c.setLineDash(phase: streep * k.padLengte, lengths: [k.padLengte, k.padLengte * 2]) }
                c.strokePath()
            }
        }
        for kind in k.kinderen { teken(kind, c, t, stil) }
        if laag { c.endTransparencyLayer() }
        c.restoreGState()
    }
}

/// Een SVG-pad (het d-attribuut) als CGPath.
enum MDKtjePad {
    static func lees(_ d: String) -> CGPath {
        let pad = CGMutablePath()
        let t = Array(d.utf8)
        var i = 0
        func isCijfer(_ c: UInt8) -> Bool { c >= 48 && c <= 57 }
        func slaOver() { while i < t.count, t[i] == 32 || t[i] == 44 || t[i] == 10 || t[i] == 9 || t[i] == 13 { i += 1 } }
        func heeftGetal() -> Bool { slaOver(); return i < t.count && (isCijfer(t[i]) || t[i] == 45 || t[i] == 46 || t[i] == 43) }
        func getal() -> CGFloat {
            slaOver()
            let begin = i
            if i < t.count, t[i] == 45 || t[i] == 43 { i += 1 }
            while i < t.count, isCijfer(t[i]) { i += 1 }
            if i < t.count, t[i] == 46 { i += 1; while i < t.count, isCijfer(t[i]) { i += 1 } }
            if i < t.count, t[i] == 101 || t[i] == 69 { i += 1; if i < t.count, t[i] == 45 || t[i] == 43 { i += 1 }; while i < t.count, isCijfer(t[i]) { i += 1 } }
            return CGFloat(Double(String(decoding: t[begin..<i], as: UTF8.self)) ?? 0)
        }
        func vlag() -> Bool { slaOver(); guard i < t.count else { return false }; let c = t[i]; i += 1; return c == 49 }
        var nu = CGPoint.zero, start = CGPoint.zero, vorigeC: CGPoint?, vorigeQ: CGPoint?, opdracht: UInt8 = 0
        while i < t.count {
            slaOver()
            guard i < t.count else { break }
            if !(isCijfer(t[i]) || t[i] == 45 || t[i] == 46 || t[i] == 43) { opdracht = t[i]; i += 1 }
            else if opdracht == 77 { opdracht = 76 } else if opdracht == 109 { opdracht = 108 }   // na M volgen lijnen
            let rel = opdracht >= 97
            func punt() -> CGPoint { let x = getal(), y = getal(); return rel ? CGPoint(x: nu.x + x, y: nu.y + y) : CGPoint(x: x, y: y) }
            var nieuweC: CGPoint?, nieuweQ: CGPoint?
            switch opdracht {
            case 77, 109: nu = punt(); start = nu; pad.move(to: nu)
            case 76, 108: nu = punt(); pad.addLine(to: nu)
            case 72, 104: let x = getal(); nu.x = rel ? nu.x + x : x; pad.addLine(to: nu)
            case 86, 118: let y = getal(); nu.y = rel ? nu.y + y : y; pad.addLine(to: nu)
            case 67, 99: let a = punt(), b = punt(), e = punt(); pad.addCurve(to: e, control1: a, control2: b); nieuweC = b; nu = e
            case 83, 115:
                let a = vorigeC.map { CGPoint(x: 2 * nu.x - $0.x, y: 2 * nu.y - $0.y) } ?? nu, b = punt(), e = punt()
                pad.addCurve(to: e, control1: a, control2: b); nieuweC = b; nu = e
            case 81, 113: let a = punt(), e = punt(); pad.addQuadCurve(to: e, control: a); nieuweQ = a; nu = e
            case 84, 116:
                let a = vorigeQ.map { CGPoint(x: 2 * nu.x - $0.x, y: 2 * nu.y - $0.y) } ?? nu, e = punt()
                pad.addQuadCurve(to: e, control: a); nieuweQ = a; nu = e
            case 65, 97:
                let rx = getal(), ry = getal(), hoek = getal(), groot = vlag(), metDeKlok = vlag(), e = punt()
                boog(pad, van: nu, naar: e, rx: rx, ry: ry, hoek: hoek, groot: groot, veeg: metDeKlok); nu = e
            case 90, 122: pad.closeSubpath(); nu = start
            default: i += 1
            }
            vorigeC = nieuweC; vorigeQ = nieuweQ
            if opdracht == 90 || opdracht == 122 { continue }
            _ = heeftGetal()
        }
        return pad
    }

    /// Een boog uit een SVG-pad (A), omgezet naar bezierkrommen.
    private static func boog(_ pad: CGMutablePath, van p0: CGPoint, naar p1: CGPoint, rx rx0: CGFloat, ry ry0: CGFloat, hoek: CGFloat, groot: Bool, veeg: Bool) {
        var rx = abs(rx0), ry = abs(ry0)
        if rx == 0 || ry == 0 || p0 == p1 { pad.addLine(to: p1); return }
        let phi = hoek * .pi / 180, cosP = cos(phi), sinP = sin(phi)
        let dx = (p0.x - p1.x) / 2, dy = (p0.y - p1.y) / 2
        let x1 = cosP * dx + sinP * dy, y1 = -sinP * dx + cosP * dy
        let lambda = (x1 * x1) / (rx * rx) + (y1 * y1) / (ry * ry)
        if lambda > 1 { rx *= sqrt(lambda); ry *= sqrt(lambda) }
        let teller = max(0, rx * rx * ry * ry - rx * rx * y1 * y1 - ry * ry * x1 * x1), noemer = rx * rx * y1 * y1 + ry * ry * x1 * x1
        let factor = (groot == veeg ? -1 : 1) * sqrt(noemer == 0 ? 0 : teller / noemer)
        let cx1 = factor * rx * y1 / ry, cy1 = -factor * ry * x1 / rx
        let cx = cosP * cx1 - sinP * cy1 + (p0.x + p1.x) / 2, cy = sinP * cx1 + cosP * cy1 + (p0.y + p1.y) / 2
        func hoekVan(_ ux: CGFloat, _ uy: CGFloat, _ vx: CGFloat, _ vy: CGFloat) -> CGFloat { atan2(ux * vy - uy * vx, ux * vx + uy * vy) }
        let begin = hoekVan(1, 0, (x1 - cx1) / rx, (y1 - cy1) / ry)
        var delta = hoekVan((x1 - cx1) / rx, (y1 - cy1) / ry, (-x1 - cx1) / rx, (-y1 - cy1) / ry)
        if !veeg && delta > 0 { delta -= 2 * .pi } else if veeg && delta < 0 { delta += 2 * .pi }
        let stukken = max(1, Int(ceil(abs(delta) / (.pi / 2) - 1e-6))), stap = delta / CGFloat(stukken), k = 4 / 3 * tan(stap / 4)
        func op(_ a: CGFloat) -> CGPoint { CGPoint(x: cx + rx * cos(a) * cosP - ry * sin(a) * sinP, y: cy + rx * cos(a) * sinP + ry * sin(a) * cosP) }
        func raak(_ a: CGFloat) -> CGPoint { CGPoint(x: -rx * sin(a) * cosP - ry * cos(a) * sinP, y: -rx * sin(a) * sinP + ry * cos(a) * cosP) }
        var a = begin
        for n in 0..<stukken {
            let b = a + stap, pa = op(a), pb = n == stukken - 1 ? p1 : op(b), ra = raak(a), rb = raak(b)
            pad.addCurve(to: pb, control1: CGPoint(x: pa.x + k * ra.x, y: pa.y + k * ra.y), control2: CGPoint(x: pb.x - k * rb.x, y: pb.y - k * rb.y))
            a = b
        }
    }

    /// De lengte van een pad (krommen in kleine stukjes).
    static func lengte(_ pad: CGPath) -> CGFloat {
        var som: CGFloat = 0, nu = CGPoint.zero, start = CGPoint.zero
        func afstand(_ a: CGPoint, _ b: CGPoint) -> CGFloat { hypot(b.x - a.x, b.y - a.y) }
        pad.applyWithBlock { e in
            let p = e.pointee.points
            switch e.pointee.type {
            case .moveToPoint: nu = p[0]; start = nu
            case .addLineToPoint: som += afstand(nu, p[0]); nu = p[0]
            case .addQuadCurveToPoint:
                var vorig = nu
                for n in 1...16 { let t = CGFloat(n) / 16, u = 1 - t; let q = CGPoint(x: u * u * nu.x + 2 * u * t * p[0].x + t * t * p[1].x, y: u * u * nu.y + 2 * u * t * p[0].y + t * t * p[1].y); som += afstand(vorig, q); vorig = q }
                nu = p[1]
            case .addCurveToPoint:
                var vorig = nu
                for n in 1...16 {
                    let t = CGFloat(n) / 16, u = 1 - t
                    let q = CGPoint(x: u * u * u * nu.x + 3 * u * u * t * p[0].x + 3 * u * t * t * p[1].x + t * t * t * p[2].x, y: u * u * u * nu.y + 3 * u * u * t * p[0].y + 3 * u * t * t * p[1].y + t * t * t * p[2].y)
                    som += afstand(vorig, q); vorig = q
                }
                nu = p[2]
            case .closeSubpath: som += afstand(nu, start); nu = start
            @unknown default: break
            }
        }
        return som
    }
}
