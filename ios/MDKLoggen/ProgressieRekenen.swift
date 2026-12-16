// De rekenregels van de pagina Progressie, overgenomen uit de web-app zodat beide dezelfde cijfers tonen:
//   - assets/features/client/progressie-model.js (gewicht, weken, voeding per dag, schaal van de staven)
//   - assets/services/training-rekenen.js (sessies per oefening, records, verloop, volume)
//   - assets/features/client/spieren-model.js (sets per spier)
// Zuivere functies: geen scherm en geen netwerk. Niets wordt geschat behalve de 1RM (Epley, 2 tot 10 herhalingen).
import Foundation

enum PDag {
    private static let kalender: Calendar = { var k = Calendar(identifier: .gregorian); k.timeZone = TimeZone(identifier: "UTC")!; return k }()
    private static let vorm: DateFormatter = {
        let f = DateFormatter(); f.calendar = Calendar(identifier: .gregorian); f.locale = Locale(identifier: "en_US_POSIX")
        f.timeZone = TimeZone(identifier: "UTC"); f.dateFormat = "yyyy-MM-dd"; return f
    }()
    static func datum(_ iso: String) -> Date? { vorm.date(from: iso) }
    static func geldig(_ iso: String) -> Bool { iso.count == 10 && datum(iso) != nil }
    static func terug(_ iso: String, _ dagen: Int) -> String {
        guard let d = datum(iso), let n = kalender.date(byAdding: .day, value: -dagen, to: d) else { return iso }
        return vorm.string(from: n)
    }
    static func tussen(_ van: String, _ tot: String) -> Int {
        guard let a = datum(van), let b = datum(tot) else { return 0 }
        return Int((b.timeIntervalSince(a) / 86_400).rounded())
    }
    /// De maandag van de week waarin een dag valt.
    static func maandag(_ iso: String) -> String {
        guard let d = datum(iso) else { return iso }
        let weekdag = kalender.component(.weekday, from: d) // zondag = 1
        return terug(iso, (weekdag + 5) % 7)
    }
    /// "8 dec 2026", zoals formatDate in de web-app.
    static func lang(_ iso: String?) -> String {
        guard let iso, let d = datum(String(iso.prefix(10))) else { return "—" }
        let f = DateFormatter(); f.locale = Opmaak.locale; f.timeZone = TimeZone(identifier: "UTC"); f.dateFormat = "d MMM yyyy"
        return f.string(from: d).replacingOccurrences(of: ".", with: "")
    }
    static func kort(_ iso: String?) -> String {
        guard let iso, let d = datum(String(iso.prefix(10))) else { return "" }
        let f = DateFormatter(); f.locale = Opmaak.locale; f.timeZone = TimeZone(identifier: "UTC"); f.dateFormat = "d MMM"
        return f.string(from: d).replacingOccurrences(of: ".", with: "")
    }
}

struct PPunt: Identifiable { let datum: String; let waarde: Double; var id: String { datum } }
struct PPeriode { let punten: [PPunt]; let eerste: PPunt?; let laatste: PPunt?; let verschil: Double? }
struct PLijn {
    struct Plek { let x: Double; let y: Double }
    let laag: Double, hoog: Double, yLaag: Double, yHoog: Double
    let doel: (waarde: Double, y: Double)?
    let punten: [Plek]
}
struct PWeek: Identifiable { let start: String; let aantal: Int; let volume: Double; let huidig: Bool; var id: String { start } }
struct PVoedingDag: Identifiable { let datum: String; let kcal: Double; let eiwit: Double; let gelogd: Bool; let vandaag: Bool; var id: String { datum } }
struct PVoeding { let dagen: [PVoedingDag]; let gelogd: Int; let gemiddeldKcal: Double?; let gemiddeldEiwit: Double? }

