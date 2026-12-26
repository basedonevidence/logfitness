// De brug naar het kookboek, zoals app/kookboek.html en kookboek-handoff.js: de server geeft een eenmalig
// inlogadres (kookboek/handoff) en de app opent het kookboek daarmee in de browser. Lukt dat niet, dan blijft de
// gewone weg open: het inlogscherm van het kookboek. Het kookboek zelf is een andere app.
import SwiftUI

struct KookboekScherm: View {
    @EnvironmentObject private var sessie: Sessie
    @EnvironmentObject private var navigatie: Navigatie
    @Environment(\.dismiss) private var terug
    @Environment(\.openURL) private var openURL

    static let adres = "https://kookboek.meerdankrachttraining.com"
    enum Stand { case bezig, open, mislukt(titel: String, uitleg: String) }
    @State private var stand = Stand.bezig

    private var titel: String {
        switch stand { case .bezig: return t("Je kookboek gaat open."); case .open: return t("Je bent ingelogd."); case .mislukt(let titel, _): return titel }
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 0) {
                VoedingKicker(tekst: "Kookboek").padding(.top, 8)
                Text(titel.uppercased()).font(.kop(54)).lineSpacing(-4).minimumScaleFactor(0.6).padding(.top, 10)
                    .foregroundStyle(LinearGradient(colors: [.white, Color(hex: 0xaaaaaa), Color(hex: 0x777777)], startPoint: .top, endPoint: .bottom))
                    .fixedSize(horizontal: false, vertical: true).accessibilityAddTraits(.isHeader)
                switch stand {
                case .bezig:
                    HStack(spacing: 10) { ProgressView().tint(Kleur.accent); Text(t("Even geduld, we loggen je in.")).font(.tekst(16)).foregroundStyle(Kleur.dim) }.padding(.top, 20)
                case .open:
                    Text(t("Het kookboek opent nu.")).font(.tekst(16)).foregroundStyle(Kleur.dim).padding(.top, 20)
                    Button(t("Kookboek opnieuw openen")) { Task { await start() } }.buttonStyle(HoofdKnop()).padding(.top, 28)
                    Button(t("Terug naar vandaag")) { naarVandaag() }.buttonStyle(VoedingStilKnop()).padding(.top, 14)
                case .mislukt(_, let uitleg):
                    Text(uitleg).font(.tekst(16)).foregroundStyle(Kleur.dim).lineSpacing(6).padding(.top, 20).fixedSize(horizontal: false, vertical: true)
                    Button(t("Open het kookboek")) { if let url = URL(string: Self.adres + "/login.html") { openURL(url) } }.buttonStyle(HoofdKnop()).padding(.top, 28)
                    Button(t("Terug naar vandaag")) { naarVandaag() }.buttonStyle(VoedingStilKnop()).padding(.top, 14)
                }
            }
            .padding(.horizontal, 20).padding(.bottom, 40).frame(maxWidth: .infinity, alignment: .leading)
        }
        .pagina()
        .task { await start() }
    }

    private func naarVandaag() { terug(); navigatie.ga(.vandaag) }

    /// Het adres dat de server teruggeeft mag alleen gevolgd worden als het een echt handoff-adres is over https
    /// (of naar een lokale testserver).
    static func geldig(_ adres: String?) -> URL? {
        guard let adres, let delen = URLComponents(string: adres), let url = delen.url else { return nil }
        let lokaal = delen.scheme == "http" && ["localhost", "127.0.0.1", "[::1]", "::1"].contains(delen.host ?? "")
        let vraag = delen.queryItems ?? []
        guard delen.scheme == "https" || lokaal, vraag.first(where: { $0.name == "op" })?.value == "handoff",
              !(vraag.first(where: { $0.name == "token_hash" })?.value ?? "").isEmpty else { return nil }
        return url
    }

    /// Wat de klant leest als de doorlogin niet lukt. Altijd met de uitweg: zelf een code aanvragen.
    static func melding(_ code: String?) -> Stand {
        let uitweg = t("Probeer het straks opnieuw. Logde je al eerder in het kookboek in, dan kun je daar ook een inlogcode aanvragen met het e-mailadres van je account.")
        switch code {
        case "KOOKBOEK_NOT_CONFIGURED": return .mislukt(titel: t("Het kookboek staat klaar, de doorlogin nog niet."), uitleg: uitweg)
        case "AUTH_REQUIRED": return .mislukt(titel: t("Je sessie is verlopen."), uitleg: t("Log opnieuw in en probeer het dan nog eens."))
        case "RATE_LIMITED": return .mislukt(titel: t("Even wachten."), uitleg: t("Je probeerde het net al een paar keer. Wacht een paar minuten en probeer dan opnieuw."))
        case "OFFLINE": return .mislukt(titel: t("Geen verbinding."), uitleg: t("Controleer je internetverbinding en probeer opnieuw."))
        default: return .mislukt(titel: t("Automatisch inloggen lukte niet."), uitleg: uitweg)
        }
    }

    private func start() async {
        stand = .bezig
        do {
            let uit: JSON = try await API(sessie: sessie).post("kookboek/handoff", [:], wacht: 15)
            guard let url = Self.geldig(uit["url"].tekst) else { stand = Self.melding("MISLUKT"); return }
            stand = .open
            openURL(url)
        } catch {
            let f = error as? AppFout
            stand = Self.melding(f?.status == nil ? "OFFLINE" : f?.status == 401 ? "AUTH_REQUIRED" : f?.code)
        }
    }
}
