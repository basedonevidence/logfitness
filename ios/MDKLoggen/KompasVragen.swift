// De vragenlijst voor een nieuw Kompas-schema (intakeView van kompas.js): dagen per week, ervaring, materiaal en
// eventuele beperkingen. Daarna maakt Kompas een voorstel via de server (POST /api/v2/ai/kompas-program), of begint de
// klant zelf met één lege training per trainingsdag. AI wordt alleen gebruikt met de knop, en alleen na een ja
// (KompasAiAan.swift). De weg terug naar de lijst staat bovenaan de pagina (KompasScherm.swift).
import SwiftUI

struct KompasVragen: View {
    @EnvironmentObject private var sessie: Sessie
    @Environment(\.accessibilityReduceMotion) private var stil
    @ObservedObject var model: KompasModel
    @State private var invoer = KompasRegels.Intake()
    @State private var beperkingenOpen = false
    @State private var klaar = false

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Text(t("Nieuw schema")).font(.tekst(18, .bold)).foregroundStyle(Kleur.tekst).accessibilityAddTraits(.isHeader)
                .padding(.top, 18).padding(.bottom, 12)

            VStack(alignment: .leading, spacing: 16) {
                KompasLabel(tekst: t("Trainingsdagen per week")) {
                    Menu {
                        Picker(t("Trainingsdagen per week"), selection: $invoer.dagen) { ForEach(1...7, id: \.self) { Text("\($0)").tag($0) } }
                    } label: { keuzeVeld("\(invoer.dagen)") }
                    .accessibilityLabel(t("{veld}: {waarde}", ["veld": t("Trainingsdagen per week"), "waarde": invoer.dagen]))
                }
                KompasLabel(tekst: t("Ervaring")) {
                    let gekozen = KompasRegels.ervaring.first { $0.0 == invoer.ervaring }.map { t($0.1) } ?? t("Kies je ervaring")
                    Menu {
                        Picker(t("Ervaring"), selection: $invoer.ervaring) {
                            Text(t("Kies je ervaring")).tag("")
                            ForEach(KompasRegels.ervaring, id: \.0) { Text(t($0.1)).tag($0.0) }
                        }
                    } label: { keuzeVeld(gekozen) }
                    .accessibilityLabel(t("{veld}: {waarde}", ["veld": t("Ervaring"), "waarde": gekozen]))
                }
                VStack(alignment: .leading, spacing: 8) {
                    Text(t("Materiaal")).font(.tekst(15)).foregroundStyle(Kleur.tekst).accessibilityAddTraits(.isHeader)
                    KompasRij { ForEach(KompasRegels.materiaal, id: \.0) { m in materiaalKnop(m.0, t(m.1)) } }
                }
                beperkingen
                VStack(spacing: 10) {
                    Button(t("Laat Kompas een voorstel maken")) { Task { await model.vragenKlaar(invoer, metKompas: true, sessie) } }.buttonStyle(KompasKnop())
                    Button(t("Zelf bouwen")) { Task { await model.vragenKlaar(invoer, metKompas: false, sessie) } }.buttonStyle(KompasKnop(stil: true))
                }
                KompasStatus(status: model.vragenStatus)
                if model.aiUit { KompasAiAan { Task { await model.vragenKlaar(invoer, metKompas: true, sessie) } } }
            }
            .disabled(model.bezig)
        }
        .onAppear {
            guard !klaar else { return }
            klaar = true
            if let vorige = KompasRegels.Intake(model.intake) { invoer = vorige }
            beperkingenOpen = !invoer.beperkingen.isEmpty
        }
    }

    private func keuzeVeld(_ tekst: String) -> some View {
        HStack {
            Text(tekst).lineLimit(1)
            Spacer(minLength: 6)
            Image(systemName: "chevron.up.chevron.down").font(.tekst(13, .semibold)).foregroundStyle(Kleur.dim)
        }
        .frame(maxWidth: .infinity).kompasVeld()
    }

    private func materiaalKnop(_ sleutel: String, _ label: String) -> some View {
        let aan = invoer.materiaal.contains(sleutel)
        return Button {
            if aan { invoer.materiaal.removeAll { $0 == sleutel } } else { invoer.materiaal.append(sleutel) }
        } label: {
            HStack(spacing: 10) {
                Image(systemName: aan ? "checkmark.square.fill" : "square").font(.tekst(20)).foregroundStyle(aan ? Kleur.accent : Kleur.dim)
                Text(label.afbreekbaar).font(.tekst(16)).foregroundStyle(aan ? Kleur.accent : Kleur.tekst).multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true)
            }
            .padding(.horizontal, 12).padding(.vertical, 8).frame(minHeight: 44)
            .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).stroke(aan ? Kleur.accent : Color(hex: 0x3a3a3a), lineWidth: 1))
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(label).accessibilityAddTraits(aan ? [.isSelected] : [])
    }

    private var beperkingen: some View {
        VStack(alignment: .leading, spacing: 8) {
            Button { withAnimation(stil ? nil : .easeOut(duration: 0.2)) { beperkingenOpen.toggle() } } label: {
                HStack(spacing: 8) {
                    Image(systemName: beperkingenOpen ? "chevron.down" : "chevron.right").font(.tekst(14, .semibold)).accessibilityHidden(true)
                    Text(t("Beperkingen of klachten (optioneel)")).font(.tekst(16)).multilineTextAlignment(.leading)
                    Spacer(minLength: 0)
                }
                .foregroundStyle(Kleur.tekst).frame(minHeight: 44).contentShape(Rectangle())
            }
            .buttonStyle(.plain).accessibilityValue(beperkingenOpen ? t("Open") : t("Dicht"))
            if beperkingenOpen {
                ZStack(alignment: .topLeading) {
                    if invoer.beperkingen.isEmpty {
                        Text(t("Bijvoorbeeld: gevoelige onderrug, geen sprongen")).font(.tekst(17)).foregroundStyle(Color(hex: 0x9a9a9a))
                            .padding(.horizontal, 14).padding(.vertical, 12).allowsHitTesting(false).accessibilityHidden(true)
                    }
                    TextEditor(text: Binding(get: { invoer.beperkingen }, set: { invoer.beperkingen = String($0.prefix(600)) }))
                        .font(.tekst(17)).foregroundStyle(Kleur.tekst).tint(Kleur.accent).scrollContentBackground(.hidden)
                        .padding(.horizontal, 9).padding(.vertical, 4).frame(minHeight: 76)
                        .accessibilityLabel(t("Beperkingen of klachten (optioneel)"))
                }
                .background(Color(hex: 0x242424)).clipShape(RoundedRectangle(cornerRadius: 13, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: 13, style: .continuous).stroke(Color(hex: 0x383838), lineWidth: 1))
            }
        }
    }
}
