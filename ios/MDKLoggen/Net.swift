// Eén plek voor alle verzoeken van de app.
//   - `API`: de serverroutes van Loggen 2 (/api/v2/...). Schrijven en rekenen gebeurt daar.
//   - `Rest`: rechtstreeks lezen uit de databank met de aanmelding van de gebruiker, zoals de web-app doet.
//     De toegangsregels in de databank beslissen wat hij ziet.
// Beide proberen één keer opnieuw met een vernieuwd token wanneer de server 401 antwoordt.
import Foundation

struct ServerFout: Decodable { let code: String?; let message: String?; let veld: String? }
private struct Omslag<D: Decodable>: Decodable { let ok: Bool; let data: D?; let error: ServerFout? }

@MainActor
struct API {
    let sessie: Sessie

    func get<T: Decodable>(_ pad: String, _ vraag: [String: String] = [:], wacht: TimeInterval = 20) async throws -> T {
        try await metToken { try await stuur(pad, vraag: vraag, body: nil, wacht: wacht, token: $0) }
    }

    func post<T: Decodable>(_ pad: String, _ body: JSON, wacht: TimeInterval = 25) async throws -> T {
        var inhoud = body
        // Wie Engels koos, krijgt ook van de AI Engels: het verzoek zegt het erbij, zoals `aiVerzoek` op web.
        if Taal.nu.engels, pad.hasPrefix("ai/") || pad == "vraag/chat", inhoud["taal"].isNull { inhoud["taal"] = "en" }
        return try await metToken { try await stuur(pad, vraag: [:], body: inhoud, wacht: wacht, token: $0) }
    }

    /// Een log bewaren (daglog, voeding, workout, meting). Geeft de bewaarde rij terug.
    /// Zonder verbinding komt de rij in de wachtrij op het toestel (Wachtrij.swift) en gooit deze functie een
    /// `AppFout` met code `Wachtrij.code` ("IN_WACHTRIJ") en de tekst van de web-app ("Geen verbinding. ... staat op
    /// dit toestel ..."). Een scherm dat "wacht" wil tonen, vangt die code op of gebruikt `bewaarOfWacht`.
    func bewaar(tabel: String, rij: JSON) async throws -> JSON {
        switch try await bewaarOfWacht(tabel: tabel, rij: rij) {
        case .bewaard(let bewaard): return bewaard
        case .wacht: throw AppFout(Wachtrij.wachtTekst(tabel), code: Wachtrij.code)
        }
    }

    /// Zoals `bewaar`, maar zegt het zonder fout wanneer de rij in de wachtrij staat. Een weigering van de server
    /// (400, 403, ...) blijft een fout en komt de wachtrij niet in. `gewijzigd`: er vertrok al een andere versie van deze rij.
    func bewaarOfWacht(tabel: String, rij: JSON, gewijzigd: Bool = false) async throws -> BewaarUitkomst {
        let wachtrij = Wachtrij.gedeeld
        wachtrij.koppel(sessie)
        let klaar = wachtrij.bereid(tabel: tabel, rij: rij)
        do {
            var bewaard: JSON = try await post("log/save", ["table": .tekst(tabel), "row": klaar])
            if let nieuwer = wachtrij.nieuwer(tabel: tabel, rij: klaar, bewaard: bewaard) { bewaard = try await post("log/save", ["table": .tekst(tabel), "row": nieuwer]) }
            wachtrij.bevestigd(tabel: tabel, rij: klaar, bewaard: bewaard)
            return .bewaard(bewaard)
        } catch {
            if let item = wachtrij.neemOp(tabel: tabel, rij: klaar, fout: error, gewijzigd: gewijzigd) { return .wacht(item) }
            throw error
        }
    }

    private func metToken<T>(_ werk: (String) async throws -> T) async throws -> T {
        do { return try await werk(sessie.geldigToken()) }
        catch let fout as AppFout where fout.status == 401 { return try await werk(sessie.vernieuw().access) }
    }

    private func stuur<T: Decodable>(_ pad: String, vraag: [String: String], body: JSON?, wacht: TimeInterval, token: String) async throws -> T {
        var delen = URLComponents(url: Omgeving.basis.appendingPathComponent("api/v2/\(pad)"), resolvingAgainstBaseURL: false)!
        if !vraag.isEmpty { delen.queryItems = vraag.sorted { $0.key < $1.key }.map { URLQueryItem(name: $0.key, value: $0.value) } }
        var verzoek = URLRequest(url: delen.url!)
        verzoek.timeoutInterval = wacht
        verzoek.cachePolicy = .reloadIgnoringLocalCacheData
        verzoek.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        let schrijven = body != nil
        if let body {
            verzoek.httpMethod = "POST"
            verzoek.setValue("application/json", forHTTPHeaderField: "Content-Type")
            verzoek.httpBody = try JSONEncoder().encode(body)
        }
        let mislukt = schrijven ? "Opslaan is mislukt. Probeer opnieuw." : "Gegevens ophalen is mislukt. Probeer opnieuw."
        let data: Data, antwoord: URLResponse
        do { (data, antwoord) = try await URLSession.shared.data(for: verzoek) }
        catch { throw AppFout("Geen verbinding. Kijk je internet na en probeer opnieuw.") }
        let status = (antwoord as? HTTPURLResponse)?.statusCode ?? 0
        guard status == 200 else {
            let fout = (try? JSONDecoder().decode(Omslag<JSON>.self, from: data))?.error
            throw AppFout(fout?.message ?? mislukt, status: status, code: fout?.code)
        }
        guard let uit = try? JSONDecoder().decode(Omslag<T>.self, from: data), uit.ok, let inhoud = uit.data else {
            throw AppFout(mislukt, status: 502)
        }
        return inhoud
    }
}

