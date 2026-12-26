// Wat de app over een oefening weet buiten de oefenlijst zelf (data/oefening-extra.json van de server):
//   - `namen`: hoe een oefening in een schema getypt staat, met de oefening die erbij hoort;
//   - `lichaamsgewicht`: oefeningen waarbij 0 kg een gewoon antwoord is, zoals push-ups;
//   - `gelijk`: per oefening drie tot vijf die erop lijken, voor "Wissel oefening".
// Het bestand blijft op het toestel staan zoals de andere lijsten (Statisch.swift). Laadt het niet, dan is alles leeg
// en werkt de app verder zonder.
import Foundation

struct OefeningExtra {
    var namen: [String: String] = [:]
    var lichaamsgewicht: Set<String> = []
    var gelijk: [String: [String]] = [:]

    init() {}

    init?(data: Data) {
        guard let bestand = try? JSONDecoder().decode(JSON.self, from: data), bestand.object != nil else { return nil }
        for (naam, id) in bestand["namen"].object ?? [:] { if let id = id.idTekst, !id.isEmpty { namen[Self.norm(naam)] = id } }
        lichaamsgewicht = Set(bestand["lichaamsgewicht"].lijst.compactMap(\.idTekst))
        for (id, lijst) in bestand["gelijk"].object ?? [:] { gelijk[id] = lijst.lijst.compactMap(\.idTekst) }
    }

    /// Een naam om te vergelijken: kleine letters, geen spaties aan de randen, nooit twee spaties na elkaar.
    static func norm(_ naam: String?) -> String {
        (naam ?? "").lowercased().split(whereSeparator: \.isWhitespace).joined(separator: " ")
    }
}
