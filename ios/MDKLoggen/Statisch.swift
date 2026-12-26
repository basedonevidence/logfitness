// De vaste bestanden van de web-app (voedingslijst, oefenlijst, spierkaart, tekeningen van oefeningen): één keer
// ophalen en op het toestel bewaren, zodat zoeken en trainen ook zonder verbinding werken. De web-app doet hetzelfde
// met haar service worker. Het zijn geen klantgegevens: de kopie is dezelfde voor elke gebruiker en blijft staan bij
// uitloggen.
//   - Is er een kopie van minder dan twaalf uur oud, dan komt die meteen terug (sneller, en geen verbinding nodig).
//   - Anders eerst de server; lukt dat niet, dan de kopie, hoe oud ze ook is.
import Foundation

enum Statisch {
    static let vers: TimeInterval = 12 * 3600

    private static func bestand(_ pad: String) -> URL? {
        guard let basis = try? FileManager.default.url(for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: true) else { return nil }
        let map = basis.appendingPathComponent("MDKStatisch", isDirectory: true)
        try? FileManager.default.createDirectory(at: map, withIntermediateDirectories: true)
        // De server hoort bij de naam: de simulator (testgegevens) en een echt toestel delen nooit een kopie.
        let naam = ((Omgeving.basis.host ?? "server") + "-" + pad).map { $0.isLetter || $0.isNumber || $0 == "." || $0 == "-" ? $0 : "_" }
        return map.appendingPathComponent(String(naam))
    }

    /// De inhoud van een vast bestand van de server, bv. "data/voedingsmiddelen.json". Geeft niets terug als het
    /// bestand er niet is en er ook geen kopie van bestaat. `vers`: hoe oud de kopie mag zijn om zonder te vragen
    /// gebruikt te worden; een beeld dat nooit verandert, mag veel ouder zijn dan een lijst.
    static func haal(_ pad: String, wacht: TimeInterval = 20, vers: TimeInterval = Statisch.vers) async -> Data? {
        let kopie = bestand(pad)
        if let kopie, let gewijzigd = (try? kopie.resourceValues(forKeys: [.contentModificationDateKey]))?.contentModificationDate,
           Date().timeIntervalSince(gewijzigd) < vers, let data = try? Data(contentsOf: kopie), !data.isEmpty { return data }
        var vraag = URLRequest(url: Omgeving.basis.appendingPathComponent(pad))
        vraag.timeoutInterval = wacht
        if let (data, antwoord) = try? await URLSession.shared.data(for: vraag), (antwoord as? HTTPURLResponse)?.statusCode == 200, !data.isEmpty {
            if let kopie {
                try? data.write(to: kopie, options: .atomic)
                var waarden = URLResourceValues(); waarden.isExcludedFromBackup = true
                var doel = kopie; try? doel.setResourceValues(waarden)
            }
            return data
        }
        return kopie.flatMap { try? Data(contentsOf: $0) }
    }

    /// Hetzelfde, maar als bestand op het toestel (voor een video: de speler leest van schijf). Niets als het bestand
    /// er niet is en er ook geen kopie van bestaat.
    static func haalBestand(_ pad: String, wacht: TimeInterval = 20) async -> URL? {
        guard await haal(pad, wacht: wacht) != nil, let kopie = bestand(pad), FileManager.default.fileExists(atPath: kopie.path) else { return nil }
        return kopie
    }

    /// Bij het openen van de app: de lijsten die zoeken en trainen nodig hebben alvast op het toestel zetten.
    static func verwarm() async {
        for pad in ["data/voedingsmiddelen.json", "data/exercises.json", "data/oefening-extra.json", "data/spierkaart/man.json", "data/spierkaart/vrouw.json"] { _ = await haal(pad, wacht: 30) }
    }
}
