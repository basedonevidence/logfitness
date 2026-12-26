// "Zelfde als gisteren" en "Vaak bij je lunch" (22/12/2026, nr. 10). Dezelfde regels als op web
// (assets/features/client/eten-vaak-model.js).
//
// De server rekent uit wat de klant vaak eet (adres log/eten-vaak). Antwoordt die niet op tijd, dan het laatste antwoord
// dat op het toestel staat; is dat er ook niet, dan kijkt de app in de dagen die al op het toestel staan (de kopieën van
// de voedingspagina): minder ver terug, wel meteen bruikbaar.
import Foundation

struct VoedingVaak: Codable, Equatable {
    struct Gisteren: Codable, Equatable {
        let datum: String?
        let titel: String
        let kcal: Double
        /// De data van elke rij van gisteren.
        let rijen: [JSON]
    }
    struct Rij: Codable, Equatable, Identifiable {
        let naam: String
        /// "4 sneetjes, 280 kcal", zoals de server het schrijft. Leeg: het scherm rekent het zelf uit.
        let onder: String
        let kcal: Double
        let data: JSON
        /// Een product van een andere maaltijd: de server vult daarmee aan als de klant hier nog weinig at.
        var andere: Bool? = nil
        var id: String { naam + "|" + onder }
        var items: [JSON] { VoedingVaak.items(data) }
    }
    let gisteren: Gisteren?
    let vaak: [Rij]
    /// Las de klant zijn porties in gram toen de server de regels schreef?
    var inGram: Bool? = nil

    static let hoogstens = 8
    static let leeg = VoedingVaak(gisteren: nil, vaak: [])
    var isLeeg: Bool { gisteren == nil && vaak.isEmpty }
    /// Staat hier iets van deze maaltijd zelf, en niet enkel aanvulling van andere maaltijden?
    var isVanDezeMaaltijd: Bool { gisteren != nil || vaak.contains { $0.andere != true } }

    static func items(_ data: JSON) -> [JSON] {
        data["items"].lijst.filter { !($0["name"].tekst ?? "").trimmingCharacters(in: .whitespaces).isEmpty }
    }
    static func kcal(_ items: [JSON]) -> Double { items.reduce(0) { $0 + ($1["kcal"].getal ?? 0) }.rounded() }

    /// Het antwoord van de server, nagekeken. Wat niet klopt valt weg; de rest blijft bruikbaar.
    static func lees(_ antwoord: JSON) -> VoedingVaak {
        let g = antwoord["gisteren"], rijen = g["rijen"].lijst.filter { !items($0).isEmpty }
        let datum = g["datum"].tekst.flatMap { Opmaak.dag($0) == nil ? nil : $0 }
        let gisteren = rijen.isEmpty ? nil : Gisteren(datum: datum, titel: g["titel"].tekst ?? "", kcal: kcal(rijen.flatMap(items)), rijen: rijen)
        let vaak = antwoord["vaak"].lijst.filter { !items($0["data"]).isEmpty }.prefix(hoogstens).map {
            Rij(naam: $0["naam"].tekst ?? "", onder: $0["onder"].tekst ?? "", kcal: kcal(items($0["data"])), data: $0["data"], andere: $0["andere_maaltijd"].bool == true ? true : nil)
        }
        return VoedingVaak(gisteren: gisteren, vaak: Array(vaak))
    }

    /// Een bestaande registratie klaarmaken om opnieuw te bewaren: zelfde inhoud, op de gekozen dag en bij de gekozen
    /// maaltijd. Alleen wat bij de inhoud hoort gaat mee: een foto hoort bij die ene maaltijd van toen, en wie ze logde
    /// (de coach, een import) is nu iemand anders. Ze hoeft niet nog eens in Mijn maaltijden.
    static func klaarOmTeBewaren(_ data: JSON, dag: String, maaltijd: Maaltijd) -> JSON {
        var uit: JSON = ["datum": .tekst(dag), "maaltijd": .tekst(maaltijd.rawValue), "items": .lijst(items(data)), "photoUrl": nil, "remember": false]
        if let naam = data["name"].tekst, !naam.trimmingCharacters(in: .whitespaces).isEmpty { uit["name"] = .tekst(naam) }
        return uit
    }

