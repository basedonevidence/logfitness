// Voeding: de dag zoals de server ze uitrekent, de lijst met voedingsmiddelen en de regels voor een portie.
// De rekenregels voor een portie staan in VoedingHoeveelheid.swift.
// Zoeken volgt assets/features/client/food-search.js: dezelfde score en dezelfde volgorde.
import Foundation

struct Macro: Equatable {
    var kcal = 0.0, eiwit = 0.0, vet = 0.0, kh = 0.0, vezels = 0.0

    init(kcal: Double = 0, eiwit: Double = 0, vet: Double = 0, kh: Double = 0, vezels: Double = 0) {
        self.kcal = kcal; self.eiwit = eiwit; self.vet = vet; self.kh = kh; self.vezels = vezels
    }
    init(_ json: JSON) {
        kcal = json["kcal"].getal ?? 0; eiwit = json["eiwit"].getal ?? 0; vet = json["vet"].getal ?? 0
        kh = json["kh"].getal ?? 0; vezels = json["vezels"].getal ?? 0
    }
    /// Deze waarden horen bij zoveel gram: hoeveel is dat per 100 gram?
    func per100(van gram: Double) -> Macro { Macro(kcal: kcal / gram * 100, eiwit: eiwit / gram * 100, vet: vet / gram * 100, kh: kh / gram * 100, vezels: vezels / gram * 100) }
}

enum Portie {
    static func rond1(_ x: Double) -> Double { (x * 10).rounded() / 10 }
}

enum Maaltijd: String, CaseIterable, Identifiable {
    case ontbijt, lunch, diner, snack
    var id: String { rawValue }
    var label: String {
        switch self { case .ontbijt: return t("Ontbijt"); case .lunch: return t("Lunch"); case .diner: return t("Diner"); case .snack: return t("Snacks") }
    }
    /// Het moment dat de web-app voorstelt op dit uur van de dag.
    static var nu: Maaltijd {
        var k = Calendar(identifier: .gregorian); k.timeZone = TimeZone(identifier: "Europe/Brussels")!
        let uur = k.component(.hour, from: Date())
        return uur < 10 ? .ontbijt : uur < 15 ? .lunch : uur < 21 ? .diner : .snack
    }
}

/// Een recept uit het MDK-kookboek: drie porties met vaste waarden, zonder gewicht en zonder vezels.
struct VoedingRecept: Equatable {
    static let portieNamen = [("small", "Small"), ("medium", "Medium"), ("large", "Large")]
    let id: String
    let titel: String
    let categorie: String
    let porties: [String: Macro]

    init?(_ json: JSON) {
        guard let id = json["id"].tekst, !id.isEmpty, let titel = json["titel"].tekst?.trimmingCharacters(in: .whitespaces), !titel.isEmpty,
              let categorie = json["categorie"].tekst, ["ontbijt", "lunch", "diner", "snack", "drink"].contains(categorie) else { return nil }
        var porties: [String: Macro] = [:]
        for (naam, _) in Self.portieNamen {
            let p = json["porties"][naam]
            let waarden = ["kcal", "eiwit", "kh", "vet"].map { sleutel -> Double? in if case .getal(let d) = p[sleutel], d.isFinite, d >= 0 { return d }; return nil }
            if waarden.allSatisfy({ $0 != nil }) { porties[naam] = Macro(kcal: waarden[0]!, eiwit: waarden[1]!, vet: waarden[3]!, kh: waarden[2]!, vezels: 0) }
        }
        guard !porties.isEmpty else { return nil }
        self.id = id; self.titel = titel; self.categorie = categorie; self.porties = porties
    }

    var namen: [String] { Self.portieNamen.map(\.0).filter { porties[$0] != nil } }
    /// Het kookboek opent op medium; ontbreekt die, dan de kleinste portie die er wel is.
    var standaard: String { porties["medium"] != nil ? "medium" : namen.first ?? "medium" }
    static func label(_ naam: String) -> String { portieNamen.first { $0.0 == naam }?.1 ?? "" }

    /// Het item zoals het in nutrition_logs komt. Geen gram: de dag toont dan "1 portie".
    func item(_ portie: String) throws -> JSON {
        guard let p = porties[portie] else { throw AppFout(t("Deze portie bestaat niet voor dit recept.")) }
        return ["name": .tekst("\(titel) (\(Self.label(portie)))"), "kcal": .getal(p.kcal), "eiwit": .getal(p.eiwit), "vet": .getal(p.vet), "kh": .getal(p.kh), "vezels": 0,
                "source": "kookboek", "confidence": "high", "edited": false, "sourceId": .tekst("\(id):\(portie)")]
    }
    /// Het recept met de gekozen portie als maaltijd voor Mijn maaltijden: één ingrediënt zonder gewicht.
    func maaltijd(_ portie: String) throws -> JSON {
        let i = try item(portie)
        return ["name": i["name"], "items": [["name": i["name"], "grams": nil, "kcal": i["kcal"], "eiwit": i["eiwit"], "vet": i["vet"], "kh": i["kh"], "vezels": 0]]]
    }
}

