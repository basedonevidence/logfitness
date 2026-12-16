// "Mijn dagboek-data": het paneel onder de check-in, alleen voor wie Kompas heeft (data-panel.js, deel dagboek).
// Een dagkiezer met de dagen die de klant logde en de ingevulde velden van die dag.
import SwiftUI

struct DagboekDataPaneel: View {
    @EnvironmentObject private var sessie: Sessie
    @EnvironmentObject private var navigatie: Navigatie
    @State private var rijen: [JSON]?
    @State private var dag = ""
    @State private var fout: String?

    /// Dezelfde vraag als de web-app (getKompasAccess): een begeleidingsklant ziet het paneel niet.
    static func heeftKompas(_ sessie: Sessie) async -> Bool {
        guard let wie = sessie.tokens?.userId, let staat = try? await Rest(sessie: sessie).roep("kompas_access_state", ["p_user_id": .tekst(wie)]) else { return false }
        return staat["enabled"].bool == true
    }

    /// JOURNAL_FIELDS in data-panel-model.js.
    private static let velden: [(sleutel: String, label: String, eenheid: String)] = [
        ("gewicht", "Gewicht", " kg"), ("slaap", "Slaap", ""), ("slaapScore", "Slaapscore", ""), ("stappen", "Stappen", ""),
        ("energie", "Energie", ""), ("stemming", "Stemming", ""), ("stress", "Stress", ""), ("training", "Training", ""),
    ]

    private static func tekst(_ waarde: JSON) -> String? {
        if let t = waarde.tekst { return t.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? nil : t }
        if case .getal(let g) = waarde { return Getal.veld(g) }
        return nil
    }

    private var dagen: [String] {
        var gezien: [String] = []
        for rij in rijen ?? [] { if let d = rij["log_date"].tekst, !gezien.contains(d) { gezien.append(d) } }
        return Array(gezien.sorted(by: >).prefix(30))
    }

    private var regels: [(label: String, waarde: String)]? {
        guard let data = (rijen ?? []).first(where: { $0["log_date"].tekst == dag })?["data"], data.object != nil else { return nil }
        var uit: [(String, String)] = []
        for veld in Self.velden { if let t = Self.tekst(data[veld.sleutel]) { uit.append((veld.label, t + veld.eenheid)) } }
        if let n = Self.tekst(data["notities"]) ?? Self.tekst(data["notes"]) { uit.append(("Notities", n)) }
        return uit
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("MIJN DAGBOEK-DATA").font(.tekst(12)).tracking(1.8).foregroundStyle(Kleur.dim).accessibilityAddTraits(.isHeader)
            DagboekVloei(tussen: 8, regel: 8) {
                knop("Jouw MDK’tje") { navigatie.open(.chat) }
                knop("Voedingsdoelen aanpassen") { navigatie.ga(.voeding) }
            }
            if rijen == nil {
                Text(fout ?? "Laden…").font(.tekst(13)).foregroundStyle(Kleur.dim).padding(.vertical, 10)
            } else {
                Text("DAG").font(.tekst(12)).tracking(1.8).foregroundStyle(Kleur.dim)
                Menu {
                    ForEach(dagen, id: \.self) { d in Button(DagboekDatum.dagMaand(d)) { dag = d } }
                } label: {
                    HStack {
                        Text(DagboekDatum.dagMaand(dag)).font(.tekst(16)).foregroundStyle(Kleur.tekst)
                        Spacer()
                        Image(systemName: "chevron.up.chevron.down").font(.system(size: 12)).foregroundStyle(Kleur.dim)
                    }
                    .padding(.horizontal, 10).frame(minHeight: 44)
                    .background(Kleur.veld).clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                    .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).stroke(Kleur.lijn, lineWidth: 1))
                }
                .disabled(dagen.isEmpty).accessibilityLabel("Dag").accessibilityValue(DagboekDatum.dagMaand(dag))

                VStack(alignment: .leading, spacing: 0) {
                    if let regels {
                        if regels.isEmpty { leeg("Deze dag bevat geen ingevulde velden.") }
                        ForEach(Array(regels.enumerated()), id: \.offset) { i, regel in
                            HStack(alignment: .firstTextBaseline, spacing: 12) {
                                Text(regel.label).foregroundStyle(Kleur.dim)
                                Spacer(minLength: 8)
                                Text(regel.waarde).fontWeight(.medium).foregroundStyle(Kleur.tekst).multilineTextAlignment(.trailing)
                            }
                            .font(.tekst(14)).padding(.vertical, 7)
                            .overlay(alignment: .bottom) { if i < regels.count - 1 { Rectangle().fill(Kleur.lijn).frame(height: 1) } }
                            .accessibilityElement(children: .combine)
                        }
                    } else { leeg("Nog geen daglog voor deze dag.") }
                }
                .padding(.horizontal, 18).padding(.vertical, 12).frame(maxWidth: .infinity, alignment: .leading)
                .background(Kleur.kaart).clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).stroke(Kleur.lijn, lineWidth: 1))
            }
        }
        .task { await laad() }
    }

    private func leeg(_ tekst: String) -> some View { Text(tekst).font(.tekst(13)).foregroundStyle(Kleur.dim).padding(.vertical, 10) }

    private func knop(_ tekst: String, _ actie: @escaping () -> Void) -> some View {
        Button(action: actie) {
            Text(tekst).font(.tekst(12, .semibold)).tracking(0.5).foregroundStyle(Kleur.accent)
                .padding(.horizontal, 14).frame(minHeight: 44)
                .background(Kleur.accent.opacity(0.12)).clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).stroke(Kleur.accent, lineWidth: 1))
        }
        .buttonStyle(.plain)
    }

    private func laad() async {
        guard let wie = sessie.tokens?.userId else { return }
        do {
            let lijst = try await Rest(sessie: sessie).lees("daily_logs", ["select": "id,log_date,data", "user_id": "eq.\(wie)", "order": "log_date.desc,id.desc", "limit": "30"])
            rijen = lijst
            dag = lijst.first?["log_date"].tekst ?? DagboekDatum.vandaag
        } catch { fout = "Je data laden lukt even niet. Probeer straks opnieuw." }
    }
}
