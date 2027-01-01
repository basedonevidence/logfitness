// Loggen zonder verbinding, zoals de web-app (assets/services/outbox.js en assets/features/client/wachtrij.js).
//
// Een log (voeding, workout, daglog, meting) dat niet bij de server raakt omdat er geen verbinding is, blijft op het
// toestel staan en gaat vanzelf opnieuw: bij het openen van de app, bij terugkeer naar de voorgrond en zodra de
// verbinding terugkomt. Een weigering van de server (400, 403) is een echte fout en komt de wachtrij niet in.
//
// Geen dubbele rijen:
//   - voeding en workout zijn losse registraties: elke nieuwe rij draagt haar eigen `request_id`, en de server
//     geeft bij een herhaalde aanvraag de eerst bewaarde rij terug. De plaats in de wachtrij is dat aanvraag-id.
//   - daglog en meting zijn één rij per dag: de server overschrijft de rij van die dag. De plaats in de wachtrij is
//     de dag, zodat een nieuwe versie van dezelfde dag de vorige vervangt die nog wacht.
//   - het Dagboek (versie 1.1) bewaart per antwoord: `rij` is dan {log_date, velden} en gaat naar POST log/dagboek, dat
//     enkel die velden zet. Per dag is er één plaats waarin nieuwe antwoorden bij de oude komen; na het versturen valt
//     alleen weg wat intussen niet meer veranderde. Een volledige dag die versie 1.0 nog liet wachten (`daily_logs`),
//     vertrekt zoals vroeger, en altijd voor de losse antwoorden van diezelfde dag.
//   - een rij met `id` (een bestaande voeding of workout bijwerken) gaat niet in de wachtrij, zoals in de web-app.
// Verstuurt de wachtrij een nieuwe voeding of workout, dan onthoudt ze welke rij de server maakte (het bewijs).
// Bewaart een scherm daarna dezelfde registratie opnieuw (een workout die na het afronden nog wijzigde), dan wordt
// dat een aanpassing van die rij in plaats van een herhaalde aanvraag die de wijziging zou negeren. Hetzelfde als de
// server al een oudere versie blijkt te hebben: het antwoord ging verloren en de klant wijzigde nadien nog iets.
//
// Alles staat per gebruiker in de eigen opslag van de app, met bestandsbescherming
// `completeUntilFirstUserAuthentication`, buiten de reservekopie. `Wachtrij.wis(voor:)` wist het bij uitloggen.
import Foundation
import SwiftUI
import Combine
import UIKit

extension Notification.Name {
    /// De wachtrij verstuurde een of meer registraties. `userInfo["tabellen"]`: `[String]` met de tabellen die
    /// bijkwamen (bv. ["nutrition_logs"]). Een scherm dat die soort toont, herlaadt.
    static let wachtrijVerstuurd = Notification.Name("mdk.wachtrij.verstuurd")
}

/// Eén registratie die op verbinding wacht.
struct WachtrijItem: Codable, Identifiable, Equatable {
    /// De plaats in de wachtrij: "<tabel>|<request_id>" of "<tabel>|<dag>".
    let id: String
    let tabel: String
    /// De rij zoals ze naar de server gaat, met haar `request_id`.
    var rij: JSON
    var sinds: Date
    /// De melding van de laatste mislukte poging die geen verbindingsfout was (bv. een weigering van de server).
    var laatsteFout: String?
    /// Er vertrok al een oudere versie van deze registratie. Misschien kwam die aan zonder dat het antwoord terugkwam.
    var gewijzigd: Bool?

    var dag: String { rij["log_date"].tekst ?? "" }
    var requestId: String? { rij["request_id"].tekst }

    /// De soort zoals de pagina Meer van de web-app ze noemt.
    var soort: String {
        switch tabel {
        case "workout_logs": return t("Training")
        case "body_metrics": return t("Metingen")
        case "daily_logs", Wachtrij.dagboek: return t("Dagboek")
        default: return t("Voeding")
        }
    }