struct Voedingsmiddel: Identifiable {
    let id: String
    let naam: String
    let zoek: String
    /// De gewone portie. Niet altijd een heel getal: een koekje van 12,5 g.
    let portieGram: Double
    let eenheid: String
    let per100: Macro
    let bron: String
    let bronId: String?
    /// De naam en de andere benamingen zoals de zoekfunctie ze vergelijkt (kleine letters, zonder accenten).
    var naamVlak = ""
    var aliasVlak: [String] = []
    /// Een recept uit het kookboek staat als gewoon zoekresultaat tussen de voedingsmiddelen.
    var recept: VoedingRecept? = nil

    /// Een product uit de eigen lijst (zonder per100) of een merkproduct van de server (met per100).
    init?(_ json: JSON, bron: String, volgnummer: Int) {
        guard let naam = json["name"].tekst, !naam.isEmpty else { return nil }
        self.naam = naam
        let gram = json["portie"]["grams"].getal.flatMap { $0.isFinite && $0 > 0 ? $0 : nil } ?? 100
        portieGram = gram
        eenheid = json["portie"]["unit"].tekst == "ml" ? "ml" : "g"
        per100 = json["per100"].isNull ? Macro(json["macros"]).per100(van: gram) : Macro(json["per100"])
        self.bron = json["source"].tekst ?? bron
        bronId = json["code"].tekst
        id = json["id"].tekst ?? "\(bron)-\(volgnummer)"
        let aliassen = json["aliases"].lijst.compactMap(\.tekst)
        zoek = ([naam] + aliassen).map(Zoeken.vlak).joined(separator: " | ")
        naamVlak = Zoeken.norm(naam)
        aliasVlak = aliassen.map(Zoeken.norm)
    }

    init(recept: VoedingRecept) {
        let p = recept.porties[recept.standaard] ?? Macro()
        id = "kookboek-\(recept.id)"; naam = recept.titel; zoek = Zoeken.vlak(recept.titel)
        portieGram = 100; eenheid = "g"; per100 = p; bron = "kookboek"; bronId = nil
        naamVlak = Zoeken.norm(recept.titel)
        self.recept = recept
    }

    var isMerk: Bool { bron == "off" }
}

enum Zoeken {
    static func vlak(_ tekst: String) -> String {
        tekst.folding(options: [.diacriticInsensitive, .caseInsensitive], locale: Locale(identifier: "nl_BE")).lowercased()
    }

    /// Kleine letters, accenten weg, witruimte samengevoegd: `normaliseer` uit food-search.js.
    static func norm(_ tekst: String) -> String {
        vlak(tekst).split(whereSeparator: { $0.isWhitespace }).joined(separator: " ")
    }

    private static func isLetter(_ c: Character) -> Bool { ("a"..."z").contains(c) || ("0"..."9").contains(c) }
    private static func heelWoord(_ tekst: String, _ eind: String.Index) -> Bool { eind >= tekst.endIndex || !isLetter(tekst[eind]) }

    /// Begint `w` als woord in de naam (na een spatie of haakje)? waar = heel woord, onwaar = begin van een samenstelling.
    private static func woordInNaam(_ naam: String, _ w: String) -> Bool? {
        guard naam.count > 1, !w.isEmpty else { return nil }
        var deel = false
        var start = naam.index(after: naam.startIndex)
        while start < naam.endIndex, let r = naam.range(of: w, range: start..<naam.endIndex) {
            let voor = naam[naam.index(before: r.lowerBound)]
            if voor == " " || voor == "(" {
                if heelWoord(naam, r.upperBound) { return true }
                deel = true
            }
            start = naam.index(after: r.lowerBound)
        }
        return deel ? false : nil
    }

    /// Volledig woord vooraan > begin van een samenstelling > woord verderop > alias > ergens in de naam.
    private static func score(_ naam: String, _ aliassen: [String], _ w: String) -> Double {
        var s = 0.0
        if naam.hasPrefix(w) { s = heelWoord(naam, naam.index(naam.startIndex, offsetBy: w.count)) ? 3.3 : 3 }
        else if let plek = woordInNaam(naam, w) { s = plek ? 2.5 : 2 }
        else if naam.contains(w) { s = 1.5 }
        for a in aliassen {
            if a.hasPrefix(w) { s = max(s, 2.5) } else if a.contains(w) { s = max(s, 1.2) }
        }
        return s
    }

