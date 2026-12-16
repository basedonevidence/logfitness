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
//   - een rij met `id` (een bestaande voeding of workout bijwerken) gaat niet in de wachtrij, zoals in de web-app.
// Verstuurt de wachtrij een nieuwe voeding of workout, dan onthoudt ze welke rij de server maakte (het bewijs).
// Bewaart een scherm daarna dezelfde registratie opnieuw (een workout die na het afronden nog wijzigde), dan wordt
// dat een aanpassing van die rij in plaats van een herhaalde aanvraag die de wijziging zou negeren.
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

    var dag: String { rij["log_date"].tekst ?? "" }
    var requestId: String? { rij["request_id"].tekst }

    /// De soort zoals de pagina Meer van de web-app ze noemt.
    var soort: String {
        switch tabel {
        case "workout_logs": return "Workout"
        case "body_metrics": return "Metingen"
        case "daily_logs": return "Dagboek"
        default: return "Voeding"
        }
    }

    /// De regel onder de soort, zoals op Meer: de naam van de workout, de namen van de producten, anders "Registratie".
    var detail: String {
        let data = rij["data"]
        if let naam = data["workout_name"].tekst, !naam.isEmpty { return naam }
        let namen = data["items"].lijst.compactMap { $0["name"].tekst }.filter { !$0.isEmpty }
        if !namen.isEmpty { return namen.joined(separator: ", ") }
        return "Registratie"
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
    static let tabellen = ["nutrition_logs", "workout_logs", "daily_logs", "body_metrics"]
    private static let aanvullen = ["nutrition_logs", "workout_logs"]

    /// Wat er voor de aangemelde gebruiker wacht, oudste eerst.
    @Published private(set) var items: [WachtrijItem] = []
    @Published private(set) var bezig = false

    private weak var sessie: Sessie?
    private var userId: String?
    private var bewijzen: [String: Bewijs] = [:]
    private var lopend: Task<Int, Never>?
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
            for item in self.items {
                guard self.items.contains(where: { $0.id == item.id }) else { continue }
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

    private func stuur(_ item: WachtrijItem) async throws {
        guard let sessie else { throw AppFout("Log opnieuw in.", status: 401) }
        var rij = item.rij
        // Verstuurde de wachtrij deze registratie al eerder (een kopie die nog bleef staan), dan wordt het een aanpassing.
        if let aanvraag = item.requestId, let bewijs = bewijzen[aanvraag] { rij["id"] = bewijs.id; rij.wis("request_id") }
        do {
            let bewaard: JSON = try await API(sessie: sessie).post("log/save", ["table": .tekst(item.tabel), "row": rij])
            if let aanvraag = item.requestId, Self.aanvullen.contains(item.tabel), !bewaard["id"].isNull {
                bewijzen[aanvraag] = Bewijs(id: bewaard["id"], op: Date())
            }
            items.removeAll { $0.id == item.id }
            schrijf()
        } catch {
            if !Self.isGeenVerbinding(error), let i = items.firstIndex(where: { $0.id == item.id }) {
                items[i].laatsteFout = error.localizedDescription
                schrijf()
            }
            throw error
        }
    }

    private func meld(_ tabellen: [String]) {
        guard !tabellen.isEmpty else { return }
        NotificationCenter.default.post(name: .wachtrijVerstuurd, object: nil, userInfo: ["tabellen": Array(Set(tabellen))])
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

    /// De rij is bewaard: een oudere versie van dezelfde plaats die nog wachtte, is achterhaald.
    func bevestigd(tabel: String, rij: JSON) {
        guard let plaats = Self.plaats(tabel: tabel, rij: rij), items.contains(where: { $0.id == plaats }) else { return }
        items.removeAll { $0.id == plaats }
        schrijf()
    }

    /// Bewaren mislukte. Was het geen verbinding en hoort de rij in de wachtrij, dan staat ze erin en komt het item
    /// terug; anders nil (de oproeper krijgt de fout zoals ze was).
    func neemOp(tabel: String, rij: JSON, fout: Error) -> WachtrijItem? {
        guard Self.isGeenVerbinding(fout), let userId, let plaats = Self.plaats(tabel: tabel, rij: rij) else { return nil }
        if let voor = rij["user_id"].tekst, voor != userId { return nil }
        let item = WachtrijItem(id: plaats, tabel: tabel, rij: rij, sinds: items.first(where: { $0.id == plaats })?.sinds ?? Date(), laatsteFout: nil)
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
        case "workout_logs": return "Geen verbinding. Je training staat op dit toestel en wordt verstuurd zodra je de app opent met verbinding."
        case "body_metrics": return "Geen verbinding. Je meting staat op dit toestel en wordt verstuurd zodra je weer verbinding hebt."
        default: return "Geen verbinding. Dit staat op dit toestel en wordt verstuurd zodra je weer verbinding hebt."
        }
    }

    /// "1 registratie wacht op verbinding." of "{n} registraties wachten op verbinding." (wachtrij.js).
    static func aantalTekst(_ aantal: Int) -> String {
        aantal == 1 ? "1 registratie wacht op verbinding." : "\(aantal) registraties wachten op verbinding."
    }

    // MARK: wissen

    /// Wist de wachtrij en de kopieën op het toestel van deze gebruiker (nil: van iedereen). Op te roepen in
    /// `Sessie.meldAf`. Wat nog wachtte, is daarna weg.
    static func wis(voor userId: String?) {
        let map = userId.map { WachtrijOpslag.map(voor: $0) } ?? WachtrijOpslag.basis
        try? FileManager.default.removeItem(at: map)
        if userId == nil || userId == gedeeld.userId {
            gedeeld.items = []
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