    /// De regel onder de soort, zoals op Meer: de naam van de training, de namen van de producten, anders wat het is.
    var detail: String {
        if tabel == Wachtrij.dagboek || tabel == "daily_logs" { return t("Je antwoorden van die dag") }
        if tabel == "body_metrics" { return t("Je meting van die dag") }
        let data = rij["data"]
        if let naam = data["workout_name"].tekst, !naam.isEmpty { return naam }
        let namen = data["items"].lijst.compactMap { $0["name"].tekst }.filter { !$0.isEmpty }
        if !namen.isEmpty { return namen.joined(separator: ", ") }
        return t("Registratie")
    }
}

/// Wat `API.bewaarOfWacht` teruggeeft.
enum BewaarUitkomst {
    /// De server bewaarde de rij; dit is de bewaarde rij.
    case bewaard(JSON)
    /// Geen verbinding: de rij staat in de wachtrij op het toestel en gaat later mee.
    case wacht(WachtrijItem)

    var rij: JSON? { if case .bewaard(let r) = self { return r }; return nil }
    var wacht: Bool { if case .wacht = self { return true }; return false }
}

@MainActor
final class Wachtrij: ObservableObject {
    static let gedeeld = Wachtrij()

    /// De code van de `AppFout` die `API.bewaar` gooit wanneer de rij in de wachtrij staat.
    static let code = "IN_WACHTRIJ"
    /// De losse antwoorden van het Dagboek (POST log/dagboek). Geen tabel van de databank: wel een eigen soort hier.
    nonisolated static let dagboek = "dagboek"
    static let tabellen = ["nutrition_logs", "workout_logs", "daily_logs", "body_metrics", dagboek]
    private static let aanvullen = ["nutrition_logs", "workout_logs"]

    /// Wat er voor de aangemelde gebruiker wacht, oudste eerst.
    @Published private(set) var items: [WachtrijItem] = []
    @Published private(set) var bezig = false
    /// Dagen van het Dagboek die nu voor het eerst onderweg zijn: ze staan al op het toestel, maar er "wacht" nog niets.
    @Published private(set) var onderweg: [String: Int] = [:]
    /// Wat de klant te zien krijgt als wachtend (beginscherm en Meer): alles, behalve wat net vertrok.
    var zichtbaar: [WachtrijItem] { items.filter { onderweg[$0.id] == nil } }

    private weak var sessie: Sessie?
    private var userId: String?
    private var bewijzen: [String: Bewijs] = [:]
    private var lopend: Task<Int, Never>?
    /// Per dag van het Dagboek hoogstens één verzoek tegelijk: zo haalt een ouder antwoord een nieuwer nooit in.
    private var dagenOnderweg: [String: Task<Void, Error>] = [:]
    /// Wat er nu onderweg is (`neemBeurt`), en wie daarop wacht.
    private var beurten: [String: [CheckedContinuation<Void, Never>]] = [:]
    private var luisteraars: [AnyCancellable] = []

    private struct Bewijs: Codable { let id: JSON; let op: Date }
    private struct Bestand: Codable { var items: [WachtrijItem]; var bewijzen: [String: Bewijs] }

    private init() {}

    // MARK: koppelen en versturen

    /// Koppelt de wachtrij aan de sessie en verstuurt wat wacht. Veilig om vaak op te roepen: alleen bij een nieuwe
    /// gebruiker wordt er gelezen en verstuurd. `API.bewaar`, `WachtrijLijst` en `WachtrijMelding` doen dit zelf.
    func koppel(_ sessie: Sessie) {
        self.sessie = sessie
        startLuisteren()
        let wie = sessie.tokens?.userId
        guard wie != userId else { return }
        userId = wie
        laad()
        if wie != nil, !items.isEmpty { verstuur() }
    }

    /// Verstuurt wat wacht, één voor één. Zonder verbinding stopt hij bij de eerste poging.
    func verstuur() { _ = verstuurNu() }

    /// Zoals `verstuur()`, maar wacht tot het klaar is. Geeft het aantal verstuurde registraties.
    @discardableResult
    func verstuurEnWacht() async -> Int { await verstuurNu().value }