    /// Meervoud als laatste redmiddel: "krielaardappelen" vindt "krielaardappel".
    private static func woordScore(_ item: Voedingsmiddel, _ w: String) -> Double {
        let s = score(item.naamVlak, item.aliasVlak, w)
        if s > 0 || w.count < 5 { return s }
        var beste = 0.0
        for uitgang in ["'s", "s", "en"] where w.hasSuffix(uitgang) {
            let stam = String(w.dropLast(uitgang.count))
            if stam.count >= 4 { beste = max(beste, score(item.naamVlak, item.aliasVlak, stam) * 0.9) }
        }
        return beste
    }

    /// Engels: hetzelfde woord telt met zijn beste score uit de twee talen, zodat "chicken breast" en "kipfilet" allebei
    /// werken. Het Engelse meervoud is een eigen laatste redmiddel: "tomatoes" vindt "tomato", "berries" vindt "berry".
    private static func woordScore(_ item: Voedingsmiddel, _ en: VoedingTaal.Woorden, _ w: String) -> Double {
        let s = max(woordScore(item, w), score(en.vlak, en.alias, w))
        if s > 0 || w.count < 4 { return s }
        var beste = 0.0
        for (uitgang, vervanging, minstens) in [("'s", "", 3), ("ies", "y", 4), ("es", "", 4), ("s", "", 3), ("y", "", 4)] where w.hasSuffix(uitgang) {
            let stam = w.dropLast(uitgang.count) + vervanging
            if stam.count >= minstens { beste = max(beste, score(en.vlak, en.alias, String(stam)) * 0.7) }
        }
        return beste
    }

    /// Elk woord moet ergens passen. Wie exact een naam of zoekterm typt, krijgt dat item bovenaan.
    static func zoek(_ lijst: [Voedingsmiddel], _ vraag: String, hoogstens: Int = 30) -> [Voedingsmiddel] {
        let volledig = norm(vraag)
        let woorden = volledig.split(separator: " ").map(String.init)
        guard !woorden.isEmpty else { return [] }
        var treffers: [(Double, Int, Int)] = []
        for (plek, item) in lijst.enumerated() {
            var totaal = 0.0, alles = true
            let en = VoedingTaal.woorden(item.naam)
            for w in woorden {
                let s = en.map { woordScore(item, $0, w) } ?? woordScore(item, w)
                if s == 0 { alles = false; break }
                totaal += s
            }
            guard alles else { continue }
            if item.naamVlak == volledig || item.aliasVlak.contains(volledig) || en?.vlak == volledig || en?.alias.contains(volledig) == true { totaal += 2 }
            // Bij gelijke score eerst de kortste naam: de naam die de klant ziet.
            treffers.append((totaal, (en?.naam ?? item.naam).count, plek))
        }
        treffers.sort { $0.0 != $1.0 ? $0.0 > $1.0 : $0.1 != $1.1 ? $0.1 < $1.1 : $0.2 < $1.2 }
        return treffers.prefix(hoogstens).map { lijst[$0.2] }
    }
}

/// De eigen lijst met voedingsmiddelen, dezelfde als in de web-app. Eén keer ophalen per start van de app.
@MainActor
enum Voedingslijst {
    private static var bewaard: [Voedingsmiddel]?
    private static var eigen: [Voedingsmiddel]?
    private static var recepten: [Voedingsmiddel]?

    static func haal() async throws -> [Voedingsmiddel] {
        if let bewaard { return bewaard }
        // Van de server, of van de kopie op het toestel als er geen verbinding is (Statisch.swift).
        guard let data = await Statisch.haal("data/voedingsmiddelen.json"), let json = try? JSONDecoder().decode(JSON.self, from: data) else {
            throw AppFout(t("Kijk je verbinding na en probeer opnieuw."))
        }
        let lijst = json["items"].lijst.enumerated().compactMap { Voedingsmiddel($0.element, bron: "mdk", volgnummer: $0.offset) }
        bewaard = lijst
        return lijst
    }

    /// De vaste lijst, de eigen items van de coach (`custom_foods`) en de recepten uit het kookboek. De twee
    /// laatste zijn een aanvulling: lukt die lezing niet, dan zoekt de klant gewoon in de vaste lijst, en
    /// probeert de app het de volgende keer opnieuw.
    static func haalAlles(_ sessie: Sessie) async throws -> [Voedingsmiddel] {
        let vast = try await haal()
        // De aanvullingen houden het zoeken nooit op: ze laden op de achtergrond (of komen van de kopie op het
        // toestel) en zitten erbij zodra ze er zijn.
        laadExtra(sessie)
        return vast + (eigen ?? []) + (recepten ?? [])
    }

