// De tekeningen van de web-app, getekend met SwiftUI: het figuur dat een oefening voordoet
// (data/exercise-anim/<art>.json, anders de lijntekening uit data/exercise-art/<art>.json) en de lichaamsfiguur
// met de getrainde spieren (data/spierkaart/<lichaam>.json). De bestanden bevatten SVG-paden; die worden hier
// één keer omgezet naar een `Path` en dan bewaard.
import SwiftUI

/// Een SVG-pad (het d-attribuut) als `Path`. Kent M, L, H, V, C, Q, A en Z, absoluut en relatief.
enum TrainingSVG {
    static func pad(_ d: String) -> Path {
        var p = Path()
        let s = Array(d.utf8)
        var i = 0
        var hier = CGPoint.zero, begin = CGPoint.zero
        var opdracht: UInt8 = 0

        func wit() { while i < s.count, s[i] == 32 || s[i] == 44 || s[i] == 10 || s[i] == 9 || s[i] == 13 { i += 1 } }
        func getal() -> CGFloat? {
            wit()
            let start = i
            if i < s.count, s[i] == 45 || s[i] == 43 { i += 1 }
            var punt = false, cijfers = 0
            while i < s.count {
                let c = s[i]
                if c >= 48 && c <= 57 { cijfers += 1; i += 1 }
                else if c == 46 && !punt { punt = true; i += 1 }
                else { break }
            }
            guard cijfers > 0 else { i = start; return nil }
            if i + 1 < s.count, s[i] == 101 || s[i] == 69, (s[i + 1] >= 48 && s[i + 1] <= 57) || s[i + 1] == 45 || s[i + 1] == 43 {
                i += 2
                while i < s.count, s[i] >= 48 && s[i] <= 57 { i += 1 }
            }
            return Double(String(decoding: s[start..<i], as: UTF8.self)).map { CGFloat($0) }
        }
        // De twee vlaggen van een boog zijn één cijfer en mogen aan het volgende getal vastgeschreven staan.
        func vlag() -> Bool? {
            wit()
            guard i < s.count, s[i] == 48 || s[i] == 49 else { return nil }
            defer { i += 1 }
            return s[i] == 49
        }

        while true {
            wit()
            guard i < s.count else { break }
            let c = s[i]
            if (c >= 65 && c <= 90) || (c >= 97 && c <= 122) { opdracht = c; i += 1 }
            else if opdracht == 0 { break }
            let relatief = opdracht >= 97
            func punt(_ x: CGFloat, _ y: CGFloat) -> CGPoint { relatief ? CGPoint(x: hier.x + x, y: hier.y + y) : CGPoint(x: x, y: y) }
            switch opdracht {
            case 77, 109: // M m
                guard let x = getal(), let y = getal() else { return p }
                hier = punt(x, y); begin = hier
                p.move(to: hier)
                opdracht = relatief ? 108 : 76
            case 76, 108: // L l
                guard let x = getal(), let y = getal() else { return p }
                hier = punt(x, y); p.addLine(to: hier)
            case 72, 104: // H h
                guard let x = getal() else { return p }
                hier = CGPoint(x: relatief ? hier.x + x : x, y: hier.y); p.addLine(to: hier)
            case 86, 118: // V v
                guard let y = getal() else { return p }
                hier = CGPoint(x: hier.x, y: relatief ? hier.y + y : y); p.addLine(to: hier)
            case 67, 99: // C c
                guard let x1 = getal(), let y1 = getal(), let x2 = getal(), let y2 = getal(), let x = getal(), let y = getal() else { return p }
                let naar = punt(x, y)
                p.addCurve(to: naar, control1: punt(x1, y1), control2: punt(x2, y2))
                hier = naar
            case 81, 113: // Q q
                guard let x1 = getal(), let y1 = getal(), let x = getal(), let y = getal() else { return p }
                let naar = punt(x, y)
                p.addQuadCurve(to: naar, control: punt(x1, y1))
                hier = naar
            case 65, 97: // A a
                guard let rx = getal(), let ry = getal(), let hoek = getal(), let groot = vlag(), let met = vlag(), let x = getal(), let y = getal() else { return p }
                let naar = punt(x, y)
                boog(&p, van: hier, naar: naar, rx: rx, ry: ry, hoek: hoek, groot: groot, metDeKlok: met)
                hier = naar
            case 90, 122: // Z z
                p.closeSubpath()
                hier = begin
                opdracht = 0
            default:
                return p
            }
        }
        return p
    }

