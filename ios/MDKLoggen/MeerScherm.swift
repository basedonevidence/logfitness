// Meer (werklijst van 22/12/2026, nr. 22): één korte rij per onderwerp, in drie kaarten. Alles wat vroeger op deze
// pagina zelf stond, heeft nu een eigen scherm: HulpScherm.swift, MeerOverJou.swift (geslacht, geboortejaar, beroep),
// MeerMagZien.swift (de schakelaars voor de AI-functies), AccountScherm.swift en MeerPrivacy.swift.
// Dagboek en Metingen staan hier niet meer: het ene staat op het beginscherm, het andere bij Progressie.
import SwiftUI

struct MeerScherm: View {
    @EnvironmentObject private var sessie: Sessie
    @EnvironmentObject private var navigatie: Navigatie
    @ObservedObject private var gezondheid = GezondheidKoppeling.gedeeld

    /// De dag van het laatste bericht van de coach; leeg = nog geen berichten; nil = niet geladen.
    @State private var laatsteBericht: String?
    @State private var kenmerken: MeerKenmerken?
    /// Wat het MDK'tje mag zien; nil = niet geladen.
    @State private var stand: [String: Bool]?
    @State private var uitloggen = false
    @State private var tochUitloggen = false

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 12) {
                PaginaKop(titel: t("Meer"), terug: nil).padding(.bottom, 4)
                // Wat nog op verbinding wacht, bovenaan. Verdwijnt als er niets wacht.
                WachtrijLijst()

                MeerKaart {
                    MeerRij(titel: t("Van je coach"), detail: coachTekst) { navigatie.open(.feedback) }
                    MeerRij(titel: t("Hulp"), detail: t("Hoe werkt het, of iets werkt niet"), laatste: true) { navigatie.open(.hulp) }
                }
                MeerKaart {
                    MeerRij(titel: t("Over jou"), detail: kenmerken?.regel ?? t("Geslacht, geboortejaar, beroep")) { navigatie.open(.overJou) }
                    MeerRij(titel: t("Gezondheidsgegevens"), detail: gezondheid.aan ? t("Gekoppeld met Apple Gezondheid") : t("Koppel Apple Gezondheid")) { navigatie.open(.gezondheid) }
                    MeerRij(titel: t("Wat het MDK’tje mag zien"), detail: magZienTekst, laatste: true) { navigatie.open(.mdktjeMagZien) }
                }
                MeerKaart {
                    MeerRij(titel: t("Account en gegevens"), detail: t("Wachtwoord, downloaden, verwijderen")) { navigatie.open(.account) }
                    MeerRij(titel: t("Privacy"), detail: t("Wat we bewaren en hoe lang"), laatste: true) { navigatie.open(.privacy) }
                }
                uitlogKnop
            }
            .padding(.horizontal, 20).padding(.top, 20).padding(.bottom, 32)
        }
        .pagina()
        .task { await laad() }
        // Terug van een van de schermen: wat daar gewijzigd is, staat meteen in de regel eronder.
        .onChange(of: navigatie.paden[.meer]?.count ?? 0) { if navigatie.paden[.meer]?.isEmpty ?? true { Task { await laad() } } }
        .onChange(of: navigatie.tab) { if navigatie.tab == .meer { Task { await laad() } } }
        // De app komt terug: een bericht dat de coach intussen stuurde, staat dan meteen in de eerste rij.
        .onReceive(NotificationCenter.default.publisher(for: UIApplication.willEnterForegroundNotification)) { _ in
            if navigatie.tab == .meer, navigatie.paden[.meer]?.isEmpty ?? true { Task { await laad() } }
        }
    }

    private var coachTekst: String {
        guard let laatsteBericht else { return t("Berichten en je volgende stap") }
        guard !laatsteBericht.isEmpty else { return t("Nog geen bericht") }
        let dag = Opmaak.datumInZin(laatsteBericht)
        if dag == t("vandaag") { return t("Laatste bericht vandaag") }
        if dag == t("gisteren") { return t("Laatste bericht gisteren") }
        return t("Laatste bericht op {datum}", ["datum": dag])
    }

    private var magZienTekst: String {
        guard let stand else { return t("Kies zelf wat je deelt") }
        switch (stand["ai_vraag"] ?? false, stand["ai_maaltijd"] ?? false) {
        case (true, true): return t("Je logboek en je foto’s")
        case (true, false): return t("Enkel je logboek")
        case (false, true): return t("Enkel je foto’s")
        case (false, false): return t("Nu niets")
        }
    }

    private var uitlogKnop: some View {
        Button {
            // Uitloggen wist wat op dit toestel staat, ook wat nog niet verstuurd is.
            if Wachtrij.gedeeld.items.isEmpty { logUit() } else { tochUitloggen = true }
        } label: {
            VStack(spacing: 2) {
                Text(uitloggen ? t("Bezig…") : t("Uitloggen")).font(.tekst(17, .semibold)).foregroundStyle(Color(hex: 0xcfcfcf))
                Text(t("Je bent ingelogd als {email}", ["email": sessie.tokens?.email ?? ""])).font(.tekst(14.5)).foregroundStyle(Kleur.dim)
            }
            .multilineTextAlignment(.center).frame(maxWidth: .infinity, minHeight: 56).contentShape(Rectangle())
        }
        .buttonStyle(.plain).disabled(uitloggen).padding(.top, 4)
        .confirmationDialog(t("Er staat nog iets klaar om te versturen. Log je nu uit, dan gaat dat verloren. Toch uitloggen?"), isPresented: $tochUitloggen, titleVisibility: .visible) {
            Button(t("Toch uitloggen"), role: .destructive) { logUit() }
            Button(t("Annuleren"), role: .cancel) {}
        }
    }

    private func logUit() {
        guard !uitloggen else { return }
        uitloggen = true
        Task { await sessie.meldAf(); uitloggen = false }
    }

    /// Enkel voor de regels onder de rijen. Lukt er een niet, dan blijft daar staan waar de rij over gaat.
    private func laad() async {
        guard let wie = sessie.tokens?.userId else { return }
        async let k = try? MeerKenmerken.lees(sessie)
        async let toestemmingen = try? Toestemming.lees(sessie)
        let berichten = try? await WachtrijKopie.metKopie("meer-feedback", voor: wie) { () async throws -> [JSON] in
            try await Rest(sessie: sessie).lees("feedback", ["select": "log_date", "user_id": "eq.\(wie)", "status": "eq.published", "order": "log_date.desc", "limit": "1"])
        }.waarde
        if let berichten { laatsteBericht = berichten.first?["log_date"].tekst ?? "" }
        if let k = await k { kenmerken = k }
        if let rijen = await toestemmingen { stand = Toestemming.aiStand(rijen) }
    }
}