    private static var extraBezig = false

    /// De eigen items van de coach en de recepten ophalen, met een kopie op het toestel voor wie geen verbinding heeft.
    /// Mag altijd opgeroepen worden (bij het openen van de app en bij het zoekblad); loopt nooit dubbel.
    /// Neemt ook de maten ("1 stuk") en de keuze "Liever in gram" van de klant mee.
    static func laadExtra(_ sessie: Sessie) {
        Task { @MainActor in await VoedingMaten.gedeeld.laad(); await VoedingMaten.gedeeld.laadKeuze(sessie) }
        guard !extraBezig, eigen == nil || recepten == nil else { return }
        extraBezig = true
        Task { @MainActor in
            defer { extraBezig = false }
            let wie = sessie.tokens?.userId
            if eigen == nil, let (rijen, _) = try? await WachtrijKopie.metKopie("voeding-eigen", voor: wie, { () async throws -> [JSON] in
                try await Rest(sessie: sessie).lees("custom_foods", ["select": "id,data,updated_at", "order": "id.asc", "limit": "1000"]) }) {
                eigen = rijen.enumerated().compactMap { plek, rij -> Voedingsmiddel? in
                    var data = rij["data"]
                    guard data.object != nil else { return nil }
                    data["id"] = .tekst("eigen-\(rij["id"].idTekst ?? String(plek))")
                    data.wis("source")
                    return Voedingsmiddel(data, bron: "mdk", volgnummer: plek)
                }
            }
            if recepten == nil, let (uit, _) = try? await WachtrijKopie.metKopie("voeding-recepten", voor: wie, { () async throws -> JSON in
                try await API(sessie: sessie).get("kookboek/recepten") }) {
                var gezien = Set<String>()
                recepten = uit["recepten"].lijst.compactMap(VoedingRecept.init).filter { gezien.insert($0.id).inserted }.map(Voedingsmiddel.init(recept:))
            }
        }
    }

    /// Na afmelden: de eigen items horen bij de coach van deze klant.
    static func vergeetEigen() { eigen = nil }

    /// "ml" voor een drank uit de lijst, anders "g". Een gelogd item bewaart alleen het gewicht.
    static func eenheid(_ naam: String) -> String {
        if eenheden.isEmpty, let bewaard { eenheden = Set(bewaard.filter { $0.eenheid == "ml" }.map(\.naam)) }
        return eenheden.contains(naam) ? "ml" : "g"
    }
    private static var eenheden: Set<String> = []
}

struct VoedingDagVol: Codable {
    struct KcalStand: Codable { let gegeten: Double?; let doel: Double?; let rest: Double?; let deel: Double?; let toon: String? }
    struct MacroStand: Codable { let gegeten: Double?; let doel: Double?; let procent: Double?; let toon: String? }
    struct Stand: Codable { let kcal: KcalStand; let eiwit: MacroStand; let kh: MacroStand; let vet: MacroStand; let vezels: MacroStand }
    struct Som: Codable { let kcal: Double?; let eiwit: Double?; let kh: Double?; let vet: Double?; let vezels: Double? }
    struct Groep: Codable { let maaltijd: String; let aantal: Int?; let totaal: Som }
    let datum: String
    let stand: Stand
    let maaltijden: [Groep]
    let rijen: [JSON]
    /// Het afgeronde dagtotaal en de doelen (alleen een getal boven 0 is een doel).
    let totaal: Som?
    let doelen: Som?

    /// Dezelfde dag met extra rijen erbij (de registraties die nog op verbinding wachten): het totaal, de stand en
    /// de som per maaltijd opnieuw uitgerekend met de regels van assets/services/voeding-rekenen.js.
    func met(_ extra: [JSON]) -> VoedingDagVol {
        guard !extra.isEmpty else { return self }
        let alle = rijen + extra
        let doel = VoedingReken.doelen(doelen, stand)
        return VoedingDagVol(datum: datum, stand: VoedingReken.stand(VoedingReken.som(alle), doel), maaltijden: VoedingReken.perMaaltijd(alle),
                             rijen: alle, totaal: VoedingReken.afgerond(VoedingReken.som(alle)), doelen: doelen)
    }
}

/// De rekenregels van assets/services/voeding-rekenen.js (dagStand, perMaaltijd), voor de dag met wat nog wacht.
/// Met verbinding rekent de server; dit dient alleen om een wachtende registratie mee te tellen.
enum VoedingReken {
    static func som(_ rijen: [JSON]) -> Macro {
        var s = Macro()
        for rij in rijen { for item in rij["data"]["items"].lijst { s = Macro(kcal: s.kcal + getal(item["kcal"]), eiwit: s.eiwit + getal(item["eiwit"]), vet: s.vet + getal(item["vet"]), kh: s.kh + getal(item["kh"]), vezels: s.vezels + getal(item["vezels"])) } }
        return s
    }

