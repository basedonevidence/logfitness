// Het Dagboek als één kaart per dag (nummers 15, 14 en 24): je tikt hoe je je voelt en je bent klaar, al de rest mag. Er is
// geen knop Versturen: elk antwoord bewaart vanzelf, ook zonder verbinding (DagboekModel.swift). Bovenaan de laatste zeven
// dagen; een tik op de datum kiest een andere dag.
import SwiftUI

/// De kaart van een dag. Zonder argument: vandaag (route `.checkIn`). Met een datum: geopend vanuit "Eerdere dagen".
struct DagboekScherm: View {
    @EnvironmentObject private var sessie: Sessie
    @EnvironmentObject private var navigatie: Navigatie
    @Environment(\.dismiss) private var terug
    @Environment(\.naarVandaag) private var naarVandaag
    @Environment(\.dynamicTypeSize) private var letters
    @ObservedObject private var wachtrij = Wachtrij.gedeeld
    @StateObject private var model: DagboekModel
    @State private var blad: Blad?
    @State private var lid = false
    private let uitOverzicht: Bool

    private enum Blad: Identifiable {
        case vraag(String), keuzes, dag
        var id: String {
            switch self {
            case .vraag(let id): return "vraag-\(id)"
            case .keuzes: return "keuzes"
            case .dag: return "dag"
            }
        }
    }

