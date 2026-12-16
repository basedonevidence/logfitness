// Lezen zonder verbinding, zoals de web-app (assets/services/kopie.js): de laatst geladen stand van een scherm
// staat op het toestel. Met verbinding komt het antwoord van de server en wordt de kopie ververst; zonder verbinding
// komt de kopie, met het tijdstip waarop ze bewaard is ("Geen verbinding. Je ziet de stand van ...").
// Een weigering van de server (geen toegang, ongeldige vraag) blijft een fout: alleen een verbindingsfout valt terug.
//
// Per gebruiker, in dezelfde beschermde map als de wachtrij (Application Support/MDKWachtrij/<gebruiker>/kopie/),
// en mee gewist door `Wachtrij.wis(voor:)`. Alleen voor de klant zelf: een coach die een klant bekijkt, bewaart niets.
//
// Gebruik in een scherm (voorbeeld voor de voedingsdag):
//     let (rijen, stand) = try await WachtrijKopie.metKopie("voeding-\(dag)", voor: wie) {
//         try await rest.lees("nutrition_logs", [...])
//     }
//     standVan = stand            // nil = vers van de server; anders tonen: VerbindingBalk(standVan: standVan)
import Foundation

@MainActor
enum WachtrijKopie {
    /// Haalt live op en bewaart een kopie; lukt het niet door geen verbinding, dan de kopie met haar tijdstip.
    /// `standVan` is nil als de waarde vers van de server komt.
    static func metKopie<T: Codable>(_ sleutel: String, voor userId: String?, _ laad: () async throws -> T) async throws -> (waarde: T, standVan: Date?) {
        do {
            let waarde = try await laad()
            bewaar(waarde, sleutel: sleutel, voor: userId)
            return (waarde, nil)
        } catch {
            if Wachtrij.isGeenVerbinding(error), let kopie = lees(T.self, sleutel: sleutel, voor: userId) { return (kopie.waarde, kopie.op) }
            throw error
        }
    }

    /// Een waarde op het toestel bewaren onder een sleutel (bv. "voeding-2026-12-15", "doelen", "programmas").
    static func bewaar<T: Encodable>(_ waarde: T, sleutel: String, voor userId: String?, op: Date = Date()) {
        guard let url = bestand(sleutel, voor: userId), let data = try? JSONEncoder().encode(OmslagUit(op: op, waarde: waarde)) else { return }
        _ = WachtrijOpslag.schrijf(data, naar: url)
    }

    /// De kopie onder een sleutel, met het tijdstip waarop ze bewaard is.
    static func lees<T: Decodable>(_ type: T.Type, sleutel: String, voor userId: String?) -> (waarde: T, op: Date)? {
        guard let url = bestand(sleutel, voor: userId), let data = try? Data(contentsOf: url),
              let omslag = try? JSONDecoder().decode(OmslagIn<T>.self, from: data) else { return nil }
        return (omslag.waarde, omslag.op)
    }

    /// Eén kopie weghalen.
    static func vergeet(_ sleutel: String, voor userId: String?) {
        guard let url = bestand(sleutel, voor: userId) else { return }
        try? FileManager.default.removeItem(at: url)
    }

    private struct OmslagUit<T: Encodable>: Encodable { let op: Date; let waarde: T }
    private struct OmslagIn<T: Decodable>: Decodable { let op: Date; let waarde: T }

    private static func bestand(_ sleutel: String, voor userId: String?) -> URL? {
        guard let userId, !userId.isEmpty else { return nil }
        let naam = String(sleutel.unicodeScalars.map { CharacterSet.alphanumerics.contains($0) || "-_.".unicodeScalars.contains($0) ? Character($0) : "_" })
        guard !naam.isEmpty, naam.count <= 120 else { return nil }
        return WachtrijOpslag.map(voor: userId).appendingPathComponent("kopie", isDirectory: true).appendingPathComponent(naam + ".json")
    }
}