    /// `getal` uit voeding-rekenen.js: een getal, of tekst met een punt of een komma; al de rest telt als 0.
    private static func getal(_ w: JSON) -> Double {
        if let g = w.getal, g.isFinite { return g }
        if let t = w.tekst, let g = Double(t.trimmingCharacters(in: .whitespaces).replacingOccurrences(of: ",", with: ".")), g.isFinite { return g }
        return 0
    }

    /// Math.round van JavaScript: een half naar boven.
    private static func rond(_ x: Double) -> Double { (x + 0.5).rounded(.down) }
    private static func rond1(_ x: Double) -> Double { rond(x * 10) / 10 }

    static func afgerond(_ s: Macro) -> VoedingDagVol.Som { .init(kcal: rond(s.kcal), eiwit: rond1(s.eiwit), kh: rond1(s.kh), vet: rond1(s.vet), vezels: rond1(s.vezels)) }

    /// De doelen zoals de server ze meegaf; ontbreken ze, dan die uit de stand.
    static func doelen(_ d: VoedingDagVol.Som?, _ s: VoedingDagVol.Stand) -> VoedingDagVol.Som {
        func doel(_ x: Double?) -> Double? { x.flatMap { $0 > 0 ? $0 : nil } }
        return .init(kcal: doel(d?.kcal ?? s.kcal.doel), eiwit: doel(d?.eiwit ?? s.eiwit.doel), kh: doel(d?.kh ?? s.kh.doel), vet: doel(d?.vet ?? s.vet.doel), vezels: doel(d?.vezels ?? s.vezels.doel))
    }

    static func stand(_ s: Macro, _ d: VoedingDagVol.Som) -> VoedingDagVol.Stand {
        let gegeten = rond(s.kcal)
        let kcal: VoedingDagVol.KcalStand
        if let dk = d.kcal {
            let rest = rond(dk) - gegeten
            kcal = .init(gegeten: gegeten, doel: rond(dk), rest: rest, deel: min(1, max(0, s.kcal) / dk), toon: rest >= 0 ? "accent" : "over")
        } else {
            kcal = .init(gegeten: gegeten, doel: nil, rest: nil, deel: 0, toon: "neutraal")
        }
        func macro(_ waarde: Double, _ doel: Double?, vezels: Bool = false) -> VoedingDagVol.MacroStand {
            guard let doel else { return .init(gegeten: rond1(waarde), doel: nil, procent: 0, toon: "neutraal") }
            let toon = vezels ? (waarde >= doel ? "groen" : "accent") : (waarde > doel ? "over" : "accent")
            return .init(gegeten: rond1(waarde), doel: rond(doel), procent: rond(min(1, waarde / doel) * 100), toon: toon)
        }
        return .init(kcal: kcal, eiwit: macro(s.eiwit, d.eiwit), kh: macro(s.kh, d.kh), vet: macro(s.vet, d.vet), vezels: macro(s.vezels, d.vezels, vezels: true))
    }

    static func perMaaltijd(_ rijen: [JSON]) -> [VoedingDagVol.Groep] {
        Maaltijd.allCases.map { m in
            let eigen = rijen.filter { (Maaltijd(rawValue: $0["data"]["maaltijd"].tekst ?? "") ?? .snack) == m }
            return .init(maaltijd: m.rawValue, aantal: eigen.reduce(0) { $0 + $1["data"]["items"].lijst.count }, totaal: afgerond(som(eigen)))
        }
    }
}

/// Eén regel op het scherm: een item uit een bewaarde rij.
struct VoedingRegel: Identifiable {
    let rij: JSON
    let index: Int
    var item: JSON { rij["data"]["items"].lijst[index] }
    var id: String { "\(rij["id"].idTekst ?? "?")-\(index)" }
    var naam: String { item["name"].tekst ?? "?" }
    var gram: Double? { item["grams"].getal }
    var macro: Macro { Macro(item) }
    var maaltijd: Maaltijd { Maaltijd(rawValue: rij["data"]["maaltijd"].tekst ?? "") ?? .snack }
    /// De foto bij deze maaltijd, als ze er een heeft.
    var fotoId: String? { rij["data"]["asset_id"].tekst }
    /// Deze registratie staat nog op het toestel en wacht op verbinding (Wachtrij.swift).
    var wacht: Bool { rij["wacht"].bool == true }
}