    private func verstuurNu() -> Task<Int, Never> {
        if let lopend { return lopend }
        let taak = Task { @MainActor [weak self] () -> Int in
            guard let self else { return 0 }
            defer { self.lopend = nil; self.bezig = false }
            self.bezig = true
            var verstuurd: [String] = []
            for plaats in self.items.map(\.id) {
                // De versie van nu: er kan intussen iets bijgekomen zijn.
                guard let item = self.items.first(where: { $0.id == plaats }) else { continue }
                do {
                    try await self.stuur(item)
                    verstuurd.append(item.tabel)
                } catch {
                    if Self.isGeenVerbinding(error) || (error as? AppFout)?.status == 401 { break }
                }
            }
            self.meld(verstuurd)
            return verstuurd.count
        }
        lopend = taak
        return taak
    }

    /// Eén registratie opnieuw proberen (de knop op Meer). Gooit de fout van de server of "geen verbinding".
    func opnieuw(_ item: WachtrijItem) async throws {
        try await stuur(item)
        meld([item.tabel])
    }

    /// Eén registratie weggooien: ze gaat verloren, want ze staat alleen op dit toestel.
    func gooiWeg(_ item: WachtrijItem) {
        items.removeAll { $0.id == item.id }
        schrijf()
    }

    /// Wat er wacht voor één tabel (bv. de voeding van een dag tonen met "wacht").
    func wachtend(_ tabel: String, dag: String? = nil) -> [WachtrijItem] {
        items.filter { $0.tabel == tabel && (dag == nil || $0.dag == dag) }
    }

    /// Wacht deze registratie nog, of verstuurde de wachtrij ze al? Dan is ze afgerond, wat het scherm er ook van weet.
    func kent(_ aanvraag: String) -> Bool { bewijzen[aanvraag] != nil || items.contains { $0.requestId == aanvraag } }

    private func stuur(_ item: WachtrijItem) async throws {
        if item.tabel == Self.dagboek { try await stuurDagboek(item.id); return }
        guard let sessie else { throw AppFout("Log opnieuw in.", status: 401) }
        let beurt = item.requestId ?? item.id
        await neemBeurt(beurt)
        defer { geefBeurtDoor(beurt) }
        // Bewaarde de klant deze training intussen zelf, dan telt wat er nu nog wacht.
        guard let item = items.first(where: { $0.id == item.id }) else { return }
        var rij = item.rij
        // Verstuurde de wachtrij deze registratie al eerder (een kopie die nog bleef staan), dan wordt het een aanpassing.
        if let aanvraag = item.requestId, let bewijs = bewijzen[aanvraag] { rij["id"] = bewijs.id; rij.wis("request_id") }
        do {
            let bewaard: JSON = try await API(sessie: sessie).post("log/save", ["table": .tekst(item.tabel), "row": rij])
            if let aanvraag = item.requestId, Self.aanvullen.contains(item.tabel), !bewaard["id"].isNull {
                bewijzen[aanvraag] = Bewijs(id: bewaard["id"], op: Date())
            }
            // Enkel als de klant hier zelf iets wijzigde. Anders paste iemand de rij intussen elders aan, en dat blijft staan.
            // Bewaarde hij intussen iets nieuwers, dan wacht deze versie niet meer en telt ze ook niet meer.
            if item.gewijzigd == true, items.contains(where: { $0.id == item.id && $0.rij == item.rij }), let nieuwer = nieuwer(tabel: item.tabel, rij: rij, bewaard: bewaard) {
                let _: JSON = try await API(sessie: sessie).post("log/save", ["table": .tekst(item.tabel), "row": nieuwer])
            }
            // Kwam er intussen een nieuwere versie op die plaats, dan blijft die wachten.
            items.removeAll { $0.id == item.id && $0.rij == item.rij }
            schrijf()
        } catch {
            if !Self.isGeenVerbinding(error), let i = items.firstIndex(where: { $0.id == item.id }) {
                items[i].laatsteFout = error.localizedDescription
                schrijf()
            }
            throw error
        }
    }

