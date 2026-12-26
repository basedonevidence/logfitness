// Een oefening kiezen: om vandaag te wisselen (nr. 23) of om er een toe te voegen. Bij het wisselen staan de
// oefeningen die erop lijken bovenaan (data/oefening-extra.json, `gelijk`); daaronder zoek je in de volledige lijst.
import SwiftUI

/// Met `huidig` kiest de klant een andere oefening voor vandaag; zonder kiest hij er een om toe te voegen.
struct TrainingOefeningKiezer: View {
    @Environment(\.dismiss) private var sluit
    let lijst: [Oefening]
    let huidig: Oefening?
    let kies: (Oefening) -> Void
    @State private var vraag = ""
    @State private var gelijk: [Oefening] = []
    @State private var treffers: [Oefening] = []
    @FocusState private var zoekt: Bool

    private func zoek() {
        let anderen = huidig.map { h in lijst.filter { $0.id != h.id } } ?? lijst
        let q = vraag.trimmingCharacters(in: .whitespaces)
        let uit: [Oefening]
        if !q.isEmpty { uit = TrainingZoek.zoek(anderen, q) }
        // Zonder zoekvraag: eerst de oefeningen voor dezelfde spiergroep, want daar zit het alternatief meestal.
        else if let huidig { uit = anderen.filter { $0.spiergroep == huidig.spiergroep } + anderen.filter { $0.spiergroep != huidig.spiergroep } }
        else { uit = anderen }
        treffers = Array(uit.prefix(60))
    }

    /// Terwijl je zoekt, maken de voorstellen plaats voor wat je vindt.
    private var toonGelijk: Bool { !gelijk.isEmpty && !zoekt && vraag.isEmpty }

    var body: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: 0) {
                TrainingBladKop(titel: huidig == nil ? t("Oefening toevoegen") : t("Wissel oefening"))
                if let huidig {
                    Text(t("In plaats van {naam}, enkel vandaag.", ["naam": huidig.name_nl])).font(.tekst(16)).foregroundStyle(Kleur.dim)
                        .fixedSize(horizontal: false, vertical: true).padding(.top, 4)
                }
                if toonGelijk {
                    TrainingLabel(tekst: t("Lijkt hierop")).padding(.top, 20)
                    ForEach(gelijk) { rij($0) }
                }
                zoekveld.padding(.top, 20).padding(.bottom, 4)
                if treffers.isEmpty {
                    Text(lijst.isEmpty ? t("De oefeningen laden niet. Kijk je verbinding na en open de training opnieuw.") : t("Niets gevonden. Probeer een ander woord, bijvoorbeeld een spier of een toestel.")).font(.tekst(16)).foregroundStyle(Kleur.dim)
                        .fixedSize(horizontal: false, vertical: true).padding(.vertical, 20)
                }
                ForEach(treffers) { rij($0) }
            }
            .padding(.horizontal, 18).padding(.top, 20).padding(.bottom, 28)
        }
        .scrollDismissesKeyboard(.interactively)
        .onAppear {
            // Alleen wat ook in de lijst staat om te kiezen.
            gelijk = (huidig.flatMap { Oefenlijst.extra.gelijk[$0.id] } ?? []).compactMap { id in lijst.first { $0.id == id } }
            zoek()
        }
        .onChange(of: vraag) { _, _ in zoek() }
    }

    private var zoekveld: some View {
        HStack(spacing: 8) {
            Image(systemName: "magnifyingglass").font(.system(size: 16)).foregroundStyle(Kleur.dim).accessibilityHidden(true)
            TextField("", text: $vraag, prompt: Text(t("Zoek op naam, spier of materiaal")).foregroundColor(TrainingKleur.voorbeeld))
                .font(.tekst(16)).foregroundStyle(Kleur.tekst).tint(Kleur.accent).autocorrectionDisabled().textInputAutocapitalization(.never)
                .submitLabel(.search).focused($zoekt).frame(minHeight: 50).accessibilityLabel(t("Zoek een oefening op naam, spier of materiaal"))
            if !vraag.isEmpty {
                Button { vraag = "" } label: { Image(systemName: "xmark.circle.fill").font(.system(size: 17)).foregroundStyle(Kleur.dim).frame(width: 44, height: 44).contentShape(Rectangle()) }
                    .buttonStyle(.plain).accessibilityLabel(t("Zoekveld leegmaken")).padding(.trailing, -10)
            }
        }
        .padding(.horizontal, 14).modifier(TrainingVakRand(geel: zoekt, dik: zoekt))
    }

    private func rij(_ o: Oefening) -> some View {
        Button { kies(o); sluit() } label: {
            TrainingRij(titel: o.name_nl, regel: TrainingTekst.spieren(o), links: { OefenBeeldje(oefening: o, zijde: 52) }, rechts: { EmptyView() })
        }
        .buttonStyle(.plain).accessibilityLabel([t("{naam} kiezen", ["naam": o.name_nl]), TrainingTekst.spieren(o)].compactMap { $0 }.joined(separator: ", "))
    }
}
