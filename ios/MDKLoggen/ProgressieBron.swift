// Waar de schermen van Progressie hun gegevens halen (progressie-bron.js op web). Het hoofdscherm heeft enkel het
// antwoord van de server nodig (`log/progressie`); de detailpagina's vragen de rest pas als je ze opent. Elke bron wordt
// één keer gehaald en daarna onthouden, en het laatste antwoord blijft op het toestel voor als er geen verbinding is.
import SwiftUI

/// Wat de server over jou zegt: de regel van je coach en vier kaarten (contract C4).
struct ProgressieStand: Equatable {
    struct Grafiek: Equatable { let staaf: Bool; let punten: [Double]; let doel: Double? }
    /// Hoeveel je gemiddeld per dag eet van één stof (kcal, eiwit, kh, vet, vezels), en je doel als dat er is.
    struct Inname: Equatable { let stof: String; let gemiddeld: Double; let doel: Double? }
    struct Kaart: Equatable { let getal: String; let zin: String; let grafiek: Grafiek?; var inname: [Inname] = [] }
    struct Coach: Equatable { let datum: String; let regel: String }
    var nieuw = false
    var coach: Coach?
    var gewicht: Kaart?, kracht: Kaart?, training: Kaart?, voeding: Kaart?
    var gewichtVerborgen = false

    init(_ j: JSON) {
        nieuw = j["nieuw"].bool == true
        if let regel = j["coach"]["regel"].tekst, !regel.isEmpty { coach = Coach(datum: j["coach"]["datum"].tekst ?? "", regel: regel) }
        gewichtVerborgen = j["gewicht_verborgen"].bool == true
        func kaart(_ naam: String) -> Kaart? {
            let k = j["kaarten"][naam]
            guard let getal = k["getal"].tekst, !getal.isEmpty else { return nil }
            let g = k["grafiek"], punten = g["punten"].lijst.compactMap(\.getal)
            return Kaart(getal: getal, zin: k["zin"].tekst ?? "", grafiek: punten.isEmpty ? nil : Grafiek(staaf: g["vorm"].tekst == "staaf", punten: punten, doel: g["doel"].getal.flatMap { $0 > 0 ? $0 : nil }),
                         inname: k["inname"].lijst.compactMap { rij in rij["stof"].tekst.flatMap { stof in rij["gemiddeld"].getal.map { Inname(stof: stof, gemiddeld: $0, doel: rij["doel"].getal) } } })
        }
        gewicht = kaart("gewicht"); kracht = kaart("kracht"); training = kaart("training"); voeding = kaart("voeding")
    }
}

/// De doelen uit de doelenrij van je coach of van jezelf (doelen-rekenen.js en voeding-rekenen.js).
struct ProgressieDoelen: Equatable {
    let data: JSON
    private func getal(_ namen: String..., min: Double, max: Double) -> Double? { namen.lazy.compactMap { data[$0].getal }.first { $0 >= min && $0 <= max } }
    var gewicht: Double? { getal("doel_gewicht_kg", min: 20, max: 400) }
    var vet: Double? { getal("doel_vet_pct", min: 1, max: 70) }
    var spier: Double? { getal("doel_spiermassa_kg", min: 5, max: 200) }
    var oefening: (naam: String, kg: Double)? {
        guard let kg = getal("doel_oefening_kg", min: 1, max: 1500), let naam = data["doel_oefening"].tekst, !naam.isEmpty else { return nil }
        return (naam, kg)
    }
    var trainingenJaar: Double? { getal("doel_workouts_jaar", min: 1, max: 1000) }
    var onderhoud: Double? { getal("onderhoud_kcal", min: 1, max: 15_000) }
    /// Je voedingsdoelen; 0 is geen doel.
    var voeding: PMacros {
        func v(_ a: String, _ b: String) -> Double { getal(a, b, min: 0.1, max: 15_000) ?? 0 }
        return PMacros(kcal: v("target_kcal", "target_kcal"), eiwit: v("target_eiwit_g", "target_eiwit"), kh: v("target_kh_g", "target_kh"), vet: v("target_vet_g", "target_vet"), vezels: v("target_vezels_g", "target_vezels"))
    }
    /// Staat er een doel dat op de pagina Jouw doelen getoond wordt?
    var zijnEr: Bool {
        ["doel_gewicht_kg", "doel_vet_pct", "doel_spiermassa_kg", "doel_oefening_kg", "doel_workouts_jaar", "target_stappen"].contains { !data[$0].isNull && data[$0].tekst != "" }
    }
}