    /// Een boog van een ellips als bezierkrommen (de omrekening uit de SVG-specificatie).
    private static func boog(_ p: inout Path, van p0: CGPoint, naar p1: CGPoint, rx rx0: CGFloat, ry ry0: CGFloat, hoek: CGFloat, groot: Bool, metDeKlok: Bool) {
        var rx = abs(rx0), ry = abs(ry0)
        if rx == 0 || ry == 0 || p0 == p1 { p.addLine(to: p1); return }
        let phi = hoek * .pi / 180, cosP = cos(phi), sinP = sin(phi)
        let dx = (p0.x - p1.x) / 2, dy = (p0.y - p1.y) / 2
        let x1 = cosP * dx + sinP * dy, y1 = -sinP * dx + cosP * dy
        let lambda = (x1 * x1) / (rx * rx) + (y1 * y1) / (ry * ry)
        if lambda > 1 { rx *= sqrt(lambda); ry *= sqrt(lambda) }
        let teller = rx * rx * ry * ry - rx * rx * y1 * y1 - ry * ry * x1 * x1
        let noemer = rx * rx * y1 * y1 + ry * ry * x1 * x1
        let factor = (groot == metDeKlok ? -1 : 1) * sqrt(max(0, noemer == 0 ? 0 : teller / noemer))
        let cxp = factor * (rx * y1 / ry), cyp = factor * -(ry * x1 / rx)
        let cx = cosP * cxp - sinP * cyp + (p0.x + p1.x) / 2, cy = sinP * cxp + cosP * cyp + (p0.y + p1.y) / 2
        let start = atan2((y1 - cyp) / ry, (x1 - cxp) / rx)
        var delta = atan2((-y1 - cyp) / ry, (-x1 - cxp) / rx) - start
        if metDeKlok && delta < 0 { delta += 2 * .pi } else if !metDeKlok && delta > 0 { delta -= 2 * .pi }
        let stukken = max(1, Int(ceil(abs(delta) / (.pi / 2) - 0.0001)))
        let stap = delta / CGFloat(stukken), t = 4 / 3 * tan(stap / 4)
        func plek(_ x: CGFloat, _ y: CGFloat) -> CGPoint { CGPoint(x: cx + rx * x * cosP - ry * y * sinP, y: cy + rx * x * sinP + ry * y * cosP) }
        for k in 0..<stukken {
            let a = start + CGFloat(k) * stap, b = a + stap
            p.addCurve(to: plek(cos(b), sin(b)), control1: plek(cos(a) - t * sin(a), sin(a) + t * cos(a)), control2: plek(cos(b) + t * sin(b), sin(b) - t * cos(b)))
        }
    }
}

/// Het beeld bij een oefening: de beelden van de begin- naar de eindhouding in een vierkant kader.
struct OefenBeeld {
    enum Soort { case animatie, tekening }
    let soort: Soort
    let kader: CGRect
    let beelden: [Path]
}

@MainActor
enum OefenBeelden {
    private static var bewaard: [String: OefenBeeld] = [:]

    private struct Bestand: Decodable { let vb: [Double]; let f: [String] }

    /// Eerst de animatie (eigen figuur van MDK), anders de lijntekening. Een mislukte poging wordt niet onthouden.
    static func haal(_ art: String?) async -> OefenBeeld? {
        guard let art, art.range(of: #"^[a-z0-9]+(-[a-z0-9]+)*$"#, options: .regularExpression) != nil else { return nil }
        if let klaar = bewaard[art] { return klaar }
        let beeld: OefenBeeld?
        if let a = await lees("data/exercise-anim/\(art).json"), a.f.count >= 2, a.f.count <= 24 { beeld = maak(a, .animatie) }
        else if let t = await lees("data/exercise-art/\(art).json"), !t.f.isEmpty { beeld = maak(Bestand(vb: t.vb, f: Array(t.f.prefix(2))), .tekening) }
        else { beeld = nil }
        if let beeld { bewaard[art] = beeld }
        return beeld
    }

    private static func lees(_ pad: String) async -> Bestand? {
        guard let data = await Statisch.haal(pad, wacht: 15), let bestand = try? JSONDecoder().decode(Bestand.self, from: data),
              bestand.vb.count == 3, bestand.vb.allSatisfy({ $0.isFinite && $0 >= 0 && $0 <= 512 }), bestand.vb[2] > 0 else { return nil }
        return bestand
    }

    private static func maak(_ b: Bestand, _ soort: OefenBeeld.Soort) -> OefenBeeld {
        OefenBeeld(soort: soort, kader: CGRect(x: b.vb[0], y: b.vb[1], width: b.vb[2], height: b.vb[2]), beelden: b.f.map { TrainingSVG.pad($0) })
    }
}

/// Een pad uit een tekening, passend gemaakt in het beschikbare vlak (zoals een SVG met een viewBox).
struct PasVorm: Shape {
    let pad: Path
    let kader: CGRect
    func path(in rect: CGRect) -> Path {
        guard kader.width > 0, kader.height > 0 else { return Path() }
        let schaal = min(rect.width / kader.width, rect.height / kader.height)
        let dx = rect.midX - kader.midX * schaal, dy = rect.midY - kader.midY * schaal
        return pad.applying(CGAffineTransform(a: schaal, b: 0, c: 0, d: schaal, tx: dx, ty: dy))
    }
}

/// Het figuur dat de oefening voordoet. Een animatie speelt in stappen heen en terug, met een korte rust op elk
/// uiteinde; een lijntekening wisselt tussen begin- en eindhouding. Bij "Verminder beweging" blijft het eerste beeld staan.
struct OefenBeeldView: View {
    @Environment(\.accessibilityReduceMotion) private var stil
    let beeld: OefenBeeld