struct PWaarde { let waarde: Double; var kg: Double? = nil; var reps: Int? = nil; var datum: String = "" }
struct PSessie { let datum: String; let sets: Int; let topKg: Double; let topReps: Int; let e1rm: PWaarde?; let volume: Double; let reps: Int; let score: Double? }
struct POefening { let sleutel: String; let naam: String; let gewogen: Bool; let sessies: [PSessie] }
struct PRecord: Identifiable { let sleutel: String; let naam: String; let soort: String; let datum: String; let waarde: PWaarde; var id: String { sleutel } }
struct PVerloop { let status: String; let eerderKg: Double; let eerderReps: Int; let recentKg: Double; let recentReps: Int }
struct PReeks: Identifiable { let datum: String; let score: Double?; let kg: Double; let reps: Int; var id: String { datum } }
struct POverzicht: Identifiable {
    let sleutel: String, naam: String, gewogen: Bool, aantal: Int, laatste: String
    let ooit: [String: PWaarde], recent: [String: PWaarde]
    let verloop: PVerloop?
    let reeks: [PReeks]
    var id: String { sleutel }
    var soorten: [String] { gewogen ? ["gewicht", "e1rm", "volume"] : ["reps"] }
}
struct PSpier: Identifiable { let spier: String; let label: String; let sets: Double; let oefeningen: [(naam: String, sets: Double)]; var id: String { spier } }

/// Eén oefening uit data/exercises.json: alleen wat de spierkaart nodig heeft.
struct POefenInfo: Decodable {
    let id: String
    let name_nl: String?
    let spiergroep: String?
    let spieren: [String]?
    let hulpspieren: [String]?
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: Sleutels.self)
        if let s = try? c.decode(String.self, forKey: .id) { id = s } else if let n = try? c.decode(Double.self, forKey: .id) { id = String(Int64(n)) } else { id = "" }
        name_nl = try? c.decode(String.self, forKey: .name_nl)
        spiergroep = try? c.decode(String.self, forKey: .spiergroep)
        spieren = try? c.decode([String].self, forKey: .spieren)
        hulpspieren = try? c.decode([String].self, forKey: .hulpspieren)
    }
    enum Sleutels: String, CodingKey { case id, name_nl, spiergroep, spieren, hulpspieren }
}

enum PRekenen {
    static func rond1(_ v: Double) -> Double { (v * 10).rounded() / 10 }
    static func rond2(_ v: Double) -> Double { (v * 100).rounded() / 100 }
    static func datumVan(_ rij: JSON) -> String { rij["log_date"].tekst ?? rij["data"]["datum"].tekst ?? "" }
    static func setsVan(_ rij: JSON) -> [JSON] { rij["data"]["sets"].lijst }
    private static func eerste(_ a: JSON, _ b: JSON) -> JSON { a.isNull ? b : a }

    /// Getallen zoals de klant ze leest: hoogstens twee decimalen, een komma, een punt per duizend.
    static func nl(_ n: Double) -> String { Opmaak.getal(n, decimalen: 2) }
    static func setTekst(kg: Double, reps: Int) -> String { kg > 0 ? "\(nl(kg)) kg × \(reps)" : "\(reps) herhalingen" }
    static func recordTekst(_ soort: String, _ w: PWaarde) -> String {
        switch soort {
        case "gewicht": return setTekst(kg: w.kg ?? w.waarde, reps: w.reps ?? 0)
        case "e1rm": return "\(nl(w.waarde)) kg"
        case "volume": return "\(nl(w.waarde.rounded())) kg"
        default: return "\(Int(w.waarde)) herhalingen"
        }
    }
    static let soortLabel = ["gewicht": "Zwaarste set", "e1rm": "Geschatte 1RM", "volume": "Meeste volume", "reps": "Meeste herhalingen"]
    static let statusLabel = ["sterker": "Sterker", "plateau": "Plateau", "terugval": "Terugval"]
    static func setsTekst(_ sets: Double) -> String { "\(Opmaak.getal(sets, decimalen: 1)) \(sets == 1 ? "set" : "sets")" }

    // MARK: gewicht en lichaamssamenstelling

    private static let velden: [String: (sleutels: [String], max: Double)] = [
        "gewicht": (["weight", "weight_kg", "gewicht_kg", "gewicht", "tanitaGewicht"], 500),
        "vet": (["fat_pct", "tanitaVet"], 90),
        "spier": (["muscle", "muscle_kg", "tanitaSpier"], 300),
    ]

    /// Eén waarde per dag, oudste eerst. Een meting wint van het dagboek van dezelfde dag.
    static func reeks(_ veld: String, metingen: [JSON], dagboek: [JSON], vandaag: String) -> [PPunt] {
        guard let regel = velden[veld] else { return [] }
        var perDag: [String: Double] = [:]
        for rijen in [metingen, dagboek] {
            for rij in rijen {
                let datum = rij["log_date"].tekst ?? ""
                guard PDag.geldig(datum), datum <= vandaag, perDag[datum] == nil else { continue }
                for sleutel in regel.sleutels {
                    if case .bool = rij["data"][sleutel] { continue }
                    if let n = rij["data"][sleutel].getal, n.isFinite, n > 0, n <= regel.max { perDag[datum] = n; break }
                }
            }
        }
        return perDag.map { PPunt(datum: $0.key, waarde: $0.value) }.sorted { $0.datum < $1.datum }
    }

