// Kleine keuzes van de klant bij zijn account (user_metadata, zoals `lichaam`): welke vragen op zijn dagboekkaart staan
// (`dagboek_vragen`, een lijst) en of de kaart Gewicht op Progressie verborgen is (`gewicht_verborgen`, true of false).
// De server leest ze mee. Zonder verbinding geldt een keuze meteen op dit toestel en gaat ze later alsnog naar het
// account. Bij uitloggen verdwijnt ze van het toestel (de sleutel begint met "mdk2-", zie Sessie.ruimOp).
import Foundation

@MainActor
enum KlantKeuze {
    static let dagboekVragen = "dagboek_vragen", gewichtVerborgen = "gewicht_verborgen"
    private static var lopend: Task<Void, Error>?

    /// Een keuze die nog naar het account moet. Ze gaat voor op wat de server zegt.
    static func wacht(_ naam: String, _ sessie: Sessie) -> JSON? { wachtend(sessie.tokens?.userId)[naam] }

    /// Alle keuzes bij het account, met wat nog wacht eroverheen. Onthoudt ze op het toestel voor `laatst`.
    static func alle(_ sessie: Sessie) async throws -> JSON {
        let wie = sessie.tokens?.userId
        var uit = JSON.object([:])
        let meta = try await auth(sessie, methode: "GET", body: nil)["user_metadata"]
        for naam in [dagboekVragen, gewichtVerborgen] { uit[naam] = wachtend(wie)[naam] ?? meta[naam] }
        if let wie { onthoud(uit, wie) }
        return uit
    }
    /// Wat dit toestel het laatst wist, om meteen goed te beginnen terwijl de server nog antwoordt.
    static func laatst(_ naam: String, _ wie: String?) -> JSON? {
        guard let wie else { return nil }
        if let hier = wachtend(wie)[naam] { return hier }
        guard let data = UserDefaults.standard.data(forKey: laatstSleutel(wie)), let alle = try? JSONDecoder().decode([String: JSON].self, from: data) else { return nil }
        return alle[naam]
    }

    /// Bewaart een keuze. Geeft false als ze op verbinding wacht; weigert de server, dan komt er een fout.
    @discardableResult
    static func bewaar(_ naam: String, _ waarde: JSON, _ sessie: Sessie) async throws -> Bool {
        guard let wie = sessie.tokens?.userId else { return false }
        let eerder = laatst(naam, wie)
        var alle = wachtend(wie)
        alle[naam] = waarde
        zet(alle, wie)
        onthoud([naam: waarde], wie)
        do { try await verstuur(sessie); return true } catch {
            if Wachtrij.isGeenVerbinding(error) || (error as? AppFout)?.status == 401 { return false }
            // Geweigerd: ze geldt niet, en gaat ook later niet mee.
            var rest = wachtend(wie)
            if rest[naam] == waarde { rest[naam] = nil; zet(rest, wie); onthoud([naam: eerder ?? .null], wie) }
            throw error
        }
    }

    /// Verstuurt wat nog wacht, één verzoek tegelijk. Een keuze die intussen weer veranderde, gaat in een volgend verzoek.
    static func verstuur(_ sessie: Sessie) async throws {
        if let lopend { _ = await lopend.result }
        guard let wie = sessie.tokens?.userId, !wachtend(wie).isEmpty else { return }
        let taak = Task { @MainActor in
            defer { lopend = nil }
            var nu = wachtend(wie)
            while !nu.isEmpty {
                _ = try await auth(sessie, methode: "PUT", body: ["data": .object(nu)])
                let rest = wachtend(wie).filter { nu[$0.key] != $0.value }
                zet(rest, wie)
                nu = rest
            }
        }
        lopend = taak
        try await taak.value
    }

    // MARK: intern

    private static func sleutel(_ wie: String) -> String { "mdk2-keuze-wacht-\(wie)" }
    private static func laatstSleutel(_ wie: String) -> String { "mdk2-keuze-laatst-\(wie)" }
    private static func onthoud(_ nieuw: JSON, _ wie: String) {
        var alle = UserDefaults.standard.data(forKey: laatstSleutel(wie)).flatMap { try? JSONDecoder().decode([String: JSON].self, from: $0) } ?? [:]
        alle.merge(nieuw.object ?? [:]) { _, nieuw in nieuw }
        if let data = try? JSONEncoder().encode(alle) { UserDefaults.standard.set(data, forKey: laatstSleutel(wie)) }
    }
    private static func wachtend(_ wie: String?) -> [String: JSON] {
        guard let wie, let data = UserDefaults.standard.data(forKey: sleutel(wie)) else { return [:] }
        return (try? JSONDecoder().decode([String: JSON].self, from: data)) ?? [:]
    }
    private static func zet(_ alle: [String: JSON], _ wie: String) {
        if alle.isEmpty { UserDefaults.standard.removeObject(forKey: sleutel(wie)) }
        else if let data = try? JSONEncoder().encode(alle) { UserDefaults.standard.set(data, forKey: sleutel(wie)) }
    }

    /// De gebruiker bij de aanmelddienst lezen of zijn keuzes aanpassen (zoals supabase.auth.updateUser in de web-app).
    private static func auth(_ sessie: Sessie, methode: String, body: JSON?) async throws -> JSON {
        let config = try await RuntimeConfig.haal()
        guard let url = URL(string: config.supabaseUrl + "/auth/v1/user") else { throw AppFout(t("De app kan de server niet bereiken. Probeer opnieuw."), status: 502) }
        func vraag(_ token: String) async throws -> (JSON, Int) {
            var verzoek = URLRequest(url: url)
            verzoek.httpMethod = methode
            verzoek.timeoutInterval = 12
            verzoek.cachePolicy = .reloadIgnoringLocalCacheData
            verzoek.setValue(config.supabasePublishableKey, forHTTPHeaderField: "apikey")
            verzoek.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
            if let body { verzoek.setValue("application/json", forHTTPHeaderField: "Content-Type"); verzoek.httpBody = try JSONEncoder().encode(body) }
            do {
                let (data, antwoord) = try await URLSession.shared.data(for: verzoek)
                return ((try? JSONDecoder().decode(JSON.self, from: data)) ?? .null, (antwoord as? HTTPURLResponse)?.statusCode ?? 0)
            } catch { throw AppFout(t("Geen verbinding. Kijk je internet na en probeer opnieuw.")) }
        }
        var (inhoud, status) = try await vraag(sessie.geldigToken())
        if status == 401 || status == 403 { (inhoud, status) = try await vraag(sessie.vernieuw().access) }
        guard (200..<300).contains(status) else { throw AppFout(t("Je keuze is niet bewaard. Probeer het zo opnieuw."), status: status) }
        return inhoud
    }
}
