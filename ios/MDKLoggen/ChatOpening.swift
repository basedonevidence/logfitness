// Het bericht waarmee Jouw MDK'tje het gesprek begint (werklijst van 22/12/2026, nr. 7): je naam, één feit van vandaag
// en één vraag. De server maakt de zinnen (GET /api/v2/log/opening), de belangrijkste eerst en als laatste altijd een
// van de soort "later". Het toestel onthoudt per klant welke soort vandaag al getoond is, zodat je niet twee keer
// hetzelfde leest. Hier gaat niets naar een AI-dienst: het zijn vaste zinnen met een cijfer uit je logboek.
import Foundation

struct ChatOpening: Equatable {
    let soort: String
    let tekst: String

    /// Hoogstens zoveel tekens gaan mee met de eerste vraag, zodat het MDK'tje een antwoord als "ja" begrijpt.
    static let maxTekens = 300

    /// De zinnen voor nu. Leeg als er geen verbinding is of de server ze niet kent: dan begint de chat zoals voorheen.
    @MainActor static func haal(_ sessie: Sessie) async -> [ChatOpening] {
        var kalender = Calendar(identifier: .gregorian)
        kalender.timeZone = TimeZone(identifier: "Europe/Brussels") ?? .current
        let nu = Date()
        let vraag = ["vandaag": Opmaak.iso(nu), "uur": String(kalender.component(.hour, from: nu)), "taal": Taal.nu.code]
        guard let uit: JSON = try? await LogAPI(sessie: sessie).lees("opening", vraag) else { return [] }
        return uit["openingen"].lijst.compactMap { rij in
            guard let soort = rij["soort"].tekst, !soort.isEmpty else { return nil }
            let tekst = ChatRegels.schoon(rij["tekst"].tekst ?? "")
            return tekst.isEmpty ? nil : ChatOpening(soort: soort, tekst: tekst)
        }
    }

    /// De eerste waarvan de soort vandaag nog niet getoond is, anders "later".
    static func kies(_ lijst: [ChatOpening], getoond: Set<String>) -> ChatOpening? {
        lijst.first { !getoond.contains($0.soort) } ?? lijst.last { $0.soort == "later" } ?? lijst.last
    }

    // MARK: wat vandaag al getoond is, op dit toestel en per klant

    private struct Getoond: Codable { var dag: String; var soorten: [String] }
    private static func sleutel(_ wie: String) -> String { "mdk2-mdktje-opening-" + wie }

    static func getoond(_ wie: String, opslag: UserDefaults = .standard, dag: String = Opmaak.iso(Date())) -> Set<String> {
        guard let data = opslag.data(forKey: sleutel(wie)), let staat = try? JSONDecoder().decode(Getoond.self, from: data), staat.dag == dag else { return [] }
        return Set(staat.soorten)
    }

    static func onthoud(_ soort: String, voor wie: String, opslag: UserDefaults = .standard, dag: String = Opmaak.iso(Date())) {
        let nu = getoond(wie, opslag: opslag, dag: dag).union([soort])
        guard let data = try? JSONEncoder().encode(Getoond(dag: dag, soorten: nu.sorted())) else { return }
        opslag.set(data, forKey: sleutel(wie))
    }
}
