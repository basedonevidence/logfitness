// Kleine hulpjes om een scherm aan te sluiten op werken zonder verbinding (Wachtrij.swift, WachtrijKopie.swift):
//   - `AansluitenStand(standVan:)`: toont een pagina een kopie van het toestel, dan staat bovenaan van wanneer ze is
//     ("Geen verbinding. Je ziet de stand van ..."), met de balk van VerbindingBalk.swift.
//   - `.naVersturen(tabellen) { ... }`: opnieuw lezen zodra de wachtrij iets van die soort verstuurde.
import SwiftUI

/// De balk met het tijdstip van de kopie. Verschijnt alleen als de pagina een kopie toont en er geen verbinding is.
struct AansluitenStand: View {
    @ObservedObject private var wacht = VerbindingWacht.gedeeld
    let standVan: Date?

    var body: some View {
        if let standVan, !wacht.online {
            VerbindingBalk(standVan: standVan)
                .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
        }
    }
}

extension View {
    /// Voert `actie` uit wanneer de wachtrij een registratie van een van deze tabellen verstuurde
    /// (bv. ["nutrition_logs"]).
    func naVersturen(_ tabellen: [String], _ actie: @escaping () async -> Void) -> some View {
        onReceive(NotificationCenter.default.publisher(for: .wachtrijVerstuurd)) { melding in
            let soorten = melding.userInfo?["tabellen"] as? [String] ?? []
            guard soorten.contains(where: { tabellen.contains($0) }) else { return }
            Task { @MainActor in await actie() }
        }
    }
}

/// Het figuur dat de oefening voordoet (OefenBeeldView), maar alleen bewegend als het tabblad in beeld is en de
/// app actief: anders staat het eerste beeld stil.
struct AansluitenOefenBeeld: View {
    @Environment(\.inBeeld) private var inBeeld
    let beeld: OefenBeeld

    var body: some View {
        if inBeeld || beeld.beelden.isEmpty {
            OefenBeeldView(beeld: beeld)
        } else {
            PasVorm(pad: beeld.beelden[0], kader: beeld.kader).fill(Kleur.tekst, style: FillStyle(eoFill: true))
                .accessibilityHidden(true)
        }
    }
}
