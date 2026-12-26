// "Wat het MDK'tje mag zien": de schakelaars voor de AI-functies. Elke keuze is een nieuwe regel in `consents`
// (MeerToestemming.swift). De tekst naast een schakelaar wordt mee bewaard als bewijs van wat de klant las: ze is
// letterlijk die van de web-app en wijzigt hier niet.
import SwiftUI

struct MeerMagZienScherm: View {
    @EnvironmentObject private var sessie: Sessie
    @EnvironmentObject private var navigatie: Navigatie
    @Environment(\.accessibilityReduceMotion) private var stil
    @State private var leesMeer = false
    @State private var geladen = false
    @State private var fout: String?
    @State private var stand: [String: Bool] = [:]
    @State private var bezigMet: Set<String> = []
    @State private var melding: MeerMelding?

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 0) {
                PaginaKop(titel: t("Wat het MDK’tje mag zien"), maat: 44).padding(.bottom, 14)
                if let fout, !geladen {
                    PaginaFout(tekst: fout) { Task { await laad() } }
                } else if !geladen {
                    ProgressView().tint(Kleur.accent).frame(maxWidth: .infinity, minHeight: 120)
                } else {
                    MeerKaart {
                        ForEach(Toestemming.aiOnderwerpen) { onderwerp in
                            let titel = t(onderwerp.title)
                            HStack(alignment: .center, spacing: 14) {
                                Text(titel.afbreekbaar).font(.tekst(16, .medium)).foregroundStyle(Kleur.tekst).lineSpacing(2)
                                    .fixedSize(horizontal: false, vertical: true).frame(maxWidth: .infinity, alignment: .leading).accessibilityHidden(true)
                                MeerSchakelaar(aan: stand[onderwerp.key] ?? false, bezig: bezigMet.contains(onderwerp.key), label: titel) { schakel(onderwerp.key) }
                            }
                            .padding(.vertical, 16)
                            .overlay(alignment: .bottom) { if onderwerp.key != Toestemming.aiOnderwerpen.last?.key { Rectangle().fill(Kleur.kaartRand).frame(height: 1) } }
                        }
                    }
                    PaginaLink(tekst: leesMeer ? t("Minder tonen") : t("Lees meer")) { withAnimation(stil ? nil : .easeOut(duration: 0.18)) { leesMeer.toggle() } }.padding(.top, 8)
                    if leesMeer {
                        VStack(alignment: .leading, spacing: 12) {
                            Text(t(Toestemming.volledig).afbreekbaar)
                            Text(t("Bewaart MDK je gesprekken, dan staat daar ook bij wat je bij Over jou invulde, en je gewicht."))
                        }
                        .font(.tekst(16)).foregroundStyle(Color(hex: 0xd6d6d6)).lineSpacing(4).fixedSize(horizontal: false, vertical: true)
                        PaginaLink(tekst: t("Privacybeleid")) { navigatie.open(.privacy) }
                    }
                }
            }
            .padding(.horizontal, 20).padding(.top, 8).padding(.bottom, 32)
        }
        .pagina().meerToast($melding)
        .task { if !geladen { await laad() } }
    }

    private func laad() async {
        fout = nil
        do { stand = Toestemming.aiStand(try await Toestemming.lees(sessie)); geladen = true }
        catch { fout = error.localizedDescription }
    }

    /// De schakelaar springt meteen om; lukt het bewaren niet, dan springt hij terug.
    private func schakel(_ key: String) {
        guard !bezigMet.contains(key) else { return }
        let aan = !(stand[key] ?? false)
        stand[key] = aan
        bezigMet.insert(key)
        Task {
            defer { bezigMet.remove(key) }
            do { _ = try await Toestemming.bewaar(Toestemming.aiKeuze(key, aan: aan), sessie) }
            catch {
                stand[key] = !aan
                melding = MeerMelding(tekst: error.localizedDescription, fout: true)
            }
        }
    }
}
