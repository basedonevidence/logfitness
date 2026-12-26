// "Van je coach": de berichten die de coach met de klant deelt, zoals app/feedback.html (tabel `feedback`, alleen
// status `published`). Wat de coach schreef, staat er letterlijk. Onderaan: het blok met het laatste bericht
// (coach-blok.js), voor een andere pagina.
import SwiftUI

@MainActor
enum FeedbackData {
    /// De gepubliceerde feedback van de klant, nieuwste eerst.
    static func laad(_ sessie: Sessie) async throws -> [JSON] {
        guard let wie = sessie.tokens?.userId else { return [] }
        return try await Rest(sessie: sessie).lees("feedback", ["select": "id,log_date,status,data", "user_id": "eq.\(wie)", "status": "eq.published", "order": "log_date.desc,id.desc", "limit": "1000"])
            .filter { $0["status"].tekst == "published" }
    }
    static func tekst(_ rij: JSON) -> String { rij["data"]["text"].tekst ?? rij["data"]["algemeen"].tekst ?? "" }
    static func actie(_ rij: JSON) -> String? { let a = rij["data"]["actions"].tekst ?? ""; return a.isEmpty ? nil : a }
}

/// "Jouw volgende stap": het blok met de gele lijn links.
struct FeedbackActie: View {
    let tekst: String
    var regels: Int? = nil
    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(t("Jouw volgende stap")).font(.tekst(15, .bold)).foregroundStyle(Kleur.tekst)
            Text(tekst).font(.tekst(16)).lineSpacing(4).lineLimit(regels).foregroundStyle(Color(hex: 0xd6d6d6)).textSelection(.enabled)
        }
        .fixedSize(horizontal: false, vertical: true).frame(maxWidth: .infinity, alignment: .leading)
        .padding(.leading, 16).padding(.vertical, 6)
        .overlay(alignment: .leading) { Rectangle().fill(Kleur.accent).frame(width: 2) }
    }
}

struct FeedbackScherm: View {
    @EnvironmentObject private var sessie: Sessie
    @EnvironmentObject private var navigatie: Navigatie
    @State private var rijen: [JSON]?
    @State private var fout: String?
    @State private var bezig = false

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 0) {
                PaginaKop(titel: t("Van je coach")).padding(.bottom, 14)
                if let fout, rijen == nil {
                    PaginaFout(tekst: fout, bezig: bezig) { Task { await laad() } }
                } else if let rijen {
                    if rijen.isEmpty {
                        Text(t("Nog geen bericht. Schrijft je coach iets, dan lees je het hier.")).font(.tekst(16)).foregroundStyle(Kleur.dim)
                            .fixedSize(horizontal: false, vertical: true).padding(.bottom, 18)
                        Button(t("Naar je dagboek")) { navigatie.open(.checkIn) }.buttonStyle(HoofdKnop())
                    }
                    VStack(alignment: .leading, spacing: 12) {
                        ForEach(Array(rijen.enumerated()), id: \.offset) { _, rij in
                            VStack(alignment: .leading, spacing: 10) {
                                Text(Opmaak.dagNaam(rij["log_date"].tekst ?? "")).font(.tekst(15)).foregroundStyle(Kleur.dim)
                                Text(FeedbackData.tekst(rij)).font(.tekst(17)).lineSpacing(6).foregroundStyle(Kleur.tekst).textSelection(.enabled)
                                    .fixedSize(horizontal: false, vertical: true)
                                if let actie = FeedbackData.actie(rij) { FeedbackActie(tekst: actie).padding(.top, 4) }
                            }
                            .frame(maxWidth: .infinity, alignment: .leading).padding(16).kaart()
                        }
                    }
                } else {
                    ProgressView().tint(Kleur.accent).frame(maxWidth: .infinity, minHeight: 120)
                }
            }
            .padding(.horizontal, 20).padding(.top, 8).padding(.bottom, 32)
        }
        .pagina()
        .task { await laad() }
    }

    private func laad() async {
        guard !bezig else { return }
        bezig = true
        defer { bezig = false }
        do { rijen = try await FeedbackData.laad(sessie); fout = nil }
        catch let f as AppFout where f.status == 401 { return }
        catch { fout = t("De berichten van je coach laden niet. Controleer je verbinding en probeer opnieuw.") }
    }
}

/// Het blok "Van je coach" (coach-blok.js): het laatste bericht, afgekapt op drie regels met "Lees verder", en een link
/// naar alle berichten. `leeg`: toon een zin wanneer er nog geen bericht is.
struct FeedbackCoachBlok: View {
    @EnvironmentObject private var sessie: Sessie
    @EnvironmentObject private var navigatie: Navigatie
    @Environment(\.accessibilityReduceMotion) private var stil
    var leeg = false
    @State private var laatste: JSON?
    @State private var geladen = false
    @State private var open = false

    var body: some View {
        Group {
            if let laatste {
                VStack(alignment: .leading, spacing: 8) {
                    (Text(t("Van je coach")).font(.tekst(17, .semibold)).foregroundColor(Kleur.tekst) + Text("  " + Opmaak.datumInZin(laatste["log_date"].tekst)).font(.tekst(14)).foregroundColor(Kleur.dim))
                        .fixedSize(horizontal: false, vertical: true)
                    Text(FeedbackData.tekst(laatste)).font(.tekst(16)).lineSpacing(5).foregroundStyle(Color(hex: 0xd6d6d6)).lineLimit(open ? nil : 3)
                    if let actie = FeedbackData.actie(laatste) { FeedbackActie(tekst: actie, regels: open ? nil : 2) }
                    HStack(spacing: 24) {
                        PaginaLink(tekst: open ? t("Minder tonen") : t("Lees verder")) { withAnimation(stil ? nil : .default) { open.toggle() } }
                        PaginaLink(tekst: t("Alle berichten")) { navigatie.open(.feedback) }
                    }
                }
            } else if leeg && geladen {
                VStack(alignment: .leading, spacing: 6) {
                    Text(t("Van je coach")).font(.tekst(17, .semibold)).foregroundStyle(Kleur.tekst)
                    Text(t("Nog geen bericht. Schrijft je coach iets, dan lees je het hier.")).font(.tekst(16)).foregroundStyle(Kleur.dim).fixedSize(horizontal: false, vertical: true)
                }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .task {
            laatste = (try? await FeedbackData.laad(sessie))?.first
            geladen = true
        }
    }
}