@MainActor
final class ProgressieBron: ObservableObject {
    @Published private(set) var stand: ProgressieStand?
    @Published private(set) var fout: String?
    /// Van wanneer de kopie op het toestel is, als er geen verbinding is.
    @Published private(set) var standVan: Date?
    @Published private(set) var verborgen = false
    private var keuzes = 0
    @Published private(set) var lid = false
    @Published private(set) var heeftDoelen = false
    /// Gaat omhoog als er iets nieuws is: een open detailpagina leest dan opnieuw.
    @Published private(set) var versie = 0
    private(set) var vandaag = Opmaak.iso(Date())

    private weak var sessie: Sessie?
    private var geheugen: [String: Any] = [:]
    private var kopieen: [String: Date] = [:]
    private var laatst = Date.distantPast
    private var opgewarmd = false
    private static var vasteLijst: [POefenInfo]?

    private var wie: String? { sessie?.tokens?.userId }
    private var taal: String { Taal.nu.code }
    private static let voedingDagen = 90, dagboekDagen = 90

    // MARK: het hoofdscherm

    func laad(_ sessie: Sessie) async {
        self.sessie = sessie
        guard let wie else { return }
        vandaag = Opmaak.iso(Date())
        if stand == nil { lid = KompasLid.laatst(sessie) }
        let toen = keuzes, bekend = KlantKeuze.wacht(KlantKeuze.gewichtVerborgen, sessie) == nil
        do {
            let ruw: JSON = try await metKopie("stand-\(taal)") { [self] in try await haal("log/progressie") }
            stand = ProgressieStand(ruw); fout = nil; laatst = Date()
            // Een keuze op dit toestel gaat voor zolang de server ze niet kent, als dit antwoord van voor die keuze kan zijn, of
            // als we een oude kopie tonen.
            let vers = standVan == nil && bekend && toen == keuzes
            let hier = KlantKeuze.wacht(KlantKeuze.gewichtVerborgen, sessie) ?? (vers ? nil : KlantKeuze.laatst(KlantKeuze.gewichtVerborgen, wie))
            verborgen = hier?.bool ?? stand?.gewichtVerborgen ?? false
        } catch {
            guard (error as? AppFout)?.status != 401, !(error is CancellationError) else { return }
            if stand == nil { fout = error.localizedDescription }
        }
        // Of je Kompas hebt en of er doelen staan, bepaalt enkel de kleine rijen onderaan.
        lid = await KompasLid.lees(sessie)
        if let doelen = try? await doelen() { heeftDoelen = doelen.zijnEr }
        await warmOp()
    }

    /// Er is iets nieuws, of je trekt aan de pagina: alles opnieuw vragen, ook wat er open staat.
    func ververs(_ sessie: Sessie) async {
        geheugen = [:]; versie += 1
        await laad(sessie)
    }
    /// Terug op Progressie: wat je intussen op een ander tabblad logde, hoort er meteen bij.
    func terugInBeeld(_ sessie: Sessie) async { if Date().timeIntervalSince(laatst) > 5 { await ververs(sessie) } }

    /// Eén keer, rustig na elkaar: zo opent een detailpagina meteen, en werkt ze straks ook zonder verbinding.
    private func warmOp() async {
        guard !opgewarmd, standVan == nil, stand?.nieuw == false else { return }
        opgewarmd = true
        _ = try? await kracht(); _ = try? await gewicht(); _ = try? await trainingen(); _ = try? await metingen(); _ = try? await dagboek()
        _ = try? await dagboek(heel: true); _ = try? await programmas()
        _ = try? await voeding(); _ = try? await catalogus()
        if let lichaam = try? await lichaam() { _ = try? await spierkaart(lichaam) }
    }

    func verbergGewicht(_ ja: Bool) async throws {
        guard let sessie else { return }
        let was = verborgen
        verborgen = ja; keuzes += 1
        // Wat de server al antwoordde, kent deze keuze nog niet.
        geheugen = geheugen.filter { !$0.key.hasPrefix("stand-") }
        do { _ = try await KlantKeuze.bewaar(KlantKeuze.gewichtVerborgen, .bool(ja), sessie) } catch { verborgen = was; throw error }
    }