    init(datum: String? = nil) {
        uitOverzicht = datum != nil
        _model = StateObject(wrappedValue: DagboekModel(datum: datum))
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 0) {
                PaginaKop(titel: t("Dagboek"), terug: uitOverzicht ? t("Eerdere dagen") : nil, maat: 52)
                AansluitenStand(standVan: model.standVan).padding(.top, 8)
                dagRegel
                week.padding(.top, 8).padding(.bottom, 14)
                if let fout = model.ladenFout { laadFout(fout).padding(.bottom, 9) } else if let concept = model.concept { conceptVraag(concept).padding(.bottom, 9) }
                gevoel
                rijen.padding(.top, 9)
                voet.padding(.top, 8)
                if lid { KompasAdvies(deel: .dagboek).padding(.top, 14) }
            }
            .padding(.horizontal, 16).padding(.top, uitOverzicht ? 4 : 18).padding(.bottom, 28)
        }
        .pagina()
        .task {
            lid = KompasLid.laatst(sessie)
            await model.laad(sessie)
            async let keuzes: Void = model.laadKeuzes(sessie)
            async let concept: Void = model.zoekConcept(sessie)
            lid = await KompasLid.lees(sessie)
            _ = await (keuzes, concept)
        }
        .onAppear { model.dicht = false }
        .onDisappear { model.dicht = true }
        .naVersturen([Wachtrij.dagboek, "daily_logs"]) { model.verstuurd() }
        .onReceive(NotificationCenter.default.publisher(for: .verbindingVerversen)) { _ in Task { await model.laad(sessie) } }
        .onReceive(NotificationCenter.default.publisher(for: UIApplication.willEnterForegroundNotification)) { _ in Task { await model.terugInBeeld(sessie) } }
        .onChange(of: model.dag) { blad = nil }
        .sheet(item: $blad) { soort in
            switch soort {
            case .vraag(let id):
                if let vraag = DagboekVraag.met(id) {
                    let dag = model.dag
                    DagboekVraagBlad(vraag: vraag, dag: dag, antwoorden: model.kaart.dag, vorigGewicht: model.gewichtVerborgen ? nil : model.kaart.vorigGewicht) { model.zet($0, op: dag) }
                }
            case .keuzes: DagboekKeuzeBlad(model: model)
            case .dag: DagboekDagBlad(iso: model.dag, tot: model.vandaag) { dag in Task { await model.kies(dag, sessie) } }
            }
        }
    }

    // MARK: de dag

    private var dagRegel: some View {
        ViewThatFits(in: .horizontal) {
            HStack(spacing: 12) { datum; Spacer(minLength: 0); eerder }
            VStack(alignment: .leading, spacing: 0) { datum; eerder }
        }
    }
    private var datum: some View {
        Button { blad = .dag } label: {
            HStack(spacing: 7) {
                Text(DagboekDatum.voluit(model.dag)).font(.tekst(16)).foregroundStyle(DagboekStijl.dim).multilineTextAlignment(.leading)
                Image(systemName: "chevron.down").font(.tekst(13, .semibold)).foregroundStyle(DagboekStijl.dimmer).accessibilityHidden(true)
            }
            .frame(minHeight: 44).contentShape(Rectangle())
        }
        .buttonStyle(.plain).accessibilityHint(t("Kies een andere dag"))
    }
    private var eerder: some View {
        Button { if uitOverzicht { terug() } else { navigatie.open(.dagboek) } } label: {
            HStack(spacing: 6) {
                Text(t("Eerdere dagen")).font(.tekst(16, .semibold))
                Image(systemName: "chevron.right").font(.tekst(13, .semibold)).accessibilityHidden(true)
            }
            .foregroundStyle(DagboekStijl.rij).frame(minHeight: 44).contentShape(Rectangle())
        }
        .buttonStyle(.plain).fixedSize()
    }

    /// De laatste zeven dagen: vol = ingevuld, gele rand = vandaag, een ring errond = de dag die je bekijkt.
    private var week: some View {
        HStack(spacing: 0) {
            ForEach(model.kaart.week) { bol in
                let nu = bol.datum == model.vandaag, open = bol.datum == model.dag
                Button { Task { await model.kies(bol.datum, sessie) } } label: {
                    VStack(spacing: 4) {
                        Text(DagboekDatum.weekdag(bol.datum)).font(.tekst(13)).foregroundStyle(DagboekStijl.dim).lineLimit(1).fixedSize()
                        Text(DagboekDatum.dagNummer(bol.datum)).font(.tekst(15, bol.ingevuld ? .semibold : .regular)).lineLimit(1).minimumScaleFactor(0.6)
                            .foregroundStyle(bol.ingevuld ? DagboekStijl.opGeel : DagboekStijl.rij)
                            .frame(width: 38, height: 38)
                            .background(Circle().fill(bol.ingevuld ? Kleur.accent : .clear))
                            .overlay(Circle().strokeBorder(bol.ingevuld || nu ? Kleur.accent : DagboekStijl.vlakRand, lineWidth: 1.5))
                            .overlay { if open && model.dag != model.vandaag { Circle().stroke(DagboekStijl.rij, lineWidth: 2).padding(-4) } }
                    }
                    .frame(maxWidth: .infinity, minHeight: 60).contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel(bol.ingevuld ? t("{dag}, ingevuld", ["dag": DagboekDatum.voluit(bol.datum)]) : t("{dag}, nog niet ingevuld", ["dag": DagboekDatum.voluit(bol.datum)]))
                .accessibilityAddTraits(open ? .isSelected : [])
            }
        }
        .dynamicTypeSize(...DynamicTypeSize.xxLarge)
        .animation(.easeOut(duration: 0.2), value: model.kaart.week)
        .accessibilityElement(children: .contain).accessibilityLabel(t("De laatste zeven dagen"))
    }

    // MARK: hoe voel je je

    private var gevoel: some View {
        let nu = DagboekStand.van(model.kaart.dag["energie"])
        return VStack(alignment: .leading, spacing: 12) {
            Text(model.dag == model.vandaag ? t("Hoe voel je je vandaag?") : t("Hoe voelde je je die dag?"))
                .font(.tekst(20, .semibold)).foregroundStyle(Kleur.tekst).fixedSize(horizontal: false, vertical: true).accessibilityAddTraits(.isHeader)
            if letters.isAccessibilitySize {
                VStack(spacing: 8) { ForEach(DagboekStand.alle) { stand in gevoelRij(stand, nu) } }
            } else {
                HStack(spacing: 4) { ForEach(DagboekStand.alle) { stand in gevoelKnop(stand, nu) } }
            }
            standRegel(ingevuld: nu != nil)
        }
        .padding(.horizontal, 16).padding(.top, 12).padding(.bottom, 14)
        .frame(maxWidth: .infinity, alignment: .leading).kaart()
        .animation(.easeOut(duration: 0.18), value: nu)
        .sensoryFeedback(.selection, trigger: nu)
    }

    private func gevoelKnop(_ stand: DagboekStand, _ nu: Int?) -> some View {
        let gekozen = nu == stand.waarde
        return Button { kies(stand, nu) } label: {
            VStack(spacing: 6) {
                DagboekFiguur(stand: stand.figuur, grootte: 42, beweegt: gekozen)
                Text(stand.naam).font(.tekst(13, gekozen ? .semibold : .regular)).foregroundStyle(gekozen ? Kleur.tekst : Color(hex: 0xd8d8d8)).lineLimit(1).minimumScaleFactor(0.75)
            }
            .padding(.bottom, 9).padding(.horizontal, 1)
            .frame(maxWidth: .infinity, minHeight: 92, alignment: .bottom)
            .background(gekozen ? Kleur.accent.opacity(0.11) : DagboekStijl.vlak)
            .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).stroke(gekozen ? Kleur.accent : Color(hex: 0x303030), lineWidth: gekozen ? 2 : 1))
            .opacity(nu == nil || gekozen ? 1 : 0.45)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain).accessibilityLabel(stand.naam).accessibilityAddTraits(gekozen ? .isSelected : [])
    }
    /// Bij heel grote letters staan de vijf standen onder elkaar.
    private func gevoelRij(_ stand: DagboekStand, _ nu: Int?) -> some View {
        let gekozen = nu == stand.waarde
        return Button { kies(stand, nu) } label: {
            HStack(spacing: 14) {
                DagboekFiguur(stand: stand.figuur, grootte: 42, beweegt: gekozen)
                Text(stand.naam).font(.tekst(16, .semibold)).foregroundStyle(gekozen ? Kleur.tekst : DagboekStijl.rij).frame(maxWidth: .infinity, alignment: .leading)
            }
            .padding(.horizontal, 12).padding(.vertical, 8).background(gekozen ? Kleur.accent.opacity(0.11) : DagboekStijl.vlak)
            .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).stroke(gekozen ? Kleur.accent : Color(hex: 0x303030), lineWidth: gekozen ? 2 : 1))
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain).accessibilityLabel(stand.naam).accessibilityAddTraits(gekozen ? .isSelected : [])
    }

    private func kies(_ stand: DagboekStand, _ nu: Int?) {
        guard nu != stand.waarde else { return }
        model.zet(["energie": String(stand.waarde)])
        UIAccessibility.post(notification: .announcement, argument: t("Bewaard. De rest mag, maar moet niet."))
    }

    /// Wat er met je antwoorden gebeurde: bewaard, nog op dit toestel, of een fout die zegt wat je kunt doen.
    @ViewBuilder private func standRegel(ingevuld: Bool) -> some View {
        // Na het herstarten van de app is er nog niets gebeurd, maar kan er wel nog iets wachten: dan zegt de regel dat.
        let wacht = model.stand == .stil && !wachtrij.wachtend(Wachtrij.dagboek, dag: model.dag).isEmpty
        switch wacht ? DagboekModel.Stand.toestel : model.stand {
        case .fout(let zin): FoutRegel(tekst: zin)
        case .toestel: regel("iphone", t("Bewaard op je toestel. Vertrekt vanzelf als je weer verbinding hebt."))
        case .straks: regel("iphone", t("Bewaard op je toestel. We proberen het zo opnieuw."))
        case .bewaard: regel("checkmark.circle", ingevuld ? t("Bewaard. De rest mag, maar moet niet.") : t("Bewaard."))
        case .stil:
            if ingevuld { regel("checkmark.circle", t("Bewaard. De rest mag, maar moet niet.")) }
            else { Text(t("Eén tik en je bent klaar. De rest mag.")).font(.tekst(16)).foregroundStyle(DagboekStijl.dim).fixedSize(horizontal: false, vertical: true) }
        }
    }
    private func regel(_ teken: String, _ zin: String) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 10) {
            Image(systemName: teken).font(.tekst(18)).foregroundStyle(Kleur.accent).accessibilityHidden(true)
            Text(zin).font(.tekst(16)).foregroundStyle(DagboekStijl.rij).fixedSize(horizontal: false, vertical: true)
        }
        .transition(.opacity)
    }

    // MARK: de rijen

    private var rijen: some View {
        let kaart = model.kaart, onbekend = model.laden && kaart.afgeleid
        let alle = DagboekVraag.vaste.map { DagboekRij($0, kaart: kaart, gewichtVerborgen: model.gewichtVerborgen) }
            + kaart.extraRijen.map { DagboekRij($0.vraag, door: $0.door, kaart: kaart) }
            + [DagboekRij(DagboekVraag.coach, kaart: kaart)]
        return VStack(spacing: 0) {
            ForEach(alle) { rij in
                Button { blad = .vraag(rij.id) } label: {
                    // Zolang we niet weten of er al iets staat, vragen we ook niet om het in te vullen.
                    DagboekKaartRij(naam: rij.vraag.rijNaam, onder: rij.onder, eigenTekst: rij.eigenTekst, waarde: rij.waarde, vulIn: onbekend ? "" : rij.vulIn, laatste: rij.id == DagboekVraag.coachId)
                }
                .buttonStyle(.plain)
            }
        }
        .padding(.horizontal, 16).padding(.vertical, 1).kaart()
        .animation(.easeOut(duration: 0.2), value: kaart.vragen)
    }

    private var voet: some View {
        ViewThatFits(in: .horizontal) {
            HStack(spacing: 12) { toevoegen; Spacer(minLength: 0); klaarKnop.fixedSize(horizontal: true, vertical: false) }
            VStack(alignment: .leading, spacing: 8) { toevoegen; klaarKnop }
        }
    }
    private var toevoegen: some View { DagboekLink(tekst: t("+ Iets toevoegen")) { blad = .keuzes } .accessibilityLabel(t("Iets toevoegen")) }
    private var klaarKnop: some View {
        Button {
            navigatie.paden[navigatie.tab] = NavigationPath()
            naarVandaag?()
        } label: {
            Text(t("Klaar")).font(.tekst(16, .bold)).foregroundStyle(DagboekStijl.opGeel)
                .padding(.horizontal, 18).padding(.vertical, 8).frame(minWidth: 124, maxWidth: .infinity, minHeight: 46)
                .background(Kleur.accent).clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous)).contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }

    /// Iets van versie 1.0 dat nooit verstuurd is: één keer vragen.
    private func conceptVraag(_ concept: DagboekModel.Concept) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            Text(t("Op {dag} vulde je iets in dat nooit verstuurd is. Wil je het bewaren?", ["dag": DagboekDatum.metWeekdag(concept.dag)]))
                .font(.tekst(16)).foregroundStyle(DagboekStijl.rij).fixedSize(horizontal: false, vertical: true)
            HStack(spacing: 8) {
                Button(t("Bewaren")) { Task { await model.beslisConcept(bewaren: true, sessie) } }.buttonStyle(DagboekStilleKnop(maat: 16))
                Button(t("Weggooien")) { Task { await model.beslisConcept(bewaren: false, sessie) } }.buttonStyle(DagboekStilleKnop(maat: 16))
            }
        }
        .padding(16).kaart()
    }

    private func laadFout(_ zin: String) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            Text(zin).font(.tekst(16)).foregroundStyle(DagboekStijl.rij).fixedSize(horizontal: false, vertical: true)
            Button(model.laden ? t("Bezig…") : t("Opnieuw proberen")) { Task { await model.laad(sessie) } }.buttonStyle(DagboekStilleKnop()).disabled(model.laden)
        }
        .padding(16).kaart()
    }
}