@MainActor
struct Rest {
    let sessie: Sessie

    /// Rijen lezen. `vraag` zijn de filters van PostgREST, bv. ["user_id": "eq.<id>", "order": "log_date.desc"].
    func lees(_ tabel: String, _ vraag: [String: String]) async throws -> [JSON] {
        try await metToken { try await stuur(tabel, vraag: vraag, methode: "GET", body: nil, token: $0) }
    }

    /// Eén rij toevoegen; geeft de bewaarde rij terug.
    func voegToe(_ tabel: String, _ rij: JSON) async throws -> JSON {
        let rijen = try await metToken { try await stuur(tabel, vraag: [:], methode: "POST", body: rij, token: $0) }
        guard let eerste = rijen.first else { throw AppFout("Opslaan werd niet bevestigd. Probeer opnieuw.") }
        return eerste
    }

    /// Rijen aanpassen die aan de filters voldoen; geeft de aangepaste rijen terug.
    func pasAan(_ tabel: String, _ vraag: [String: String], _ velden: JSON) async throws -> [JSON] {
        try await metToken { try await stuur(tabel, vraag: vraag, methode: "PATCH", body: velden, token: $0) }
    }

    /// Een functie van de databank oproepen (rpc). Geeft terug wat de functie teruggeeft.
    func roep(_ functie: String, _ argumenten: JSON) async throws -> JSON {
        let data = try await metToken { try await ruw("rpc/" + functie, vraag: [:], methode: "POST", body: argumenten, token: $0) }
        return (try? JSONDecoder().decode(JSON.self, from: data)) ?? .null
    }

    private func metToken<T>(_ werk: (String) async throws -> T) async throws -> T {
        do { return try await werk(sessie.geldigToken()) }
        catch let fout as AppFout where fout.status == 401 { return try await werk(sessie.vernieuw().access) }
    }

    /// Eerst het antwoord, dan pas lezen: met één `try?` om de hele regel werd een mislukt verzoek een lege lijst. Dan
    /// stond er "nog niets" waar er niets geladen was, en kwam de kopie op het toestel leeg te staan.
    private func stuur(_ tabel: String, vraag: [String: String], methode: String, body: JSON?, token: String) async throws -> [JSON] {
        let data = try await ruw(tabel, vraag: vraag, methode: methode, body: body, token: token)
        return (try? JSONDecoder().decode([JSON].self, from: data)) ?? []
    }

    private func ruw(_ tabel: String, vraag: [String: String], methode: String, body: JSON?, token: String) async throws -> Data {
        let config = try await RuntimeConfig.haal()
        guard var delen = URLComponents(string: config.supabaseUrl + "/rest/v1/" + tabel) else { throw AppFout("De app kan de server niet bereiken. Probeer opnieuw.") }
        if !vraag.isEmpty { delen.queryItems = vraag.sorted { $0.key < $1.key }.map { URLQueryItem(name: $0.key, value: $0.value) } }
        // Een plusteken in een filter (tijdzone, e-mailadres) mag niet als spatie aankomen.
        delen.percentEncodedQuery = delen.percentEncodedQuery?.replacingOccurrences(of: "+", with: "%2B")
        var verzoek = URLRequest(url: delen.url!)
        verzoek.httpMethod = methode
        verzoek.timeoutInterval = 20
        verzoek.cachePolicy = .reloadIgnoringLocalCacheData
        verzoek.setValue(config.supabasePublishableKey, forHTTPHeaderField: "apikey")
        verzoek.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        if let body {
            verzoek.setValue("application/json", forHTTPHeaderField: "Content-Type")
            verzoek.setValue("return=representation", forHTTPHeaderField: "Prefer")
            verzoek.httpBody = try JSONEncoder().encode(body)
        }
        let mislukt = body == nil ? "Gegevens ophalen is mislukt. Probeer opnieuw." : "Opslaan is mislukt. Probeer opnieuw."
        let data: Data, antwoord: URLResponse
        do { (data, antwoord) = try await URLSession.shared.data(for: verzoek) }
        catch { throw AppFout("Geen verbinding. Kijk je internet na en probeer opnieuw.") }
        let status = (antwoord as? HTTPURLResponse)?.statusCode ?? 0
        if status == 401 { throw AppFout("Log opnieuw in.", status: 401) }
        if status == 403 || (try? JSONDecoder().decode(JSON.self, from: data))?["code"].tekst == "42501" { throw AppFout("Je hebt geen toegang tot deze actie.", status: 403) }
        guard (200...299).contains(status) else {
            // De databank geeft bij een geweigerde regel een eigen code mee (bv. KOMPAS_REQUIRED).
            throw AppFout(mislukt, status: status, code: (try? JSONDecoder().decode(JSON.self, from: data))?["message"].tekst)
        }
        return data
    }
}