    // MARK: onthouden

    /// Elke bron één keer; lukt ze niet, dan vraagt "Opnieuw proberen" ze echt opnieuw.
    private func eens<W>(_ naam: String, _ haal: @escaping @MainActor () async throws -> W) async throws -> W {
        if let taak = geheugen[naam] as? Task<W, Error> { return try await taak.value }
        let taak = Task { @MainActor in try await haal() }
        geheugen[naam] = taak
        do { return try await taak.value } catch {
            if let nu = geheugen[naam] as? Task<W, Error>, nu == taak { geheugen[naam] = nil }
            throw error
        }
    }
    /// Zoals `eens`, met een kopie op het toestel. Een kopie wordt niet onthouden: met verbinding komt de verse stand.
    private func metKopie<W: Codable>(_ naam: String, _ haal: @escaping @MainActor () async throws -> W) async throws -> W {
        let eigenaar = wie
        let waarde: W = try await eens(naam) { [self] in
            let (waarde, van) = try await WachtrijKopie.metKopie("progressie-\(naam)", voor: eigenaar) { try await haal() }
            kopieen[naam] = van
            return waarde
        }
        if kopieen[naam] != nil { geheugen[naam] = nil }
        if standVan != kopieen[naam] { standVan = kopieen[naam] }
        return waarde
    }

    // MARK: wat de server uitrekent

    private func haal(_ pad: String, metTaal: Bool = true) async throws -> JSON {
        guard let sessie else { throw CancellationError() }
        return try await API(sessie: sessie).get(pad, metTaal ? ["vandaag": vandaag, "taal": taal] : ["vandaag": vandaag])
    }
    func gewicht() async throws -> JSON { try await metKopie("gewicht-\(taal)") { [self] in try await haal("log/progressie-gewicht") } }
    func kracht() async throws -> JSON { try await metKopie("kracht-\(taal)") { [self] in try await haal("log/progressie-kracht") } }
    func doelenStand() async throws -> [Doel] {
        let ruw: JSON = try await metKopie("doelen") { [self] in try await haal("log/doelen", metTaal: false) }
        return try JSONDecoder().decode(DoelenStand.self, from: JSONEncoder().encode(ruw)).doelen
    }

    // MARK: wat je zelf bewaarde

    private func alles(_ tabel: String, vanaf: String? = nil) async throws -> [JSON] {
        guard let sessie, let wie else { throw CancellationError() }
        var uit: [JSON] = [], vraag = ["select": "id,log_date,data", "user_id": "eq.\(wie)", "order": "log_date.desc,id.desc", "limit": "500"]
        if let vanaf { vraag["and"] = "(log_date.gte.\(vanaf),log_date.lte.\(vandaag))" } else { vraag["log_date"] = "lte.\(vandaag)" }
        while true {
            vraag["offset"] = String(uit.count)
            let stuk = try await Rest(sessie: sessie).lees(tabel, vraag)
            uit += stuk
            if stuk.count < 500 { return uit }
        }
    }
    func trainingen() async throws -> [JSON] { try await metKopie("trainingen") { [self] in try await alles("workout_logs") } }
    /// Enkel voor de naam van het programma bij een training.
    func programmas() async throws -> [JSON] {
        try await metKopie("programmas") { [self] in
            guard let sessie, let wie else { throw CancellationError() }
            return try await Rest(sessie: sessie).lees("programs", ["select": "id,data", "user_id": "eq.\(wie)", "order": "id.desc", "limit": "500"])
        }
    }
    func metingen() async throws -> [JSON] { try await metKopie("metingen") { [self] in try await alles("body_metrics") } }
    func dagboek(heel: Bool = false) async throws -> [JSON] {
        try await metKopie(heel ? "dagboek-heel" : "dagboek") { [self] in try await alles("daily_logs", vanaf: heel ? nil : PDag.terug(vandaag, Self.dagboekDagen - 1)) }
    }
    /// De laatste 90 dagen, of alles wat je ooit logde: dat is veel, dus enkel als je erom vraagt.
    func voeding(heel: Bool = false) async throws -> [JSON] {
        try await metKopie(heel ? "voeding-heel" : "voeding") { [self] in try await alles("nutrition_logs", vanaf: heel ? nil : PDag.terug(vandaag, Self.voedingDagen - 1)) }
    }
    func doelen() async throws -> ProgressieDoelen {
        let data: JSON = try await metKopie("doelrij") { [self] in
            guard let sessie, let wie else { throw CancellationError() }
            return try await Rest(sessie: sessie).lees("targets", ["select": "id,valid_from,data", "user_id": "eq.\(wie)", "valid_from": "lte.\(vandaag)", "order": "valid_from.desc,id.desc", "limit": "1"]).first?["data"] ?? .null
        }
        return ProgressieDoelen(data: data)
    }

