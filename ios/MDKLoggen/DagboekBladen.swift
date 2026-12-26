// De bladen van het Dagboek: één vraag per blad, en "Wat wil je bijhouden?" (nummer 15). Een blad heeft geen knop
// Versturen: een tik telt meteen; tekst en cijfers tellen na 0,8 seconde stilte, bij het verlaten van het vak en bij het
// sluiten. Tikte de klant niets, dan wordt er ook niets bewaard.
import SwiftUI

struct DagboekVraagBlad: View {
    @EnvironmentObject private var navigatie: Navigatie
    @Environment(\.dismiss) private var sluit
    @Environment(\.scenePhase) private var fase
    let vraag: DagboekVraag
    /// De dag van het blad: die verandert niet meer, ook al loopt het buiten middernacht.
    let dag: String
    let vorigGewicht: (datum: String, kg: Double)?
    let bewaar: ([String: String?]) -> Void

    @State private var antwoorden: [String: String]
    @State private var tekst: [String: String] = [:]
    @State private var vuil: Set<String> = []
    @State private var fouten: [String: String] = [:]
    @State private var wekker: Task<Void, Never>?
    @FocusState private var vak: String?

    init(vraag: DagboekVraag, dag: String, antwoorden: [String: String], vorigGewicht: (datum: String, kg: Double)?, bewaar: @escaping ([String: String?]) -> Void) {
        self.vraag = vraag; self.dag = dag; self.vorigGewicht = vorigGewicht; self.bewaar = bewaar
        _antwoorden = State(initialValue: antwoorden)
        var begin: [String: String] = [:]
        for veld in vraag.velden {
            let nu = antwoorden[veld.veld]
            switch veld.soort {
            case .slaap:
                if let minuten = DagboekLees.slaap(nu) { begin["uur"] = String(minuten / 60); begin["min"] = String(format: "%02d", minuten % 60) }
            case .getal, .geheel:
                if let n = DagboekLees.getal(nu) { begin[veld.veld] = Self.inVak(n) }
            case .tekst: begin[veld.veld] = nu ?? ""
            case .schaal, .keuze: break
            }
        }
        _tekst = State(initialValue: begin)
    }
    /// Zoals je het zelf zou typen: met een komma, zonder punt tussen de duizendtallen.
    private static func inVak(_ n: Double) -> String {
        let kaal = DagboekLees.getalTekst((n * 100).rounded() / 100)
        return Taal.nu.engels ? kaal : kaal.replacingOccurrences(of: ".", with: ",")
    }

    private var alleen: Bool { vraag.velden.count == 1 }
    private var zichtbaar: [DagboekVeld] { vraag.velden.filter { $0.geldt(antwoorden) } }
    private func vakken(_ veld: DagboekVeld) -> [String] {
        switch veld.soort {
        case .slaap: return ["uur", "min"]
        case .getal, .geheel, .tekst: return [veld.veld]
        case .schaal, .keuze: return []
        }
    }

    var body: some View {
        DagboekBlad(titel: vraag.bladTitel, klaar: klaar) {
            if !vraag.uitleg.isEmpty { uitleg(vraag.uitleg).padding(.bottom, 12) }
            ForEach(Array(zichtbaar.enumerated()), id: \.element.id) { i, veld in
                onderdeel(veld).padding(.top, i == 0 ? 0 : 20)
            }
        }
        .dagboekSelecteertGetal()
        .task {
            // Het toetsenbord opent mee, zodra het blad staat.
            guard let eerste = vraag.velden.first.flatMap({ vakken($0).first }) else { return }
            try? await Task.sleep(nanoseconds: 350_000_000)
            vak = eerste
        }
        .onChange(of: vak) { oud, nieuw in
            guard let oud, let veld = vraag.velden.first(where: { vakken($0).contains(oud) }), !vakken(veld).contains(nieuw ?? "") else { return }
            bewaarNu(veld)
        }
        .onChange(of: fase) { if fase != .active { for veld in vraag.velden { bewaarNu(veld, stil: true) } } }
        .onDisappear { wekker?.cancel(); for veld in vraag.velden { bewaarNu(veld, stil: true) } }
    }

    // MARK: de onderdelen

    private func uitleg(_ zin: String) -> some View {
        Text(zin).font(.tekst(16)).foregroundStyle(DagboekStijl.dim).fixedSize(horizontal: false, vertical: true)
    }
    private func bij(_ zin: String) -> some View {
        Text(zin).font(.tekst(14)).foregroundStyle(DagboekStijl.dim).fixedSize(horizontal: false, vertical: true).padding(.top, 8)
    }

