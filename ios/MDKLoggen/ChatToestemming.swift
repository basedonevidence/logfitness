// De vraag om toestemming in de chat (werklijst van 22/12/2026, nr. 13): het MDK'tje vraagt ze zelf, als bericht en in
// gewone taal. "Lees meer" klapt de volledige uitleg open; dat is ook de tekst die als bewijs bewaard wordt
// (MeerToestemming.swift). Er gaat niets naar de AI-dienst voor de klant hier ja zegt; de server dwingt dat ook zelf af.
import SwiftUI

struct ChatToestemming: View {
    enum Soort { case logboek, foto }
    let soort: Soort
    let bezig: Bool
    let fout: String?
    let ja: () -> Void
    /// Enkel bij een foto: verder zonder foto.
    var nee: (() -> Void)?
    @EnvironmentObject private var navigatie: Navigatie
    @State private var alles = false

    private var vraag: String { soort == .logboek ? ChatModel.toestemmingVraag : ChatModel.fotoToestemmingVraag }

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            VStack(alignment: .leading, spacing: 0) {
                ChatWie(stand: MDKtjeStanden.kleinStand("kalm", nr: 0))
                Text((Toestemming.korteVraag ? vraag : t(Toestemming.volledig)).afbreekbaar).font(.tekst(17)).foregroundStyle(Kleur.tekst).lineSpacing(5).fixedSize(horizontal: false, vertical: true)
                if Toestemming.korteVraag { link(alles ? t("Minder tonen") : t("Lees meer"), kleur: Kleur.accent) { alles.toggle() } } else { Color.clear.frame(height: 12) }
                if alles || !Toestemming.korteVraag {
                    VStack(alignment: .leading, spacing: 10) {
                        if Toestemming.korteVraag { Text(t(Toestemming.volledig).afbreekbaar).fixedSize(horizontal: false, vertical: true) }
                        Text(t("Dit zet je aan: {tekst}.", ["tekst": t(Toestemming.titel(soort == .logboek ? "ai_vraag" : "ai_maaltijd"))]).afbreekbaar).fixedSize(horizontal: false, vertical: true)
                        link(t("Privacybeleid"), kleur: Kleur.tekst) { navigatie.open(.privacy) }
                    }
                    .font(.tekst(15)).foregroundStyle(Color(hex: 0xc4c4c4)).lineSpacing(4)
                    .padding(.top, 12).overlay(alignment: .top) { Rectangle().fill(Color(hex: 0x3a3a3a)).frame(height: 1) }
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.horizontal, 16).padding(.top, 12).padding(.bottom, 4)
            .modifier(ChatVlak(vanMij: false))
            FoutRegel(tekst: fout)
            Button(bezig ? t("Bezig…") : soort == .logboek ? t("MDK’tje aanzetten") : t("Foto’s aanzetten"), action: ja).buttonStyle(HoofdKnop()).disabled(bezig)
            if let nee { Button(t("Niet nu"), action: nee).buttonStyle(TweedeKnop()).disabled(bezig) }
        }
        .accessibilityElement(children: .contain).accessibilityLabel(t("Toestemming"))
    }

    private func link(_ tekst: String, kleur: Color, _ actie: @escaping () -> Void) -> some View {
        Button(action: actie) { Text(tekst).font(.tekst(15)).underline().foregroundStyle(kleur).frame(minHeight: 44).contentShape(Rectangle()) }.buttonStyle(.plain)
    }
}
