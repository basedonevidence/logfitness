// Het MDK'tje als tekening in lagen: dezelfde opbouw als assets/ui/mdktje.js van de web-app. Een stand is een
// combinatie van lagen (lijf, ogen, twee armen, benen, de houding van het hele figuur en dingen op of boven hem).
// Deze code zet een stand om in dezelfde SVG-tekst als de web-app; MDKtjeMotor.swift tekent en beweegt die tekst
// met de stijl van mdktje.css. De standen en de stukken van de tekening komen uit MDKtjeGegevens.swift.
// Ook hier: de feestdagen (assets/ui/mdktje-feestdagen.js).
import Foundation

struct MDKtjeArm: Decodable, Equatable, Sendable {
    var houding: String?
    var beweging: String?
    var hand: String?
    var buiten: String?
}

/// De lagen van één stand zoals ze in mdktje-standen.js staan. Wat ontbreekt, vult `MDKtjeTekening.lagen` aan.
struct MDKtjeLagen: Decodable, Sendable {
    var lijf: String?
    var ogen: String?
    var houding: String?
    var benen: String?
    var armL: MDKtjeArm?
    var armR: MDKtjeArm?
    var op: [String]?
    var los: [String]?
}

struct MDKtjeStandGegevens: Decodable, Sendable {
    var duur: Double?
    var blijvend: Bool?
    var a: MDKtjeLagen
}

/// Wat hij op een feestdag draagt (`op`) of bij zich heeft (`los`).
struct MDKtjeDraagt: Equatable, Sendable {
    var op: [String] = []
    var los: [String] = []
}

struct MDKtjeFeestdag: Equatable, Sendable {
    let sleutel: String
    let naam: String
    let op: [String]
    let los: [String]
    /// De animatie die op deze datum speelt.
    let stand: MDKtjeStand
    let standen: [MDKtjeStand]
    let rustig: Bool
    var draagt: MDKtjeDraagt { MDKtjeDraagt(op: op, los: los) }
}

/// De gegevens uit de web-app, één keer ingelezen.
struct MDKtjeBron: Decodable, Sendable {
    struct ArmDeel: Decodable, Sendable { let sx: Double; let sy: Double; let d: String; let hx: Double; let hy: Double }
    struct Feest: Decodable, Sendable { let naam: String; let op: [String]; let los: [String]; let stand: String; let standen: [String]?; let rustig: Bool? }
    let standen: [String: MDKtjeStandGegevens]
    let varianten: [String: [String]]
    let klein: [String: [String]]
    let feestdagen: [String: Feest]
    let lijf: String
    let benen: [String]
    let armen: [String: ArmDeel]
    let hoeken: [String: Double]
    let handen: [String: String]
    let opLijf: [String: String]
    let los: [String: String]
    let ogen: [String: String]
    let oog: String
    let hoofd: [String]
    let bovenHoofd: [String]
    let armBoven: [String]
    let benenBij: [String: String]
    let stilHouding: [String]
    let lijfStand: [String: String]

    static let gedeeld: MDKtjeBron = {
        // De gegevens zitten in de app zelf; lukt het inlezen niet, dan is de app verkeerd gebouwd.
        try! JSONDecoder().decode(MDKtjeBron.self, from: Data(MDKtjeGegevens.json.utf8))
    }()
}

/// De standen (assets/ui/mdktje-standen.js).
enum MDKtjeStanden {
    /// In rust kiest hij om de paar seconden willekeurig een van deze, en keert dan terug.
    static let tussendoor: [MDKtjeStand] = MDKtjeStand.allCases.filter { $0.rawValue.hasPrefix("tussen-") }
    /// Hoe lang hij in rust wacht voor het volgende tussendoortje: tussen 4 en 7,5 seconden (ms).
    static let tussenWachtMin = 4000.0, tussenWachtExtra = 3500.0
    static let overgangMs = 460.0