// MARK: - Bouwstenen van Meer en Account

/// Een kaart met rijen onder elkaar.
struct MeerKaart<Inhoud: View>: View {
    @ViewBuilder var inhoud: () -> Inhoud
    var body: some View { VStack(spacing: 0) { inhoud() }.padding(.horizontal, 16).kaart() }
}

/// Een rij naar een andere pagina: titel, één korte regel en een pijltje.
struct MeerRij: View {
    let titel: String
    let detail: String
    /// De laatste rij van een kaart heeft geen lijn eronder.
    var laatste = false
    /// Voor een rij die iets onder zich openklapt in plaats van een pagina te openen.
    var uitgeklapt: Bool? = nil
    let actie: () -> Void

    var body: some View {
        Button(action: actie) {
            HStack(alignment: .center, spacing: 12) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(titel.afbreekbaar).font(.tekst(17, .semibold)).foregroundStyle(Kleur.tekst)
                    Text(detail).font(.tekst(14.5)).foregroundStyle(Kleur.dim)
                }
                .multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true)
                .frame(maxWidth: .infinity, alignment: .leading)
                Image(systemName: uitgeklapt == nil ? "chevron.right" : "chevron.down").font(.tekst(14, .semibold)).foregroundStyle(Color(hex: 0x8d8d8d))
                    .rotationEffect(.degrees(uitgeklapt == true ? 180 : 0)).accessibilityHidden(true)
            }
            .padding(.vertical, 9).frame(minHeight: 62)
            .overlay(alignment: .bottom) { if !laatste { Rectangle().fill(Kleur.kaartRand).frame(height: 1) } }
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain).accessibilityElement(children: .combine).accessibilityAddTraits(.isButton)
        .accessibilityValue(uitgeklapt.map { $0 ? t("Open") : t("Dicht") } ?? "")
    }
}

/// De schakelaar van de web-app: 56 op 32, geel met een donker bolletje als hij aan staat.
struct MeerSchakelaar: View {
    @Environment(\.accessibilityReduceMotion) private var stil
    let aan: Bool
    var bezig = false
    let label: String
    let actie: () -> Void

