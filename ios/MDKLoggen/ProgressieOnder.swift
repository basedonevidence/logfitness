// Wat onder de vier kaarten van Progressie staat (gevraagd door Max op 23/12/2026): één lijn van begin tot nu, de figuur met
// je spieren en je drie deelkaarten. Elk deel laadt apart. Het zijn extra's: lukt er een niet, dan blijft dat deel weg.
import SwiftUI

// MARK: van begin tot nu

struct ProgressieVanBegin: View {
    @ObservedObject var bron: ProgressieBron
    @State private var lijnen: [Soort: [PLang]] = [:]
    @State private var keuze: Soort?

    enum Soort: CaseIterable {
        case gewicht, volume, trainingen
        var naam: String { switch self { case .gewicht: return t("Gewicht"); case .volume: return t("Volume"); case .trainingen: return t("Trainingen") } }
        /// Boven de schaal.
        var eenheid: String { switch self { case .gewicht: return "kg"; case .volume: return t("kg per week"); case .trainingen: return t("per week") } }
        func tekst(_ w: Double) -> String {
            switch self {
            case .gewicht: return "\(ProgressieTekst.cijfer(w)) kg"
            case .volume: return t("{kg} kg per week", ["kg": ProgressieTekst.heel(w)])
            case .trainingen: return t("{n} per week", ["n": ProgressieTekst.cijfer(w)])
            }
        }
    }

    var body: some View {
        // Wie de kaart Gewicht verbergt, ziet zijn gewicht hier ook niet.
        let er = Soort.allCases.filter { !(lijnen[$0] ?? []).isEmpty && !($0 == .gewicht && bron.verborgen) }
        let soort = keuze.flatMap { er.contains($0) ? $0 : nil } ?? er.first
        VStack(alignment: .leading, spacing: 0) {
            if let soort, let lijn = lijnen[soort], let eerste = lijn.first {
                ProgressieKopje(t("Van begin tot nu"))
                ProgressieKeuzes(opties: er.map { ($0, $0.naam) }, keuze: soort, label: t("Wat je wil zien")) { keuze = $0 }.padding(.top, 10)
                ProgressieLijnen(reeksen: [.init(id: soort.naam, naam: soort.naam, kleur: Kleur.accent, waarden: lijn.map(\.waarde))], bij: lijn.map { ProgressieTekst.kort($0.datum) },
                                 eenheid: soort.eenheid, label: "\(soort.naam), \(t("Van begin tot nu"))", links: ProgressieTekst.datum(eerste.datum), rechts: t("vandaag"),
                                 vanNul: soort != .gewicht, verbind: true, schrijf: soort.tekst)
                    .id(soort)
            }
        }
        .task(id: bron.versie) {
            if let reeks = try? await bron.reeks("gewicht", heel: true) { lijnen[.gewicht] = PRekenen.langGewicht(reeks, vandaag: bron.vandaag) }
            if let rijen = try? await bron.trainingen() {
                let lang = PRekenen.langTraining(rijen, vandaag: bron.vandaag)
                lijnen[.volume] = lang.volume; lijnen[.trainingen] = lang.aantal
            }
        }
    }
}

// MARK: je spieren

/// De voor- en achterkant van je lichaam: hoe geler, hoe meer je die spier trainde. Tik op een spier en je ziet waarmee.
struct ProgressieSpierDeel: View {
    @EnvironmentObject private var navigatie: Navigatie
    @ObservedObject var bron: ProgressieBron
    @State private var stand: ProgressieSpierStand?
    @State private var dagen: Int?
    @State private var open: PSpier?

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            if let stand {
                let periode = dagen ?? 7
                ProgressieKopje(t("Spieren"))
                ProgressieKeuzes(opties: [(7, t("7 dagen")), (30, t("30 dagen"))], keuze: periode, label: t("Periode")) { dagen = $0 }.padding(.top, 10)
                ProgressieSpierVak(stand: stand, vandaag: bron.vandaag, dagen: periode, hoogstens: 4) { open = $0 }
                DagboekLink(tekst: t("Alle spieren")) { navigatie.toon(ProgressiePagina.spieren(terug: t("Progressie"))) }.padding(.top, 2).padding(.horizontal, 2)
            }
        }
        .task(id: bron.versie) {
            guard let nieuw = try? await bron.spieren(), !nieuw.trainingen.isEmpty else { return }
            // Trainde je deze week nog niet, dan staat de figuur meteen op 30 dagen: een grijze figuur zegt niets.
            if dagen == nil { dagen = nieuw.trainingen.contains { PRekenen.datumVan($0) >= PDag.terug(bron.vandaag, 6) } ? 7 : 30 }
            stand = nieuw
        }
        .sheet(item: $open) { ProgressieSpierBlad(spier: $0, dagen: dagen ?? 7) }
    }
}

// MARK: je deelkaarten

/// De drie kaarten in het klein. Een tik opent het blad om ze te delen.
struct ProgressieDeelKaarten: View {
    @ObservedObject var bron: ProgressieBron
    let open: (ProgressieDeelSoort) -> Void
    @State private var kaarten: [Kaart] = []

    private struct Kaart: Identifiable { let soort: ProgressieDeelSoort; let beeld: UIImage; var id: String { soort.id } }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            if !kaarten.isEmpty {
                ProgressieKopje(t("Delen"))
                HStack(alignment: .top, spacing: 10) {
                    ForEach(kaarten) { kaart in
                        Button { open(kaart.soort) } label: {
                            VStack(spacing: 8) {
                                Image(uiImage: kaart.beeld).resizable().aspectRatio(ProgressieDeelTekening.breedte / ProgressieDeelTekening.hoogte, contentMode: .fit)
                                    .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
                                    .overlay(RoundedRectangle(cornerRadius: 10, style: .continuous).strokeBorder(DagboekStijl.vlakRand, lineWidth: 1))
                                Text(kaart.soort.knop).font(.tekst(14, .semibold)).foregroundStyle(DagboekStijl.zacht).lineLimit(1).minimumScaleFactor(0.7).dynamicTypeSize(...DynamicTypeSize.xxxLarge)
                            }
                            .contentShape(Rectangle())
                        }
                        .buttonStyle(.plain).frame(maxWidth: 140).accessibilityLabel(t("{kaart} delen", ["kaart": kaart.soort.knop]))
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading).padding(.top, 12)
            }
        }
        .task(id: "\(bron.versie)|\(Taal.nu.code)") {
            guard let gegevens = try? await bron.deelBron() else { return }
            // Tekenen gebeurt naast het scherm: zo blijft de pagina vlot.
            kaarten = await Task.detached(priority: .utility) {
                ProgressieDeelSoort.allCases.compactMap { soort in
                    guard let inhoud = ProgressieDeelGegevens.maak(soort, gegevens) else { return nil }
                    let groot = ProgressieDeelTekening.teken(inhoud, kaart: gegevens.kaart)
                    return Kaart(soort: soort, beeld: groot.preparingThumbnail(of: CGSize(width: 432, height: 540)) ?? groot)
                }
            }.value
        }
    }
}