    /// De volgorde van de beelden: het eerste en het laatste staan er twee keer (de rust).
    private var volgorde: [Int] {
        let n = beeld.beelden.count
        return (0..<n).flatMap { k in Array(repeating: k, count: k == 0 || k == n - 1 ? 2 : 1) }
    }

    private func index(_ moment: Date) -> Int {
        guard !stil, beeld.beelden.count > 1 else { return 0 }
        let t = moment.timeIntervalSinceReferenceDate
        if beeld.soort == .tekening { return Int(t / 1.3) % 2 }
        let rij = volgorde, n = rij.count
        let plaats = Int(t / 0.11) % (2 * n)
        return rij[plaats < n ? plaats : 2 * n - 1 - plaats]
    }

    var body: some View {
        TimelineView(.periodic(from: .now, by: stil ? 3600 : (beeld.soort == .tekening ? 1.3 : 0.11))) { tijd in
            PasVorm(pad: beeld.beelden[index(tijd.date)], kader: beeld.kader).fill(Kleur.tekst, style: FillStyle(eoFill: true))
        }
        .accessibilityHidden(true)
    }
}

// MARK: - De lichaamsfiguur met de getrainde spieren

struct SpierKaart {
    struct Kant { let kader: CGRect; let omtrek: Path; let spieren: [(naam: String, pad: Path)] }
    let voor: Kant
    let achter: Kant
}

@MainActor
enum SpierKaarten {
    private static var bewaard: [String: SpierKaart] = [:]
    static let sleutel = "mdk2-spierkaart-lichaam"

    /// Het lichaam dat dit toestel het laatst koos; anders man.
    static var lichaam: String {
        get { UserDefaults.standard.string(forKey: sleutel) == "vrouw" ? "vrouw" : "man" }
        set { UserDefaults.standard.set(newValue == "vrouw" ? "vrouw" : "man", forKey: sleutel) }
    }

    static func haal(_ lichaam: String) async -> SpierKaart? {
        let model = lichaam == "vrouw" ? "vrouw" : "man"
        if let klaar = bewaard[model] { return klaar }
        struct Kant: Decodable { let vb: [Double]; let omtrek: String; let spieren: [String: String] }
        struct Bestand: Decodable { struct Kanten: Decodable { let voor: Kant; let achter: Kant }; let kanten: Kanten }
        guard let data = await Statisch.haal("data/spierkaart/\(model).json", wacht: 15), let bestand = try? JSONDecoder().decode(Bestand.self, from: data),
              bestand.kanten.voor.vb.count == 4, bestand.kanten.achter.vb.count == 4 else { return nil }
        func kant(_ k: Kant) -> SpierKaart.Kant {
            SpierKaart.Kant(kader: CGRect(x: k.vb[0], y: k.vb[1], width: k.vb[2], height: k.vb[3]), omtrek: TrainingSVG.pad(k.omtrek),
                            spieren: k.spieren.filter { TrainingSpieren.namen[$0.key] != nil }.sorted { $0.key < $1.key }.map { ($0.key, TrainingSVG.pad($0.value)) })
        }
        let kaart = SpierKaart(voor: kant(bestand.kanten.voor), achter: kant(bestand.kanten.achter))
        bewaard[model] = kaart
        return kaart
    }
}

/// Eén kant van het lichaam: de omtrek, en elke spier gekleurd naar haar niveau (0 niet, 1 licht, 2 gemiddeld, 3 veel).
struct SpierKantView: View {
    let kant: SpierKaart.Kant
    let niveaus: [String: Int]
    let label: String

