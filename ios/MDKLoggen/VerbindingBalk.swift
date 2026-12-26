// De balk "Geen verbinding" (assets/ui/offline-balk.js) en de pagina "Even geen verbinding" (app/offline.html).
// De balk verschijnt wanneer het toestel geen internet heeft. Komt de verbinding terug, dan wordt de balk een knop
// om te verversen: een scherm herlaadt nooit vanzelf, want de klant kan midden in een training zitten.
// Een scherm dat wil verversen luistert naar `Notification.Name.verbindingVerversen`.
import SwiftUI
import Network

extension Notification.Name {
    /// De klant tikte op "Je hebt weer verbinding. Tik om te verversen."
    static let verbindingVerversen = Notification.Name("mdk.verbinding.verversen")
}

/// Houdt bij of het toestel internet heeft. Eén wacht voor de hele app.
@MainActor
final class VerbindingWacht: ObservableObject {
    static let gedeeld = VerbindingWacht()

    @Published private(set) var online = true
    /// De verbinding viel weg en is terug: de balk biedt aan om te verversen.
    @Published private(set) var terug = false

    private let monitor = NWPathMonitor()

    private init() {
        monitor.pathUpdateHandler = { [weak self] pad in
            let ok = pad.status == .satisfied
            Task { @MainActor in self?.zet(ok) }
        }
        monitor.start(queue: DispatchQueue(label: "mdk.verbinding"))
    }

    private func zet(_ ok: Bool) {
        guard ok != online else { return }
        online = ok
        terug = ok
    }

    func ververs() {
        terug = false
        NotificationCenter.default.post(name: .verbindingVerversen, object: nil)
    }
}

/// De balk onder de merkbalk. Zonder verbinding: de melding. Verbinding terug: de knop om te verversen.
/// `standVan`: toont een scherm een kopie van het toestel, geef dan mee van wanneer ze is.
struct VerbindingBalk: View {
    @ObservedObject private var wacht = VerbindingWacht.gedeeld
    var standVan: Date? = nil

    var body: some View {
        Group {
            if !wacht.online {
                Text(tekst).modifier(BalkVorm())
                    .accessibilityAddTraits(.updatesFrequently)
            } else if wacht.terug {
                Button { wacht.ververs() } label: {
                    Text(t("Je hebt weer verbinding. Tik om te verversen.")).underline().modifier(BalkVorm())
                }
                .buttonStyle(.plain)
            }
        }
        .animation(.easeInOut(duration: 0.2), value: wacht.online)
        .animation(.easeInOut(duration: 0.2), value: wacht.terug)
    }

    private var tekst: String {
        guard let standVan else { return t("Geen verbinding.") }
        let f = DateFormatter()
        f.locale = Opmaak.locale
        f.timeZone = TimeZone(identifier: "Europe/Brussels")
        f.dateFormat = "d MMMM 'om' HH:mm"
        return t("Geen verbinding. Je ziet de stand van {wanneer}.", ["wanneer": f.string(from: standVan)])
    }

    private struct BalkVorm: ViewModifier {
        func body(content: Content) -> some View {
            content
                .font(.tekst(15)).lineSpacing(3).foregroundStyle(Color(hex: 0xecdca6))
                .multilineTextAlignment(.leading)
                .frame(maxWidth: .infinity, minHeight: 24, alignment: .leading)
                .padding(.vertical, 10).padding(.horizontal, 20)
                .frame(minHeight: 44)
                .background(Color(hex: 0x2b2618))
                .overlay(alignment: .bottom) { Rectangle().fill(Kleur.lijn).frame(height: 1) }
                .contentShape(Rectangle())
        }
    }
}

/// De pagina "Even geen verbinding" van de web-app, voor wanneer de app zonder internet niets kan tonen.
struct VerbindingScherm: View {
    /// Wat "Opnieuw naar Vandaag" doet (opnieuw laden).
    var opnieuw: () -> Void = { VerbindingWacht.gedeeld.ververs() }

    private let geel = Color(hex: 0xe5f067), dim = Color(hex: 0xa6aba5)

    var body: some View {
        ZStack {
            Color(hex: 0x101112).ignoresSafeArea()
            ScrollView {
                VStack(alignment: .leading, spacing: 0) {
                    Image("Logo").resizable().scaledToFit().frame(width: 88, height: 88).padding(.bottom, 38)
                        .accessibilityLabel("MDK Personal Coaching")
                    Text(t("Even geen verbinding").uppercased()).font(.tekst(13, .semibold)).tracking(1.7).foregroundStyle(geel)
                    Text(t("Je coaching staat klaar zodra je weer online bent."))
                        .font(.tekst(28, .bold)).tracking(-1).foregroundStyle(Color(hex: 0xf3f4ed))
                        .fixedSize(horizontal: false, vertical: true).padding(.top, 18).padding(.bottom, 26)
                    alinea(t("Deze pagina toont geen persoonlijke gegevens. Maak verbinding met internet om je registraties, schema en feedback te openen."), 15)
                    alinea(t("Heb je op dit toestel een lokaal concept bewaard? Open na het verbinden dezelfde registratie om verder te gaan."), 15).padding(.top, 14)
                    Rectangle().fill(Color(hex: 0x303430)).frame(height: 1).padding(.top, 24)
                    alinea(t("Offline zijn niet alle functies beschikbaar. Deze pagina verstuurt niets en kan niet controleren welke concepten op je toestel staan."), 13).padding(.top, 20)
                    Button(action: opnieuw) {
                        HStack(spacing: 28) {
                            Text(t("Opnieuw naar Vandaag")).font(.tekst(16, .bold))
                            Image(systemName: "arrow.up.right").font(.system(size: 14, weight: .bold)).accessibilityHidden(true)
                        }
                        .foregroundStyle(Color(hex: 0x101112))
                        .padding(.horizontal, 20).frame(minHeight: 52)
                        .background(geel).clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
                    }
                    .buttonStyle(.plain).padding(.top, 28)
                    alinea(t("Gebruik voor je concepten hetzelfde toestel en account."), 13).padding(.top, 20)
                }
                .frame(maxWidth: 560, alignment: .leading)
                .padding(.horizontal, 24).padding(.vertical, 32)
            }
        }
    }

    private func alinea(_ tekst: String, _ maat: CGFloat) -> some View {
        Text(tekst).font(.tekst(maat)).lineSpacing(maat * 0.6).foregroundStyle(dim).fixedSize(horizontal: false, vertical: true)
    }
}
