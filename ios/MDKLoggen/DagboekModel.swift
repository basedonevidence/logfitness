// Wat het scherm Dagboek weet en doet (nummers 15 en 14). De kaart van een dag komt van de server (contract C1), met een
// kopie op het toestel voor wie geen verbinding heeft. Elk antwoord staat meteen op het scherm en op het toestel, en gaat
// dan naar de server (contract C2, via Wachtrij.bewaarDagboek). Alleen wat de klant zelf aanpast, gaat mee: een cijfer uit
// Apple Gezondheid wordt dus nooit teruggestuurd alsof hij het zelf typte.
import Foundation

@MainActor
final class DagboekModel: ObservableObject {
    /// Wat er met je laatste antwoord gebeurde: niets te melden, bij de server, op het toestel (geen verbinding), op het
    /// toestel (de server had een storing: we proberen het zelf opnieuw), of geweigerd met wat je kunt doen.
    enum Stand: Equatable { case stil, bewaard, toestel, straks, fout(String) }
    /// Iets dat in versie 1.0 ingevuld is maar nooit verstuurd.
    struct Concept: Equatable { let dag: String; let velden: [String: String] }

    @Published private(set) var dag: String
    @Published private(set) var vandaag: String
    /// De kaart zoals ze op het scherm staat: van de server, met de antwoorden van dit toestel eroverheen.
    @Published private(set) var kaart: DagboekKaart
    /// Van wanneer de kopie is die op het scherm staat, of nil als alles vers van de server komt.
    @Published private(set) var standVan: Date?
    @Published private(set) var laden = false
    @Published private(set) var ladenFout: String?
    @Published private(set) var stand: Stand = .stil
    @Published private(set) var keuzeFout: String?
    @Published private(set) var concept: Concept?
    /// Wie zijn gewicht liever niet ziet (Progressie, "Kaart verbergen"), krijgt hier ook zijn vorige gewicht niet.
    @Published private(set) var gewichtVerborgen = false
    /// Het scherm is dicht: wat daarna nog bij de server raakt, moet het beginscherm zelf te weten komen.
    var dicht = false

    private var bron: DagboekKaart?
    private var zelf: [String: [String: JSON]] = [:]
    private var eigenVragen: [String]?
    private var beurt = 0
    private var wekker: Task<Void, Never>?
    private weak var sessie: Sessie?

    init(datum: String? = nil) {
        let nu = DagboekDatum.vandaag
        vandaag = nu
        dag = datum ?? nu
        kaart = DagboekKaart(datum: datum ?? nu, vandaag: nu)
    }

    // MARK: laden

    func kies(_ nieuweDag: String, _ sessie: Sessie) async {
        guard nieuweDag != dag, nieuweDag <= vandaag else { return }
        dag = nieuweDag
        stand = .stil
        await laad(sessie)
    }

    /// De app komt terug in beeld: is het intussen een nieuwe dag, dan staat die open (stond vandaag open). En je toestel
    /// kan nieuwe cijfers doorgegeven hebben.
    func terugInBeeld(_ sessie: Sessie) async {
        let nu = DagboekDatum.vandaag
        if nu != vandaag {
            if dag == vandaag { dag = nu; stand = .stil }
            vandaag = nu
        }
        await laad(sessie)
    }

