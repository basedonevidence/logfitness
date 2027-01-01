// Wat onder de vier kaarten van Progressie staat (gevraagd door Max op 23/12/2026): één lijn van begin tot nu, de figuur met
// je spieren en je drie deelkaarten. Elk deel laadt apart. Het zijn extra's: lukt er een niet, dan blijft dat deel weg.
import SwiftUI

// MARK: van begin tot nu

struct ProgressieVanBegin: View {
    @ObservedObject var bron: ProgressieBron
    @State private var lijnen: [Soort: [PLang]] = [:]
    @State private var keuze: Soort?
    @State private var schemas: [PKalender.Zoekbaar] = []
    @State private var oefeningen: [PKalender.Zoekbaar] = []
    /// Het zoekveld kreeg de aandacht: de pagina mag het naar boven rollen, zodat de voorstellen boven het toetsenbord staan.
    let zoekt: () -> Void
    static let zoekPlek = "zoek-oefening-of-programma"

    enum Soort: CaseIterable {
        // Eerst je totale volume en je trainingen (schets van Max, 26/12/2026), dan pas je gewicht.
        case volume, trainingen, gewicht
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
            let kanZoeken = !schemas.isEmpty || !oefeningen.isEmpty
            if soort != nil || kanZoeken { ProgressieKopje(t("Van begin tot nu")) }
            if let soort, let lijn = lijnen[soort], let eerste = lijn.first {
                ProgressieKeuzes(opties: er.map { ($0, $0.naam) }, keuze: soort, label: t("Wat je wil zien")) { keuze = $0 }.padding(.top, 10)
                ProgressieLijnen(reeksen: [.init(id: soort.naam, naam: soort.naam, kleur: Kleur.accent, waarden: lijn.map(\.waarde))], bij: lijn.map { ProgressieTekst.kort($0.datum) },
                                 eenheid: soort.eenheid, label: "\(soort.naam), \(t("Van begin tot nu"))", links: ProgressieTekst.datum(eerste.datum), rechts: t("vandaag"),
                                 vanNul: soort != .gewicht, verbind: true, schrijf: soort.tekst)
                    .id(soort)
            }
            if kanZoeken { ProgressieZoek(bron: bron, schemas: schemas, oefeningen: oefeningen, begint: zoekt).padding(.top, 16).id(Self.zoekPlek) }
        }
        .task(id: bron.versie) {
            if let reeks = try? await bron.reeks("gewicht", heel: true) { lijnen[.gewicht] = PRekenen.langGewicht(reeks, vandaag: bron.vandaag) }
            if let rijen = try? await bron.trainingen() {
                let lang = PRekenen.langTraining(rijen, vandaag: bron.vandaag)
                lijnen[.volume] = lang.volume; lijnen[.trainingen] = lang.aantal
                oefeningen = PRekenen.overzicht(PRekenen.sessiesPerOefening(rijen), vandaag: bron.vandaag).map { .init(soort: .oefening, sleutel: $0.sleutel, naam: $0.naam, laatste: $0.laatste) }
                if let programmas = try? await bron.programmas() { schemas = PKalender.programmas(rijen, programmas, vandaag: bron.vandaag) }
            }
        }
    }
}

/// Typ een oefening ("bench") en je opent haar blad; typ een programma en zijn lijn staat eronder. Zonder tekst staan er
/// voorstellen: waar je het laatst mee trainde.
private struct ProgressieZoek: View {
    @ObservedObject var bron: ProgressieBron
    let schemas: [PKalender.Zoekbaar]
    let oefeningen: [PKalender.Zoekbaar]
    let begint: () -> Void
    @State private var tekst = ""
    @State private var open: ProgressieOefening?
    @State private var lijn: Lijn?
    @FocusState private var zoekt: Bool