    static func gegevens(_ stand: MDKtjeStand) -> MDKtjeStandGegevens { MDKtjeBron.gedeeld.standen[stand.rawValue]! }
    /// Hoe lang een eenmalige animatie speelt voor hij terugkeert naar zijn basis (ms).
    static func duur(_ stand: MDKtjeStand) -> Double { gegevens(stand).duur ?? 0 }
    /// De uitwerkingen van een scenario; voor een gewone stand is dat de stand zelf.
    static func varianten(van stand: MDKtjeStand) -> [MDKtjeStand] {
        guard let lijst = MDKtjeBron.gedeeld.varianten[stand.rawValue] else { return [stand] }
        return lijst.compactMap(MDKtjeStand.init(rawValue:))
    }
    /// Een scenario kan alleen een basis zijn als al zijn uitwerkingen blijvend zijn.
    static func isBasis(_ stand: MDKtjeStand) -> Bool { varianten(van: stand).allSatisfy { gegevens($0).blijvend == true } }
    /// De kleine figuurtjes bij een antwoord wisselen af: het hoeveelste antwoord bepaalt welke van de twee.
    /// `soort` is "kalm" (bij een antwoord) of "wipt" (terwijl het antwoord onderweg is).
    static func kleinStand(_ soort: String, nr: Int = 0) -> MDKtjeStand {
        let lijst = MDKtjeBron.gedeeld.klein[soort] ?? MDKtjeBron.gedeeld.klein["kalm"] ?? ["kalm"]
        return MDKtjeStand(rawValue: lijst[abs(nr) % lijst.count]) ?? .kalm
    }
    /// Alle basisstanden: standen waarin hij kan blijven staan.
    static let basisStanden: [MDKtjeStand] = MDKtjeStand.allCases.filter { gegevens($0).blijvend == true }
}

enum MDKtjeTekening {
    private static var bron: MDKtjeBron { .gedeeld }

    // Getallen zoals JavaScript ze in tekst zet, zodat de SVG-tekst gelijk is aan die van de web-app.
    static func js(_ n: Double) -> String {
        if n == n.rounded(), abs(n) < 1e15 { return String(Int64(n)) }
        return "\(n)"
    }
    /// Afgerond op één cijfer na de komma (de `r` van mdktje.js).
    static func r(_ n: Double) -> String { js(((n * 10) + 0.5).rounded(.down) / 10) }

    /// De lagen met alles ingevuld wat de stand zelf niet zegt.
    struct Vol {
        var lijf: String, ogen: String, armL: MDKtjeArm, armR: MDKtjeArm, op: [String], los: [String], houding: String, benen: String
    }
    static func lagen(_ a: MDKtjeLagen) -> Vol {
        let lijf = a.lijf ?? "adem"
        // Wat de benen doen als er niets opgegeven is: ze volgen de beweging van het lijf.
        return Vol(lijf: lijf, ogen: a.ogen ?? "open", armL: a.armL ?? MDKtjeArm(), armR: a.armR ?? MDKtjeArm(), op: a.op ?? [], los: a.los ?? [],
                   houding: a.houding ?? (bron.stilHouding.contains(lijf) ? "" : "deins"), benen: a.benen ?? (bron.benenBij[lijf] ?? ""))
    }

    private static func echt(_ houding: String?) -> String { houding == "groet" || houding == nil || houding == "" ? "neer" : houding! }
    private static func deel(_ kant: String, _ houding: String) -> MDKtjeBron.ArmDeel { bron.armen["\(kant)|\(houding)"] ?? bron.armen["\(kant)|neer"]! }

    private static func handHtml(_ a: MDKtjeBron.ArmDeel, _ kant: String, _ houding: String, _ hand: String?, _ klasse: String = "") -> String {
        guard let hand, !hand.isEmpty, let inhoud = bron.handen["\(hand)|\(kant)|\(houding)"] else { return "" }
        return "<g class=\"mdktje-hand\(klasse.isEmpty ? "" : " \(klasse)")\" style=\"transform-origin:\(r(a.hx))px \(r(a.hy))px\">\(inhoud)</g>"
    }

