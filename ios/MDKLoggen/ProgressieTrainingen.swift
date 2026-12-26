// Vorige trainingen, onder Kracht (nr. 16): alle trainingen per maand, en elke training met al haar sets.
import SwiftUI

struct ProgressieTrainingenScherm: View {
    @EnvironmentObject private var navigatie: Navigatie
    @ObservedObject var bron: ProgressieBron

    var body: some View {
        ProgressieVel(titel: t("Vorige trainingen"), terug: t("Kracht"), bron: bron) {
            ProgressieLader(bron, haal: { PRekenen.trainingenPerMaand(try await bron.trainingen()) }) { maanden in
                if maanden.isEmpty { ProgressieLeeg(zin: t("Na je eerste training zie je hier hoe je sterker wordt."), knop: t("Naar je training")) { navigatie.ga(.training) } }
                LazyVStack(alignment: .leading, spacing: 0) {
                    ForEach(maanden, id: \.maand) { groep in
                        ProgressieKopje(DagboekToon.hoofdletter(PDag.maand(groep.maand, vandaag: bron.vandaag)))
                        ProgressieVak {
                            ForEach(groep.trainingen) { r in
                                ProgressieRij(titel: r.naam.isEmpty ? t("Training") : r.naam, onder: Self.regel(r), laatste: r.id == groep.trainingen.last?.id) { navigatie.toon(ProgressiePagina.eenTraining(r.id)) }
                            }
                        }
                        .padding(.top, 8)
                    }
                }
            }
        }
    }

    /// "18 december, 16 sets, 5.240 kg".
    static func regel(_ r: PTraining) -> String {
        [ProgressieTekst.datumVooraan(r.datum), r.sets > 0 ? PRekenen.setsTekst(Double(r.sets)) : "", r.volume > 0 ? "\(ProgressieTekst.heel(r.volume)) kg" : ""].filter { !$0.isEmpty }.joined(separator: ", ")
    }
}

struct ProgressieEenTrainingScherm: View {
    @Environment(\.dismiss) private var sluit
    let id: String
    @ObservedObject var bron: ProgressieBron
    @State private var naam: String?

    var body: some View {
        ProgressieVel(titel: naam ?? t("Training"), terug: t("Vorige trainingen"), bron: bron) {
            ProgressieLader(bron, haal: haal) { rij in
                if let rij, let r = PRekenen.trainingenPerMaand([rij]).first?.trainingen.first { inhoud(rij, r) }
                else { ProgressieLeeg(zin: t("Deze training staat niet meer in je lijst."), knop: t("Vorige trainingen")) { sluit() } }
            }
        }
    }
    private func haal() async throws -> JSON? {
        let rij = try await bron.trainingen().first { ($0["id"].idTekst ?? PRekenen.datumVan($0)) == id }
        if let rij { let eigen = PRekenen.trainingNaam(rij); naam = eigen.isEmpty ? nil : eigen }
        return rij
    }

    @ViewBuilder private func inhoud(_ rij: JSON, _ r: PTraining) -> some View {
        let oefeningen = PRekenen.trainingInhoud(rij)
        Text(ProgressieTrainingenScherm.regel(r)).font(.tekst(16)).foregroundStyle(DagboekStijl.dim).fixedSize(horizontal: false, vertical: true).padding(.top, 6)
        if oefeningen.isEmpty { ProgressieStil(tekst: t("Van deze training staan er geen sets.")) }
        ForEach(oefeningen) { ProgressieSets(deel: $0).padding(.top, 14) }
    }
}

