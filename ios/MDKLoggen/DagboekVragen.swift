// Het Dagboek als één kaart (22/12/2026, nummers 15, 14 en 24 van de werklijst): je tikt hoe je je voelt en je bent
// klaar, de rest mag. Hier staan de regels, zonder scherm en zonder netwerk, gelijk aan dagboek-kaart-model.js van de
// web-app: welke stand bij welk cijfer hoort, welke vragen er bestaan, hoe een antwoord gelezen, bewaard en getoond wordt,
// en hoe de kaart eruitziet met wat op dit toestel nog wacht.
//
// Wat bewaard wordt, blijft wat het altijd was: tekst in dezelfde velden van `daily_logs.data`, met een punt in een getal
// ("81.3"), een duur als "7u10" en de vaste antwoorden in het Nederlands. De coach, het MDK'tje, Progressie en de oude
// apps lezen dus gewoon verder. Enkel wat de klant ziet, gaat door t() en krijgt komma's.
import Foundation

// MARK: hoe voel je je

/// Eén van de vijf standen in het veld `energie`, dat van 1 tot 10 loopt.
struct DagboekStand: Identifiable {
    let waarde: Int
    let naam: String
    let figuur: MDKtjeStand
    var id: Int { waarde }

    static var alle: [DagboekStand] {
        [
            DagboekStand(waarde: 2, naam: t("Uitgeput"), figuur: .laat),
            DagboekStand(waarde: 4, naam: t("Moe"), figuur: .tussenGeeuw),
            DagboekStand(waarde: 6, naam: t("Gaat wel"), figuur: .kalm),
            DagboekStand(waarde: 8, naam: t("Goed"), figuur: .checkinKnik),
            DagboekStand(waarde: 10, naam: t("Topfit"), figuur: .recordDans),
        ]
    }

    /// Een cijfer van vroeger valt tussen twee standen: het wordt naar boven afgerond (7 wordt Goed). Er verandert niets
    /// aan wat bewaard is, tot de klant zelf tikt.
    static func van(_ energie: String?) -> Int? {
        guard let n = DagboekLees.getal(energie) else { return nil }
        return min(10, max(2, Int((n / 2).rounded(.up)) * 2))
    }
}

// MARK: antwoorden lezen

enum DagboekLees {
    static func leeg(_ tekst: String?) -> Bool { (tekst ?? "").trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }

    /// Een bewaard antwoord als tekst: de databank heeft meestal tekst, soms een getal.
    static func tekst(_ waarde: JSON) -> String? {
        switch waarde {
        case .tekst(let s): return leeg(s) ? nil : s
        case .getal(let d): return getalTekst(d)
        case .bool(let b): return b ? "Ja" : "Nee"
        default: return nil
        }
    }
    /// 81.3 wordt "81.3", 8 wordt "8": met een punt, zoals het altijd bewaard werd.
    static func getalTekst(_ n: Double) -> String { n == n.rounded() && abs(n) < 1e15 ? String(Int64(n)) : String(n) }