    var body: some View {
        Button(action: actie) {
            ZStack(alignment: aan ? .trailing : .leading) {
                Capsule().fill(aan ? Kleur.accent : Kleur.veld)
                Capsule().stroke(aan ? Kleur.accent : Kleur.lijn, lineWidth: 1)
                Circle().fill(aan ? Color(hex: 0x0f0f0f) : Kleur.dim).frame(width: 24, height: 24).padding(.horizontal, 3)
            }
            .frame(width: 56, height: 32)
            .animation(stil ? nil : .easeOut(duration: 0.18), value: aan)
            // Het tikvlak is groter dan de schakelaar zelf.
            .padding(.vertical, 8).padding(.horizontal, 6).contentShape(Rectangle())
        }
        .buttonStyle(.plain).disabled(bezig).opacity(bezig ? 0.6 : 1)
        .padding(.vertical, -8).padding(.horizontal, -6)
        .accessibilityLabel(label).accessibilityValue(aan ? t("Aan") : t("Uit")).accessibilityAddTraits(.isToggle)
    }
}

/// De stille knop: doorzichtig met een rand, of rood bij iets wat je niet kan terugdraaien. Gewone letters.
struct MeerStilKnop: ButtonStyle {
    var gevaar = false
    @Environment(\.isEnabled) private var actief

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.tekst(17, .semibold)).multilineTextAlignment(.center)
            .foregroundStyle(gevaar ? Color(hex: 0xff8080) : Color(hex: 0xececec))
            .padding(.horizontal, 16).padding(.vertical, 8).frame(maxWidth: .infinity, minHeight: 52)
            .background(Color.white.opacity(configuration.isPressed ? 0.06 : 0))
            .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).stroke(gevaar ? Color(hex: 0xff6b6b, alpha: 0.5) : Color(hex: 0x4a4a4a), lineWidth: 1))
            .opacity(actief ? 1 : 0.55)
            .contentShape(Rectangle())
    }
}

/// Een invoerveld zoals op Meer: donker vlak met een rand, 48 hoog.
struct MeerVeld: ViewModifier {
    func body(content: Content) -> some View {
        content
            .font(.tekst(17)).foregroundStyle(Kleur.tekst).tint(Kleur.accent)
            .padding(.horizontal, 14).frame(maxWidth: .infinity, minHeight: 48)
            .background(Kleur.veld)
            .clipShape(RoundedRectangle(cornerRadius: 13, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 13, style: .continuous).stroke(Kleur.lijn, lineWidth: 1))
    }
}

/// Een foutmelding in een vak, zoals `.error-state` van de web-app.
struct MeerFoutVak: View {
    let tekst: String
    var body: some View {
        Text(tekst).font(.tekst(15)).foregroundStyle(Color(hex: 0xffb8ad)).fixedSize(horizontal: false, vertical: true)
            .padding(16).frame(maxWidth: .infinity, alignment: .leading)
            .background(Color(hex: 0x351d1c)).clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).stroke(Color(hex: 0x8c4b48), lineWidth: 1))
            .accessibilityLabel(t("Fout: {tekst}", ["tekst": tekst]))
    }
}

/// Een korte melding onderaan het scherm, zoals de toast van de web-app.
struct MeerMelding: Equatable {
    let id = UUID()
    let tekst: String
    var fout = false
}

private struct MeerToast: ViewModifier {
    @Environment(\.accessibilityReduceMotion) private var stil
    @Binding var melding: MeerMelding?

    func body(content: Content) -> some View {
        content.overlay(alignment: .bottom) {
            if let melding {
                Text(melding.tekst).font(.tekst(15)).foregroundStyle(Kleur.tekst).fixedSize(horizontal: false, vertical: true)
                    .padding(.vertical, 14).padding(.horizontal, 20).frame(maxWidth: 440, alignment: .leading)
                    .background(melding.fout ? Color(hex: 0x351d1c) : Color(hex: 0x293326))
                    .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                    .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).stroke(melding.fout ? Color(hex: 0xa45450) : Color(hex: 0x789867), lineWidth: 1))
                    .shadow(color: .black.opacity(0.35), radius: 24, y: 12)
                    .padding(.horizontal, 20).padding(.bottom, 16)
                    .transition(.opacity)
                    .accessibilityAddTraits(.isStaticText)
                    .onTapGesture { self.melding = nil }
                    .task(id: melding.id) {
                        UIAccessibility.post(notification: .announcement, argument: melding.tekst)
                        try? await Task.sleep(nanoseconds: 6_000_000_000)
                        if !Task.isCancelled, self.melding?.id == melding.id { self.melding = nil }
                    }
            }
        }
        .animation(stil ? nil : .easeInOut(duration: 0.2), value: melding)
    }
}

extension View {
    func meerToast(_ melding: Binding<MeerMelding?>) -> some View { modifier(MeerToast(melding: melding)) }
}
