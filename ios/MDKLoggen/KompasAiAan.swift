// AI-advies en het schemavoorstel van Kompas vragen dezelfde toestemming als het MDK'tje, zoals in de web-app
// (assets/features/client/kompas-ai-aan.js). De server weigert zonder toestemming met een eigen code; dan staat hier
// wat er naar de AI-dienst gaat, met een knop die de schakelaar aanzet en daarna verdergaat.
import SwiftUI

struct KompasAiAan: View {
    static let code = "KOMPAS_AI_TOESTEMMING"
    static let uitleg = "Voor AI-advies en een schemavoorstel gaan je logboek en je antwoorden, ook je beperkingen, naar Claude van Anthropic (VS), zonder je naam. Dezelfde schakelaar zet ook Jouw MDK’tje aan. Uitzetten kan altijd op de pagina Meer."
    static func geweigerd(_ fout: Error) -> Bool { (fout as? AppFout)?.code == code }

    @EnvironmentObject private var sessie: Sessie
    let verder: () -> Void
    @State private var bezig = false
    @State private var fout: String?

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text(t(Toestemming.aiOnderwerpen.first { $0.key == "ai_vraag" }?.title ?? "")).font(.tekst(17, .semibold)).foregroundStyle(Kleur.tekst)
            Text(t(Self.uitleg)).font(.tekst(15)).foregroundStyle(Kleur.dim)
            Button(bezig ? t("Bezig…") : t("AI aanzetten")) { Task { await zetAan() } }.buttonStyle(HoofdKnop()).disabled(bezig)
            FoutRegel(tekst: fout)
        }
        .fixedSize(horizontal: false, vertical: true)
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private func zetAan() async {
        guard !bezig else { return }
        bezig = true; fout = nil
        defer { bezig = false }
        do {
            _ = try await Toestemming.bewaar(Toestemming.aiKeuze("ai_vraag", aan: true, vensterTekst: Self.uitleg), sessie)
            verder()
        } catch { fout = t("Je keuze is niet bewaard. Controleer je verbinding en probeer opnieuw.") }
    }
}