    /// Per training één verzending tegelijk, van een scherm of van de wachtrij zelf: samen onderweg kan de server de oudste als laatste
    /// verwerken, en dan staat die in het logboek. Wie een beurt neemt, geeft ze ook weer door.
    func neemBeurt(_ aanvraag: String) async {
        if beurten[aanvraag] == nil { beurten[aanvraag] = [] } else { await withCheckedContinuation { beurten[aanvraag]?.append($0) } }
    }

    func geefBeurtDoor(_ aanvraag: String) {
        if beurten[aanvraag]?.isEmpty == false { beurten[aanvraag]?.removeFirst().resume() } else { beurten[aanvraag] = nil }
    }

    private func meld(_ tabellen: [String]) {
        guard !tabellen.isEmpty else { return }
        // Een antwoord van het Dagboek komt in de check-in van die dag terecht: wie daarnaar luistert, moet het ook weten.
        let alle = tabellen.contains(Self.dagboek) ? tabellen + ["daily_logs"] : tabellen
        NotificationCenter.default.post(name: .wachtrijVerstuurd, object: nil, userInfo: ["tabellen": Array(Set(alle))])
    }

    // MARK: het Dagboek (losse antwoorden per dag)

    /// Bewaart antwoorden van één dag: eerst op het toestel, dan meteen naar de server. `velden`: {veld: waarde}, waarbij
    /// `null` het antwoord wist. Zonder verbinding blijft het staan (`.wacht`) en gaat het later vanzelf mee. Weigert de
    /// server een antwoord, dan valt het weg en komt zijn melding terug als fout; bij een storing blijft het wachten.
    func bewaarDagboek(dag: String, velden: [String: JSON], sessie: Sessie) async throws -> BewaarUitkomst {
        koppel(sessie)
        guard userId != nil else { throw AppFout(t("Log opnieuw in."), status: 401) }
        let plaats = legDagboekKlaar(dag: dag, velden: velden)
        onderweg[plaats, default: 0] += 1
        defer { let rest = (onderweg[plaats] ?? 1) - 1; onderweg[plaats] = rest > 0 ? rest : nil }
        do {
            // Een volledige dag van versie 1.0 moet eerst weg: die vervangt de hele rij van die dag.
            if items.contains(where: { $0.tabel == "daily_logs" && $0.dag == dag }) { await verstuurEnWacht() }
            try await stuurDagboek(plaats)
            return .bewaard(.null)
        } catch {
            if Self.isGeenVerbinding(error), let item = items.first(where: { $0.id == plaats }) { return .wacht(item) }
            throw error
        }
    }

    /// De antwoorden van een dag die nog op het toestel wachten. Geen verbinding nodig om ze te tonen.
    func dagboekWacht(_ dag: String) -> [String: JSON] {
        items.first { $0.tabel == Self.dagboek && $0.dag == dag }?.rij["velden"].object ?? [:]
    }

    /// Een scherm dat al dicht is, laat zo toch weten dat er iets nieuws bij de server staat.
    func zegVerstuurd(_ tabel: String) { meld([tabel]) }

    private func legDagboekKlaar(dag: String, velden: [String: JSON]) -> String {
        let plaats = "\(Self.dagboek)|\(dag)"
        if let i = items.firstIndex(where: { $0.id == plaats }) {
            var rij = items[i].rij
            rij["velden"] = .object((rij["velden"].object ?? [:]).merging(velden) { _, nieuw in nieuw })
            items[i].rij = rij
            items[i].laatsteFout = nil
        } else {
            items.append(WachtrijItem(id: plaats, tabel: Self.dagboek, rij: ["log_date": .tekst(dag), "velden": .object(velden)], sinds: Date(), laatsteFout: nil))
        }
        schrijf()
        return plaats
    }