    @ViewBuilder private func onderdeel(_ veld: DagboekVeld) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            if !veld.kop.isEmpty { Text(veld.kop).font(.tekst(16, .semibold)).foregroundStyle(DagboekStijl.rij).fixedSize(horizontal: false, vertical: true).padding(.bottom, 8).accessibilityAddTraits(.isHeader) }
            if !veld.uitleg.isEmpty { uitleg(veld.uitleg).padding(.bottom, 10) }
            switch veld.soort {
            case .slaap: slaap(veld)
            case .getal, .geheel: getal(veld)
            case .tekst: vrij(veld)
            case .schaal: schaal(veld)
            case .keuze: keuzes(veld)
            }
            if let fout = fouten[veld.veld] { FoutRegel(tekst: fout).padding(.top, 8) }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private func bron(_ sleutel: String, _ veld: DagboekVeld) -> Binding<String> {
        Binding(get: { tekst[sleutel] ?? "" }, set: { nieuw in
            guard nieuw != tekst[sleutel] ?? "" else { return }
            tekst[sleutel] = nieuw
            vuil.insert(veld.veld); fouten[veld.veld] = nil
            wekker?.cancel()
            wekker = Task { try? await Task.sleep(nanoseconds: 800_000_000); if !Task.isCancelled { bewaarNu(veld, stil: true) } }
        })
    }

    @ViewBuilder private func slaap(_ veld: DagboekVeld) -> some View {
        let nu = antwoorden[veld.veld]
        HStack(spacing: 8) {
            DagboekGetalVak(tekst: Binding(get: { tekst["uur"] ?? "" }, set: { nieuw in
                let eerder = tekst["uur"] ?? ""
                bron("uur", veld).wrappedValue = nieuw
                // Na de uren vanzelf naar de minuten: meteen bij 3 tot 9, anders na twee cijfers.
                if nieuw.count > eerder.count, vak == "uur", nieuw.count == 2 || (nieuw.count == 1 && (Int(nieuw) ?? 0) > 2) { vak = "min" }
            }), focus: $vak, vak: "uur", label: t("Slaap"), eenheid: t("uur"), voorbeeld: "7", heel: true, fout: fouten[veld.veld] != nil, lengte: 2)
            DagboekGetalVak(tekst: bron("min", veld), focus: $vak, vak: "min", label: t("Slaap"), eenheid: t("min"), voorbeeld: "10", heel: true, fout: fouten[veld.veld] != nil, lengte: 2)
        }
        if let nu, !DagboekLees.leeg(nu), DagboekLees.slaap(nu) == nil { bij(t("Nu staat er: {tekst}", ["tekst": nu])) }
        Button {
            sluit()
            navigatie.open(.chat)
        } label: {
            Text(t("Staat het in een app? Stuur een schermafbeelding naar je MDK’tje.")).font(.tekst(16)).underline(color: Color(hex: 0x6a6a6a)).foregroundStyle(DagboekStijl.rij)
                .multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true).frame(minHeight: 48, alignment: .leading).contentShape(Rectangle())
        }
        .buttonStyle(.plain).padding(.top, 6)
    }

    @ViewBuilder private func getal(_ veld: DagboekVeld) -> some View {
        DagboekGetalVak(tekst: bron(veld.veld, veld), focus: $vak, vak: veld.veld, label: veld.label, eenheid: veld.eenheid, voorbeeld: veld.voorbeeld, heel: veld.soort == .geheel, fout: fouten[veld.veld] != nil)
        if veld.veld == "gewicht", let vorigGewicht {
            bij(t("Vorige keer, {datum}: {kg} kg", ["datum": DagboekDatum.datum(vorigGewicht.datum), "kg": Opmaak.afgerond(vorigGewicht.kg, decimalen: 2)]))
        }
        if let nu = antwoorden[veld.veld], !DagboekLees.leeg(nu), DagboekLees.getal(nu) == nil { bij(t("Nu staat er: {tekst}", ["tekst": nu])) }
    }

    private func vrij(_ veld: DagboekVeld) -> some View {
        TextField("", text: bron(veld.veld, veld), prompt: Text(veld.voorbeeld).foregroundColor(DagboekStijl.dimmer), axis: .vertical)
            .lineLimit(veld.lang ? 5...10 : 1...4).focused($vak, equals: veld.veld)
            .dagboekVak(minHoogte: veld.lang ? 132 : 52, fout: fouten[veld.veld] != nil)
            .contentShape(Rectangle()).onTapGesture { vak = veld.veld }
            .accessibilityLabel(veld.label)
    }

    private func schaal(_ veld: DagboekVeld) -> some View {
        let nu = DagboekLees.getal(antwoorden[veld.veld]).map { Int($0.rounded()) }
        return VStack(alignment: .leading, spacing: 8) {
            LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 8), count: 5), spacing: 8) {
                ForEach(1...10, id: \.self) { n in
                    DagboekKeuzeKnop(tekst: String(n), gekozen: nu == n, midden: true) { tik(veld, String(n), was: nu == n) }
                        .accessibilityLabel(t("{naam}: {n} van 10", ["naam": vraag.rijNaam, "n": n]))
                }
            }
            HStack { Text("1 = \(veld.laag)"); Spacer(minLength: 12); Text("10 = \(veld.hoog)") }.font(.tekst(14)).foregroundStyle(DagboekStijl.dim)
        }
    }

    @ViewBuilder private func keuzes(_ veld: DagboekVeld) -> some View {
        let nu = antwoorden[veld.veld]?.trimmingCharacters(in: .whitespacesAndNewlines)
        VStack(spacing: 8) {
            ForEach(veld.keuzes, id: \.self) { keuze in DagboekKeuzeKnop(tekst: t(keuze), gekozen: nu == keuze) { tik(veld, keuze, was: nu == keuze) } }
        }
        if let nu, !nu.isEmpty, !veld.keuzes.contains(nu) { bij(t("Nu staat er: {tekst}", ["tekst": nu])) }
    }

    // MARK: bewaren

    /// Een vast antwoord: één tik bewaart het, nog eens tikken haalt het weg. Heeft het blad maar één vraag, dan gaat het
    /// daarna vanzelf dicht.
    private func tik(_ veld: DagboekVeld, _ keuze: String, was: Bool) {
        antwoorden[veld.veld] = was ? nil : keuze
        bewaar([veld.veld: was ? nil : keuze])
        guard alleen, !was else { return }
        Task { try? await Task.sleep(nanoseconds: 260_000_000); sluit() }
    }

    /// Bewaart wat er in de vakken van een veld getypt is. Geeft false als het niet klopt; het vak zegt dan zelf wat je
    /// moet typen (tenzij `stil`: dan wacht de melding tot je het vak verlaat).
    @discardableResult
    private func bewaarNu(_ veld: DagboekVeld, stil: Bool = false) -> Bool {
        guard vuil.contains(veld.veld) else { return fouten[veld.veld] == nil }
        let uit = veld.soort == .slaap ? DagboekInvoer.slaap(veld, uur: tekst["uur"] ?? "", min: tekst["min"] ?? "") : DagboekInvoer.van(veld, tekst: tekst[veld.veld] ?? "")
        switch uit {
        case .fout(let zin):
            if !stil { fouten[veld.veld] = zin }
            return false
        case .waarde(let waarde):
            fouten[veld.veld] = nil; vuil.remove(veld.veld)
            antwoorden[veld.veld] = waarde
            bewaar([veld.veld: waarde])
            return true
        }
    }

    private func klaar() {
        wekker?.cancel()
        let fouteVelden = vraag.velden.filter { !bewaarNu($0) }
        guard let eerste = fouteVelden.first else { sluit(); return }
        vak = vakken(eerste).first
        UIAccessibility.post(notification: .announcement, argument: fouten[eerste.veld] ?? "")
    }
}

