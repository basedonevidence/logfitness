// De leesacties van de server (/api/v2/log/...). De server rekent; de app toont. Zo geven de web-app en de
// iPhone-app altijd dezelfde cijfers.
import Foundation

struct Doel: Decodable, Identifiable {
    let soort: String
    let eenheid: String?
    let doel: Double
    let huidig: Double?
    let datum: String?
    let rest: Double?
    let richting: String?
    let deel: Double?
    let naam: String?
    let jaar: Int?

    var id: String { soort }

    var label: String {
        switch soort {
        case "gewicht": return "Gewicht"
        case "vet": return "Vetpercentage"
        case "spier": return "Spiermassa"
        case "oefening": return naam ?? "Oefening"
        case "workouts": return jaar.map { "Workouts \($0)" } ?? "Workouts"
        case "stappen": return "Stappen"
        default: return soort
        }
    }

    var wanneer: String {
        if huidig == nil { return "Nog niets gelogd" }
        if soort == "workouts" { return "dit jaar" }
        return "gelogd \(Opmaak.kortDatum(datum))"
    }

    var doelTekst: String { "Doel \(Opmaak.waarde(doel, eenheid))" }

    var restTekst: String {
        guard huidig != nil else { return "" }
        if richting == "gehaald" { return "Doel gehaald" }
        return "Nog \(Opmaak.waarde(rest, eenheid))"
    }

    /// Op het beginscherm, met de richting erbij: "-2,8 kg te gaan".
    var teGaan: String {
        guard huidig != nil else { return "" }
        if richting == "gehaald" { return "Doel gehaald" }
        return "\(richting == "omlaag" ? "-" : "+")\(Opmaak.waarde(rest, eenheid)) te gaan"
    }
}

struct DoelenStand: Decodable {
    let vandaag: String
    let door: String?
    let onderhoud_kcal: Double?
    let doelen: [Doel]
    let beginscherm: BeginschermStand?

    /// Het hoofddoel op het beginscherm. Een server die de keuze van de coach nog niet kent, geeft `beginscherm`
    /// niet mee: dan het eerste lichaams- of krachtdoel.
    var hoofddoel: Doel? {
        if let beginscherm { return beginscherm.hoofddoel }
        return doelen.first { ["gewicht", "vet", "spier", "oefening"].contains($0.soort) }
    }
}

/// Wat de coach voor het beginscherm koos (assets/services/beginscherm-doelen.js op de server).
struct BeginschermStand: Decodable {
    let hoofddoel: Doel?
    let klein: [KleinDoel]
}

/// Een klein doel van de dag of de week, onder het hoofddoel.
struct KleinDoel: Decodable, Identifiable {
    let soort: String
    var huidig: Double?
    let doel: Double?

    var id: String { soort }
    var deel: Double { guard let huidig, let doel, doel > 0 else { return 0 }; return min(1, max(0, huidig / doel)) }

    var label: String {
        switch soort {
        case "stappen": return "Stappen"
        case "voeding": return "Voeding"
        case "workouts": return "Workouts"
        case "checkin": return "Check-in"
        default: return soort
        }
    }

    /// Wat er vandaag of deze week staat, en wat erachter komt: "8.500" en " / 10.000".
    var stand: String { huidig.map { Opmaak.getal($0, decimalen: 0) } ?? "–" }
    var achter: String {
        let einde = soort == "voeding" ? " kcal" : ["workouts", "checkin"].contains(soort) ? " deze week" : doel == nil ? " vandaag" : ""
        return (doel.map { " / \(Opmaak.getal($0, decimalen: 0))" } ?? "") + einde
    }
}

struct Punt: Decodable, Identifiable {
    let date: String
    let value: Double?
    var id: String { date }
}

struct Voortgang: Decodable {
    struct Grafiek: Decodable {
        struct Reeks: Decodable { let key: String; let points: [Punt] }
        let series: [Reeks]
    }
    let grafiek: Grafiek
    var punten: [Punt] { grafiek.series.first?.points ?? [] }
}

struct VoedingDag: Decodable {
    struct Doelen: Decodable { let kcal: Double?; let eiwit: Double? }
    let doelen: Doelen
}

@MainActor
struct LogAPI {
    let sessie: Sessie

    func lees<T: Decodable>(_ actie: String, _ vraag: [String: String] = [:]) async throws -> T {
        do { return try await stuur(actie, vraag, token: sessie.geldigToken()) }
        catch let fout as AppFout where fout.status == 401 {
            // Het token kan net verlopen zijn: één keer vernieuwen en opnieuw vragen.
            return try await stuur(actie, vraag, token: sessie.vernieuw().access)
        }
    }

    private func stuur<T: Decodable>(_ actie: String, _ vraag: [String: String], token: String) async throws -> T {
        var delen = URLComponents(url: Omgeving.basis.appendingPathComponent("api/v2/log/\(actie)"), resolvingAgainstBaseURL: false)!
        if !vraag.isEmpty { delen.queryItems = vraag.sorted { $0.key < $1.key }.map { URLQueryItem(name: $0.key, value: $0.value) } }
        var verzoek = URLRequest(url: delen.url!)
        verzoek.timeoutInterval = 20
        verzoek.cachePolicy = .reloadIgnoringLocalCacheData
        verzoek.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        let data: Data, antwoord: URLResponse
        do { (data, antwoord) = try await URLSession.shared.data(for: verzoek) }
        catch { throw AppFout("Geen verbinding. Kijk je internet na en probeer opnieuw.") }
        let status = (antwoord as? HTTPURLResponse)?.statusCode ?? 0
        guard status == 200 else {
            let melding = (try? JSONDecoder().decode(Omslag<Leeg>.self, from: data))?.error?.message
            throw AppFout(melding ?? "Gegevens ophalen is mislukt. Probeer opnieuw.", status: status)
        }
        guard let uit = try? JSONDecoder().decode(Omslag<T>.self, from: data), uit.ok, let inhoud = uit.data else {
            throw AppFout("Gegevens ophalen is mislukt. Probeer opnieuw.", status: 502)
        }
        return inhoud
    }

    private struct Leeg: Decodable {}
}

private struct Omslag<D: Decodable>: Decodable {
    struct Fout: Decodable { let message: String? }
    let ok: Bool
    let data: D?
    let error: Fout?
}