    static func periode(_ reeks: [PPunt], vandaag: String, dagen: Int) -> PPeriode {
        let vanaf = PDag.terug(vandaag, dagen - 1), punten = reeks.filter { $0.datum >= vanaf && $0.datum <= vandaag }
        let verschil: Double? = punten.count > 1 ? rond1(punten.last!.waarde - punten.first!.waarde) : nil
        return PPeriode(punten: punten, eerste: punten.first, laatste: punten.last, verschil: verschil)
    }

    /// Waar elk punt staat in een vlak van 0 tot 100 (y: 0 is boven). De schaal is nooit smaller dan 2 en rekt mee tot het doel erin past.
    static func lijn(_ punten: [PPunt], doel: Double?) -> PLijn? {
        guard punten.count >= 2 else { return nil }
        let waarden = punten.map(\.waarde), laag = waarden.min()!, hoog = waarden.max()!
        let onder = doel.map { min(laag, $0) } ?? laag, top = doel.map { max(hoog, $0) } ?? hoog
        let bereik = max(2, (top - onder) * 1.25), boven = (onder + top) / 2 + bereik / 2
        let dagen = Double(max(1, PDag.tussen(punten.first!.datum, punten.last!.datum)))
        func plaats(_ w: Double) -> Double { rond2(100 * (boven - w) / bereik) }
        return PLijn(laag: laag, hoog: hoog, yLaag: plaats(laag), yHoog: plaats(hoog), doel: doel.map { ($0, plaats($0)) },
                     punten: punten.map { .init(x: rond2(100 * Double(PDag.tussen(punten.first!.datum, $0.datum)) / dagen), y: plaats($0.waarde)) })
    }

    // MARK: volume en weken

    static func setVolume(_ set: JSON) -> Double {
        guard let kg = eerste(set["weight_kg"], set["kg"]).getal, let reps = eerste(set["reps"], set["reps_done"]).getal, kg > 0, reps > 0 else { return 0 }
        return kg * reps
    }
    static func workoutVolume(_ rij: JSON) -> Double { setsVan(rij).reduce(0) { $0 + setVolume($1) }.rounded() }
    static func totaalVolume(_ rijen: [JSON]) -> Double { rijen.reduce(0) { $0 + workoutVolume($1) } }

    static func weken(_ rijen: [JSON], vandaag: String, aantal: Int = 8) -> [PWeek] {
        let dezeWeek = PDag.maandag(vandaag)
        let starts = (0..<aantal).map { PDag.terug(dezeWeek, 7 * (aantal - 1 - $0)) }
        var telling: [String: (Int, Double)] = Dictionary(uniqueKeysWithValues: starts.map { ($0, (0, 0)) })
        for rij in rijen {
            let datum = datumVan(rij)
            guard PDag.geldig(datum), datum <= vandaag else { continue }
            let week = PDag.maandag(datum)
            if let w = telling[week] { telling[week] = (w.0 + 1, w.1 + workoutVolume(rij)) }
        }
        return starts.map { PWeek(start: $0, aantal: telling[$0]!.0, volume: telling[$0]!.1, huidig: $0 == dezeWeek) }
    }

    /// De gelogde voeding per dag. Een dag zonder log telt niet mee in het gemiddelde.
    static func voeding(_ rijen: [JSON], vandaag: String, dagen: Int) -> PVoeding {
        let lijst = (0..<dagen).map { PDag.terug(vandaag, dagen - 1 - $0) }
        var perDag: [String: (kcal: Double, eiwit: Double, items: Int)] = Dictionary(uniqueKeysWithValues: lijst.map { ($0, (0, 0, 0)) })
        for rij in rijen {
            let datum = datumVan(rij)
            guard var dag = perDag[datum] else { continue }
            let items = rij["data"]["items"].lijst
            for item in items { dag.kcal += item["kcal"].getal ?? 0; dag.eiwit += item["eiwit"].getal ?? 0 }
            dag.items += items.count
            perDag[datum] = dag
        }
        let uit = lijst.map { d -> PVoedingDag in let v = perDag[d]!; return PVoedingDag(datum: d, kcal: v.kcal.rounded(), eiwit: rond1(v.eiwit), gelogd: v.items > 0, vandaag: d == vandaag) }
        let gelogd = uit.filter(\.gelogd), n = Double(gelogd.count)
        return PVoeding(dagen: uit, gelogd: gelogd.count, gemiddeldKcal: gelogd.isEmpty ? nil : (gelogd.reduce(0) { $0 + $1.kcal } / n).rounded(),
                        gemiddeldEiwit: gelogd.isEmpty ? nil : rond1(gelogd.reduce(0) { $0 + $1.eiwit } / n))
    }

