// De rekenregels van de detailpagina's van Progressie, overgenomen uit de web-app zodat beide dezelfde cijfers tonen:
//   - assets/features/client/progressie-model.js (gewicht, weken, voeding per dag)
//   - assets/features/client/progressie-detail-model.js (het vlak van je gewicht, records met het vorige beste, één training)
//   - assets/services/training-rekenen.js (sessies per oefening, records, verloop, volume)
//   - assets/features/client/spieren-model.js (sets per spier)
// Zuivere functies: geen scherm en geen netwerk. Niets wordt geschat behalve het maximum voor één herhaling (Epley, 2
// tot 10 herhalingen). Wat op de vier kaarten staat, rekent de server uit (`GET log/progressie`).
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
    /// "8 dec", enkel op een deelkaart: daar is geen plaats voor de maand voluit.
    static func kort(_ iso: String?) -> String {
        guard let iso, let d = datum(String(iso.prefix(10))) else { return "" }
        let f = DateFormatter(); f.locale = Taal.nu.locale; f.timeZone = TimeZone(identifier: "UTC"); f.dateFormat = "d MMM"
        return f.string(from: d).replacingOccurrences(of: ".", with: "")
    }
    /// "december", of "december 2025" als het niet dit jaar is.
    static func maand(_ iso: String, vandaag: String) -> String {
        guard let d = datum(String(iso.prefix(7)) + "-15") else { return "" }
        let f = DateFormatter(); f.locale = Taal.nu.locale; f.timeZone = TimeZone(identifier: "UTC"); f.dateFormat = iso.prefix(4) == vandaag.prefix(4) ? "MMMM" : "MMMM yyyy"
        return f.string(from: d)
    }
}

struct PPunt: Identifiable { let datum: String; let waarde: Double; var id: String { datum } }
struct PPeriode { let punten: [PPunt]; let eerste: PPunt?; let laatste: PPunt?; let verschil: Double? }
/// Een weging met het gemiddelde van die dag en de zes dagen ervoor.
struct PWeging: Identifiable, Equatable { let datum: String; let kg: Double; let gemiddelde: Double; var id: String { datum } }
/// Het stuk van de wegingen binnen een periode. `heel`: de reeks loopt over (bijna) de hele periode.
struct PGewicht { let punten: [PWeging]; let heel: Bool; let verschil: Double?; var eerste: PWeging? { punten.first }; var laatste: PWeging? { punten.last } }
/// Waar een lijn staat in een vlak van 0 tot 1 (x van links, y van boven), met de losse punten en het doel.
struct PVlak {
    struct Plek { let x: Double; let y: Double }
    let lijn: [Plek]
    var punten: [Plek] = []
    var doel: (waarde: Double, y: Double)? = nil
}
struct PWeek: Identifiable { let start: String; let aantal: Int; let volume: Double; let huidig: Bool; var id: String { start } }
/// Wat er in een dag of een week eten zat, in kcal en gram.
struct PMacros: Equatable {
    var kcal = 0.0, eiwit = 0.0, kh = 0.0, vet = 0.0, vezels = 0.0
    static func + (a: PMacros, b: PMacros) -> PMacros { PMacros(kcal: a.kcal + b.kcal, eiwit: a.eiwit + b.eiwit, kh: a.kh + b.kh, vet: a.vet + b.vet, vezels: a.vezels + b.vezels) }
    func gedeeld(_ n: Double) -> PMacros { PMacros(kcal: (kcal / n).rounded(), eiwit: (eiwit / n).rounded(), kh: (kh / n).rounded(), vet: (vet / n).rounded(), vezels: (vezels / n).rounded()) }
}
/// Een staaf bij Voeding: één dag, of het gemiddelde per dag van de gelogde dagen van een week of een maand.
/// `nogNiet`: van deze week of maand is enkel vandaag gelogd. De staaf blijft leeg, maar er is wel iets gelogd.
struct PVoedingStaaf: Identifiable { let start: String; let macros: PMacros; let gelogd: Bool; let nu: Bool; var nogNiet = false; var id: String { start } }
/// Hoe breed zo'n staaf is.
enum PStap { case dag, week, maand }
/// Een punt op een lange lijn: de dag tot waar het telt, en de waarde. Zonder gegevens is er geen waarde.
struct PLang: Equatable { let datum: String; let waarde: Double? }
/// Eén oefening binnen een training, met elke set.
struct PTrainingDeel: Identifiable {
    struct Set: Identifiable { let id: Int; let reps: Double?; let kg: Double?; let zwaar: Double?; let minuten: Double?; let km: Double? }
    let id: String
    var naam: String
    var cardio = false, extra = false
    var van = ""
    var notities: [String] = []
    var sets: [Set] = []
}
struct PTraining: Identifiable { let id: String; let datum: String; let naam: String; let sets: Int; let volume: Double }