    /// Verstuurt wat er van een dag wacht, met de waarden van dit moment. Loopt er al een verzoek voor die dag, dan wacht
    /// dit tot het klaar is en gaat daarna mee wat er nog overblijft.
    private func stuurDagboek(_ plaats: String) async throws {
        while let bezig = dagenOnderweg[plaats] { _ = await bezig.result }
        guard let item = items.first(where: { $0.id == plaats }) else { return }
        guard let sessie else { throw AppFout(t("Log opnieuw in."), status: 401) }
        let velden = item.rij["velden"].object ?? [:]
        let taak = Task { @MainActor () async throws -> Void in
            defer { self.dagenOnderweg[plaats] = nil }
            try await self.stuurVelden(plaats, item.dag, velden, sessie)
        }
        dagenOnderweg[plaats] = taak
        try await taak.value
    }

    /// Eén verzoek met antwoorden van een dag. Weigert de server er een (een ongeldige waarde), dan gaan ze één voor één:
    /// enkel het antwoord dat niet klopt, valt weg. Bij een storing of zonder verbinding blijft alles staan.
    private func stuurVelden(_ plaats: String, _ dag: String, _ velden: [String: JSON], _ sessie: Sessie) async throws {
        do {
            let _: JSON = try await API(sessie: sessie).post("log/dagboek", ["log_date": .tekst(dag), "velden": .object(velden), "taal": .tekst(Taal.nu.code)])
            laatVallen(plaats, velden)
            DagboekKopie.werkBij(dag, velden, voor: userId)
        } catch {
            guard Self.isGeweigerd(error) else {
                if !Self.isGeenVerbinding(error), let i = items.firstIndex(where: { $0.id == plaats }) {
                    items[i].laatsteFout = error.localizedDescription
                    schrijf()
                }
                throw error
            }
            guard velden.count > 1 else { laatVallen(plaats, velden); throw error }
            var eerste: Error?
            for (veld, waarde) in velden.sorted(by: { $0.key < $1.key }) {
                do { try await stuurVelden(plaats, dag, [veld: waarde], sessie) }
                catch { guard Self.isGeweigerd(error) else { throw error }; eerste = eerste ?? error }
            }
            if let eerste { throw eerste }
        }
    }

    /// De server nam het niet aan (een ongeldige waarde, geen toegang): opnieuw proberen helpt dan niet.
    nonisolated static func isGeweigerd(_ fout: Error) -> Bool { [400, 403, 422].contains((fout as? AppFout)?.status ?? 0) }

    /// Haalt antwoorden uit de plaats van een dag, maar enkel als ze nog dezelfde waarde hebben: wat intussen nog
    /// veranderde, blijft wachten. Is alles weg, dan is ook de plaats van die dag weg.
    private func laatVallen(_ plaats: String, _ velden: [String: JSON]) {
        guard let i = items.firstIndex(where: { $0.id == plaats }) else { return }
        let rest = (items[i].rij["velden"].object ?? [:]).filter { velden[$0.key] != $0.value }
        if rest.isEmpty { items.remove(at: i) } else { items[i].rij["velden"] = .object(rest); items[i].laatsteFout = nil }
        schrijf()
    }

    private func startLuisteren() {
        guard luisteraars.isEmpty else { return }
        let centrum = NotificationCenter.default
        luisteraars.append(centrum.publisher(for: UIApplication.willEnterForegroundNotification)
            .sink { [weak self] _ in Task { @MainActor in self?.verstuurAlsNodig() } })
        luisteraars.append(centrum.publisher(for: .verbindingVerversen)
            .sink { [weak self] _ in Task { @MainActor in self?.verstuurAlsNodig() } })
        luisteraars.append(VerbindingWacht.gedeeld.$online.removeDuplicates().dropFirst()
            .filter { $0 }
            .sink { [weak self] _ in Task { @MainActor in self?.verstuurAlsNodig() } })
    }

    private func verstuurAlsNodig() {
        if let sessie, sessie.tokens?.userId != userId { koppel(sessie); return }
        if !items.isEmpty { verstuur() }
    }

    // MARK: gebruikt door API.bewaarOfWacht