    // MARK: records en verloop

    static func geschatte1RM(_ kg: Double, _ reps: Int) -> Double? {
        guard kg > 0, kg <= 1500, reps >= 1, reps <= 10 else { return nil }
        return rond2(reps == 1 ? kg : kg * (1 + Double(reps) / 30))
    }

    static func oefenSleutel(_ set: JSON) -> String? {
        let id = (set["exercise_id"].idTekst ?? "").trimmingCharacters(in: .whitespaces), naam = (set["exercise_name"].tekst ?? "").trimmingCharacters(in: .whitespaces)
        if !id.isEmpty { return id }
        return naam.isEmpty ? nil : "naam:" + naam.precomposedStringWithCompatibilityMapping.lowercased()
    }

    /// Alle sessies per oefening, oudste eerst. Een sessie is één dag.
    static func sessiesPerOefening(_ rijen: [JSON]) -> [POefening] {
        struct Bak { var naam = ""; var naamDatum = ""; var perDag: [String: [(kg: Double, reps: Int)]] = [:] }
        var bakken: [String: Bak] = [:], volgorde: [String] = []
        for rij in rijen {
            let datum = datumVan(rij)
            guard PDag.geldig(datum) else { continue }
            for set in setsVan(rij) {
                guard let sleutel = oefenSleutel(set), let reps = eerste(set["reps"], set["reps_done"]).getal, reps > 0, reps == reps.rounded(), reps <= 1000 else { continue }
                let kg = eerste(set["weight_kg"], set["kg"]).getal ?? 0
                guard kg >= 0, kg <= 1500 else { continue }
                if bakken[sleutel] == nil { bakken[sleutel] = Bak(); volgorde.append(sleutel) }
                let naam = (set["exercise_name"].tekst ?? "").trimmingCharacters(in: .whitespaces)
                if !naam.isEmpty, datum >= bakken[sleutel]!.naamDatum { bakken[sleutel]!.naam = naam; bakken[sleutel]!.naamDatum = datum }
                bakken[sleutel]!.perDag[datum, default: []].append((kg, Int(reps)))
            }
        }
        return volgorde.map { sleutel in
            let bak = bakken[sleutel]!, dagen = bak.perDag.sorted { $0.key < $1.key }
            let gewogen = dagen.contains { $0.value.contains { $0.kg > 0 } }
            let naam = bak.naam.isEmpty ? (sleutel.hasPrefix("naam:") ? String(sleutel.dropFirst(5)) : sleutel) : bak.naam
            return POefening(sleutel: sleutel, naam: naam, gewogen: gewogen, sessies: dagen.map { sessie($0.key, $0.value, gewogen) })
        }
    }

    private static func sessie(_ datum: String, _ sets: [(kg: Double, reps: Int)], _ gewogen: Bool) -> PSessie {
        var top: (kg: Double, reps: Int)? = nil, e1rm: PWaarde? = nil, volume = 0.0, reps = 0, score: Double? = nil
        for set in sets {
            volume += set.kg * Double(set.reps); reps = max(reps, set.reps)
            if top == nil || set.kg > top!.kg || (set.kg == top!.kg && set.reps > top!.reps) { top = set }
            if let s = geschatte1RM(set.kg, set.reps), e1rm == nil || s > e1rm!.waarde { e1rm = PWaarde(waarde: s, kg: set.kg, reps: set.reps) }
            let s: Double? = gewogen ? (set.kg > 0 ? set.kg * (1 + Double(set.reps) / 30) : nil) : Double(set.reps)
            if let s, score == nil || s > score! { score = s }
        }
        return PSessie(datum: datum, sets: sets.count, topKg: top?.kg ?? 0, topReps: top?.reps ?? 0, e1rm: e1rm, volume: rond2(volume), reps: reps, score: score)
    }