    private static func arm(_ kant: String, _ arm: MDKtjeArm) -> String {
        let houding = arm.houding ?? "neer", beweging = arm.beweging ?? "hang", buiten = arm.buiten ?? ""
        if houding == "groet" {
            let n = deel(kant, "neer"), o = deel(kant, "op")
            return "<g transform=\"translate(\(js(n.sx)) \(js(n.sy)))\"><g class=\"mdktje-arm mdktje-arm\(kant) mdktje-a-groet-neer\"><path class=\"mdktje-vel\" d=\"\(n.d)\"/></g></g><g transform=\"translate(\(js(o.sx)) \(js(o.sy)))\"><g class=\"mdktje-arm mdktje-arm\(kant) mdktje-a-groet-op\"><path class=\"mdktje-vel\" d=\"\(o.d)\"/></g></g>"
        }
        if houding == "geen" { return "" }
        let a = deel(kant, houding)
        return "<g transform=\"translate(\(js(a.sx)) \(js(a.sy)))\"><g class=\"mdktje-armbuiten mdktje-arm\(kant)\(buiten.isEmpty ? "" : " mdktje-ab-\(buiten)")\"><g class=\"mdktje-arm mdktje-arm\(kant) mdktje-a-\(beweging)\"><path class=\"mdktje-vel\" d=\"\(a.d)\"/>\(handHtml(a, kant, houding, arm.hand))</g></g></g>"
    }

    /// Eén arm tijdens een overgang: de oude houding draait weg tot halverwege, daar neemt de nieuwe het over.
    private static func armOvergang(_ kant: String, _ van: MDKtjeArm, _ naar: MDKtjeArm) -> String {
        let hv = van.houding == "geen" ? "geen" : echt(van.houding), hn = naar.houding == "geen" ? "geen" : echt(naar.houding)
        func laag(_ h: String, _ klasse: String, _ hoek: Double, _ hand: String?, _ handKlasse: String) -> String {
            let a = deel(kant, h)
            return "<g transform=\"translate(\(js(a.sx)) \(js(a.sy)))\"><g class=\"mdktje-arm mdktje-arm\(kant) \(klasse)\" style=\"--h:\(r(hoek))deg\"><path class=\"mdktje-vel\" d=\"\(a.d)\"/>\(handHtml(a, kant, h, hand, handKlasse))</g></g>"
        }
        if hv == "geen" && hn == "geen" { return "" }
        if hv == "geen" { return laag(hn, "mdktje-t-in", 0, naar.hand, "mdktje-hand-kom") }
        if hn == "geen" { return laag(hv, "mdktje-t-uit", 0, van.hand, "mdktje-hand-weg") }
        if hv == hn {
            let a = deel(kant, hv), zelfde = van.hand == naar.hand
            let handen = zelfde ? handHtml(a, kant, hv, van.hand) : handHtml(a, kant, hv, van.hand, "mdktje-hand-weg") + handHtml(a, kant, hv, naar.hand, "mdktje-hand-kom")
            return "<g transform=\"translate(\(js(a.sx)) \(js(a.sy)))\"><g class=\"mdktje-arm mdktje-arm\(kant)\"><path class=\"mdktje-vel\" d=\"\(a.d)\"/>\(handen)</g></g>"
        }
        let d = (bron.hoeken[hn] ?? 0) - (bron.hoeken[hv] ?? 0)
        return laag(hv, "mdktje-t-uit", d / 2, van.hand, "mdktje-hand-weg") + laag(hn, "mdktje-t-in", -d / 2, naar.hand, "mdktje-hand-kom")
    }

    private static func been(_ i: Int, _ b: String) -> String {
        "<g class=\"mdktje-been mdktje-been--\(i == 1 ? "r" : "l")\(b.isEmpty ? "" : " mdktje-b-\(b)")\"><path d=\"\(bron.benen[i])\"/></g>"
    }
    private static func svg(_ binnen: String) -> String { "<svg viewBox=\"0 0 64 64\" focusable=\"false\">\(binnen)</svg>" }