struct PWaarde { let waarde: Double; var kg: Double? = nil; var reps: Int? = nil; var datum: String = "" }
struct PSessie { let datum: String; let sets: Int; let topKg: Double; let topReps: Int; let e1rm: PWaarde?; let volume: Double; let reps: Int; let score: Double? }
struct POefening { let sleutel: String; let naam: String; let gewogen: Bool; let sessies: [PSessie] }
struct PRecord: Identifiable { let sleutel: String; let naam: String; let soort: String; let datum: String; let waarde: PWaarde; var ervoor: PWaarde? = nil; var id: String { sleutel } }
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

extension Opmaak {
    /// Zoals `getal`, maar een halve gaat naar boven, zoals op web: 81,25 wordt "81,3" en niet "81,2".
    static func afgerond(_ waarde: Double, decimalen: Int = 1) -> String {
        let schaal = pow(10, Double(decimalen))
        return getal((waarde * schaal).rounded() / schaal, decimalen: decimalen)
    }
}

enum PRekenen {
    static func rond1(_ v: Double) -> Double { (v * 10).rounded() / 10 }
    static func rond2(_ v: Double) -> Double { (v * 100).rounded() / 100 }
    static func datumVan(_ rij: JSON) -> String { rij["log_date"].tekst ?? rij["data"]["datum"].tekst ?? "" }
    static func setsVan(_ rij: JSON) -> [JSON] { rij["data"]["sets"].lijst }
    private static func eerste(_ a: JSON, _ b: JSON) -> JSON { a.isNull ? b : a }

    /// Getallen zoals de klant ze leest: hoogstens twee decimalen, een komma, een punt per duizend.
    static func nl(_ n: Double) -> String { Opmaak.afgerond(n, decimalen: 2) }
    static func setTekst(kg: Double, reps: Int) -> String { kg > 0 ? "\(nl(kg)) kg × \(reps)" : meervoud(reps, "1 herhaling", "{n} herhalingen") }
    static func recordTekst(_ soort: String, _ w: PWaarde) -> String {
        switch soort {
        case "gewicht": return setTekst(kg: w.kg ?? w.waarde, reps: w.reps ?? 0)
        case "e1rm": return "\(nl(w.waarde)) kg"
        case "volume": return "\(nl(w.waarde.rounded())) kg"
        default: return meervoud(Int(w.waarde), "1 herhaling", "{n} herhalingen")
        }
    }
    /// Een record in een gewone zin: "87,5 kg, 8 keer. Je vorige record was 85 kg." Bleef het gewicht gelijk, dan staan
    /// de herhalingen er twee keer: "87,5 kg, 8 keer. Je vorige record was 87,5 kg, 7 keer."
    static func recordZin(_ r: PRecord) -> String {
        func keer(_ n: Int) -> String { meervoud(n, "1 keer", "{n} keer") }
        /// Een schatting staat op één cijfer na de komma: meer zegt ze niet.
        func schatting(_ kg: Double) -> String { Opmaak.afgerond(kg) }
        let kg = r.waarde.kg ?? r.waarde.waarde, nieuw: String
        switch r.soort {
        case "gewicht": nieuw = "\(nl(kg)) kg, \(keer(r.waarde.reps ?? 0))."
        case "e1rm": nieuw = t("Geschat maximum: {kg} kg.", ["kg": schatting(r.waarde.waarde)])
        case "volume": nieuw = t("In totaal {volume} in één training.", ["volume": "\(nl(r.waarde.waarde.rounded())) kg"])
        default: nieuw = keer(Int(r.waarde.waarde)) + "."
        }
        guard let e = r.ervoor else { return nieuw }
        let oud: String
        switch r.soort {
        case "gewicht": oud = "\(nl(e.kg ?? e.waarde)) kg" + ((e.kg ?? e.waarde) == kg ? ", \(keer(e.reps ?? 0))" : "")
        case "e1rm": oud = "\(schatting(e.waarde)) kg"
        case "volume": oud = "\(nl(e.waarde.rounded())) kg"
        default: oud = keer(Int(e.waarde))
        }
        return nieuw + " " + t("Je vorige record was {oud}.", ["oud": oud])
    }
    static func soortLabel(_ soort: String) -> String {
        switch soort {
        case "gewicht": return t("Zwaarste set")
        case "e1rm": return t("Geschat maximum")
        case "volume": return t("Meeste volume")
        default: return t("Meeste herhalingen")
        }
    }
    static func setsTekst(_ sets: Double) -> String { "\(Opmaak.afgerond(sets)) \(sets == 1 ? t("set") : t("sets"))" }

