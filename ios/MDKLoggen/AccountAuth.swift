// Wat de app bij het account zelf leest en schrijft (Supabase Auth, /auth/v1/user), naast het aanmelden in
// Sessie.swift: een eigen wachtwoord kiezen en de kleine voorkeuren in user_metadata (taal, lichaam).
// Zelfde regels en meldingen als assets/services/auth-core.js en voorkeuren.js van de web-app.
import Foundation

@MainActor
struct AccountAuth {
    let sessie: Sessie

    static let wachtwoordMin = 8, wachtwoordMax = 72

    /// De gebruiker zoals de aanmelddienst hem kent (met user_metadata).
    func gebruiker() async throws -> JSON { try await stuur("GET", nil) }

    /// Een eigen wachtwoord kiezen of wijzigen. Het merkteken van een tijdelijk wachtwoord gaat in dezelfde beweging weg.
    func kiesWachtwoord(_ nieuw: String, herhaal: String) async throws {
        if nieuw.count < Self.wachtwoordMin { throw AppFout(t("Kies een wachtwoord van minstens 8 tekens."), code: "TE_KORT") }
        if nieuw.count > Self.wachtwoordMax { throw AppFout(t("Kies een wachtwoord van hoogstens 72 tekens."), code: "TE_LANG") }
        if nieuw != herhaal { throw AppFout(t("De twee wachtwoorden zijn niet gelijk."), code: "NIET_GELIJK") }
        do {
            let uit = try await stuur("PUT", ["password": .tekst(nieuw), "data": ["wachtwoord_tijdelijk": false, "wachtwoord_gekozen": true]])
            guard uit["id"].tekst != nil else { throw AppFout(t("Je wachtwoord kon niet worden bewaard. Probeer opnieuw."), code: "SAVE_FAILED") }
        } catch let fout as AppFout {
            if fout.status == nil || fout.status == 401 { throw fout }
            switch fout.code {
            case "same_password": throw AppFout(t("Kies een ander wachtwoord dan je huidige."), code: "SAME_PASSWORD")
            case "weak_password": throw AppFout(t("Dit wachtwoord is te zwak. Kies een langer wachtwoord."), code: "WEAK_PASSWORD")
            case "reauthentication_needed": throw AppFout(t("Log eerst opnieuw in en probeer het dan nog eens."), code: "REAUTH")
            case "TE_KORT", "TE_LANG", "NIET_GELIJK", "SAVE_FAILED": throw fout
            default: throw AppFout(t("Je wachtwoord kon niet worden bewaard. Probeer opnieuw."), code: "SAVE_FAILED")
            }
        }
    }

    // MARK: voorkeuren (user_metadata)

    static let voorkeuren: [String: [String]] = ["taal": ["nl", "en"], "lichaam": ["man", "vrouw"]]

    /// Per voorkeur de geldige waarde, of niets als er geen (geldige) staat.
    func leesVoorkeuren() async -> [String: String] {
        guard let meta = try? await gebruiker()["user_metadata"] else { return [:] }
        var uit: [String: String] = [:]
        for (naam, waarden) in Self.voorkeuren { if let waarde = meta[naam].tekst, waarden.contains(waarde) { uit[naam] = waarde } }
        return uit
    }

    func bewaarVoorkeur(_ naam: String, _ waarde: String) async throws {
        guard Self.voorkeuren[naam]?.contains(waarde) == true else { throw AppFout(t("Onbekende voorkeur.")) }
        do { _ = try await stuur("PUT", ["data": [naam: .tekst(waarde)]]) }
        catch let fout as AppFout where fout.status != nil && fout.status != 401 { throw AppFout(t("Je keuze is niet bewaard. Probeer het zo opnieuw.")) }
    }

    // MARK: intern

    private func stuur(_ methode: String, _ body: JSON?) async throws -> JSON {
        do { return try await verzoek(methode, body, token: sessie.geldigToken()) }
        catch let fout as AppFout where fout.status == 401 { return try await verzoek(methode, body, token: sessie.vernieuw().access) }
    }

    private func verzoek(_ methode: String, _ body: JSON?, token: String) async throws -> JSON {
        let config = try await RuntimeConfig.haal()
        guard let url = URL(string: config.supabaseUrl + "/auth/v1/user") else { throw AppFout(t("De app kan de server niet bereiken. Probeer opnieuw.")) }
        var vraag = URLRequest(url: url)
        vraag.httpMethod = methode
        vraag.timeoutInterval = 20
        vraag.cachePolicy = .reloadIgnoringLocalCacheData
        vraag.setValue(config.supabasePublishableKey, forHTTPHeaderField: "apikey")
        vraag.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        if let body {
            vraag.setValue("application/json", forHTTPHeaderField: "Content-Type")
            vraag.httpBody = try JSONEncoder().encode(body)
        }
        let data: Data, antwoord: URLResponse
        do { (data, antwoord) = try await URLSession.shared.data(for: vraag) }
        catch { throw AppFout(t("Geen verbinding. Kijk je internet na en probeer opnieuw.")) }
        let status = (antwoord as? HTTPURLResponse)?.statusCode ?? 0
        let inhoud = (try? JSONDecoder().decode(JSON.self, from: data)) ?? .null
        guard (200..<300).contains(status) else {
            if status == 401 { throw AppFout(t("Log opnieuw in."), status: 401) }
            throw AppFout(t("Dit lukte nu niet. Probeer later opnieuw."), status: status, code: inhoud["error_code"].tekst ?? inhoud["code"].tekst)
        }
        return inhoud
    }
}