    /// Wat hij vandaag draagt (een feestdag), bij deze stand. Staat er al iets op zijn hoofd of verschijnt er iets
    /// boven zijn hoofd (een vinkje, een lampje), dan gaat de hoed even af; de zonnebril blijft op.
    private static func vandaagAan(_ l: Vol, _ draagt: MDKtjeDraagt?) -> MDKtjeDraagt {
        guard let draagt else { return MDKtjeDraagt() }
        let bezet = l.op.contains { bron.hoofd.contains($0) } || l.los.contains { bron.bovenHoofd.contains($0) }
            || bron.armBoven.contains(l.armL.houding ?? "") || bron.armBoven.contains(l.armR.houding ?? "") || l.houding == "salto"
        return MDKtjeDraagt(op: draagt.op.filter { bron.opLijf[$0] != nil && !l.op.contains($0) && ($0 == "zonnebril" || !bezet) },
                            los: draagt.los.filter { bron.los[$0] != nil && !l.los.contains($0) })
    }
    private static func stukken(_ namen: [String], _ uit: [String: String]) -> String { namen.map { uit[$0] ?? "" }.joined() }
    private static func vastOp(_ namen: [String]) -> String { namen.isEmpty ? "" : "<g class=\"mdktje-op mdktje-draagt\">\(stukken(namen, bron.opLijf))</g>" }
    private static func vastLos(_ namen: [String]) -> String { namen.isEmpty ? "" : "<g class=\"mdktje-vast\">\(stukken(namen, bron.los))</g>" }

    /// Eén stand als SVG-tekst.
    static func standSvg(_ a: MDKtjeLagen, draagt: MDKtjeDraagt? = nil) -> String {
        let l = lagen(a), aan = vandaagAan(l, draagt)
        let ogen = aan.op.contains("zonnebril") ? "" : "<g class=\"mdktje-ogen mdktje-o-\(l.ogen)\">\(bron.ogen[l.ogen] ?? bron.oog)</g>"
        let op = l.op.isEmpty ? "" : "<g class=\"mdktje-op mdktje-kom\">\(stukken(l.op, bron.opLijf))</g>"
        let los = l.los.isEmpty ? "" : "<g class=\"mdktje-los mdktje-kom\">\(stukken(l.los, bron.los))</g>"
        return svg("<g class=\"mdktje-houding\(l.houding.isEmpty ? "" : " mdktje-h-\(l.houding)")\"><g class=\"mdktje-lijf mdktje-l-\(l.lijf)\"><g class=\"mdktje-vel\">\(been(0, l.benen))\(been(1, l.benen))<path d=\"\(bron.lijf)\"/></g>\(ogen)\(arm("L", l.armL))\(arm("R", l.armR))\(op)\(vastOp(aan.op))</g></g>\(vastLos(aan.los))\(los)")
    }
    static func standSvg(_ stand: MDKtjeStand, draagt: MDKtjeDraagt? = nil) -> String { standSvg(MDKtjeStanden.gegevens(stand).a, draagt: draagt) }