    static func soorten(_ o: POefening) -> [String] { o.gewogen ? ["gewicht", "e1rm", "volume"] : ["reps"] }
    private static func waarde(_ soort: String, _ s: PSessie) -> PWaarde? {
        switch soort {
        case "gewicht": return s.topKg > 0 ? PWaarde(waarde: s.topKg, kg: s.topKg, reps: s.topReps) : nil
        case "e1rm": return s.e1rm
        case "volume": return s.volume > 0 ? PWaarde(waarde: s.volume) : nil
        default: return s.reps > 0 ? PWaarde(waarde: Double(s.reps)) : nil
        }
    }
    private static func beter(_ soort: String, _ nieuw: PWaarde, _ oud: PWaarde) -> Bool {
        nieuw.waarde > oud.waarde || (soort == "gewicht" && nieuw.waarde == oud.waarde && (nieuw.reps ?? 0) > (oud.reps ?? 0))
    }

    static func beste(_ o: POefening, vanaf: String = "") -> [String: PWaarde] {
        var uit: [String: PWaarde] = [:]
        for s in o.sessies where s.datum >= vanaf {
            for soort in soorten(o) {
                guard var w = waarde(soort, s) else { continue }
                if uit[soort] == nil || beter(soort, w, uit[soort]!) { w.datum = s.datum; uit[soort] = w }
            }
        }
        return uit
    }

    /// Elke keer dat een record verbeterd werd. De eerste sessie zet de lat en telt zelf niet.
    static func recordVerloop(_ o: POefening) -> [PRecord] {
        var best: [String: PWaarde] = [:], uit: [PRecord] = []
        for s in o.sessies {
            for soort in soorten(o) {
                guard var w = waarde(soort, s) else { continue }
                guard let oud = best[soort] else { best[soort] = w; continue }
                if beter(soort, w, oud) { w.datum = s.datum; uit.append(PRecord(sleutel: o.sleutel, naam: o.naam, soort: soort, datum: s.datum, waarde: w)); best[soort] = w }
            }
        }
        return uit
    }

    private static let voorrang = ["gewicht", "e1rm", "volume", "reps"]
    /// De nieuwe records van de voorbije dagen: per oefening de recentste verbetering. Nieuwste eerst.
    static func nieuweRecords(_ oefeningen: [POefening], vandaag: String, dagen: Int = 30) -> [PRecord] {
        let vanaf = PDag.terug(vandaag, dagen - 1)
        var uit: [PRecord] = []
        for o in oefeningen {
            let recent = recordVerloop(o).filter { $0.datum >= vanaf && $0.datum <= vandaag }
            guard let laatste = recent.map(\.datum).max() else { continue }
            if let kies = recent.filter({ $0.datum == laatste }).min(by: { voorrang.firstIndex(of: $0.soort)! < voorrang.firstIndex(of: $1.soort)! }) { uit.append(kies) }
        }
        return uit.sorted { $0.datum != $1.datum ? $0.datum > $1.datum : $0.naam.localizedCompare($1.naam) == .orderedAscending }
    }

    /// Sterker, plateau of terugval: de beste van de laatste twee sessies tegenover de sessies daarvoor, binnen de laatste zes.
    static func verloop(_ o: POefening, vandaag: String) -> PVerloop? {
        let sessies = o.sessies.filter { $0.score != nil && $0.datum <= vandaag }
        guard sessies.count >= 4, let laatste = sessies.last, PDag.tussen(laatste.datum, vandaag) <= 35 else { return nil }
        let venster = Array(sessies.suffix(6))
        func top(_ lijst: [PSessie]) -> PSessie { lijst.dropFirst().reduce(lijst[0]) { $1.score! > $0.score! ? $1 : $0 } }
        let recent = top(Array(venster.suffix(2))), eerder = top(Array(venster.dropLast(2)))
        let verschil = (recent.score! - eerder.score!) / eerder.score!
        let status = verschil > 0.0005 ? "sterker" : verschil <= -0.05 ? "terugval" : "plateau"
        return PVerloop(status: status, eerderKg: eerder.topKg, eerderReps: eerder.topReps, recentKg: recent.topKg, recentReps: recent.topReps)
    }