extension Notification.Name {
    /// Een ander scherm (Mijn maaltijden) schreef iets in de dag: de voedingspagina leest opnieuw.
    static let voedingGewijzigd = Notification.Name("mdk.voedingGewijzigd")
}

struct VoedingMelding: Equatable {
    enum Soort { case info, ok, fout }
    let tekst: String
    let soort: Soort
}

@MainActor
final class VoedingModel: ObservableObject {
    @Published var datum = Date()
    @Published var dag: VoedingDagVol?
    @Published var laden = false
    @Published var fout: String?
    /// De melding bovenaan de pagina ("Opgeslagen.", "Item verwijderd.").
    @Published var melding: VoedingMelding?
    /// De doelenrij die vandaag geldt (voor "Doelen aanpassen") en of de klant Kompas heeft.
    @Published var doelenRij: JSON?
    @Published var kompas = false
    /// De maaltijd die er net iets bij kreeg: ze licht even op.
    @Published var netToegevoegd: Maaltijd?
    /// Telt op bij elke wijziging, zodat het blok "Mijn voeding-data" meeleest.
    @Published var versie = 0
    /// Zonder verbinding: van wanneer de dag op het scherm is (de kopie op het toestel). Nil = vers van de server.
    @Published var standVan: Date?
    /// Bewaren mislukte met een foutmelding: dezelfde inhoud opnieuw proberen gebruikt hetzelfde aanvraag-id, zodat ze
    /// nooit twee keer in de dag staat. Per reeks: "Zelfde als gisteren" bewaart er soms meer dan een.
    var mislukt: [String: [String]] = [:]
    /// "Zelfde als gisteren" en "Vaak bij je lunch" (VoedingVaak.swift).
    let vaakBron = VoedingVaakBron()
    private var meldBeurt = 0

    var iso: String { Opmaak.iso(datum) }
    var isVandaag: Bool { iso == Opmaak.iso(Date()) }
    /// Verleden vrij (inhalen), toekomst tot en met morgen (vooruit plannen), zoals de web-app.
    nonisolated static var morgen: String { Opmaak.iso(Calendar(identifier: .gregorian).date(byAdding: .day, value: 1, to: Date()) ?? Date()) }
    var kanVerder: Bool { iso < Self.morgen }
    /// De dag op het scherm hoort bij de gekozen datum (bij een dagwissel blijft de vorige even gedimd staan).
    var dagKlopt: Bool { dag?.datum == iso }

    /// Wat nog op verbinding wacht voor de gekozen dag, als rijen zoals de dag ze kent (voeding-offline-model.js):
    /// oudste eerst, en weg zodra de server een rij met hetzelfde aanvraag-id heeft.
    var wachtRijen: [JSON] { wachtRijen(iso, bekend: dag?.datum == iso ? dag?.rijen ?? [] : []) }
    func wachtRijen(_ dag: String, bekend: [JSON]) -> [JSON] {
        let bekend = Set(bekend.compactMap { $0["request_id"].tekst })
        return Wachtrij.gedeeld.wachtend("nutrition_logs", dag: dag).filter { !bekend.contains($0.requestId ?? "") }.map { item in
            var rij: JSON = ["id": .tekst(Self.wachtVoorvoegsel + item.id), "log_date": .tekst(item.dag), "data": item.rij["data"], "wacht": true]
            rij["request_id"] = item.rij["request_id"]
            return rij
        }
    }
    static let wachtVoorvoegsel = "wacht:"
    /// Een bewaarde registratie wijzigen of verwijderen gaat niet zonder verbinding (pagina-voeding.js).
    static var geenVerbindingVerwijderen: String { t("Geen verbinding. Verwijderen kan zodra je weer verbinding hebt.") }

    /// De dag zoals het scherm ze toont: de dag van de server (of de kopie) met wat nog wacht erbij, meegeteld.
    var weergave: VoedingDagVol? { dag.map { dagKlopt ? $0.met(wachtRijen) : $0 } }

    func regels(_ maaltijd: Maaltijd) -> [VoedingRegel] {
        // Laadde de dag niet, dan enkel wat op dit toestel op verbinding wacht: niets van de dag die er net nog stond.
        let rijen = fout != nil && !dagKlopt ? wachtRijen : weergave?.rijen ?? []
        return rijen.flatMap { rij in rij["data"]["items"].lijst.indices.map { VoedingRegel(rij: rij, index: $0) } }.filter { $0.maaltijd == maaltijd }
    }