    func laad(_ sessie: Sessie) async {
        guard let wie = sessie.tokens?.userId else { return }
        self.sessie = sessie
        Wachtrij.gedeeld.koppel(sessie)
        beurt += 1
        let mijn = beurt, dag = self.dag, nu = vandaag
        laden = true; ladenFout = nil
        // Meteen tonen wat al op het toestel staat; een andere dag begint met dezelfde vragen.
        if bron?.datum != dag || bron?.afgeleid == true {
            let kopie = DagboekKopie.lees(dag, voor: wie).map { DagboekKaart($0.waarde, datum: dag, vandaag: nu) }
            let anders = bron ?? DagboekKopie.laatste(voor: wie).map { DagboekKaart($0.waarde, datum: dag, vandaag: nu) }
            bron = (kopie ?? anders)?.voorDag(dag, vandaag: nu)
        }
        herteken()
        do {
            let (json, stand) = try await WachtrijKopie.metKopie(DagboekKopie.sleutel(dag), voor: wie) { () async throws -> JSON in
                try await API(sessie: sessie).get("log/dagboek-kaart", ["datum": dag, "vandaag": nu, "taal": Taal.nu.code])
            }
            guard mijn == beurt else { return }
            bron = DagboekKaart(json, datum: dag, vandaag: nu).voorDag(dag, vandaag: nu)
            standVan = stand
            if stand == nil { DagboekKopie.bewaarLaatste(json, voor: wie) }
        } catch let fout as AppFout where fout.status == 401 { return }
        catch {
            guard mijn == beurt else { return }
            // Geen verbinding en geen kopie van deze dag: de kaart blijft bruikbaar, met de vragen van de vorige keer.
            if Wachtrij.isGeenVerbinding(error) { standVan = DagboekKopie.laatste(voor: wie)?.op }
            else { standVan = nil; ladenFout = "\(t("Je dagboek laden lukt even niet.")) \(t("Wat je al invulde, zie je straks weer. Invullen kan wel."))" }
        }
        laden = false
        herteken()
    }

    /// De eigen keuzes bij het account: welke vragen, en of het gewicht verborgen is. Ze mogen later binnenkomen.
    func laadKeuzes(_ sessie: Sessie) async {
        guard let wie = sessie.tokens?.userId else { return }
        gewichtVerborgen = KlantKeuze.laatst(KlantKeuze.gewichtVerborgen, wie)?.bool ?? false
        try? await KlantKeuze.verstuur(sessie)
        guard let meta = try? await KlantKeuze.alle(sessie) else { return }
        gewichtVerborgen = meta[KlantKeuze.gewichtVerborgen].bool ?? false
        if case .lijst(let lijst) = meta[KlantKeuze.dagboekVragen] { eigenVragen = lijst.compactMap(\.tekst) }
        herteken()
    }

    /// Legt over de kaart van de server wat dit toestel meer weet: een dag die versie 1.0 nog liet wachten, wat nog in de
    /// wachtrij staat, en wat op dit scherm getikt is.
    private func herteken() {
        var nu = bron ?? DagboekKaart(datum: dag, vandaag: vandaag)
        var perDag: [String: [String: JSON]] = [:]
        for item in Wachtrij.gedeeld.wachtend("daily_logs") {
            perDag[item.dag] = (item.rij["data"].object ?? [:]).filter { DagboekKaart.velden.contains($0.key) && DagboekLees.tekst($0.value) != nil }
        }
        for datum in Set(nu.week.map(\.datum) + [dag]) {
            let velden = Wachtrij.gedeeld.dagboekWacht(datum).merging(zelf[datum] ?? [:]) { _, nieuw in nieuw }
            if !velden.isEmpty { perDag[datum, default: [:]].merge(velden) { _, nieuw in nieuw } }
        }
        nu = nu.met(perDag)
        if let sessie, case .lijst(let lijst)? = KlantKeuze.wacht(KlantKeuze.dagboekVragen, sessie) {
            nu.vragen = DagboekVraag.naKeuze(eigen: lijst.compactMap(\.tekst), vragen: nu.vragen)
        }
        if nu != kaart { kaart = nu }
    }

    // MARK: antwoorden

    /// Bewaart antwoorden van de dag die open staat; `nil` wist een antwoord. Wat niet verandert, gaat niet mee.
    func zet(_ antwoorden: [String: String?], op eenDag: String? = nil) {
        guard let sessie else { return }
        let dag = eenDag ?? self.dag
        let staat = dag == kaart.datum ? kaart.dag : [:]
        let velden = antwoorden.filter { veld, waarde in dag != kaart.datum || (waarde ?? "") != (staat[veld] ?? "") }.mapValues { JSON.van($0) }
        guard !velden.isEmpty else { return }
        zelf[dag, default: [:]].merge(velden) { _, nieuw in nieuw }
        if dag == self.dag { stand = VerbindingWacht.gedeeld.online ? .bewaard : .toestel }
        herteken()
        Task { await stuur(dag, velden, sessie) }
    }