    // MARK: uit de dagen op het toestel

    struct Dag { let datum: String; let rijen: [JSON] }

    private static func maaltijd(_ rij: JSON) -> Maaltijd { Maaltijd(rawValue: rij["data"]["maaltijd"].tekst ?? "") ?? .snack }

    static func gisterenVanToestel(_ dagen: [Dag], _ datum: String, _ maaltijd: Maaltijd) -> Gisteren? {
        let rijen = (dagen.first { $0.datum == datum }?.rijen ?? []).filter { self.maaltijd($0) == maaltijd && !items($0["data"]).isEmpty }.map { $0["data"] }
        return rijen.isEmpty ? nil : Gisteren(datum: datum, titel: "", kcal: kcal(rijen.flatMap(items)), rijen: rijen)
    }

    /// Welk product het is: een merkproduct op zijn code, al de rest op zijn naam.
    private static func sleutel(_ item: JSON) -> String {
        if item["source"].tekst == "off", let code = item["sourceId"].tekst, !code.isEmpty { return "off:" + code }
        return "naam:" + (item["name"].tekst ?? "").trimmingCharacters(in: .whitespaces).lowercased()
    }

    static func vaakVanToestel(_ dagen: [Dag], _ maaltijd: Maaltijd) -> [Rij] {
        struct Telling { var aantal: Int; let dag: Int; var item: JSON; let plek: Int }
        var telling: [String: Telling] = [:]
        for (nummer, dag) in dagen.enumerated() {
            for rij in dag.rijen where self.maaltijd(rij) == maaltijd {
                for item in items(rij["data"]) {
                    let naam = sleutel(item)
                    // De portie van de laatste keer: de eerste dag die we tegenkomen is de nieuwste; binnen die dag de laatste rij.
                    if var een = telling[naam] { een.aantal += 1; if een.dag == nummer { een.item = item }; telling[naam] = een }
                    else { telling[naam] = Telling(aantal: 1, dag: nummer, item: item, plek: telling.count) }
                }
            }
        }
        return telling.values.sorted { $0.aantal != $1.aantal ? $0.aantal > $1.aantal : $0.dag != $1.dag ? $0.dag < $1.dag : $0.plek < $1.plek }.prefix(hoogstens).map {
            Rij(naam: $0.item["name"].tekst ?? "", onder: "", kcal: kcal([$0.item]), data: ["maaltijd": .tekst(maaltijd.rawValue), "items": .lijst([$0.item])])
        }
    }

    // MARK: de portie van vorige keer

    static func zelfde(_ product: Voedingsmiddel, _ item: JSON) -> Bool {
        let bron = item["source"].tekst ?? ""
        if let recept = product.recept { return bron == "kookboek" && (item["sourceId"].tekst ?? "").hasPrefix(recept.id + ":") }
        if product.isMerk { return bron == "off" && product.bronId != nil && item["sourceId"].tekst == product.bronId }
        return bron != "off" && bron != "kookboek" && item["name"].tekst == product.naam
    }

    /// Wat de klant de laatste keer van dit product logde, bij om het even welke maaltijd: eerst de dagen op het toestel
    /// (nieuwste eerst), dan wat de server als "vaak" gaf. Niets gevonden: niets.
    static func vorigeKeer(_ product: Voedingsmiddel, dagen: [Dag], vaak: [Rij]) -> JSON? {
        for dag in dagen { for rij in dag.rijen.reversed() { for item in items(rij["data"]).reversed() where zelfde(product, item) { return item } } }
        for rij in vaak { for item in rij.items where zelfde(product, item) { return item } }
        return nil
    }
}