    /// Maakt een rij klaar om te versturen: een nieuwe voeding of workout krijgt een `request_id` als ze er geen had,
    /// en een registratie die de wachtrij al verstuurde, wordt een aanpassing van die rij.
    func bereid(tabel: String, rij: JSON) -> JSON {
        var uit = rij
        guard Self.aanvullen.contains(tabel), uit["id"].isNull else { return uit }
        if uit["request_id"].tekst?.isEmpty != false { uit["request_id"] = .tekst(UUID().uuidString.lowercased()) }
        if let aanvraag = uit["request_id"].tekst, let bewijs = bewijzen[aanvraag] { uit["id"] = bewijs.id; uit.wis("request_id") }
        return uit
    }

    /// Bij een aanvraag die hij al kent, geeft de server de versie terug die er het eerst was. Staat er nu iets anders, dan
    /// is dit de aanpassing van die rij; nil als er niets bij te werken valt.
    func nieuwer(tabel: String, rij: JSON, bewaard: JSON) -> JSON? {
        guard Self.aanvullen.contains(tabel), rij["id"].isNull, let aanvraag = rij["request_id"].tekst, !bewaard["id"].isNull, bewaard["data"] != rij["data"] else { return nil }
        bewijzen[aanvraag] = Bewijs(id: bewaard["id"], op: Date())
        return bereid(tabel: tabel, rij: rij)
    }

    /// De rij is bewaard: een oudere versie die nog wachtte, is achterhaald. Ook als ze nu met haar nummer op de server
    /// bewaard werd: anders ging die oudere versie er later nog overheen.
    func bevestigd(tabel: String, rij: JSON, bewaard: JSON) {
        haalUit([Self.plaats(tabel: tabel, rij: rij), Self.plaats(tabel: tabel, rij: ["request_id": bewaard["request_id"]])])
    }

    /// De klant verwijderde deze rij op de server: een kopie die nog wachtte, brengt ze niet terug.
    func verwijderd(tabel: String, rij: JSON) { haalUit([Self.plaats(tabel: tabel, rij: ["request_id": rij["request_id"]])]) }

    private func haalUit(_ plaatsen: [String?]) {
        let weg = Set(plaatsen.compactMap { $0 })
        guard items.contains(where: { weg.contains($0.id) }) else { return }
        items.removeAll { weg.contains($0.id) }
        schrijf()
    }

    /// Bewaren mislukte. Was het geen verbinding en hoort de rij in de wachtrij, dan staat ze erin en komt het item
    /// terug; anders nil (de oproeper krijgt de fout zoals ze was).
    func neemOp(tabel: String, rij: JSON, fout: Error, gewijzigd: Bool) -> WachtrijItem? {
        guard Self.isGeenVerbinding(fout), let userId, let plaats = Self.plaats(tabel: tabel, rij: rij) else { return nil }
        if let voor = rij["user_id"].tekst, voor != userId { return nil }
        let vorig = items.first { $0.id == plaats }
        let item = WachtrijItem(id: plaats, tabel: tabel, rij: rij, sinds: vorig?.sinds ?? Date(), laatsteFout: nil, gewijzigd: gewijzigd ? true : vorig.map { $0.gewijzigd == true || $0.rij["data"] != rij["data"] })
        if let i = items.firstIndex(where: { $0.id == plaats }) { items[i] = item } else { items.append(item) }
        guard schrijf() else { items.removeAll { $0.id == plaats }; return nil }
        return item
    }

    /// De plaats in de wachtrij, of nil als deze rij er niet in mag.
    static func plaats(tabel: String, rij: JSON) -> String? {
        guard tabellen.contains(tabel) else { return nil }
        if aanvullen.contains(tabel) {
            guard rij["id"].isNull, let aanvraag = rij["request_id"].tekst, !aanvraag.isEmpty else { return nil }
            return "\(tabel)|\(aanvraag)"
        }
        guard let dag = rij["log_date"].tekst, !dag.isEmpty else { return nil }
        return "\(tabel)|\(dag)"
    }

    /// Geen verbinding: het verzoek raakte niet bij de server (of het token kon niet vernieuwd worden). Een antwoord
    /// van de server met een status (400, 403, 500, ...) is geen verbindingsfout.
    nonisolated static func isGeenVerbinding(_ fout: Error) -> Bool {
        if fout is URLError { return true }
        if let fout = fout as? AppFout { return fout.status == nil && fout.code == nil }
        return false
    }