    private func stuur(_ dag: String, _ velden: [String: JSON], _ sessie: Sessie) async {
        var uitkomst = Stand.bewaard
        do {
            let uit = try await Wachtrij.gedeeld.bewaarDagboek(dag: dag, velden: velden, sessie: sessie)
            if uit.wacht { uitkomst = .toestel } else if dicht { Wachtrij.gedeeld.zegVerstuurd(Wachtrij.dagboek) }
        } catch let fout as AppFout where fout.status == 401 { return }
        catch {
            if Wachtrij.isGeweigerd(error) {
                // Het antwoord staat nu nergens meer: het verdwijnt ook van het scherm, en de server zegt wat er wel staat.
                for (veld, waarde) in velden where zelf[dag]?[veld] == waarde { zelf[dag]?[veld] = nil }
                if dag == self.dag { stand = .fout(error.localizedDescription) }
                herteken()
                await laad(sessie)
                return
            }
            uitkomst = .straks
            planOpnieuw()
        }
        if dag == self.dag { stand = uitkomst }
        herteken()
    }

    /// De server had een storing: we proberen het zelf nog eens zolang de pagina open is.
    private func planOpnieuw() {
        wekker?.cancel()
        wekker = Task { [weak self] in
            try? await Task.sleep(nanoseconds: 20_000_000_000)
            guard !Task.isCancelled, let self, !self.dicht else { return }
            await Wachtrij.gedeeld.verstuurEnWacht()
            self.verstuurd()
            if self.stand == .straks { self.planOpnieuw() }
        }
    }

    /// De wachtrij verstuurde iets: wat hier als wachtend stond, is er nu door.
    func verstuurd() {
        if Wachtrij.gedeeld.wachtend(Wachtrij.dagboek).isEmpty, stand == .toestel || stand == .straks { stand = .bewaard }
        herteken()
    }

    // MARK: "Wat wil je bijhouden?"

    /// Zet een vraag op de kaart of haalt ze eraf. Een vraag van de coach blijft staan: dan geeft dit false.
    @discardableResult
    func wissel(_ id: String) -> Bool {
        guard let sessie, !kaart.vragen.contains(where: { $0.id == id && $0.door == "coach" }) else { return false }
        let lijst = DagboekVraag.wissel(id, eigen: eigenVragen, vragen: kaart.vragen)
        let eerder = (eigenVragen, bron?.vragen ?? kaart.vragen)
        eigenVragen = lijst
        keuzeFout = nil
        if bron == nil { bron = DagboekKaart(datum: dag, vandaag: vandaag) }
        bron?.vragen = DagboekVraag.naKeuze(eigen: lijst, vragen: kaart.vragen)
        Task {
            do { try await KlantKeuze.bewaar(KlantKeuze.dagboekVragen, .lijst(lijst.map { .tekst($0) }), sessie) }
            catch {
                // Niet bewaard: de kaart toont weer wat bij het account staat.
                eigenVragen = eerder.0
                bron?.vragen = eerder.1
                keuzeFout = error.localizedDescription
            }
            herteken()
        }
        herteken()
        return true
    }

    // MARK: een concept van versie 1.0

    /// Tot versie 1.0 bleef een check-in als concept op het toestel staan tot je op Versturen tikte. Bleef er zo iets liggen,
    /// dan vragen we één keer of het bewaard mag worden: de klant verstuurde het nooit zelf. Alleen velden waar voor die dag
    /// nog niets staat; een later antwoord blijft altijd staan.
    func zoekConcept(_ sessie: Sessie) async {
        guard let wie = sessie.tokens?.userId, concept == nil else { return }
        let voorvoegsel = "mdk2-daglog-concept-\(wie)-"
        DagboekConcept.ruimOp(voorvoegsel: voorvoegsel)
        for sleutel in UserDefaults.standard.dictionaryRepresentation().keys.filter({ $0.hasPrefix(voorvoegsel) }).sorted(by: >) {
            let dag = String(sleutel.dropFirst(voorvoegsel.count))
            guard dag <= vandaag, let oud = DagboekConcept.lees(sleutel) else { DagboekConcept.wis(sleutel); continue }
            var staat = kaart.dag
            if dag != kaart.datum || kaart.afgeleid {
                guard let json: JSON = try? await API(sessie: sessie).get("log/dagboek-kaart", ["datum": dag, "vandaag": vandaag, "taal": Taal.nu.code]) else { return }
                staat = DagboekKaart(json, datum: dag, vandaag: vandaag).dag
            }
            let velden = Self.uitConcept(oud, staat)
            guard !velden.isEmpty else { DagboekConcept.wis(sleutel); continue }
            concept = Concept(dag: dag, velden: velden)
            return
        }
    }