extension VoedingModel {
    /// De dagen van de laatste week die op dit toestel staan, nieuwste eerst, met wat nog op verbinding wacht erbij; de dag
    /// op het scherm telt mee zoals ze nu is.
    func dagenOpToestel(_ sessie: Sessie) -> [VoedingVaak.Dag] {
        let kalender = Calendar(identifier: .gregorian), nu = Date()
        return (0..<8).compactMap { terug -> VoedingVaak.Dag? in
            guard let d = kalender.date(byAdding: .day, value: -terug, to: nu) else { return nil }
            let datum = Opmaak.iso(d)
            if let dag = weergave, dag.datum == datum { return VoedingVaak.Dag(datum: datum, rijen: dag.rijen) }
            let kopie = WachtrijKopie.lees(VoedingDagVol.self, sleutel: "voeding-\(datum)", voor: sessie.tokens?.userId)?.waarde.rijen ?? []
            let rijen = kopie + wachtRijen(datum, bekend: kopie)
            return rijen.isEmpty ? nil : VoedingVaak.Dag(datum: datum, rijen: rijen)
        }
    }

    private static func dag(_ iso: String, _ verder: Int) -> String {
        guard let d = Opmaak.dag(iso), let nieuw = Calendar(identifier: .gregorian).date(byAdding: .day, value: verder, to: d) else { return iso }
        return Opmaak.iso(nieuw)
    }

    private func vaakSleutel(_ maaltijd: Maaltijd) -> String { "voeding-vaak-\(maaltijd.rawValue)-\(Taal.nu.code)" }
    private func vaakPlaats(_ dag: String, _ maaltijd: Maaltijd) -> String { "\(dag)|\(maaltijd.rawValue)|\(Taal.nu.code)" }

    /// Het blad gaat open: "Zelfde als gisteren" en "Vaak bij je lunch" van de gekozen dag. `toon` krijgt de lijst, en een
    /// tweede keer alleen als er eerst nog niets stond.
    func vaak(_ maaltijd: Maaltijd, _ sessie: Sessie, toon: (VoedingVaak) -> Void) async {
        let dag = iso
        await vaakBron.lees(vaakPlaats(dag, maaltijd), haal: { [weak self] in await self?.vaakVanServer(dag, maaltijd, sessie) },
                            toestel: { vaakVanToestel(dag, maaltijd, sessie) }, toon: toon)
    }

    /// Alvast vragen voor de maaltijd van dit uur, zodat het blad straks meteen vol staat.
    func vaakAlvast(_ sessie: Sessie) {
        let dag = iso, maaltijd = Maaltijd.nu
        vaakBron.haalAlvast(vaakPlaats(dag, maaltijd)) { [weak self] in await self?.vaakVanServer(dag, maaltijd, sessie) }
    }

    /// De dag is opnieuw gelezen: "Zelfde als gisteren" van de dag erna kan veranderd zijn.
    func vergeetVaak(naDag dag: String) { vaakBron.vergeet(dag: Self.dag(dag, 1)) }

    /// Wat er op dit toestel staat: het laatste antwoord van de server, anders de dagen op het toestel. "Gisteren" alleen
    /// als het echt de dag voor de gekozen dag is.
    private func vaakVanToestel(_ dag: String, _ maaltijd: Maaltijd, _ sessie: Sessie) -> VoedingVaak {
        let kopie = WachtrijKopie.lees(VoedingVaak.self, sleutel: vaakSleutel(maaltijd), voor: sessie.tokens?.userId)?.waarde
        let dagen = dagenOpToestel(sessie), ervoor = Self.dag(dag, -1)
        let gisteren = kopie?.gisteren.flatMap { $0.datum == ervoor ? $0 : nil } ?? VoedingVaak.gisterenVanToestel(dagen, ervoor, maaltijd)
        let vaak = kopie?.vaak ?? []
        return VoedingVaak(gisteren: gisteren, vaak: vaak.isEmpty ? VoedingVaak.vaakVanToestel(dagen, maaltijd) : vaak, inGram: kopie?.inGram)
    }

