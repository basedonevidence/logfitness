// "Hulp" (nr. 22): een handvol korte vragen en antwoorden, en een knop om te mailen. De inhoud komt uit
// /data/hulp.json, hetzelfde bestand als op web, en blijft op het toestel staan voor wie geen verbinding heeft.
// In de app uit de App Store staat er geen knop of link naar Skool (beslist op 11/12/2026).
import SwiftUI

struct HulpInhoud {
    struct Vraag: Identifiable { let id: Int; let vraag: String; let antwoord: [String] }
    var mail = HulpInhoud.vasteMail
    var vragen: [Vraag] = []

    static let vasteMail = "info@example.com"

    init() {}
    /// Leest het bestand in de taal van de app; ontbreekt een vraag in het Engels, dan staat ze er in het Nederlands.
    init?(_ data: Data?) {
        guard let data, let j = try? JSONDecoder().decode(JSON.self, from: data) else { return nil }
        if let adres = j["mail"].tekst, adres.contains("@") { mail = adres }
        vragen = j["vragen"].lijst.enumerated().compactMap { i, rij in
            let eigen = rij[Taal.nu.code], kies = (eigen["v"].tekst ?? "").isEmpty ? rij["nl"] : eigen
            let antwoord = (kies["a"].tekst ?? "").components(separatedBy: .newlines).map { $0.trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty }
            guard let vraag = kies["v"].tekst, !vraag.isEmpty, !antwoord.isEmpty else { return nil }
            return Vraag(id: i, vraag: vraag, antwoord: antwoord)
        }
        if vragen.isEmpty { return nil }
    }
}

struct HulpScherm: View {
    @Environment(\.openURL) private var openURL
    @Environment(\.accessibilityReduceMotion) private var stil
    @State private var inhoud = HulpInhoud()
    @State private var geladen = false
    @State private var open: Int?
    @State private var geenMail = false

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 0) {
                PaginaKop(titel: t("Hulp")).padding(.bottom, 14)
                if !inhoud.vragen.isEmpty {
                    MeerKaart { ForEach(inhoud.vragen) { rij($0) } }
                } else if geladen {
                    PaginaFout(tekst: t("De vragen konden niet worden geladen. Kijk of je verbinding hebt en probeer opnieuw.")) { Task { await laad() } }
                } else {
                    ProgressView().tint(Kleur.accent).frame(maxWidth: .infinity, minHeight: 120)
                }
                Text(t("Staat je vraag er niet bij?")).font(.tekst(18, .semibold)).foregroundStyle(Kleur.tekst).accessibilityAddTraits(.isHeader).padding(.top, 26)
                Button(t("Mail ons"), action: mail).buttonStyle(HoofdKnop()).padding(.top, 12)
                    .accessibilityHint(inhoud.mail)
                Text(geenMail ? t("Er opent geen mailapp. Mail naar {mail}.", ["mail": inhoud.mail]) : inhoud.mail)
                    .font(.tekst(15)).foregroundStyle(geenMail ? Kleur.fout : Kleur.dim).textSelection(.enabled)
                    .multilineTextAlignment(.center).frame(maxWidth: .infinity).padding(.top, 12)
            }
            .padding(.horizontal, 20).padding(.top, 8).padding(.bottom, 32)
        }
        .pagina()
        .task { if !geladen { await laad() } }
    }

    private func rij(_ v: HulpInhoud.Vraag) -> some View {
        let staatOpen = open == v.id
        return VStack(alignment: .leading, spacing: 0) {
            Button { withAnimation(stil ? nil : .easeOut(duration: 0.18)) { open = staatOpen ? nil : v.id } } label: {
                HStack(alignment: .center, spacing: 12) {
                    Text(v.vraag).font(.tekst(17, .semibold)).foregroundStyle(Kleur.tekst).multilineTextAlignment(.leading)
                        .fixedSize(horizontal: false, vertical: true).frame(maxWidth: .infinity, alignment: .leading)
                    Image(systemName: "chevron.down").font(.tekst(14, .semibold)).foregroundStyle(Color(hex: 0x8d8d8d))
                        .rotationEffect(.degrees(staatOpen ? 180 : 0)).accessibilityHidden(true)
                }
                .padding(.vertical, 14).frame(minHeight: 58).contentShape(Rectangle())
            }
            .buttonStyle(.plain).accessibilityLabel(v.vraag).accessibilityValue(staatOpen ? t("Open") : t("Dicht"))
            if staatOpen {
                VStack(alignment: .leading, spacing: 10) { ForEach(Array(v.antwoord.enumerated()), id: \.offset) { _, alinea in Text(alinea) } }
                    .font(.tekst(16)).foregroundStyle(Color(hex: 0xd6d6d6)).lineSpacing(4).textSelection(.enabled)
                    .fixedSize(horizontal: false, vertical: true).padding(.bottom, 16)
            }
        }
        .overlay(alignment: .bottom) { if v.id != inhoud.vragen.last?.id { Rectangle().fill(Kleur.kaartRand).frame(height: 1) } }
    }

    private func laad() async {
        geladen = false
        if let nieuw = HulpInhoud(await Statisch.haal("data/hulp.json")) { inhoud = nieuw }
        geladen = true
    }

    /// Opent de mailapp met een onderwerp dat zegt om welke app het gaat. Zonder mailapp staat het adres er voluit.
    private func mail() {
        let versie = Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? ""
        var delen = URLComponents()
        delen.scheme = "mailto"; delen.path = inhoud.mail
        delen.queryItems = [URLQueryItem(name: "subject", value: t("Vraag over de app (iPhone, versie {versie})", ["versie": versie]))]
        guard let url = delen.url else { geenMail = true; return }
        openURL(url) { gelukt in geenMail = !gelukt }
    }
}