    /// Het antwoord op de vraag over het concept: bewaren op zijn dag, of weggooien.
    func beslisConcept(bewaren: Bool, _ sessie: Sessie) async {
        guard let concept, let wie = sessie.tokens?.userId else { return }
        self.concept = nil
        DagboekConcept.wis("mdk2-daglog-concept-\(wie)-\(concept.dag)")
        guard bewaren else { await zoekConcept(sessie); return }
        await kies(concept.dag, sessie)
        zet(concept.velden.mapValues { $0 }, op: concept.dag)
    }

    private static func uitConcept(_ concept: [String: String], _ staat: [String: String]) -> [String: String] {
        let bekend = Dictionary((DagboekVraag.vaste + DagboekVraag.extra).flatMap(\.velden).map { ($0.veld, $0) }, uniquingKeysWith: { a, _ in a })
        var uit: [String: String] = [:]
        for (veld, tekst) in concept where DagboekKaart.velden.contains(veld) && !DagboekLees.leeg(tekst) && DagboekLees.leeg(staat[veld]) {
            // Een half getypt getal ("7,") laat de server niet toe: dan valt dat ene antwoord weg.
            if let vraag = bekend[veld], vraag.soort == .getal || vraag.soort == .geheel {
                if case .waarde(let schoon?) = DagboekInvoer.van(vraag, tekst: tekst) { uit[veld] = schoon }
            } else { uit[veld] = String(tekst.trimmingCharacters(in: .whitespacesAndNewlines).prefix(2000)) }
        }
        return uit
    }
}

/// De kopie van de kaart op het toestel: per dag, en de laatste van vandaag (voor een dag die nog nooit open stond).
@MainActor
enum DagboekKopie {
    static func sleutel(_ dag: String) -> String { "dagboek-kaart-\(dag)" }
    private static let laatsteSleutel = "dagboek-kaart-laatste"
    static func lees(_ dag: String, voor wie: String?) -> (waarde: JSON, op: Date)? { WachtrijKopie.lees(JSON.self, sleutel: sleutel(dag), voor: wie) }
    static func laatste(voor wie: String?) -> (waarde: JSON, op: Date)? { WachtrijKopie.lees(JSON.self, sleutel: laatsteSleutel, voor: wie) }
    static func bewaarLaatste(_ json: JSON, voor wie: String?) {
        guard json["datum"] == json["vandaag"] else { return }
        WachtrijKopie.bewaar(json, sleutel: laatsteSleutel, voor: wie)
    }

    /// De server bewaarde antwoorden van een dag: de kopieën volgen, zodat ze zonder verbinding niet weg lijken.
    static func werkBij(_ dag: String, _ velden: [String: JSON], voor wie: String?) {
        for (naam, kopie) in [(sleutel(dag), lees(dag, voor: wie)), (laatsteSleutel, laatste(voor: wie))] {
            guard let kopie else { continue }
            var json = kopie.waarde
            if json["datum"].tekst == dag {
                var antwoorden = json["dag"].object ?? [:]
                for (veld, waarde) in velden { antwoorden[veld] = DagboekLees.tekst(waarde).map { .tekst($0) } }
                json["dag"] = .object(antwoorden)
                json["uit_toestel"] = .lijst(json["uit_toestel"].lijst.filter { velden[$0.tekst ?? ""] == nil })
            }
            if velden.values.contains(where: { DagboekLees.tekst($0) != nil }) {
                json["week"] = .lijst(json["week"].lijst.map { bol in
                    guard bol["datum"].tekst == dag else { return bol }
                    var vol = bol; vol["ingevuld"] = true
                    return vol
                })
            }
            WachtrijKopie.bewaar(json, sleutel: naam, voor: wie, op: kopie.op)
        }
    }
}