    func meld(_ tekst: String?, _ soort: VoedingMelding.Soort = .info) {
        meldBeurt += 1
        guard let tekst, !tekst.isEmpty else { melding = nil; return }
        melding = VoedingMelding(tekst: tekst, soort: soort)
        guard soort == .ok else { return }
        let beurt = meldBeurt
        Task { [weak self] in
            try? await Task.sleep(nanoseconds: 2_600_000_000)
            if let self, self.meldBeurt == beurt { self.melding = nil }
        }
    }

    func laad(_ sessie: Sessie) async {
        laden = true
        defer { laden = false }
        let gevraagd = iso
        do {
            // Zonder verbinding: de laatst geladen stand van deze dag (WachtrijKopie), met haar tijdstip.
            let (nieuw, stand) = try await WachtrijKopie.metKopie("voeding-\(gevraagd)", voor: sessie.tokens?.userId) { () async throws -> VoedingDagVol in
                try await API(sessie: sessie).get("log/voeding-dag", ["datum": gevraagd])
            }
            if gevraagd == iso { dag = nieuw; standVan = stand; fout = nil; versie += 1 }
            vergeetVaak(naDag: gevraagd)
            if stand == nil { vaakAlvast(sessie) }
        } catch let f as AppFout where f.status == 401 { return }
        catch {
            guard gevraagd == iso else { return }
            // Nooit een lege dag met 0 kcal, alsof de klant niets at. De maaltijden met hun plus blijven wel staan: ook
            // zonder verbinding kan hij toevoegen, en wat al wacht staat er meteen bij (VoedingScherm).
            if dagKlopt { fout = t("Verversen lukt niet. Je ziet de laatst bekende gegevens."); return }
            standVan = nil
            fout = Wachtrij.isGeenVerbinding(error) ? t("Geen verbinding, en deze dag staat nog niet op dit toestel. Toevoegen kan wel: het wordt verstuurd zodra je weer verbinding hebt.")
                : t("Dag laden mislukt. Controleer je verbinding en probeer opnieuw.")
        }
    }

    private var laatsteVandaag = Opmaak.iso(Date())

    /// De app bleef open over middernacht: wie op "Vandaag" stond, staat nu op de nieuwe dag (anders logt hij
    /// ongemerkt op gisteren). Wie zelf een andere dag koos, blijft daar.
    func volgDag(_ sessie: Sessie) async {
        let nu = Opmaak.iso(Date())
        guard nu != laatsteVandaag else { return }
        let stondOpVandaag = iso == laatsteVandaag
        laatsteVandaag = nu
        if stondOpVandaag { await gaNaar(Date(), sessie) }
    }

    func verzet(_ dagen: Int, _ sessie: Sessie) async {
        guard let nieuw = Calendar(identifier: .gregorian).date(byAdding: .day, value: dagen, to: datum) else { return }
        await gaNaar(nieuw, sessie)
    }

    func gaNaar(_ nieuw: Date, _ sessie: Sessie) async {
        guard Opmaak.iso(nieuw) <= Self.morgen, Opmaak.iso(nieuw) != iso else { return }
        datum = nieuw; fout = nil; meld(nil)
        await laad(sessie)
    }

    /// De doelenrij en de Kompas-toegang: wie Kompas heeft, past zijn voedingsdoelen zelf aan.
    func laadDoelen(_ sessie: Sessie) async {
        guard let wie = sessie.tokens?.userId else { return }
        let rest = Rest(sessie: sessie)
        if let rijen = try? await rest.lees("targets", ["select": "*", "user_id": "eq.\(wie)", "valid_from": "lte.\(Opmaak.iso(Date()))", "order": "valid_from.desc,id.desc", "limit": "1"]) {
            doelenRij = rijen.first
        }
        if let stand = try? await rest.roep("kompas_access_state", ["p_user_id": .tekst(wie)]) { kompas = stand["enabled"].bool == true }
    }

    /// Een nieuwe rij bewaren; zonder verbinding komt ze in de wachtrij. Geeft de rij en of ze wacht.
    func bewaarNieuw(_ data: JSON, dag: String, aanvraag: String, _ sessie: Sessie) async throws -> (rij: JSON, wacht: Bool) {
        guard let wie = sessie.tokens?.userId else { throw AppFout(t("Log opnieuw in."), status: 401) }
        switch try await API(sessie: sessie).bewaarOfWacht(tabel: "nutrition_logs", rij: ["user_id": .tekst(wie), "log_date": .tekst(dag), "request_id": .tekst(aanvraag), "data": data]) {
        case .bewaard(let rij): return (rij, false)
        case .wacht(let item): return (item.rij, true)
        }
    }