    private struct Lijn { let programma: PKalender.Zoekbaar; let sets: Bool; let punten: [PPunt] }
    private static let hoogstens = 6
    private var voorstellen: [PKalender.Zoekbaar] {
        let leeg = tekst.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
        return Array((leeg ? Array(schemas.prefix(2)) + oefeningen : PKalender.zoek(schemas + oefeningen, tekst)).prefix(Self.hoogstens))
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            veld
            if zoekt { lijst.transition(.opacity) }
            if let lijn { programma(lijn).transition(.opacity) }
        }
        .animation(.easeOut(duration: 0.2), value: zoekt)
        .onChange(of: zoekt) { _, nu in if nu { begint() } }
        .sheet(item: $open) { ProgressieOefenBlad(oefening: $0, bron: bron) }
    }
    private var veld: some View {
        HStack(spacing: 8) {
            Image(systemName: "magnifyingglass").font(.system(size: 16)).foregroundStyle(Kleur.dim).accessibilityHidden(true)
            TextField("", text: $tekst, prompt: Text(t("Zoek een oefening of programma")).foregroundColor(TrainingKleur.voorbeeld))
                .font(.tekst(16)).foregroundStyle(Kleur.tekst).tint(Kleur.accent).autocorrectionDisabled().textInputAutocapitalization(.never)
                .submitLabel(.search).focused($zoekt).frame(minHeight: 50).accessibilityLabel(t("Zoek een oefening of programma"))
                .onSubmit { if !tekst.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty, let eerste = voorstellen.first { kies(eerste) } }
            if zoekt || !tekst.isEmpty {
                Button { tekst = ""; zoekt = false } label: { Image(systemName: "xmark.circle.fill").font(.system(size: 17)).foregroundStyle(Kleur.dim).frame(width: 44, height: 44).contentShape(Rectangle()) }
                    .buttonStyle(.plain).accessibilityLabel(t("Sluiten")).padding(.trailing, -10)
            }
        }
        .padding(.horizontal, 14).modifier(TrainingVakRand(geel: zoekt, dik: zoekt))
    }
    @ViewBuilder private var lijst: some View {
        let gevonden = voorstellen
        if gevonden.isEmpty { ProgressieStil(tekst: t("Niets gevonden.")) } else {
            ProgressieVak {
                ForEach(gevonden) { item in
                    ProgressieRij(titel: item.naam, zin: "\(item.soort == .programma ? t("Programma") : t("Oefening")), \(ProgressieTekst.datum(item.laatste))", laatste: item == gevonden.last) { kies(item) }
                }
            }
        }
    }
    private func kies(_ item: PKalender.Zoekbaar) {
        tekst = ""; zoekt = false
        if item.soort == .oefening { open = ProgressieOefening(id: item.sleutel, naam: item.naam); return }
        Task {
            guard let rijen = try? await bron.trainingen() else { return }
            let nieuw = PKalender.programmaLijn(rijen, id: item.sleutel, vandaag: bron.vandaag)
            withAnimation(.easeOut(duration: 0.2)) { lijn = Lijn(programma: item, sets: nieuw.sets, punten: nieuw.punten) }
        }
    }
    @ViewBuilder private func programma(_ lijn: Lijn) -> some View {
        let naam = lijn.programma.naam, eenheid = lijn.sets ? t("sets per week") : t("kg per week"), sets = lijn.sets
        HStack(spacing: 8) {
            Text(naam).font(.tekst(17, .semibold)).foregroundStyle(Kleur.tekst).fixedSize(horizontal: false, vertical: true).frame(maxWidth: .infinity, alignment: .leading).accessibilityAddTraits(.isHeader)
            Button { withAnimation(.easeOut(duration: 0.2)) { self.lijn = nil } } label: { Image(systemName: "xmark").font(.system(size: 17, weight: .medium)).foregroundStyle(Kleur.dim).frame(width: 44, height: 44).contentShape(Rectangle()) }
                .buttonStyle(.plain).accessibilityLabel(t("Sluiten"))
        }
        .padding(.top, 6)
        if lijn.punten.count < 2 { ProgressieStil(tekst: t("Na twee weken trainen staat hier je lijn.")) } else {
            ProgressieLijnen(reeksen: [.init(id: "programma", naam: naam, kleur: Kleur.accent, waarden: lijn.punten.map(\.waarde))], bij: lijn.punten.map { t("week van {datum}", ["datum": ProgressieTekst.kort($0.datum)]) },
                             eenheid: eenheid, label: "\(naam), \(eenheid)", links: ProgressieTekst.datum(lijn.punten[0].datum), rechts: ProgressieTekst.datum(lijn.punten[lijn.punten.count - 1].datum),
                             verbind: true) { sets ? t("{n} sets", ["n": ProgressieTekst.heel($0)]) : "\(ProgressieTekst.heel($0)) kg" }
                .id(lijn.programma.id)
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