    /// Het antwoord van de server; het blijft op het toestel voor wie straks geen verbinding heeft.
    private func vaakVanServer(_ dag: String, _ maaltijd: Maaltijd, _ sessie: Sessie) async -> VoedingVaak? {
        let sleutel = vaakSleutel(maaltijd), inGram = VoedingMaten.gedeeld.inGram
        guard let uit: JSON = try? await API(sessie: sessie).get("log/eten-vaak", ["datum": dag, "maaltijd": maaltijd.rawValue, "vandaag": Opmaak.iso(Date()), "taal": Taal.nu.code]) else { return nil }
        var vaak = VoedingVaak.lees(uit)
        vaak.inGram = inGram
        WachtrijKopie.bewaar(vaak, sleutel: sleutel, voor: sessie.tokens?.userId)
        return vaak
    }
}

/// Waar het blad zijn lijst haalt (`maakVaakBron` op web). Een blad dat opengaat, mag niet leeg blijven en niet verspringen
/// terwijl de klant erop tikt. Wat de server deze keer al gaf, staat er dus meteen; anders wacht het blad kort op hem en
/// toont het daarna wat er op het toestel staat. Staan daar enkel producten van andere maaltijden, dan wacht het eerst wat
/// langer: de server weet het beter. Komt het antwoord later, dan is het voor de volgende keer, tenzij er nog niets stond.
@MainActor
final class VoedingVaakBron {
    private var geheugen: [String: VoedingVaak] = [:]
    private var onderweg: [String: Task<VoedingVaak?, Never>] = [:]
    private let wacht: UInt64

    private let langer: UInt64

    init(wachtMs: UInt64 = 400, langerMs: UInt64 = 2_100) { wacht = wachtMs * 1_000_000; langer = langerMs * 1_000_000 }

    private func vers(_ plaats: String, _ haal: @escaping () async -> VoedingVaak?) -> Task<VoedingVaak?, Never> {
        if let bezig = onderweg[plaats] { return bezig }
        let taak = Task { @MainActor [weak self] in
            let uit = await haal()
            if let uit { self?.geheugen[plaats] = uit }
            self?.onderweg[plaats] = nil
            return uit
        }
        onderweg[plaats] = taak
        return taak
    }

    func haalAlvast(_ plaats: String, _ haal: @escaping () async -> VoedingVaak?) {
        if geheugen[plaats] == nil { _ = vers(plaats, haal) }
    }

    func lees(_ plaats: String, haal: @escaping () async -> VoedingVaak?, toestel: () -> VoedingVaak, toon: (VoedingVaak) -> Void) async {
        let bekend = geheugen[plaats], vraag = vers(plaats, haal)
        if let bekend { toon(bekend); return }
        if let opTijd = await opTijd(vraag, wacht) { toon(opTijd); return }
        let eigen = toestel()
        if !eigen.isLeeg, !eigen.isVanDezeMaaltijd, let opTijd = await opTijd(vraag, langer) { toon(opTijd); return }
        toon(eigen)
        if eigen.isLeeg, let later = await vraag.value, !later.isLeeg { toon(later) }
    }

    /// `plaats` begint met de dag.
    func vergeet(dag: String) { geheugen = geheugen.filter { !$0.key.hasPrefix(dag + "|") } }

    private final class Eenmaal { var klaar = false }

    /// Het antwoord als het binnen de wachttijd komt, anders niets.
    private func opTijd(_ vraag: Task<VoedingVaak?, Never>, _ wacht: UInt64) async -> VoedingVaak? {
        let eenmaal = Eenmaal()
        return await withCheckedContinuation { verder in
            func geef(_ uit: VoedingVaak?) { if !eenmaal.klaar { eenmaal.klaar = true; verder.resume(returning: uit) } }
            Task { @MainActor in geef(await vraag.value) }
            Task { @MainActor in try? await Task.sleep(nanoseconds: wacht); geef(nil) }
        }
    }
}