    /// De melding van een scherm wanneer zijn registratie in de wachtrij staat (letterlijk uit de web-app).
    static func wachtTekst(_ tabel: String) -> String {
        switch tabel {
        case "workout_logs": return t("Geen verbinding. Je training staat op dit toestel en wordt verstuurd zodra je de app opent met verbinding.")
        case "body_metrics": return t("Geen verbinding. Je meting staat op dit toestel en wordt verstuurd zodra je weer verbinding hebt.")
        default: return t("Geen verbinding. Dit staat op dit toestel en wordt verstuurd zodra je weer verbinding hebt.")
        }
    }

    /// "1 registratie wacht op verbinding." of "{n} registraties wachten op verbinding." (wachtrij.js).
    static func aantalTekst(_ aantal: Int) -> String {
        meervoud(aantal, "1 registratie wacht op verbinding.", "{n} registraties wachten op verbinding.")
    }

    // MARK: wissen

    /// Wist de wachtrij en de kopieën op het toestel van deze gebruiker (nil: van iedereen). Op te roepen in
    /// `Sessie.meldAf`. Wat nog wachtte, is daarna weg.
    static func wis(voor userId: String?) {
        let map = userId.map { WachtrijOpslag.map(voor: $0) } ?? WachtrijOpslag.basis
        try? FileManager.default.removeItem(at: map)
        if userId == nil || userId == gedeeld.userId {
            gedeeld.items = []
            gedeeld.onderweg = [:]
            gedeeld.bewijzen = [:]
            gedeeld.userId = nil
        }
    }

    // MARK: opslag

    private func laad() {
        guard let userId, let data = try? Data(contentsOf: WachtrijOpslag.map(voor: userId).appendingPathComponent("wachtrij.json")),
              let bestand = try? JSONDecoder().decode(Bestand.self, from: data) else { items = []; bewijzen = [:]; return }
        items = bestand.items.filter { Self.tabellen.contains($0.tabel) }.sorted { $0.sinds < $1.sinds }
        // Een bewijs is alleen nodig zolang een scherm dezelfde registratie nog kan bewaren: 14 dagen is ruim.
        let grens = Date().addingTimeInterval(-14 * 86_400)
        bewijzen = bestand.bewijzen.filter { $0.value.op > grens }
    }

    @discardableResult
    private func schrijf() -> Bool {
        guard let userId, let data = try? JSONEncoder().encode(Bestand(items: items, bewijzen: bewijzen)) else { return false }
        return WachtrijOpslag.schrijf(data, naar: WachtrijOpslag.map(voor: userId).appendingPathComponent("wachtrij.json"))
    }
}

/// De map op het toestel: Application Support/MDKWachtrij/<gebruiker>/, beschermd en buiten de reservekopie.
enum WachtrijOpslag {
    static var basis: URL {
        let steun = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        return steun.appendingPathComponent("MDKWachtrij", isDirectory: true)
    }

    static func map(voor userId: String) -> URL {
        // Het id van de gebruiker is een UUID; alles wat geen letter, cijfer of streepje is, valt weg.
        let veilig = String(userId.unicodeScalars.filter { CharacterSet.alphanumerics.contains($0) || $0 == "-" }.map(Character.init))
        return basis.appendingPathComponent(veilig.isEmpty ? "onbekend" : veilig, isDirectory: true)
    }

    /// Schrijft atomair met bestandsbescherming. Geeft false als het niet lukte.
    static func schrijf(_ data: Data, naar url: URL) -> Bool {
        let fm = FileManager.default
        let map = url.deletingLastPathComponent()
        do {
            if !fm.fileExists(atPath: map.path) {
                try fm.createDirectory(at: map, withIntermediateDirectories: true, attributes: [.protectionKey: FileProtectionType.completeUntilFirstUserAuthentication])
                var basisMap = basis
                var waarden = URLResourceValues()
                waarden.isExcludedFromBackup = true
                try? basisMap.setResourceValues(waarden)
            }
            try data.write(to: url, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
            return true
        } catch {
            return false
        }
    }
}
