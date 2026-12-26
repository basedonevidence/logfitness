// De portie kiezen van iets nieuws, en de hoeveelheid wijzigen van iets wat er al staat (22/12/2026, nrs. 2, 10 en 25;
// schets "eten", kolom 2). Alle bladen tonen dezelfde kiezer (VoedingHoeveelheid.swift).
import SwiftUI

/// Het portieblad: een tik op de naam van een product.
struct VoedingPortie: View {
    @EnvironmentObject private var sessie: Sessie
    @ObservedObject var model: VoedingModel
    @ObservedObject var flow: VoedingFlow
    let keuze: VoedingKeuze

    @State private var hoeveel: Double
    @State private var bezig = false
    @State private var fout: String?

    init(model: VoedingModel, flow: VoedingFlow, keuze: VoedingKeuze) {
        self.model = model; self.flow = flow; self.keuze = keuze
        _hoeveel = State(initialValue: keuze.basis.start)
    }

    var body: some View {
        let nu = keuze.macro(hoeveel)
        VoedingVenster(titel: keuze.naam, onder: flow.los ? t("Bij je {maaltijd}, {kcal} kcal", ["maaltijd": flow.maaltijd.label.lowercased(), "kcal": VoedingTekst.heel(nu.kcal)]) : VoedingTekst.kcal(nu.kcal), bezig: bezig, sluit: { flow.kruis() }) {
            VoedingHoeveelheidKiezer(basis: keuze.basis, maat: keuze.maat, hoeveel: $hoeveel).padding(.top, 22)
            VoedingMacroRegel(macro: nu, vezels: keuze.vezels).padding(.top, 8)
            if keuze.merk { VoedingStil(tekst: t("Uit Open Food Facts. Kijk de waarden na op het etiket.")).padding(.top, 10) }
            if let fout { VoedingMeldingRegel(tekst: fout).padding(.top, 14) }
            Button(bezig ? t("Bezig…") : flow.los ? t("Toevoegen aan dag") : t("Toevoegen aan maaltijd")) { voegToe() }.buttonStyle(HoofdKnop()).disabled(bezig).padding(.top, 22)
            if flow.los && flow.vanuit == .eten {
                Button(t("Maak een maaltijd")) { flow.opbouw = .init(items: keuze.items(hoeveel)); flow.vraag = ""; flow.naar(.eten) }.buttonStyle(VoedingLinkKnop()).disabled(bezig).padding(.top, 4)
            }
        }
    }

    private func voegToe() {
        let items = keuze.items(hoeveel)
        if flow.voorLijst { flow.naarLijst(items.first); return }
        if flow.opbouw != nil { flow.opbouw?.items.append(contentsOf: items); flow.vraag = ""; flow.naar(.eten); return }
        guard !bezig else { return }
        bezig = true; fout = nil
        let beurt = flow.beurt
        Task {
            defer { bezig = false }
            // Losse producten staan niet in Mijn maaltijden; alleen "Maak een maaltijd" bewaart daar.
            var data: JSON = ["datum": .tekst(model.iso), "maaltijd": .tekst(flow.maaltijd.rawValue), "items": .lijst(items), "photoUrl": nil, "remember": false]
            if let naam = keuze.maaltijdNaam, !naam.isEmpty { data["name"] = .tekst(naam) }
            let (bij, mislukt) = await model.voegToe(rijen: [data], sessie)
            if let mislukt { let zin = t("Opslaan mislukt: {fout}", ["fout": mislukt.localizedDescription]); fout = zin; flow.mislukt(zin, beurt); return }
            flow.klaar(beurt)
            flow.terug.toon(t("Toegevoegd")) { try await model.haalWeg(bij, sessie) }
        }
    }
}

extension VoedingKeuze {
    /// Van een recept uit het kookboek zijn de vezels niet gekend: dan staat er geen "0 g vezels".
    var vezels: Bool { basis.item["source"].tekst != "kookboek" }
}

/// "1,3 g eiwit, 27 g koolhydraten, 0,4 g vet", gecentreerd onder de kiezer.
struct VoedingMacroRegel: View {
    let macro: Macro
    var vezels = true
    var body: some View {
        Text(VoedingTekst.macros(macro, vezels: vezels)).font(.tekst(15)).foregroundStyle(Kleur.dim).multilineTextAlignment(.center).fixedSize(horizontal: false, vertical: true).frame(maxWidth: .infinity)
    }
}

// MARK: een recept uit het kookboek

/// Een recept heeft geen gewicht maar drie porties met vaste waarden.
struct VoedingReceptPortie: View {
    @EnvironmentObject private var sessie: Sessie
    @ObservedObject var model: VoedingModel
    @ObservedObject var flow: VoedingFlow
    let recept: VoedingRecept

    @State private var portie: String
    @State private var bezig = false
    @State private var fout: String?
    @State private var bewaard: String?

    /// `portie`: die van vorige keer, als er een was.
    init(model: VoedingModel, flow: VoedingFlow, recept: VoedingRecept, portie: String?) {
        self.model = model; self.flow = flow; self.recept = recept
        _portie = State(initialValue: portie.flatMap { recept.porties[$0] == nil ? nil : $0 } ?? recept.standaard)
    }