    /// Gewicht, vetpercentage of spiermassa: één waarde per dag, uit je metingen en je Dagboek.
    func reeks(_ veld: String, heel: Bool = false) async throws -> [PPunt] {
        let metingen = try await metingen(), dagboek = try await dagboek(heel: heel)
        return PRekenen.reeks(veld, metingen: metingen, dagboek: dagboek, vandaag: vandaag)
    }

    // MARK: voor de spieren

    /// De oefenlijst met de spieren per oefening, en de eigen oefeningen van je coach.
    func catalogus() async throws -> [String: POefenInfo] {
        try await eens("catalogus") { [self] in
            guard let sessie else { throw CancellationError() }
            guard let lijst = await Self.laadLijst() else { throw AppFout(t("De oefenlijst kon niet geladen worden. Probeer het straks opnieuw.")) }
            var op: [String: POefenInfo] = [:]
            for o in lijst where !o.id.isEmpty { op[o.id] = o }
            for rij in (try? await Rest(sessie: sessie).lees("custom_exercises", ["select": "id,data", "order": "id.asc"])) ?? [] {
                if let data = try? JSONEncoder().encode(rij["data"]), let o = try? JSONDecoder().decode(POefenInfo.self, from: data), !o.id.isEmpty { op[o.id] = o }
            }
            return op
        }
    }
    private static func laadLijst() async -> [POefenInfo]? {
        if let vasteLijst { return vasteLijst }
        struct Bestand: Decodable { let exercises: [POefenInfo] }
        guard let data = await Statisch.haal("data/exercises.json", wacht: 30) else { return nil }
        let lijst = await Task.detached(priority: .utility) { (try? JSONDecoder().decode(Bestand.self, from: data))?.exercises }.value
        vasteLijst = lijst
        return lijst
    }
    func lichaam() async throws -> String {
        try await eens("lichaam") { [self] in
            guard let sessie else { throw CancellationError() }
            return await ProgressieLichaam.lees(sessie)
        }
    }
    func zetLichaam(_ waarde: String) { geheugen["lichaam"] = Task<String, Error> { waarde } }
    /// Alles voor de figuur met je spieren.
    func spieren() async throws -> ProgressieSpierStand {
        let trainingen = try await trainingen(), catalogus = try await catalogus(), lichaam = try await lichaam()
        return ProgressieSpierStand(trainingen: trainingen, catalogus: catalogus, lichaam: lichaam, kaart: try await spierkaart(lichaam))
    }
    /// Waaruit de deelkaarten gemaakt worden. De spierkaart is een extra: laadt de tekening niet, dan zijn de andere er gewoon.
    func deelBron() async throws -> ProgressieDeelBron {
        let trainingen = try await trainingen(), catalogus = (try? await catalogus()) ?? [:]
        var kaart: ProgressieKaart?
        if let lichaam = try? await lichaam() { kaart = try? await spierkaart(lichaam) }
        return ProgressieDeelBron(vandaag: vandaag, trainingen: trainingen, catalogus: catalogus, kaart: kaart, records: PRekenen.nieuweRecords(PRekenen.sessiesPerOefening(trainingen), vandaag: vandaag))
    }
    func spierkaart(_ model: String) async throws -> ProgressieKaart {
        try await eens("spierkaart-\(model)") {
            guard let data = await Statisch.haal("data/spierkaart/\(model).json"), let kaart = ProgressieKaart.lees(data) else { throw AppFout(t("De tekening kon niet geladen worden. Probeer het straks opnieuw.")) }
            return kaart
        }
    }
}