/// Eén oefening van een training, met elke set. Een kolom die nergens ingevuld is (kilo's bij lichaamsgewicht), staat er niet.
private struct ProgressieSets: View {
    let deel: PTrainingDeel
    private var metKg: Bool { deel.sets.contains { ($0.kg ?? 0) > 0 } }
    private var metZwaar: Bool { deel.sets.contains { $0.zwaar != nil } }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Text(deel.naam.isEmpty ? t("Oefening") : deel.naam).font(.tekst(17, .semibold)).foregroundStyle(Kleur.tekst).accessibilityAddTraits(.isHeader)
            if !deel.van.isEmpty { bij(t("In plaats van {oefening}", ["oefening": deel.van])) }
            if deel.extra { bij(t("Zelf toegevoegd")) }
            Grid(alignment: .trailing, horizontalSpacing: 12, verticalSpacing: 0) {
                if !deel.cardio {
                    GridRow {
                        Text(t("Set")).gridColumnAlignment(.leading)
                        Text(t("Herhalingen")).frame(maxWidth: .infinity, alignment: .trailing)
                        if metKg { Text(t("Kg")).frame(maxWidth: .infinity, alignment: .trailing) }
                        if metZwaar { Text(t("Hoe zwaar")).frame(maxWidth: .infinity, alignment: .trailing) }
                    }
                    .font(.tekst(14)).foregroundStyle(DagboekStijl.dim).padding(.vertical, 8).accessibilityHidden(true)
                }
                ForEach(deel.sets) { set in
                    Rectangle().fill(DagboekStijl.lijn).frame(height: 1).gridCellColumns(4).gridCellUnsizedAxes(.horizontal)
                    GridRow {
                        Text("\(set.id)").foregroundStyle(DagboekStijl.dim).gridColumnAlignment(.leading)
                        if deel.cardio {
                            Text(cardio(set)).frame(maxWidth: .infinity, alignment: .trailing)
                            if metZwaar { Text(set.zwaar.map { t("Hoe zwaar: {n}", ["n": PRekenen.nl($0)]) } ?? "").frame(maxWidth: .infinity, alignment: .trailing) }
                        } else {
                            Text(getal(set.reps)).frame(maxWidth: .infinity, alignment: .trailing)
                            if metKg { Text(getal(set.kg)).frame(maxWidth: .infinity, alignment: .trailing) }
                            if metZwaar { Text(getal(set.zwaar)).frame(maxWidth: .infinity, alignment: .trailing) }
                        }
                    }
                    .font(.tekst(16)).foregroundStyle(Kleur.tekst).monospacedDigit().padding(.vertical, 11)
                    .accessibilityElement(children: .ignore).accessibilityLabel(voorlezen(set))
                }
            }
            ForEach(deel.notities, id: \.self) { bij($0).padding(.bottom, 8) }
        }
        .fixedSize(horizontal: false, vertical: true)
        .padding(.horizontal, 16).padding(.top, 14).padding(.bottom, 6).frame(maxWidth: .infinity, alignment: .leading).kaart()
    }
    private func bij(_ tekst: String) -> some View { Text(tekst).font(.tekst(14)).foregroundStyle(DagboekStijl.dim).lineSpacing(2).padding(.top, 2) }
    private func getal(_ n: Double?) -> String { n.map { PRekenen.nl($0) } ?? "" }
    private func cardio(_ set: PTrainingDeel.Set) -> String { t("{n} min", ["n": PRekenen.nl(set.minuten ?? 0)]) + (set.km.map { $0 > 0 ? ", \(PRekenen.nl($0)) km" : "" } ?? "") }
    private func voorlezen(_ set: PTrainingDeel.Set) -> String {
        var delen = [t("Set {n}", ["n": set.id])]
        if deel.cardio { delen.append(cardio(set)) } else {
            if let reps = set.reps { delen.append(meervoud(Int(reps), "1 herhaling", "{n} herhalingen")) }
            if let kg = set.kg, kg > 0 { delen.append("\(PRekenen.nl(kg)) kg") }
        }
        if let zwaar = set.zwaar { delen.append(t("Hoe zwaar: {n}", ["n": PRekenen.nl(zwaar)])) }
        return delen.joined(separator: ", ")
    }
}