/// "Wat wil je bijhouden?": aantikken zet een vraag op de kaart, nog eens tikken haalt ze eraf.
struct DagboekKeuzeBlad: View {
    @Environment(\.dismiss) private var sluit
    @ObservedObject var model: DagboekModel
    @State private var melding: String?

    var body: some View {
        let door = Dictionary(model.kaart.vragen.map { ($0.id, $0.door) }, uniquingKeysWith: { a, _ in a })
        DagboekBlad(titel: t("Wat wil je bijhouden?"), klaar: { sluit() }) {
            ForEach(DagboekVraag.Groep.allCases) { groep in
                let vragen = DagboekVraag.extra.filter { $0.groep == groep && $0.geldtVoor(model.kaart.geslacht) }
                if !vragen.isEmpty {
                    Text(groep.naam).font(.tekst(16, .semibold)).foregroundStyle(DagboekStijl.rij).padding(.top, groep == .hoofd ? 0 : 16).padding(.bottom, 8).accessibilityAddTraits(.isHeader)
                    DagboekVloei(tussen: 8, regel: 8) {
                        ForEach(vragen) { vraag in chip(vraag, aan: door[vraag.id] != nil) }
                    }
                }
            }
            if let zin = model.keuzeFout ?? melding {
                Text(zin).font(.tekst(16)).foregroundStyle(model.keuzeFout != nil ? Kleur.fout : DagboekStijl.dim).fixedSize(horizontal: false, vertical: true).padding(.top, 14)
            }
        }
    }

    private func chip(_ vraag: DagboekVraag, aan: Bool) -> some View {
        Button {
            melding = model.wissel(vraag.id) ? nil : t("Je coach vraagt dit. Het blijft op je kaart staan.")
            if let melding { UIAccessibility.post(notification: .announcement, argument: melding) }
        } label: {
            Text(vraag.naam).font(.tekst(16, .semibold)).foregroundStyle(aan ? Kleur.accent : DagboekStijl.rij).multilineTextAlignment(.leading)
                .padding(.horizontal, 16).padding(.vertical, 8).frame(minHeight: 46)
                .background(DagboekStijl.vlak).clipShape(RoundedRectangle(cornerRadius: 23, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: 23, style: .continuous).stroke(aan ? Kleur.accent : DagboekStijl.vlakRand, lineWidth: aan ? 1.5 : 1))
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain).accessibilityAddTraits(aan ? .isSelected : [])
    }
}
