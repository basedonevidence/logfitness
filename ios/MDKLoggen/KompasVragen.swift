// De vragenlijst voor een nieuw Kompas-schema (intakeView van kompas.js): dagen per week, ervaring, materiaal en
// eventuele beperkingen. Daarna maakt Kompas een voorstel via de server (POST /api/v2/ai/kompas-program), of begint de
// klant zelf met één lege workout per trainingsdag.
import SwiftUI

struct KompasVragen: View {
    @EnvironmentObject private var sessie: Sessie
    @ObservedObject var model: KompasModel
    @State private var invoer = KompasRegels.Intake()
    @State private var beperkingenOpen = false
    @State private var klaar = false

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack {
                Text("Nieuw schema").font(.tekst(17, .bold)).foregroundStyle(Kleur.tekst).accessibilityAddTraits(.isHeader)
                Spacer()
                Button { model.naarLijst() } label: {
                    Text("← Mijn schema’s").font(.tekst(12)).foregroundStyle(Kleur.accent).frame(minHeight: 44).contentShape(Rectangle())
                }
                .buttonStyle(.plain)
            }
            .padding(.top, 28).padding(.bottom, 12)

            VStack(alignment: .leading, spacing: 16) {
                KompasLabel(tekst: "Trainingsdagen per week") {
                    Menu {
                        Picker("Trainingsdagen per week", selection: $invoer.dagen) { ForEach(1...7, id: \.self) { Text("\($0)").tag($0) } }
                    } label: { keuzeVeld("\(invoer.dagen)") }
                    .accessibilityLabel("Trainingsdagen per week: \(invoer.dagen)")
                }
                KompasLabel(tekst: "Ervaring") {
                    Menu {
                        Picker("Ervaring", selection: $invoer.ervaring) {
                            Text("Kies je ervaring").tag("")
                            ForEach(KompasRegels.ervaring, id: \.0) { Text($0.1).tag($0.0) }
                        }
                    } label: { keuzeVeld(KompasRegels.ervaring.first { $0.0 == invoer.ervaring }?.1 ?? "Kies je ervaring") }
                    .accessibilityLabel("Ervaring: \(KompasRegels.ervaring.first { $0.0 == invoer.ervaring }?.1 ?? "nog niet gekozen")")
                }
                VStack(alignment: .leading, spacing: 8) {
                    Eyebrow(tekst: "Materiaal")
                    LazyVGrid(columns: [GridItem(.flexible(), spacing: 8), GridItem(.flexible(), spacing: 8)], spacing: 8) {
                        ForEach(KompasRegels.materiaal, id: \.0) { m in materiaalKnop(m.0, m.1) }
                    }
                }
                beperkingen
                VStack(spacing: 10) {
                    Button("Laat Kompas een voorstel maken") { Task { await model.vragenKlaar(invoer, metKompas: true, sessie) } }.buttonStyle(KompasKnop())
                    Button("Zelf bouwen") { Task { await model.vragenKlaar(invoer, metKompas: false, sessie) } }.buttonStyle(KompasKnop(stil: true))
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
            Image(systemName: "chevron.up.chevron.down").font(.system(size: 12, weight: .semibold)).foregroundStyle(Kleur.dim)
        }
        .frame(maxWidth: .infinity).kompasVeld()
    }

    private func materiaalKnop(_ sleutel: String, _ label: String) -> some View {
        let aan = invoer.materiaal.contains(sleutel)
        return Button {
            if aan { invoer.materiaal.removeAll { $0 == sleutel } } else { invoer.materiaal.append(sleutel) }
        } label: {
            HStack(spacing: 10) {
                Image(systemName: aan ? "checkmark.square.fill" : "square").font(.system(size: 20)).foregroundStyle(aan ? Kleur.accent : Kleur.dim)
                Text(label).font(.tekst(13)).foregroundStyle(aan ? Kleur.accent : Kleur.tekst).multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true)
                Spacer(minLength: 0)
            }
            .padding(.horizontal, 12).padding(.vertical, 8).frame(maxWidth: .infinity, minHeight: 44)
            .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).stroke(aan ? Kleur.accent : Kleur.lijn, lineWidth: 1))
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(label).accessibilityAddTraits(aan ? [.isSelected] : [])
    }

    private var beperkingen: some View {
        VStack(alignment: .leading, spacing: 8) {
            Button { withAnimation(.easeOut(duration: 0.2)) { beperkingenOpen.toggle() } } label: {
                HStack(spacing: 8) {
                    Image(systemName: beperkingenOpen ? "chevron.down" : "chevron.right").font(.system(size: 11, weight: .semibold))
                    Text("Beperkingen of klachten (optioneel)").font(.tekst(13))
                    Spacer(minLength: 0)
                }
                .foregroundStyle(Kleur.tekst).frame(minHeight: 44).contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            if beperkingenOpen {
                ZStack(alignment: .topLeading) {
                    if invoer.beperkingen.isEmpty {
                        Text("Bijvoorbeeld: gevoelige onderrug, geen sprongen").font(.tekst(16)).foregroundStyle(Kleur.dim.opacity(0.7))
                            .padding(.horizontal, 14).padding(.vertical, 12).allowsHitTesting(false)
                    }
                    TextEditor(text: Binding(get: { invoer.beperkingen }, set: { invoer.beperkingen = String($0.prefix(600)) }))
                        .font(.tekst(16)).foregroundStyle(Kleur.tekst).tint(Kleur.accent).scrollContentBackground(.hidden)
                        .padding(.horizontal, 9).padding(.vertical, 4).frame(minHeight: 76)
                        .accessibilityLabel("Beperkingen of klachten (optioneel)")
                }
                .background(Color(hex: 0x181818)).clipShape(RoundedRectangle(cornerRadius: 13, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: 13, style: .continuous).stroke(Color(hex: 0x292827), lineWidth: 1))
            }
        }
    }
}
