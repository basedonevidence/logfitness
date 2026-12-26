// De eerste keer dat de app een foto of een beschrijving van je eten door AI laat lezen, vraagt ze dat eerst (nr. 13):
// kort, met de volledige uitleg achter "Lees meer". Vroeger stond er enkel "zet het aan op de pagina Meer".
//
// Wat bewaard wordt is niet veranderd: dezelfde schakelaar als op Meer (`ai_maaltijd`), met dezelfde versie en met de
// volledige uitleg als bewijs. Zonder "ja" gaat er niets weg; de server dwingt dat ook zelf af.
import SwiftUI

struct VoedingToestemming: View {
    enum Soort { case foto, tekst }
    let soort: Soort
    /// De keuze staat bij het account: de stroom mag verder.
    let ja: () -> Void
    let nee: () -> Void

    @EnvironmentObject private var sessie: Sessie
    @State private var alles = false
    @State private var bezig = false
    @State private var fout: String?

    /// Letterlijk de uitleg van de web-app (VENSTER_TEKST in assets/ui/ai-keuze-eens.js).
    static let volledig = "Met AI bekijkt de app je foto’s en schermafbeeldingen (maaltijden, training en gezondheidsgegevens zoals gewicht, stappen en slaap) en beantwoordt Jouw MDK’tje je vragen op basis van je logboek. Met Kompas krijg je er ook AI-advies en een schemavoorstel mee. Dat gebeurt via Claude van Anthropic (VS), zonder je naam of e-mailadres. Je kunt dit altijd wijzigen bij Meer."

    private var vraag: String {
        soort == .foto
            ? t("Mag AI je foto bekijken? Je krijgt dan een voorstel van wat erop staat, en je kijkt het zelf na. Je foto gaat daarvoor naar Anthropic, in de VS. Je kan dit altijd weer uitzetten bij Meer.")
            : t("Mag AI je beschrijving lezen? Je krijgt dan een voorstel met porties, en je kijkt het zelf na. Je tekst gaat daarvoor naar Anthropic, in de VS. Je kan dit altijd weer uitzetten bij Meer.")
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Text(Toestemming.korteVraag ? vraag : t(Self.volledig)).font(.tekst(17)).foregroundStyle(Kleur.tekst).lineSpacing(5).fixedSize(horizontal: false, vertical: true)
            if Toestemming.korteVraag { Button(alles ? t("Minder tonen") : t("Lees meer")) { alles.toggle() }.buttonStyle(VoedingLinkKnop(kleur: Kleur.accent, midden: false)) }
            if alles || !Toestemming.korteVraag {
                if Toestemming.korteVraag { VoedingStil(tekst: t(Self.volledig)) }
                VoedingStil(tekst: t("Dit zet je aan: {tekst}.", ["tekst": t(titel)])).padding(.top, 10)
            }
            VoedingMeldingRegel(tekst: fout).padding(.top, 14)
            Button(bezig ? t("Bezig…") : t("Aanzetten")) { Task { await bewaar() } }.buttonStyle(HoofdKnop()).disabled(bezig).padding(.top, 18)
            Button(t("Niet nu"), action: nee).buttonStyle(VoedingLinkKnop()).disabled(bezig).padding(.top, 4)
        }
        .accessibilityElement(children: .contain)
    }

    private var titel: String { Toestemming.aiOnderwerpen.first { $0.key == "ai_maaltijd" }?.title ?? "" }

    private func bewaar() async {
        guard !bezig else { return }
        bezig = true; fout = nil
        defer { bezig = false }
        do {
            _ = try await Toestemming.bewaar(Toestemming.aiKeuze("ai_maaltijd", aan: true, vensterTekst: Self.volledig), sessie)
            ja()
        } catch { fout = t("Je keuze is niet bewaard. Controleer je verbinding en probeer opnieuw.") }
    }
}