    /// De overgang tussen twee standen (ongeveer een halve seconde): de dingen van de oude stand krimpen weg, de armen
    /// draaien naar hun nieuwe houding, het lijf zakt even door en veert terug, de ogen knipperen. Wat hij de hele dag
    /// draagt, blijft staan als het bij beide standen past.
    static func overgangSvg(_ van: MDKtjeLagen, _ naar: MDKtjeLagen, draagt: MDKtjeDraagt? = nil) -> String {
        let v = lagen(van), n = lagen(naar), aanV = vandaagAan(v, draagt), aanN = vandaagAan(n, draagt)
        let aan = MDKtjeDraagt(op: aanV.op.filter { aanN.op.contains($0) }, los: aanV.los.filter { aanN.los.contains($0) })
        // Van of naar het podium stapt hij af of op, zodat hij niet verspringt.
        let houding: String
        if v.houding == "lig" && n.houding != "lig" { houding = " mdktje-h-t-op" }
        else if n.houding == "lig" && v.houding != "lig" { houding = " mdktje-h-t-lig" }
        else if v.houding == "lig" { houding = " mdktje-h-lig" }
        else if v.houding == "podium" && n.houding != "podium" { houding = " mdktje-h-t-af" }
        else if n.houding == "podium" && v.houding != "podium" { houding = " mdktje-h-t-opstap" }
        else if v.houding == "podium" { houding = " mdktje-h-podium" }
        else { houding = "" }
        let ogen = aan.op.contains("zonnebril") ? "" : "<g class=\"mdktje-ogen mdktje-o-knijp\">\(bron.oog)</g>"
        let op = v.op.isEmpty ? "" : "<g class=\"mdktje-op mdktje-weg\">\(stukken(v.op, bron.opLijf))</g>"
        let los = v.los.isEmpty ? "" : "<g class=\"mdktje-los mdktje-weg\">\(stukken(v.los, bron.los))</g>"
        return svg("<g class=\"mdktje-houding\(houding)\"><g class=\"mdktje-lijf mdktje-l-t\" style=\"--van:\(bron.lijfStand[v.lijf] ?? "scale(1,1)");--naar:\(bron.lijfStand[n.lijf] ?? "scale(1,1)")\"><g class=\"mdktje-vel\">\(been(0, ""))\(been(1, ""))<path d=\"\(bron.lijf)\"/></g>\(ogen)\(armOvergang("L", v.armL, n.armL))\(armOvergang("R", v.armR, n.armR))\(op)\(vastOp(aan.op))</g></g>\(vastLos(aan.los))\(los)")
    }
    static func overgangSvg(_ van: MDKtjeStand, _ naar: MDKtjeStand, draagt: MDKtjeDraagt? = nil) -> String {
        overgangSvg(MDKtjeStanden.gegevens(van).a, MDKtjeStanden.gegevens(naar).a, draagt: draagt)
    }
}

/// De feestdagen van het MDK'tje (assets/ui/mdktje-feestdagen.js): de tien wettelijke feestdagen in België, plus de
/// dagen die bijna iedereen viert of kent. Per feestdag wat hij die dag draagt of bij zich heeft, en de animatie
/// die hij één keer speelt op het beginscherm.
enum MDKtjeFeestdagen {
    private static let utc: Calendar = { var k = Calendar(identifier: .gregorian); k.timeZone = TimeZone(identifier: "UTC")!; return k }()
    private static func iso(_ jaar: Int, _ maand: Int, _ dag: Int) -> String { String(format: "%04d-%02d-%02d", jaar, maand, dag) }
    private static func datum(_ iso: String) -> Date? {
        let d = iso.split(separator: "-").compactMap { Int($0) }
        guard d.count == 3 else { return nil }
        return utc.date(from: DateComponents(year: d[0], month: d[1], day: d[2], hour: 12))
    }
    private static func plus(_ dag: String, _ n: Int) -> String {
        guard let d = datum(dag), let nieuw = utc.date(byAdding: .day, value: n, to: d) else { return dag }
        let c = utc.dateComponents([.year, .month, .day], from: nieuw)
        return iso(c.year ?? 0, c.month ?? 0, c.day ?? 0)
    }
    static func isDatum(_ tekst: String) -> Bool {
        let t = Array(tekst.utf8)
        guard t.count == 10 else { return false }
        return t.enumerated().allSatisfy { i, c in i == 4 || i == 7 ? c == UInt8(ascii: "-") : (c >= 48 && c <= 57) }
    }

