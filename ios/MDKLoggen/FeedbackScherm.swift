// "Van je coach": de feedback die de coach gepubliceerd heeft, zoals app/feedback.html (tabel `feedback`, alleen
// status `published`). Wat de coach schreef, staat er letterlijk. Onderaan: het blok met de laatste feedback
// (coach-blok.js), klaar voor een andere pagina.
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
            Text("Jouw volgende stap").font(.tekst(14, .bold))
            Text(tekst).font(.tekst(14)).lineSpacing(4).lineLimit(regels)
        }
        .foregroundStyle(Kleur.dim).frame(maxWidth: .infinity, alignment: .leading)
        .padding(.leading, 18).padding(.vertical, 12)
        .overlay(alignment: .leading) { Rectangle().fill(Kleur.accent).frame(width: 2) }
    }
}

struct FeedbackScherm: View {
    @EnvironmentObject private var sessie: Sessie
    @State private var rijen: [JSON]?
    @State private var fout: String?

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 0) {
                DagboekKop(boven: "Samen vooruit", titel: "Van je coach.", onder: "Je persoonlijke feedback en volgende stappen.")
                Rectangle().fill(Kleur.lijn).frame(height: 1).padding(.top, 24)

                if let fout {
                    DagboekMelding(melding: .init(tekst: fout, soort: .fout))
                    Button("Opnieuw proberen") { Task { await laad() } }.buttonStyle(DagboekStilleKnop()).padding(.top, 12)
                } else if let rijen {
                    if rijen.isEmpty {
                        DagboekLeeg(titel: "Nog geen gedeelde feedback.", uitleg: "Zodra je coach feedback publiceert, vind je die hier.")
                    }
                    ForEach(Array(rijen.enumerated()), id: \.offset) { _, rij in
                        VStack(alignment: .leading, spacing: 14) {
                            Text(DagboekDatum.kort(rij["log_date"].tekst ?? "").uppercased()).font(.tekst(10, .semibold)).tracking(2.2).foregroundStyle(Kleur.dim)
                            Text(FeedbackData.tekst(rij)).font(.tekst(15)).lineSpacing(8).foregroundStyle(Kleur.tekst).textSelection(.enabled)
                            if let actie = FeedbackData.actie(rij) { FeedbackActie(tekst: actie).padding(.top, 6) }
                        }
                        .frame(maxWidth: .infinity, alignment: .leading).padding(.vertical, 28)
                        .overlay(alignment: .bottom) { Rectangle().fill(Kleur.lijn).frame(height: 1) }
                    }
                } else {
                    Text("Feedback laden…").font(.tekst(14.5)).foregroundStyle(Kleur.dim).padding(.top, 20)
                }
            }
            .padding(.horizontal, 20).padding(.top, 8).padding(.bottom, 40)
        }
        .pagina()
        .task { await laad() }
    }

    private func laad() async {
        fout = nil
        do { rijen = try await FeedbackData.laad(sessie) }
        catch let f as AppFout where f.status == 401 { return }
        catch { fout = error.localizedDescription }
    }
}

/// Het blok "Van je coach" (coach-blok.js): de laatste gedeelde feedback, afgekapt op drie regels met "Lees verder",
/// en een link naar alle feedback. `leeg`: toon een zin wanneer er nog geen feedback gedeeld is.
struct FeedbackCoachBlok: View {
    @EnvironmentObject private var sessie: Sessie
    @EnvironmentObject private var navigatie: Navigatie
    var leeg = false
    @State private var laatste: JSON?
    @State private var geladen = false
    @State private var open = false

    var body: some View {
        Group {
            if let laatste {
                VStack(alignment: .leading, spacing: 8) {
                    HStack(alignment: .center) {
                        Text("VAN JE COACH · \(DagboekDatum.kort(laatste["log_date"].tekst ?? "").uppercased())").font(.tekst(10, .semibold)).tracking(2.2).foregroundStyle(Kleur.accent)
                        Spacer(minLength: 8)
                        DagboekLink(tekst: "Alle feedback") { navigatie.open(.feedback) }
                    }
                    Text(FeedbackData.tekst(laatste)).font(.tekst(14)).lineSpacing(5).foregroundStyle(Kleur.tekst).lineLimit(open ? nil : 3)
                    if let actie = FeedbackData.actie(laatste) { FeedbackActie(tekst: actie, regels: open ? nil : 2) }
                    Button(open ? "Minder" : "Lees verder") { withAnimation { open.toggle() } }
                        .font(.tekst(13)).foregroundStyle(Kleur.accent).frame(minHeight: 44).buttonStyle(.plain)
                }
            } else if leeg && geladen {
                VStack(alignment: .leading, spacing: 6) {
                    Text("VAN JE COACH").font(.tekst(10, .semibold)).tracking(2.2).foregroundStyle(Kleur.dim)
                    Text("Je coach kijkt met je mee. Nieuwe feedback verschijnt hier zodra die gedeeld is.").font(.tekst(14)).foregroundStyle(Kleur.dim)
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
