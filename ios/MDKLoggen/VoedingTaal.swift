// De voedingslijst in het Engels (nr. 34, 22/12/2026). Dezelfde regels als op web
// (assets/features/client/voedingslijst-taal.js en food-search.js).
//
// Bewaard wordt altijd de Nederlandse naam: de coach, de maten en "Vaak bij je lunch" herkennen een product daaraan.
// Hier komt enkel de naam voor op het scherm, en de Engelse zoekwoorden naast de Nederlandse. Wie Nederlands koos,
// haalt het Engelse bestand nooit op.
import Foundation

enum VoedingTaal {
    struct Woorden { let naam: String; let vlak: String; let alias: [String] }

    /// Nederlandse naam uit de lijst, met haar Engelse naam en zoekwoorden. Leeg tot het bestand geladen is.
    private static var lijst: [String: Woorden] = [:]

    /// Het Engelse bestand ophalen, van de server of van de kopie op het toestel. In het Nederlands gebeurt er niets.
    @MainActor static func laad() async {
        guard Taal.nu.engels, lijst.isEmpty, let data = await Statisch.haal("data/voedingsmiddelen-en.json"),
              let json = try? JSONDecoder().decode(JSON.self, from: data) else { return }
        neem(json)
        // De schermen met voeding kijken naar de maten: zo staan de namen er meteen goed.
        VoedingMaten.gedeeld.objectWillChange.send()
    }

    /// `{items: {"Nederlandse naam": ["English name", "zoekwoord", ...]}}`.
    static func neem(_ json: JSON) {
        lijst = (json["items"].object ?? [:]).compactMapValues { rij in
            let woorden = rij.lijst.compactMap(\.tekst).map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }.filter { !$0.isEmpty }
            guard let naam = woorden.first else { return nil }
            return Woorden(naam: naam, vlak: Zoeken.norm(naam), alias: woorden.dropFirst().map(Zoeken.norm))
        }
    }

    static func woorden(_ nl: String) -> Woorden? { Taal.nu.engels ? lijst[nl] : nil }

    /// De naam op het scherm. Een naam die niet in de lijst staat (een merk, een recept, wat de klant typte) blijft zoals ze is.
    static func toon(_ nl: String) -> String { woorden(nl)?.naam ?? nl }

    /// De naam van een bewaarde maaltijd. Gaf de klant geen naam, dan zette de app de producten achter elkaar
    /// ("Kipfilet gegrild, Witte rijst, gekookt"): bestaat de hele naam uit producten van de lijst, dan komt elk deel in
    /// het Engels.
    static func maaltijd(_ naam: String) -> String {
        guard Taal.nu.engels, !lijst.isEmpty else { return naam }
        if let heel = lijst[naam] { return heel.naam }
        let stukken = naam.components(separatedBy: ", ")
        guard stukken.count > 1 else { return naam }
        var uit: [String] = [], i = 0
        while i < stukken.count {
            // Een naam uit de lijst kan zelf een komma dragen: eerst het langste stuk proberen.
            guard let tot = stride(from: stukken.count, to: i, by: -1).first(where: { lijst[stukken[i..<$0].joined(separator: ", ")] != nil }),
                  let en = lijst[stukken[i..<tot].joined(separator: ", ")] else { return naam }
            uit.append(en.naam); i = tot
        }
        return uit.joined(separator: ", ")
    }
}