    /// "81,3", "81.3" en 81.3 zijn hetzelfde getal. Al de rest is geen getal.
    static func getal(_ tekst: String?) -> Double? {
        let schoon = (tekst ?? "").trimmingCharacters(in: .whitespacesAndNewlines).replacingOccurrences(of: ",", with: ".")
        guard schoon.range(of: #"^-?\d+(?:\.\d+)?$"#, options: .regularExpression) != nil else { return nil }
        return Double(schoon)
    }
    /// Een heel getal, met of zonder teken tussen de duizendtallen: "8500", "8.500", "8 500" en "8,500".
    static func geheel(_ tekst: String?) -> Double? {
        let schoon = (tekst ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        if schoon.range(of: #"^\d{1,3}(?:[.,\s]\d{3})+$"#, options: .regularExpression) != nil { return Double(schoon.filter(\.isNumber)) }
        guard let n = getal(schoon), n == n.rounded() else { return nil }
        return n
    }
    /// Een slaapduur in minuten: "7u10", "7 uur 10", "7u", "7,5" en "7h10". Vrije tekst van vroeger ("7u, 23u-06u") is
    /// geen duur en blijft staan zoals ze geschreven is.
    static func slaap(_ tekst: String?) -> Int? {
        let schoon = (tekst ?? "").trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        let patroon = #"^(\d{1,2})(?:[.,](\d+))?(?:(?:\s*(?:u(?:ur)?|h(?:ours?)?)\s*|\s+)(?:(\d{1,2})\s*(?:m(?:in(?:uten)?)?)?)?)?$"#
        guard let regel = try? NSRegularExpression(pattern: patroon),
              let vondst = regel.firstMatch(in: schoon, range: NSRange(schoon.startIndex..., in: schoon)) else { return nil }
        func deel(_ i: Int) -> String? { Range(vondst.range(at: i), in: schoon).map { String(schoon[$0]) } }
        if deel(2) != nil && deel(3) != nil { return nil }
        guard let uren = Double("\(deel(1) ?? "").\(deel(2) ?? "0")") else { return nil }
        let min = Int(deel(3) ?? "0") ?? 0, minuten = Int((uren * 60).rounded()) + min
        return min > 59 || minuten > 24 * 60 ? nil : minuten
    }
    /// Zoals het toestel en de schermafbeelding het ook bewaren: 430 wordt "7u10".
    static func slaapTekst(_ minuten: Int) -> String { "\(minuten / 60)u\(String(format: "%02d", minuten % 60))" }
}

// MARK: de vragen

struct DagboekVeld: Identifiable {
    enum Soort { case slaap, getal, geheel, tekst, schaal, keuze }
    /// Het veld in `daily_logs.data`.
    let veld: String
    let soort: Soort
    var min = 0.0, max = 0.0
    var label = "", eenheid = "", voorbeeld = ""
    /// De kop boven dit onderdeel, als een vraag er twee heeft.
    var kop = "", uitleg = ""
    /// Wat er staat als het niet klopt: wat je moet typen, niet wat er mis is.
    var fout = ""
    var laag = "", hoog = ""
    /// De vaste antwoorden zoals ze bewaard worden (Nederlands); op het scherm gaan ze door t().
    var keuzes: [String] = []
    var lang = false
    /// Een veld dat pas geldt na een bepaald antwoord ("Wat heb je gedaan?" na een Ja).
    var alsVeld = "", alsBegint = ""
    var id: String { veld }

    func geldt(_ dag: [String: String]) -> Bool { alsVeld.isEmpty || (dag[alsVeld] ?? "").hasPrefix(alsBegint) }
}

struct DagboekVraag: Identifiable {
    enum Groep: String, CaseIterable, Identifiable {
        case hoofd, slaap, lichaam, hartslag, training
        var id: String { rawValue }
        var naam: String {
            switch self {
            case .hoofd: return t("Hoofd")
            case .slaap: return t("Slaap")
            case .lichaam: return t("Lichaam")
            case .hartslag: return t("Hartslag")
            case .training: return t("Training")
            }
        }
    }
    /// De naam in het contract (`vragen`, `dagboek_vragen`).
    let id: String
    var groep: Groep?
    /// Het woord op de knop in "Wat wil je bijhouden?"; `rij` is het woord op de kaart, als dat meer moet zeggen.
    let naam: String
    var rij = ""
    /// De titel van het blad, zo geschreven dat ze ook klopt voor een dag van vorige week.
    var vraag = ""
    var uitleg = ""
    var nietVoor = ""
    var velden: [DagboekVeld] = []

    var rijNaam: String { rij.isEmpty ? naam : rij }
    var bladTitel: String { vraag.isEmpty ? rijNaam : vraag }
    /// Een ochtenderectie vraag je niet aan een vrouw, een cyclus niet aan een man. Is het geslacht niet gekend, dan mag
    /// de klant zelf kiezen.
    func geldtVoor(_ geslacht: String?) -> Bool { nietVoor.isEmpty || nietVoor != geslacht }

    static let coachId = "notities"

    static var vaste: [DagboekVraag] {
        [
            DagboekVraag(id: "slaap", naam: t("Slaap"), vraag: t("Hoe lang heb je geslapen?"), velden: [
                DagboekVeld(veld: "slaap", soort: .slaap, label: t("Slaap"), fout: t("Typ je slaap in uren en minuten, bijvoorbeeld 7 en 10.")),
            ]),
            DagboekVraag(id: "stappen", naam: t("Stappen"), vraag: t("Hoeveel stappen heb je gezet?"), velden: [
                DagboekVeld(veld: "stappen", soort: .geheel, min: 0, max: 200_000, label: t("Stappen"), voorbeeld: t("bv. 8.500"), fout: t("Typ je stappen als een getal, bijvoorbeeld 8.500.")),
            ]),
            DagboekVraag(id: "gewicht", naam: t("Gewicht"), velden: [
                DagboekVeld(veld: "gewicht", soort: .getal, min: 20, max: 400, label: t("Gewicht"), eenheid: "kg", voorbeeld: t("bv. 76,5"), fout: t("Typ je gewicht in kg, bijvoorbeeld 81,3.")),
            ]),
        ]
    }
    static var coach: DagboekVraag {
        DagboekVraag(id: coachId, naam: t("Iets voor je coach"), velden: [DagboekVeld(veld: "notities", soort: .tekst, label: t("Iets voor je coach"), lang: true)])
    }
    /// De extra vragen, in de vaste volgorde van de kaart (DAGBOEK_VRAGEN op de server).
    static var extra: [DagboekVraag] {
        [
            DagboekVraag(id: "stemming", groep: .hoofd, naam: t("Stemming"), velden: [DagboekVeld(veld: "stemming", soort: .schaal, laag: t("slecht"), hoog: t("top"))]),
            DagboekVraag(id: "stress", groep: .hoofd, naam: t("Stress"), velden: [DagboekVeld(veld: "stress", soort: .schaal, laag: t("geen"), hoog: t("heel veel"))]),
            DagboekVraag(id: "inslapen", groep: .slaap, naam: t("Inslapen"), vraag: t("Hoe lang duurde inslapen?"), velden: [
                DagboekVeld(veld: "inslapen", soort: .keuze, keuzes: ["Minder dan 15 minuten", "15 tot 30 minuten", "Meer dan 30 minuten", "Uren wakker gelegen"]),
            ]),
            DagboekVraag(id: "doorslapen", groep: .slaap, naam: t("Doorslapen"), vraag: t("Heb je doorgeslapen?"), velden: [
                DagboekVeld(veld: "doorslapen", soort: .keuze, keuzes: ["Niet wakker geworden", "1x kort wakker", "Meermaals wakker", "Lang wakker gelegen"]),
            ]),
            DagboekVraag(id: "wakker", groep: .slaap, naam: t("Wakker worden"), vraag: t("Hoe werd je wakker?"), velden: [
                DagboekVeld(veld: "wakker", soort: .keuze, keuzes: ["Energiek zonder alarm", "Energiek met alarm", "Suf", "Meerdere alarms en koffie nodig"]),
            ]),
            DagboekVraag(id: "slaapScore", groep: .slaap, naam: t("Slaapscore"), uitleg: t("Het cijfer van je ring, horloge of slaapapp."), velden: [
                DagboekVeld(veld: "slaapScore", soort: .getal, min: 0, max: 100, label: t("Slaapscore"), voorbeeld: t("bv. 82"), fout: t("Typ een cijfer van 0 tot 100, bijvoorbeeld 82.")),
            ]),
            DagboekVraag(id: "water", groep: .lichaam, naam: t("Water"), vraag: t("Hoeveel water heb je gedronken?"), velden: [
                DagboekVeld(veld: "water", soort: .getal, min: 0, max: 20, label: t("Water"), eenheid: t("liter"), voorbeeld: t("bv. 1,5"), fout: t("Typ je water in liter, bijvoorbeeld 1,5.")),
            ]),
            DagboekVraag(id: "honger", groep: .lichaam, naam: t("Honger"), vraag: t("Had je honger? Zo ja, wanneer?"), velden: [
                DagboekVeld(veld: "honger", soort: .tekst, label: t("Honger"), voorbeeld: t("Vooral 's avonds")),
            ]),
            DagboekVraag(id: "spierherstel", groep: .lichaam, naam: t("Spierherstel"), velden: [DagboekVeld(veld: "spierherstel", soort: .schaal, laag: t("veel pijn"), hoog: t("fris"))]),
            DagboekVraag(id: "stoelgang", groep: .lichaam, naam: t("Stoelgang"), velden: [
                DagboekVeld(veld: "toiletFreq", soort: .geheel, min: 0, max: 50, label: t("Hoe vaak ging je naar het toilet?"), eenheid: t("keer"), voorbeeld: t("bv. 1"), kop: t("Hoe vaak ging je naar het toilet?"), fout: t("Typ hoe vaak als een getal, bijvoorbeeld 1.")),
                DagboekVeld(veld: "bristol", soort: .keuze, kop: t("Hoe zag het eruit?"), uitleg: t("Type 3 en 4 zijn normaal."),
                            keuzes: ["Type 1 - harde keuteltjes", "Type 2 - knobbelige worst", "Type 3 - worst met barsten", "Type 4 - gladde slang (ideaal)", "Type 5 - zachte stukjes", "Type 6 - pluizig", "Type 7 - waterig"]),
            ]),
            DagboekVraag(id: "morningWood", groep: .lichaam, naam: t("Ochtenderectie"), vraag: t("Had je een ochtenderectie?"), nietVoor: "vrouw", velden: [
                DagboekVeld(veld: "morningWood", soort: .keuze, keuzes: ["Ja", "Nee", "Soms"]),
            ]),
            DagboekVraag(id: "cyclus", groep: .lichaam, naam: t("Cyclus"), nietVoor: "man", velden: [
                DagboekVeld(veld: "cyclus", soort: .tekst, label: t("Cyclus"), voorbeeld: t("Dag 14, ovulatie")),
            ]),
            DagboekVraag(id: "rhr", groep: .hartslag, naam: t("In rust"), rij: t("Hartslag in rust"), uitleg: t("Het cijfer van je horloge of ring."), velden: [
                DagboekVeld(veld: "rhr", soort: .getal, min: 20, max: 250, label: t("Hartslag in rust"), eenheid: t("per minuut"), voorbeeld: t("bv. 58"), fout: t("Typ je hartslag per minuut, bijvoorbeeld 58.")),
            ]),
            DagboekVraag(id: "hrv", groep: .hartslag, naam: t("Variatie (HRV)"), rij: t("Hartslagvariatie"), uitleg: t("Op je horloge of ring heet dat HRV."), velden: [
                DagboekVeld(veld: "hrv", soort: .getal, min: 0, max: 400, label: t("Hartslagvariatie"), eenheid: "ms", voorbeeld: t("bv. 48"), fout: t("Typ het cijfer van je horloge of ring, bijvoorbeeld 48.")),
            ]),
            DagboekVraag(id: "training", groep: .training, naam: t("Iets anders dan je schema"), rij: t("Training"), vraag: t("Heb je getraind?"), velden: [
                DagboekVeld(veld: "training", soort: .keuze, keuzes: ["Ja, krachttraining", "Ja, cardio", "Ja, andere sport", "Nee, rustdag", "Nee, geen tijd of energie"]),
                // Enkel na een "Ja". Wat er al staat, blijft bewaard als het antwoord een "Nee" wordt.
                DagboekVeld(veld: "trainingDetails", soort: .tekst, label: t("Wat heb je gedaan?"), kop: t("Wat heb je gedaan?"), lang: true, alsVeld: "training", alsBegint: "Ja"),
            ]),
        ]
    }
    static func met(_ id: String) -> DagboekVraag? { id == coachId ? coach : (vaste + extra).first { $0.id == id } }

    private static func opVolgorde(_ ids: Set<String>) -> [String] { extra.map(\.id).filter(ids.contains) }
    /// De klant tikt een vraag aan of uit. `eigen` is de lijst die hij eerder zelf bewaarde (nil: nog nooit een keuze).
    /// Zonder eigen lijst begint ze met wat er nu op de kaart staat, behalve wat de coach vraagt: dat is diens keuze.
    /// Geeft de volledige nieuwe lijst terug, in de vaste volgorde.
    static func wissel(_ id: String, eigen: [String]?, vragen: [DagboekKaart.Vraag]) -> [String] {
        var lijst = Set(eigen ?? vragen.filter { $0.door != "coach" }.map(\.id))
        if lijst.contains(id) { lijst.remove(id) } else { lijst.insert(id) }
        return opVolgorde(lijst)
    }
    /// Wat er na die keuze op de kaart staat: alles van de coach, en de eigen lijst.
    static func naKeuze(eigen: [String], vragen: [DagboekKaart.Vraag]) -> [DagboekKaart.Vraag] {
        let coach = Set(vragen.filter { $0.door == "coach" }.map(\.id))
        return opVolgorde(coach.union(eigen)).map { DagboekKaart.Vraag(id: $0, door: coach.contains($0) ? "coach" : "eigen") }
    }
}

// MARK: de kaart van een dag (contract C1)

struct DagboekKaart: Equatable {
    struct Vraag: Equatable { let id: String; var door: String }
    struct Bol: Equatable, Identifiable { let datum: String; var ingevuld: Bool; var id: String { datum } }

    /// Elk veld dat een dag kan dragen (DAGBOEK_VELDEN op de server). De laatste vijf vraagt de kaart niet meer, maar in
    /// oude dagen en in een concept van versie 1.0 staan ze nog.
    static let velden: Set<String> = ["energie", "slaap", "stappen", "gewicht", "notities", "stemming", "stress", "inslapen", "doorslapen", "wakker", "slaapScore",
                                      "water", "honger", "spierherstel", "toiletFreq", "bristol", "morningWood", "cyclus", "rhr", "hrv", "training", "trainingDetails",
                                      "helderheid", "ontbijt", "lunch", "diner", "tussendoor"]

    var datum: String
    var vandaag: String
    /// De antwoorden van die dag als tekst, zoals ze bewaard zijn.
    var dag: [String: String] = [:]
    var uitToestel: [String] = []
    var bron: String?
    var week: [Bol] = []
    var vorigGewicht: (datum: String, kg: Double)?
    var trainingGelogd = false
    var vragen: [Vraag] = []
    var geslacht: String?
    /// Afgeleid van een kaart van een andere dag: wat er van deze dag bewaard is, weten we dan niet.
    var afgeleid = false

    static func == (a: DagboekKaart, b: DagboekKaart) -> Bool {
        a.datum == b.datum && a.vandaag == b.vandaag && a.dag == b.dag && a.uitToestel == b.uitToestel && a.bron == b.bron && a.week == b.week
            && a.vorigGewicht?.datum == b.vorigGewicht?.datum && a.vorigGewicht?.kg == b.vorigGewicht?.kg && a.trainingGelogd == b.trainingGelogd
            && a.vragen == b.vragen && a.geslacht == b.geslacht && a.afgeleid == b.afgeleid
    }

    /// Een lege kaart: niets van de server en ook geen kopie op het toestel. Je kunt ze gewoon invullen.
    init(datum: String, vandaag: String) {
        self.datum = datum; self.vandaag = vandaag
        week = Self.zevenDagen(vandaag).map { Bol(datum: $0, ingevuld: false) }
        afgeleid = true
    }

    /// Het antwoord van de server. Een veld dat ontbreekt, telt als leeg: een kaart valt nooit om.
    init(_ json: JSON, datum: String, vandaag: String) {
        self.init(datum: json["datum"].tekst ?? datum, vandaag: json["vandaag"].tekst ?? vandaag)
        afgeleid = false
        for (veld, waarde) in json["dag"].object ?? [:] where !veld.hasPrefix("_") { if let tekst = DagboekLees.tekst(waarde) { dag[veld] = tekst } }
        uitToestel = json["uit_toestel"].lijst.compactMap(\.tekst)
        bron = json["bron_toestel"].tekst
        let bollen = json["week"].lijst.compactMap { rij in rij["datum"].tekst.map { Bol(datum: $0, ingevuld: rij["ingevuld"].bool ?? false) } }
        if !bollen.isEmpty { week = bollen }
        if let kg = json["vorig_gewicht"]["kg"].getal, let op = json["vorig_gewicht"]["datum"].tekst { vorigGewicht = (op, kg) }
        trainingGelogd = json["training_gelogd"].bool ?? false
        vragen = json["vragen"].lijst.compactMap { rij in rij["id"].tekst.map { Vraag(id: $0, door: rij["door"].tekst ?? "") } }
        geslacht = json["geslacht"].tekst
    }

    static func zevenDagen(_ vandaag: String) -> [String] { (0..<7).map { DagboekDatum.plus(vandaag, dagen: $0 - 6) } }

    /// Een kaart voor een dag die nog niet op het toestel staat, uit een kaart van een andere dag: zonder verbinding
    /// opent het Dagboek dan toch op vandaag, met dezelfde vragen (`kaartVoorDag` op de server).
    func voorDag(_ nieuweDag: String, vandaag nu: String) -> DagboekKaart {
        if nieuweDag == datum && nu == vandaag { return self }
        var uit = self
        let bekend = Dictionary(week.map { ($0.datum, $0.ingevuld) }, uniquingKeysWith: { a, _ in a })
        uit.vandaag = nu
        uit.week = Self.zevenDagen(nu).map { Bol(datum: $0, ingevuld: bekend[$0] ?? false) }
        guard nieuweDag != datum else { return uit }
        let eigen = DagboekLees.getal(dag["gewicht"]).map { (datum: datum, kg: $0) }
        uit.datum = nieuweDag
        uit.dag = [:]; uit.uitToestel = []; uit.bron = nil; uit.trainingGelogd = false
        uit.vorigGewicht = [eigen, vorigGewicht].compactMap { $0 }.first { $0.datum < nieuweDag }
        uit.afgeleid = true
        return uit
    }

    /// Een dag telt als ingevuld zodra er iets staat dat niet van het toestel komt.
    static func ingevuld(_ dag: [String: String], uitToestel: [String]) -> Bool {
        dag.contains { !$0.key.hasPrefix("_") && $0.key != "type" && $0.key != "datum" && !uitToestel.contains($0.key) && !DagboekLees.leeg($0.value) }
    }

    /// Legt antwoorden van dit toestel over de kaart: wat nog wacht, en wat net getikt is. `null` wist het veld. Een veld
    /// dat je zelf aanpaste, is niet meer "uit Apple Gezondheid".
    func met(_ perDag: [String: [String: JSON]]) -> DagboekKaart {
        var uit = self
        let eigen = perDag[datum] ?? [:]
        for (veld, waarde) in eigen { uit.dag[veld] = DagboekLees.tekst(waarde) }
        uit.uitToestel.removeAll { eigen[$0] != nil }
        for i in uit.week.indices {
            let bol = uit.week[i].datum
            if bol == datum { if !eigen.isEmpty { uit.week[i].ingevuld = Self.ingevuld(uit.dag, uitToestel: uit.uitToestel) } }
            else if !uit.week[i].ingevuld, let velden = perDag[bol], velden.contains(where: { DagboekLees.tekst($0.value) != nil }) { uit.week[i].ingevuld = true }
        }
        return uit
    }

    /// De extra rijen op de kaart, in vaste volgorde: wat de server zei, zonder wat voor deze klant niet geldt en zonder de
    /// vraag naar een training als er al een training gelogd is.
    var extraRijen: [(vraag: DagboekVraag, door: String)] {
        let door = Dictionary(vragen.map { ($0.id, $0.door) }, uniquingKeysWith: { a, _ in a })
        return DagboekVraag.extra.filter { door[$0.id] != nil && $0.geldtVoor(geslacht) && !($0.id == "training" && trainingGelogd) }.map { ($0, door[$0.id] ?? "") }
    }

    /// Waar een cijfer van het toestel vandaan komt.
    func bronTekst(_ velden: [String]) -> String {
        guard velden.contains(where: uitToestel.contains) else { return "" }
        switch bron {
        case "health-connect": return t("Uit Health Connect")
        case "apple-gezondheid": return t("Uit Apple Gezondheid")
        default: return t("Van je toestel")
        }
    }
}

// MARK: tonen

/// Eén rij van de kaart: het woord, wat er klein onder staat, en rechts het antwoord of wat je kunt doen (`vulIn`).
struct DagboekRij: Identifiable {
    let vraag: DagboekVraag
    var onder = ""
    var eigenTekst = false
    var waarde = ""
    var vulIn = ""
    var id: String { vraag.id }

    ///  - wat je zelf schreef, staat onder het woord: rechts is er geen plaats voor een zin;
    ///  - klein eronder staat waar een cijfer vandaan komt, of dat je coach het vraagt;
    ///  - bij een leeg gewicht staat het vorige, tenzij de klant zijn gewicht liever niet ziet (`gewichtVerborgen`).
    init(_ vraag: DagboekVraag, door: String = "", kaart: DagboekKaart, gewichtVerborgen: Bool = false) {
        self.vraag = vraag
        let dag = kaart.dag, van = door == "coach" ? t("Gevraagd door je coach") : ""
        if vraag.velden.first?.soort == .tekst, let veld = vraag.velden.first {
            let tekst = (dag[veld.veld] ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
            onder = tekst.isEmpty ? van : tekst
            eigenTekst = !tekst.isEmpty
            vulIn = !tekst.isEmpty ? "" : vraag.id == DagboekVraag.coachId ? t("Schrijf") : t("Vul in")
            return
        }
        let delen = vraag.velden.filter { $0.soort != .tekst && !DagboekLees.leeg(dag[$0.veld]) }.map { $0.veld == "bristol" ? DagboekToon.kortType(dag["bristol"] ?? "") : DagboekToon.veld($0, dag[$0.veld]) }
        waarde = delen.joined(separator: ", ")
        if vraag.id == "stoelgang" { waarde = DagboekToon.hoofdletter(waarde) }
        vulIn = waarde.isEmpty ? t("Vul in") : ""
        if let extra = vraag.velden.first(where: { $0.soort == .tekst && !DagboekLees.leeg(dag[$0.veld]) && $0.geldt(dag) }) {
            onder = (dag[extra.veld] ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
            eigenTekst = true
            return
        }
        let bron = kaart.bronTekst(vraag.velden.map(\.veld))
        if !bron.isEmpty { onder = bron } else if !van.isEmpty { onder = van }
        else if vraag.id == "gewicht", waarde.isEmpty, !gewichtVerborgen, let vorig = kaart.vorigGewicht { onder = t("Vorige keer {kg} kg", ["kg": Opmaak.afgerond(vorig.kg, decimalen: 2)]) }
    }
}

enum DagboekToon {
    static func hoofdletter(_ tekst: String) -> String { tekst.prefix(1).uppercased() + tekst.dropFirst() }

    static func slaap(_ waarde: String?) -> String {
        guard let minuten = DagboekLees.slaap(waarde) else { return (waarde ?? "").trimmingCharacters(in: .whitespacesAndNewlines) }
        let u = minuten / 60, m = minuten % 60
        return m > 0 ? t("{u} u {m}", ["u": u, "m": String(format: "%02d", m)]) : t("{u} u", ["u": u])
    }
    /// Een getal met de komma van de taal en hoogstens twee cijfers erna. Vrije tekst van vroeger blijft wat ze was.
    static func getal(_ waarde: String?, _ eenheid: String = "") -> String {
        let tekst = DagboekLees.getal(waarde).map { Opmaak.afgerond($0, decimalen: 2) } ?? (waarde ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        return eenheid.isEmpty ? tekst : "\(tekst) \(eenheid)"
    }
    /// Wat er rechts op een rij staat. Leeg = nog niets ingevuld.
    static func veld(_ veld: DagboekVeld, _ waarde: String?) -> String {
        guard let waarde, !DagboekLees.leeg(waarde) else { return "" }
        let schoon = waarde.trimmingCharacters(in: .whitespacesAndNewlines)
        switch veld.soort {
        case .slaap: return slaap(waarde)
        case .schaal: return DagboekLees.getal(waarde).map { t("{n} op 10", ["n": Opmaak.getal($0)]) } ?? schoon
        case .keuze: return t(schoon)
        case .getal, .geheel:
            if veld.veld == "toiletFreq" { return DagboekLees.getal(waarde).map { meervoud(Int($0), "1 keer", "{n} keer") } ?? schoon }
            return getal(waarde, veld.eenheid)
        case .tekst: return schoon
        }
    }
    /// "Type 4 - gladde slang (ideaal)" is te lang voor een rij: daar staat enkel het type.
    static func kortType(_ waarde: String) -> String {
        let klein = waarde.lowercased()
        if klein.hasPrefix("type"), let cijfer = klein.first(where: \.isNumber) { return t("type {n}", ["n": String(cijfer)]) }
        return t(waarde.trimmingCharacters(in: .whitespacesAndNewlines))
    }
}

// MARK: bewaren

/// Wat er van getypte invoer bewaard wordt.
enum DagboekInvoer: Equatable {
    /// Klopt: dit wordt bewaard. `nil` wist het antwoord.
    case waarde(String?)
    /// Klopt niet: de zin die zegt wat je moet typen.
    case fout(String)

    static func van(_ veld: DagboekVeld, tekst: String) -> DagboekInvoer {
        if DagboekLees.leeg(tekst) { return .waarde(nil) }
        switch veld.soort {
        case .getal, .geheel:
            guard let n = veld.soort == .geheel ? DagboekLees.geheel(tekst) : DagboekLees.getal(tekst), n >= veld.min, n <= veld.max else { return .fout(veld.fout) }
            return .waarde(DagboekLees.getalTekst(n))
        default: return .waarde(String(tekst.trimmingCharacters(in: .whitespacesAndNewlines).prefix(2000)))
        }
    }
    static func slaap(_ veld: DagboekVeld, uur: String, min: String) -> DagboekInvoer {
        let uur = uur.trimmingCharacters(in: .whitespacesAndNewlines), min = min.trimmingCharacters(in: .whitespacesAndNewlines)
        if uur.isEmpty && min.isEmpty { return .waarde(nil) }
        // "7,5" of "7u10" in het vak van de uren is ook duidelijk.
        if !uur.isEmpty, min.isEmpty, Int(uur) == nil { return DagboekLees.slaap(uur).map { .waarde(DagboekLees.slaapTekst($0)) } ?? .fout(veld.fout) }
        guard let u = Int(uur.isEmpty ? "0" : uur), let m = Int(min.isEmpty ? "0" : min), u >= 0, (0...59).contains(m), u * 60 + m <= 24 * 60, u * 60 + m > 0 else { return .fout(veld.fout) }
        return .waarde(DagboekLees.slaapTekst(u * 60 + m))
    }
}