    static func overzicht(_ oefeningen: [POefening], vandaag: String, dagen: Int = 30) -> [POverzicht] {
        let vanaf = PDag.terug(vandaag, dagen - 1)
        return oefeningen.filter { !$0.sessies.isEmpty }.map { o in
            POverzicht(sleutel: o.sleutel, naam: o.naam, gewogen: o.gewogen, aantal: o.sessies.count, laatste: o.sessies.last!.datum,
                       ooit: beste(o), recent: beste(o, vanaf: vanaf), verloop: verloop(o, vandaag: vandaag),
                       reeks: o.sessies.suffix(10).map { PReeks(datum: $0.datum, score: $0.score, kg: $0.topKg, reps: $0.topReps) })
        }.sorted { $0.laatste != $1.laatste ? $0.laatste > $1.laatste : $0.naam.localizedCompare($1.naam) == .orderedAscending }
    }

    // MARK: spieren

    static let spieren: [(String, String)] = [("borst", "Borst"), ("schouders", "Schouders"), ("biceps", "Biceps"), ("triceps", "Triceps"), ("onderarmen", "Onderarmen"), ("buik", "Buik"),
        ("schuine-buik", "Schuine buikspieren"), ("lats", "Lats"), ("bovenrug", "Bovenrug"), ("trapezius", "Trapezius"), ("onderrug", "Onderrug"), ("billen", "Billen"),
        ("quadriceps", "Quadriceps"), ("hamstrings", "Hamstrings"), ("adductoren", "Adductoren"), ("kuiten", "Kuiten")]
    private static let spierNamen = Dictionary(uniqueKeysWithValues: spieren)
    private static let groep: [String: [(String, Double)]] = ["borst": [("borst", 1)], "rug": [("lats", 0.5), ("bovenrug", 0.5)], "benen": [("quadriceps", 0.5), ("hamstrings", 0.5)],
        "armen": [("biceps", 0.5), ("triceps", 0.5)], "core": [("buik", 1)], "schouders": [("schouders", 1)], "billen": [("billen", 1)], "kuiten": [("kuiten", 1)]]

    /// Welke spieren een oefening traint: een hoofdspier telt één keer, een hulpspier een halve keer.
    static func spierProfiel(_ o: POefenInfo?) -> [(String, Double)]? {
        guard let o else { return nil }
        if let lijst = o.spieren {
            let hoofd = lijst.filter { spierNamen[$0] != nil }
            let hulp = (o.hulpspieren ?? []).filter { spierNamen[$0] != nil && !hoofd.contains($0) }
            return hoofd.map { ($0, 1.0) } + hulp.map { ($0, 0.5) }
        }
        return groep[(o.spiergroep ?? "").lowercased()]
    }

    /// Sets per spier tussen twee datums (grenzen inbegrepen), de meest getrainde eerst.
    static func spierSets(_ rijen: [JSON], catalogus: [String: POefenInfo], vanaf: String, tot: String) -> [PSpier] {
        var telling: [String: (sets: Double, oefeningen: [String: Double])] = Dictionary(uniqueKeysWithValues: spieren.map { ($0.0, (0, [:])) })
        for rij in rijen {
            let datum = datumVan(rij)
            guard PDag.geldig(datum), datum >= vanaf, datum <= tot else { continue }
            for set in setsVan(rij) {
                guard let reps = eerste(set["reps"], set["reps_done"]).getal, reps > 0 else { continue }
                let info = catalogus[set["exercise_id"].idTekst ?? ""]
                guard let info, let profiel = spierProfiel(info) else { continue }
                let naam = info.name_nl ?? set["exercise_name"].tekst ?? info.id
                for (spier, gewicht) in profiel {
                    telling[spier]!.sets += gewicht
                    telling[spier]!.oefeningen[naam, default: 0] += gewicht
                }
            }
        }
        return spieren.map { (sleutel, label) in
            let t = telling[sleutel]!
            let oefeningen = t.oefeningen.map { (naam: $0.key, sets: rond1($0.value)) }.sorted { $0.sets != $1.sets ? $0.sets > $1.sets : $0.naam < $1.naam }
            return PSpier(spier: sleutel, label: label, sets: rond1(t.sets), oefeningen: oefeningen)
        }.sorted { $0.sets != $1.sets ? $0.sets > $1.sets : $0.label < $1.label }
    }

    /// Hoe sterk een spier kleurt: 0 niet, 1 licht, 2 gemiddeld, 3 veel. De grenzen gelden per week.
    static func niveau(_ sets: Double, dagen: Int) -> Int {
        guard sets > 0 else { return 0 }
        let perWeek = sets * 7 / Double(dagen)
        return perWeek < 4 ? 1 : perWeek < 10 ? 2 : 3
    }
}