    // MARK: gewicht en lichaamssamenstelling

    private static let velden: [String: (sleutels: [String], max: Double)] = [
        "gewicht": (["weight", "weight_kg", "gewicht_kg", "gewicht", "tanitaGewicht"], 500),
        "vet": (["fat_pct", "tanitaVet"], 90),
        "spier": (["muscle", "muscle_kg", "tanitaSpier"], 300),
        "taille": (["waist_cm"], 250),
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

    /// Verder terug dan 90 dagen rekent de app zelf, met dezelfde regel als de server: het gemiddelde van de wegingen van
    /// die dag en de zes dagen ervoor.
    static func metGemiddelde(_ reeks: [PPunt]) -> [PWeging] {
        reeks.enumerated().map { plek, punt in
            let van = PDag.terug(punt.datum, 6)
            var eerste = plek
            while eerste > 0, reeks[eerste - 1].datum >= van { eerste -= 1 }
            let mee = reeks[eerste...plek]
            return PWeging(datum: punt.datum, kg: punt.waarde, gemiddelde: (100 * mee.reduce(0) { $0 + $1.waarde } / Double(mee.count)).rounded() / 100)
        }
    }
    static func gewicht(_ punten: [PWeging], vandaag: String, dagen: Int) -> PGewicht {
        let vanaf = PDag.terug(vandaag, dagen - 1), stuk = punten.filter { $0.datum >= vanaf && $0.datum <= vandaag }.sorted { $0.datum < $1.datum }
        let heel = stuk.first.map { Double(PDag.tussen($0.datum, vandaag)) >= Double(dagen) * 5 / 6 } ?? false
        return PGewicht(punten: stuk, heel: heel, verschil: stuk.count > 1 ? rond1(rond1(stuk.last!.gemiddelde) - rond1(stuk.first!.gemiddelde)) : nil)
    }
    /// Het vlak van je gewicht: de schaal krijgt wat lucht, is nooit smaller dan 2 kg en rekt mee tot je doel erin past.
    static func gewichtVlak(_ punten: [PWeging], doel: Double?) -> PVlak? {
        guard punten.count >= 2, let eerste = punten.first, let laatste = punten.last else { return nil }
        let waarden = punten.flatMap { [$0.kg, $0.gemiddelde] } + (doel.map { [$0] } ?? [])
        let onder = waarden.min()!, top = waarden.max()!, bereik = max(2, (top - onder) * 1.16), boven = (onder + top) / 2 + bereik / 2
        let dagen = Double(max(1, PDag.tussen(eerste.datum, laatste.datum)))
        func y(_ w: Double) -> Double { (boven - w) / bereik }
        func x(_ datum: String) -> Double { Double(PDag.tussen(eerste.datum, datum)) / dagen }
        return PVlak(lijn: punten.map { .init(x: x($0.datum), y: y($0.gemiddelde)) }, punten: punten.map { .init(x: x($0.datum), y: y($0.kg)) }, doel: doel.map { ($0, y($0)) })
    }
    /// Het vlak van een oefening: elke keer even ver van de vorige, met lucht boven en onder.
    static func waardeVlak(_ waarden: [Double], doel: Double?) -> PVlak? {
        guard waarden.count >= 2 else { return nil }
        let alle = waarden + (doel.map { [$0] } ?? []), onder = alle.min()!, top = alle.max()!
        let bereik = max((top - onder) * 1.7, abs(top) * 0.06, 1), boven = (onder + top) / 2 + bereik / 2
        return PVlak(lijn: waarden.enumerated().map { .init(x: Double($0.offset) / Double(waarden.count - 1), y: (boven - $0.element) / bereik) }, doel: doel.map { ($0, (boven - $0) / bereik) })
    }

    // MARK: volume en weken

    static func setVolume(_ set: JSON) -> Double {
        guard let kg = eerste(set["weight_kg"], set["kg"]).getal, let reps = eerste(set["reps"], set["reps_done"]).getal, kg > 0, reps > 0 else { return 0 }
        return kg * reps
    }
    static func workoutVolume(_ rij: JSON) -> Double { setsVan(rij).reduce(0) { $0 + setVolume($1) }.rounded() }
    static func totaalVolume(_ rijen: [JSON]) -> Double { rijen.reduce(0) { $0 + workoutVolume($1) } }

    /// De laatste dertien weken, en nooit van voor je eerste training: een rij nullen vooraan zegt niets.
    static func weken(_ rijen: [JSON], vandaag: String, aantal: Int = 13) -> [PWeek] {
        guard let eerste = rijen.map(datumVan).filter({ PDag.geldig($0) && $0 <= vandaag }).min() else { return [] }
        let dezeWeek = PDag.maandag(vandaag)
        let starts = (0..<aantal).map { PDag.terug(dezeWeek, 7 * (aantal - 1 - $0)) }
        var telling: [String: (Int, Double)] = Dictionary(uniqueKeysWithValues: starts.map { ($0, (0, 0)) })
        for rij in rijen {
            let datum = datumVan(rij)
            guard PDag.geldig(datum), datum <= vandaag else { continue }
            let week = PDag.maandag(datum)
            if let w = telling[week] { telling[week] = (w.0 + 1, w.1 + workoutVolume(rij)) }
        }
        return starts.filter { $0 >= PDag.maandag(eerste) }.map { PWeek(start: $0, aantal: telling[$0]!.0, volume: telling[$0]!.1, huidig: $0 == dezeWeek) }
    }

    // MARK: voeding

    /// Wat er per dag gelogd is. Een dag zonder log staat er niet in: een lege dag is geen dag van nul kcal.
    private static func eten(_ rijen: [JSON], vandaag: String, dagen: Int) -> [String: PMacros] {
        let vanaf = PDag.terug(vandaag, dagen - 1)
        var perDag: [String: PMacros] = [:]
        for rij in rijen {
            let datum = datumVan(rij), items = rij["data"]["items"].lijst
            guard PDag.geldig(datum), datum >= vanaf, datum <= vandaag, !items.isEmpty else { continue }
            func veld(_ item: JSON, _ naam: String) -> Double { item[naam].getal ?? 0 }
            let maaltijd = items.reduce(PMacros()) { $0 + PMacros(kcal: veld($1, "kcal"), eiwit: veld($1, "eiwit"), kh: veld($1, "kh"), vet: veld($1, "vet"), vezels: veld($1, "vezels")) }
            perDag[datum] = (perDag[datum] ?? PMacros()) + maaltijd
        }
        return perDag
    }
    /// Het gemiddelde per dag waarop je iets logde. Vandaag telt niet mee, want die dag is nog niet om, tenzij het de
    /// enige is (zelfde regel als de server).
    static func voedingGemiddeld(_ rijen: [JSON], vandaag: String, dagen: Int) -> PMacros? {
        var perDag = eten(rijen, vandaag: vandaag, dagen: dagen)
        if perDag.count > 1 { perDag[vandaag] = nil }
        return perDag.isEmpty ? nil : perDag.values.reduce(PMacros(), +).gedeeld(Double(perDag.count))
    }
    /// Hoeveel dagen er tussen je eerste gelogde dag en vandaag zitten, beide mee: de periode van "All time".
    static func voedingDagen(_ rijen: [JSON], vandaag: String) -> Int {
        guard let eerste = rijen.filter({ !$0["data"]["items"].lijst.isEmpty }).map(datumVan).filter({ PDag.geldig($0) && $0 <= vandaag }).min() else { return 0 }
        return PDag.tussen(eerste, vandaag) + 1
    }
    /// Tot een maand een staaf per dag, tot een half jaar per week en daarboven per maand.
    static func voedingStap(_ dagen: Int) -> PStap { dagen <= 31 ? .dag : dagen <= 183 ? .week : .maand }
    /// Per week of per maand is een staaf het gemiddelde per dag van de gelogde dagen; vandaag telt dan niet mee.
    static func voedingStaven(_ rijen: [JSON], vandaag: String, dagen: Int) -> [PVoedingStaaf] {
        let perDag = eten(rijen, vandaag: vandaag, dagen: dagen), lijst = (0..<dagen).map { PDag.terug(vandaag, dagen - 1 - $0) }, stap = voedingStap(dagen)
        if stap == .dag { return lijst.map { PVoedingStaaf(start: $0, macros: (perDag[$0] ?? PMacros()).gedeeld(1), gelogd: perDag[$0] != nil, nu: $0 == vandaag) } }
        let bak: (String) -> String = { stap == .week ? PDag.maandag($0) : String($0.prefix(7)) + "-01" }
        let enkelVandaag = perDag.keys.allSatisfy { $0 == vandaag }
        var bakken: [(start: String, som: PMacros, gelogd: Double)] = []
        for dag in lijst {
            let start = bak(dag)
            if bakken.last?.start != start { bakken.append((start, PMacros(), 0)) }
            if let e = perDag[dag], dag != vandaag || enkelVandaag { bakken[bakken.count - 1].som = bakken[bakken.count - 1].som + e.gedeeld(1); bakken[bakken.count - 1].gelogd += 1 }
        }
        let staven = bakken.map { PVoedingStaaf(start: $0.start, macros: $0.gelogd > 0 ? $0.som.gedeeld($0.gelogd) : PMacros(), gelogd: $0.gelogd > 0, nu: $0.start == bak(vandaag), nogNiet: $0.start == bak(vandaag) && $0.gelogd == 0 && perDag[vandaag] != nil) }
        return Array(staven.drop { !$0.gelogd })
    }

    // MARK: van begin tot nu

    /// Een schaal met ronde getallen: de kleinste stap die hoogstens vijf vakken geeft. Begint ze niet bij nul (je gewicht),
    /// dan beslaat ze minstens 2 kg, met de lijn in het midden: een schommeling van een halve kilo vult niet de hele hoogte.
    static func schaal(_ laag: Double, _ hoog: Double, vanNul: Bool) -> [Double] {
        let midden = (laag + hoog) / 2, onder = vanNul ? 0 : min(laag, midden - 1), boven = vanNul ? hoog : max(hoog, midden + 1), bereik = vanNul ? max(hoog, 1) : boven - onder
        var macht = pow(10, floor(log10(bereik / 5)))
        while true {
            // Een halve als hulplijn (77,5) leest niet; 25 en 250 wel.
            for deel in [1, 2, 2.5, 5] where deel != 2.5 || macht >= 10 {
                let stap = deel * macht, begin = (onder / stap).rounded(.down), einde = max(begin + 1, (boven / stap).rounded(.up))
                if einde - begin <= 5 { return stride(from: begin, through: einde, by: 1).map { rond2($0 * stap) } }
            }
            macht *= 10
        }
    }
    /// De dagen waarop een lange lijn een punt krijgt: vandaag, en telkens een week terug tot aan de eerste dag die telt.
    static func langeDagen(vanaf: String, vandaag: String) -> [String] {
        let weken = PDag.tussen(vanaf, vandaag) / 7
        return weken < 0 ? [] : (0...weken).map { PDag.terug(vandaag, 7 * (weken - $0)) }
    }
    /// Je gewicht van begin tot nu: per week het gemiddelde van de wegingen van die week.
    static func langGewicht(_ reeks: [PPunt], vandaag: String) -> [PLang] {
        guard let eerste = reeks.first?.datum else { return [] }
        let punten = langeDagen(vanaf: eerste, vandaag: vandaag).map { dag -> PLang in
            let van = PDag.terug(dag, 6), week = reeks.filter { $0.datum >= van && $0.datum <= dag }
            return PLang(datum: dag, waarde: week.isEmpty ? nil : rond2(week.reduce(0) { $0 + $1.waarde } / Double(week.count)))
        }
        return genoeg(punten)
    }
    /// Je trainingen en je volume van begin tot nu: per punt het gemiddelde per week over de vier weken ervoor. Zo zie je
    /// de richting, en niet elke drukke of rustige week. Ben je nog geen vier weken bezig, dan telt wat er is.
    static func langTraining(_ rijen: [JSON], vandaag: String) -> (volume: [PLang], aantal: [PLang]) {
        var perDag: [String: (volume: Double, aantal: Double)] = [:]
        for rij in rijen {
            let datum = datumVan(rij)
            guard PDag.geldig(datum), datum <= vandaag else { continue }
            let was = perDag[datum] ?? (0, 0)
            perDag[datum] = (was.volume + workoutVolume(rij), was.aantal + 1)
        }
        guard let eerste = perDag.keys.min() else { return ([], []) }
        var volume: [PLang] = [], aantal: [PLang] = []
        for dag in langeDagen(vanaf: PDag.terug(eerste, -13), vandaag: vandaag) {
            let dagen = min(28, PDag.tussen(eerste, dag) + 1), van = PDag.terug(dag, dagen - 1), weken = Double(dagen) / 7
            let som = perDag.filter { $0.key >= van && $0.key <= dag }.values.reduce((0.0, 0.0)) { ($0.0 + $1.volume, $0.1 + $1.aantal) }
            volume.append(PLang(datum: dag, waarde: (som.0 / weken).rounded())); aantal.append(PLang(datum: dag, waarde: rond1(som.1 / weken)))
        }
        return (volume.contains { ($0.waarde ?? 0) > 0 } ? genoeg(volume) : [], genoeg(aantal))
    }
    /// Met minder dan drie punten is er nog geen lijn.
    private static func genoeg(_ punten: [PLang]) -> [PLang] { punten.filter { $0.waarde != nil }.count >= 3 ? punten : [] }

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
            if var kies = recent.filter({ $0.datum == laatste }).min(by: { voorrang.firstIndex(of: $0.soort)! < voorrang.firstIndex(of: $1.soort)! }) {
                kies.ervoor = beste(POefening(sleutel: o.sleutel, naam: o.naam, gewogen: o.gewogen, sessies: o.sessies.filter { $0.datum < laatste }))[kies.soort]
                uit.append(kies)
            }
        }
        return uit.sorted { $0.datum != $1.datum ? $0.datum > $1.datum : $0.naam.localizedCompare($1.naam) == .orderedAscending }
    }

    /// Vooruit ("sterker"), gelijk ("plateau") of iets minder ("terugval"): de beste van de laatste twee sessies tegenover de sessies daarvoor, binnen de laatste zes.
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
            let telt = telling[sleutel]!
            let oefeningen = telt.oefeningen.map { (naam: $0.key, sets: rond1($0.value)) }.sorted { $0.sets != $1.sets ? $0.sets > $1.sets : $0.naam < $1.naam }
            return PSpier(spier: sleutel, label: t(label), sets: rond1(telt.sets), oefeningen: oefeningen)
        }.sorted { $0.sets != $1.sets ? $0.sets > $1.sets : $0.label < $1.label }
    }

    /// Hoe sterk een spier kleurt: 0 niet, 1 licht, 2 gemiddeld, 3 veel. De grenzen gelden per week.
    static func niveau(_ sets: Double, dagen: Int) -> Int {
        guard sets > 0 else { return 0 }
        let perWeek = sets * 7 / Double(dagen)
        return perWeek < 4 ? 1 : perWeek < 10 ? 2 : 3
    }

    // MARK: vorige trainingen

    static func trainingNaam(_ rij: JSON) -> String { (rij["data"]["workout_name"].tekst ?? rij["data"]["training"].tekst ?? "").trimmingCharacters(in: .whitespacesAndNewlines) }

    /// Alle trainingen, nieuwste eerst, per maand (JJJJ-MM).
    static func trainingenPerMaand(_ rijen: [JSON]) -> [(maand: String, trainingen: [PTraining])] {
        let op = rijen.filter { PDag.geldig(datumVan($0)) }.sorted {
            let a = datumVan($0), b = datumVan($1)
            return a != b ? a > b : ($0["created_at"].tekst ?? "") > ($1["created_at"].tekst ?? "")
        }
        var uit: [(maand: String, trainingen: [PTraining])] = []
        for rij in op {
            let datum = datumVan(rij), maand = String(datum.prefix(7))
            if uit.last?.maand != maand { uit.append((maand, [])) }
            uit[uit.count - 1].trainingen.append(PTraining(id: rij["id"].idTekst ?? datum, datum: datum, naam: trainingNaam(rij), sets: setsVan(rij).count, volume: workoutVolume(rij)))
        }
        return uit
    }

    /// Wat de app zelf voor een notitie zet als je een oefening wisselde of toevoegde, eruit gehaald.
    static func notitie(_ tekst: String) -> (tekst: String, van: String, extra: Bool) {
        var rest = tekst.trimmingCharacters(in: .whitespacesAndNewlines), van = "", extra = false
        if rest.hasPrefix("[Gewisseld van: "), let einde = rest.firstIndex(of: "]") {
            van = rest[rest.index(rest.startIndex, offsetBy: 16)..<einde].trimmingCharacters(in: .whitespaces)
            rest = rest[rest.index(after: einde)...].trimmingCharacters(in: .whitespacesAndNewlines)
        }
        if rest.hasPrefix("[Extra oefening]") { extra = true; rest = rest.dropFirst(16).trimmingCharacters(in: .whitespacesAndNewlines) }
        return (rest, van == "onbekend" ? "" : van, extra)
    }

    /// Eén training, oefening per oefening in de volgorde waarin ze gedaan is. Dezelfde oefening die twee keer in het
    /// schema staat, blijft samen. Een notitie staat bij elke set van een oefening; ze komt er één keer uit.
    static func trainingInhoud(_ rij: JSON) -> [PTrainingDeel] {
        var uit: [PTrainingDeel] = [], plek: [String: Int] = [:]
        for set in setsVan(rij) {
            let id = (set["exercise_id"].idTekst ?? "").trimmingCharacters(in: .whitespaces)
            let eigenNaam = (set["exercise_name"].tekst ?? "").trimmingCharacters(in: .whitespacesAndNewlines), naam = eigenNaam.isEmpty ? id : eigenNaam
            let sleutel = id.isEmpty ? "naam:" + naam.lowercased() : id
            if plek[sleutel] == nil { plek[sleutel] = uit.count; uit.append(PTrainingDeel(id: sleutel, naam: naam)) }
            let i = plek[sleutel]!, bij = notitie(set["notes"].tekst ?? ""), minuten = set["duration_min"].getal
            if let minuten, minuten > 0 { uit[i].cardio = true }
            if uit[i].van.isEmpty { uit[i].van = bij.van.isEmpty ? (set["original_exercise_name"].tekst ?? "").trimmingCharacters(in: .whitespaces) : bij.van }
            if bij.extra { uit[i].extra = true }
            if !bij.tekst.isEmpty, !uit[i].notities.contains(bij.tekst) { uit[i].notities.append(bij.tekst) }
            uit[i].sets.append(.init(id: uit[i].sets.count + 1, reps: eerste(set["reps"], set["reps_done"]).getal, kg: eerste(set["weight_kg"], set["kg"]).getal, zwaar: set["rpe"].getal, minuten: minuten, km: set["distance_km"].getal))
        }
        for i in uit.indices where uit[i].van == uit[i].naam { uit[i].van = "" }
        return uit
    }
}