    var body: some View {
        ZStack {
            PasVorm(pad: kant.omtrek, kader: kant.kader).fill(Color(hex: 0x1e1e1e))
            ForEach(kant.spieren, id: \.naam) { spier in
                PasVorm(pad: spier.pad, kader: kant.kader).fill(kleur(niveaus[spier.naam] ?? 0))
            }
        }
        .aspectRatio(kant.kader.width / max(1, kant.kader.height), contentMode: .fit)
        .accessibilityElement().accessibilityLabel(label)
    }

    private func kleur(_ niveau: Int) -> Color {
        switch niveau {
        case 1: return Kleur.accent.opacity(0.3)
        case 2: return Kleur.accent.opacity(0.62)
        case 3: return Kleur.accent
        default: return Color(hex: 0x343434)
        }
    }
}

/// Welke spieren een training trainde (assets/features/client/spieren-model.js): een set telt één keer voor elke
/// hoofdspier en een halve keer voor elke hulpspier.
enum TrainingSpieren {
    static let namen: [String: String] = [
        "borst": "Borst", "schouders": "Schouders", "biceps": "Biceps", "triceps": "Triceps", "onderarmen": "Onderarmen", "buik": "Buik",
        "schuine-buik": "Schuine buikspieren", "lats": "Lats", "bovenrug": "Bovenrug", "trapezius": "Trapezius", "onderrug": "Onderrug",
        "billen": "Billen", "quadriceps": "Quadriceps", "hamstrings": "Hamstrings", "adductoren": "Adductoren", "kuiten": "Kuiten",
    ]
    /// Een eigen oefening van de coach kent alleen een spiergroep; dit is wat die groep op de kaart kleurt.
    private static let groep: [String: [(String, Double)]] = [
        "borst": [("borst", 1)], "rug": [("lats", 0.5), ("bovenrug", 0.5)], "benen": [("quadriceps", 0.5), ("hamstrings", 0.5)],
        "armen": [("biceps", 0.5), ("triceps", 0.5)], "core": [("buik", 1)], "schouders": [("schouders", 1)], "billen": [("billen", 1)], "kuiten": [("kuiten", 1)],
    ]

    static func profiel(_ o: Oefening?) -> [(String, Double)]? {
        guard let o else { return nil }
        if let spieren = o.spieren {
            let hoofd = spieren.filter { namen[$0] != nil }
            let hulp = (o.hulpspieren ?? []).filter { namen[$0] != nil && !hoofd.contains($0) }
            return hoofd.map { ($0, 1) } + hulp.map { ($0, 0.5) }
        }
        return groep[(o.spiergroep ?? "").lowercased()]
    }

    struct Stand { let spier: String; let label: String; let sets: Double }

    /// De spieren van één training met hun sets, de meest getrainde eerst.
    static func vanTraining(_ rij: JSON, _ lijst: [String: Oefening]) -> [Stand] {
        var telling: [String: Double] = [:]
        for set in rij["data"]["sets"].lijst {
            guard let reps = set["reps"].getal ?? set["reps_done"].getal, reps > 0, let p = profiel(lijst[set["exercise_id"].tekst ?? ""]) else { continue }
            for (spier, gewicht) in p { telling[spier, default: 0] += gewicht }
        }
        return telling.filter { $0.value > 0 }
            .map { Stand(spier: $0.key, label: namen[$0.key] ?? $0.key, sets: ($0.value * 10).rounded() / 10) }
            .sorted { $0.sets != $1.sets ? $0.sets > $1.sets : $0.label < $1.label }
    }

    /// Hoe sterk een spier kleurt tegenover de meest getrainde spier van die training.
    static func niveau(_ sets: Double, _ meeste: Double) -> Int {
        guard sets > 0, meeste > 0 else { return 0 }
        let deel = sets / meeste
        return deel >= 2.0 / 3 ? 3 : deel >= 1.0 / 3 ? 2 : 1
    }

    /// "12 sets", "7,5 sets", "1 set".
    static func setsTekst(_ sets: Double) -> String { "\(TrainingTekst.js(sets).replacingOccurrences(of: ".", with: ",")) \(sets == 1 ? "set" : "sets")" }
}