    /// Paaszondag (gregoriaanse kalender, de rekenwijze van Meeus, Jones en Butcher).
    static func pasen(_ jaar: Int) -> String {
        let a = jaar % 19, b = jaar / 100, c = jaar % 100, d = b / 4, e = b % 4, f = (b + 8) / 25, g = (b - f + 1) / 3
        let h = (19 * a + b - d - g + 15) % 30, i = c / 4, k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = (a + 11 * h + 22 * l) / 451
        return iso(jaar, (h + l - 7 * m + 114) / 31, ((h + l - 7 * m + 114) % 31) + 1)
    }
    /// De n-de zondag van een maand.
    static func zondag(_ jaar: Int, _ maand: Int, _ n: Int) -> String {
        let eerste = (datum(iso(jaar, maand, 1)).map { utc.component(.weekday, from: $0) } ?? 1) - 1
        return iso(jaar, maand, 1 + ((7 - eerste) % 7) + 7 * (n - 1))
    }
    /// De dagen van één jaar, in volgorde van voorrang: valt er meer dan één feestdag op een dag, dan telt de eerste.
    static func kalender(_ jaar: Int) -> [(String, String)] {
        let p = pasen(jaar)
        return [
            (iso(jaar, 1, 1), "nieuwjaar"), (iso(jaar, 12, 31), "nieuwjaar"),
            (iso(jaar, 1, 6), "driekoningen"), (iso(jaar, 2, 14), "valentijn"),
            (p, "pasen"), (plus(p, 1), "pasen"),
            (iso(jaar, 5, 1), "mei"), (zondag(jaar, 5, 2), "moederdag"), (zondag(jaar, 6, 2), "vaderdag"),
            (plus(p, 39), "hemelvaart"), (plus(p, 49), "pinksteren"), (plus(p, 50), "pinksteren"),
            (iso(jaar, 7, 21), "nationaal"), (iso(jaar, 8, 15), "zomer"),
            (iso(jaar, 10, 31), "halloween"), (iso(jaar, 11, 1), "allerheiligen"), (iso(jaar, 11, 2), "allerheiligen"), (iso(jaar, 11, 11), "wapenstilstand"),
            (iso(jaar, 12, 5), "sinterklaas"), (iso(jaar, 12, 6), "sinterklaas"),
            (iso(jaar, 12, 24), "kerst"), (iso(jaar, 12, 25), "kerst"), (iso(jaar, 12, 26), "kerst"),
            // Carnaval: de zondag, maandag en dinsdag voor Aswoensdag.
            (plus(p, -49), "carnaval"), (plus(p, -48), "carnaval"), (plus(p, -47), "carnaval"),
        ]
    }
    static let sleutels: [String] = MDKtjeBron.gedeeld.feestdagen.keys.sorted()

    /// Een feestdag bij zijn sleutel ("kerst"), met de animatie die op `datum` speelt. Welke van de twee animaties
    /// het is, volgt uit de datum (het jaar plus de dag).
    static func feestdag(_ sleutel: String, datum: String) -> MDKtjeFeestdag? {
        guard let f = MDKtjeBron.gedeeld.feestdagen[sleutel], isDatum(datum) else { return nil }
        let lijst = (f.standen?.isEmpty == false ? f.standen! : [f.stand]).compactMap(MDKtjeStand.init(rawValue:))
        guard !lijst.isEmpty, let jaar = Int(datum.prefix(4)), let dag = Int(datum.suffix(2)) else { return nil }
        return MDKtjeFeestdag(sleutel: sleutel, naam: f.naam, op: f.op, los: f.los, stand: lijst[(jaar + dag + 1) % lijst.count], standen: lijst, rustig: f.rustig == true)
    }
    /// De feestdag van een datum (JJJJ-MM-DD), of nil.
    static func op(_ datum: String) -> MDKtjeFeestdag? {
        guard isDatum(datum), let jaar = Int(datum.prefix(4)), let sleutel = kalender(jaar).first(where: { $0.0 == datum })?.1 else { return nil }
        return feestdag(sleutel, datum: datum)
    }
    /// De datum van het toestel als JJJJ-MM-DD (de plaatselijke dag: het is feest waar de klant is).
    static func lokaleDag(_ nu: Date = Date()) -> String {
        let c = Calendar(identifier: .gregorian).dateComponents([.year, .month, .day], from: nu)
        return iso(c.year ?? 0, c.month ?? 0, c.day ?? 0)
    }
}