    var body: some View {
        let nu = recept.porties[portie] ?? Macro()
        VoedingVenster(titel: recept.titel, onder: flow.los ? t("Bij je {maaltijd}, {kcal} kcal", ["maaltijd": flow.maaltijd.label.lowercased(), "kcal": VoedingTekst.heel(nu.kcal)]) : VoedingTekst.kcal(nu.kcal), bezig: bezig, sluit: { flow.kruis() }) {
            VoedingPillen(keuzes: recept.namen.map { ($0, VoedingRecept.label($0)) }, gekozen: $portie, naam: t("Portie")).padding(.top, 20)
            Text(VoedingTekst.macros(nu, vezels: false)).font(.tekst(15)).foregroundStyle(Kleur.dim).fixedSize(horizontal: false, vertical: true).padding(.top, 14)
            if let fout { VoedingMeldingRegel(tekst: fout).padding(.top, 14) }
            Button(bezig ? t("Bezig…") : flow.los ? t("Toevoegen aan dag") : t("Toevoegen aan maaltijd")) { voegToe() }.buttonStyle(HoofdKnop()).disabled(bezig).padding(.top, 22)
            // Bewaren kan alleen buiten een maaltijd in opbouw: die bewaart zichzelf als geheel.
            if flow.los {
                Button(bewaard == portie ? t("Bewaard in Mijn maaltijden") : t("Bewaar in Mijn maaltijden")) { Task { await bewaar() } }.buttonStyle(VoedingLinkKnop()).disabled(bezig || bewaard == portie).padding(.top, 4)
            }
        }
        .onChange(of: portie) { fout = nil }
    }

    private func voegToe() {
        guard !bezig else { return }
        do {
            let item = try recept.item(portie)
            if flow.voorLijst { flow.naarLijst(item); return }
            if flow.opbouw != nil { flow.opbouw?.items.append(item); flow.vraag = ""; flow.naar(.eten); return }
            bezig = true; fout = nil
            let beurt = flow.beurt
            Task {
                defer { bezig = false }
                let data: JSON = ["datum": .tekst(model.iso), "maaltijd": .tekst(flow.maaltijd.rawValue), "items": [item], "photoUrl": nil, "remember": false]
                let (bij, mislukt) = await model.voegToe(rijen: [data], sessie)
                if let mislukt { let zin = t("Opslaan mislukt: {fout}", ["fout": mislukt.localizedDescription]); fout = zin; flow.mislukt(zin, beurt); return }
                flow.klaar(beurt)
                flow.terug.toon(t("Toegevoegd")) { try await model.haalWeg(bij, sessie) }
            }
        } catch { fout = error.localizedDescription }
    }

    private func bewaar() async {
        guard !bezig, bewaard != portie else { return }
        bezig = true; fout = nil
        defer { bezig = false }
        let deze = portie
        do {
            let maaltijd = try recept.maaltijd(deze)
            try await VoedingNet.bewaarMaaltijd(naam: maaltijd["name"].tekst, items: maaltijd["items"].lijst, sessie)
            bewaard = deze
        } catch { fout = error.localizedDescription }
    }
}

// MARK: iets wat er al staat

/// Een tik op een gelogd product: de hoeveelheid wijzigen, of het product verwijderen. De rij blijft dezelfde rij.
struct VoedingBewerkBlad: View {
    @EnvironmentObject private var sessie: Sessie
    @Environment(\.dismiss) private var sluit
    @ObservedObject var model: VoedingModel
    let regel: VoedingRegel
    /// "Verwijderen": het blad gaat dicht en de pagina verwijdert (met "Zet terug", of met een vraag bij een foto).
    let verwijder: () -> Void

    private let keuze: VoedingKeuze
    @State private var hoeveel: Double
    @State private var bezig = false
    @State private var fout: String?
    @State private var hoogte: CGFloat = 360

    init(model: VoedingModel, regel: VoedingRegel, verwijder: @escaping () -> Void) {
        self.model = model; self.regel = regel; self.verwijder = verwijder
        let keuze = VoedingKeuze(item: regel.item)
        self.keuze = keuze
        _hoeveel = State(initialValue: keuze.basis.start)
    }

    var body: some View {
        let nu = keuze.macro(hoeveel)
        VoedingVenster(titel: keuze.naam, onder: t("Bij je {maaltijd}, {kcal} kcal", ["maaltijd": regel.maaltijd.label.lowercased(), "kcal": VoedingTekst.heel(nu.kcal)]), hoogte: $hoogte, bezig: bezig, sluit: { sluit() }) {
            VoedingHoeveelheidKiezer(basis: keuze.basis, maat: keuze.maat, hoeveel: $hoeveel).padding(.top, 22)
            VoedingMacroRegel(macro: nu, vezels: keuze.vezels).padding(.top, 8)
            if let fout { VoedingMeldingRegel(tekst: fout).padding(.top, 14) }
            Button(bezig ? t("Bezig…") : t("Bewaren")) { Task { await bewaar() } }.buttonStyle(HoofdKnop()).disabled(bezig).padding(.top, 22)
            Button(regel.fotoId == nil || regel.wacht ? t("Verwijderen") : t("Maaltijd en foto verwijderen")) { sluit(); verwijder() }.buttonStyle(VoedingLinkKnop()).disabled(bezig).padding(.top, 4)
        }
        .presentationDetents([.height(hoogte), .large]).presentationDragIndicator(.visible)
        .presentationBackground(VoedingKleur.blad).presentationCornerRadius(22)
    }

    private func bewaar() async {
        // Niets gewijzigd: er hoeft niets naar de server.
        guard abs(hoeveel - keuze.basis.start) > 1e-9, let nieuw = keuze.items(hoeveel).first else { sluit(); return }
        bezig = true; fout = nil
        defer { bezig = false }
        do { try await model.wijzig(regel, nieuw: nieuw, sessie); model.netToegevoegd = regel.maaltijd; sluit() }
        catch where Wachtrij.isGeenVerbinding(error) { fout = t("Geen verbinding. Wijzigen kan zodra je weer verbinding hebt.") }
        catch { fout = t("Opslaan mislukt: {fout}", ["fout": error.localizedDescription]) }
    }
}