    /// Een andere versie van een registratie die nog op verbinding wacht, onder hetzelfde aanvraag-id: kwam de vorige toch aan,
    /// dan wordt die rij bijgewerkt en staat de maaltijd er geen twee keer. Weigert de server de nieuwe versie, dan blijft de
    /// oude wachten.
    func vervangWachtend(_ item: WachtrijItem, data: JSON, _ sessie: Sessie) async throws -> (rij: JSON, wacht: Bool) {
        try await bewaarNieuw(data, dag: item.dag, aanvraag: item.requestId ?? UUID().uuidString.lowercased(), sessie)
    }

    /// Eén item aanpassen (andere portie) of weghalen (`nieuw` leeg). De rest van de rij blijft zoals ze was.
    /// Geeft terug waar de rij daarna staat.
    @discardableResult
    func wijzig(_ regel: VoedingRegel, nieuw: JSON?, _ sessie: Sessie) async throws -> VoedingPlek {
        guard let wie = sessie.tokens?.userId, !regel.rij["id"].isNull else { throw AppFout(t("Log opnieuw in."), status: 401) }
        func aangepast(_ data: JSON) async throws -> JSON {
            var uit = data, items = data["items"].lijst
            // Staat er op die plaats intussen iets anders, dan wordt er niets overschreven.
            guard items.indices.contains(regel.index), items[regel.index] == regel.item else {
                await laad(sessie)
                throw AppFout(t("Deze maaltijd is intussen gewijzigd. Probeer het opnieuw."), status: 409)
            }
            if let nieuw { items[regel.index] = nieuw } else { items.remove(at: regel.index) }
            uit["items"] = .lijst(items)
            return uit
        }
        if regel.wacht {
            let wachtrij = Wachtrij.gedeeld, plaats = String((regel.rij["id"].tekst ?? "").dropFirst(Self.wachtVoorvoegsel.count))
            // Net onderweg? Dan eerst het antwoord afwachten: anders staat ze straks twee keer in de dag.
            if wachtrij.bezig { await wachtrij.verstuurEnWacht() }
            if let item = wachtrij.items.first(where: { $0.id == plaats }) {
                let data = try await aangepast(item.rij["data"])
                var plek = VoedingPlek.weg
                if data["items"].lijst.isEmpty { wachtrij.gooiWeg(item) }
                else {
                    let (rest, wacht) = try await vervangWachtend(item, data: data, sessie)
                    plek = wacht ? .toestel(item.requestId ?? "") : .server(rest["id"])
                }
                await laad(sessie)
                return plek
            }
            // Intussen verstuurd: het is een gewone rij van de dag geworden.
            await laad(sessie)
        }
        // De dag kan intussen ververst zijn: vertrek van de rij zoals ze nu is.
        let zelfde: (JSON) -> Bool = { regel.wacht ? $0["request_id"].tekst != nil && $0["request_id"] == regel.rij["request_id"] : $0["id"] == regel.rij["id"] }
        let vers: JSON? = dag?.rijen.first(where: zelfde)
        if vers == nil, regel.wacht { throw AppFout(t("Deze maaltijd is intussen gewijzigd. Probeer het opnieuw."), status: 409) }
        let rij = vers ?? regel.rij
        let data = try await aangepast(rij["data"]), api = API(sessie: sessie), leeg = data["items"].lijst.isEmpty
        if leeg {
            let _: JSON = try await api.post("log/delete", ["table": "nutrition_logs", "id": rij["id"], "user_id": .tekst(wie)])
            Wachtrij.gedeeld.verwijderd(tabel: "nutrition_logs", rij: rij)
        } else {
            _ = try await api.bewaar(tabel: "nutrition_logs", rij: ["id": rij["id"], "user_id": .tekst(wie), "log_date": rij["log_date"], "data": data])
        }
        await laad(sessie)
        return leeg ? .weg : .server(rij["id"])
    }

    /// Een maaltijd met foto verwijderen: de registratie en de foto gaan samen weg (serverroute media/delete-meal).
    func verwijderMetFoto(_ regel: VoedingRegel, _ sessie: Sessie) async throws {
        guard let foto = regel.fotoId else { return }
        let uit: JSON = try await API(sessie: sessie).post("media/delete-meal", ["asset_id": .tekst(foto), "nutrition_log_id": regel.rij["id"]], wacht: 45)
        guard uit["state"].tekst == "deleted" else { throw AppFout(t("Verwijderen van deze maaltijd en foto is nog niet bevestigd. Probeer dezelfde verwijdering opnieuw.")) }
        Wachtrij.gedeeld.verwijderd(tabel: "nutrition_logs", rij: regel.rij)
        await laad(sessie)
    }
}

extension Voedingsmiddel: Hashable {
    static func == (a: Voedingsmiddel, b: Voedingsmiddel) -> Bool { a.id == b.id }
    func hash(into hasher: inout Hasher) { hasher.combine(id) }
}
