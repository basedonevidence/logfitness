// De schil van de app, zoals in de web-app: bovenaan de merkbalk, onderaan het menu met vijf tabbladen
// (Vandaag, Training, Voeding, Progressie, Meer). Elk tabblad heeft zijn eigen stapel pagina's en onthoudt
// waar je was. `Navigatie` laat een scherm naar een ander tabblad springen (een tegel, de kaart met doelen).
// Elk tabblad krijgt `paginaTab` (voor de teruglink van `PaginaKop`) en `inBeeld` mee (Bouwstenen.swift): de vijf
// tabbladen blijven leven met opacity 0, dus een scherm stopt zijn animaties en timers zelf als `inBeeld` false is.
import SwiftUI

enum Tab: String, CaseIterable, Identifiable {
    case vandaag, training, voeding, progressie, meer
    var id: String { rawValue }
    var label: String { rawValue.capitalized }
    /// Dezelfde tekens als in het menu van de web-app.
    var teken: String {
        switch self { case .vandaag: return "◉"; case .training: return "↗"; case .voeding: return "◔"; case .progressie: return "▥"; case .meer: return "⋯" }
    }
}

/// Een pagina waar een tabblad naartoe kan: elke agent van een scherm voegt hier zijn bestemmingen toe.
enum Route: Hashable {
    case dagboek, checkIn, weekreflectie, metingen, feedback, chat, kompas, kookboek, maaltijden, account, foto, gezondheid
}

@MainActor
final class Navigatie: ObservableObject {
    @Published var tab: Tab = .vandaag
    @Published var paden: [Tab: NavigationPath] = Dictionary(uniqueKeysWithValues: Tab.allCases.map { ($0, NavigationPath()) })

    /// Naar een tabblad; tik je op het tabblad waar je al bent, dan ga je terug naar zijn eerste pagina.
    func ga(_ nieuw: Tab) {
        if nieuw == tab { paden[nieuw] = NavigationPath() } else { tab = nieuw }
    }
    /// Een pagina openen bovenop het huidige tabblad.
    func open(_ route: Route) { paden[tab, default: NavigationPath()].append(route) }
    func pad(_ tab: Tab) -> Binding<NavigationPath> {
        Binding(get: { self.paden[tab] ?? NavigationPath() }, set: { self.paden[tab] = $0 })
    }
}

struct Schil: View {
    @EnvironmentObject private var sessie: Sessie
    @StateObject private var navigatie = Navigatie()
    @Environment(\.scenePhase) private var fase
    @State private var laatsteDag = Opmaak.iso(Date())

    var body: some View {
        VStack(spacing: 0) {
            MerkBalk()
            VerbindingBalk()
            ZStack {
                ForEach(Tab.allCases) { tab in
                    NavigationStack(path: navigatie.pad(tab)) {
                        wortel(tab).navigationDestination(for: Route.self) { bestemming($0) }
                    }
                    .environment(\.paginaTab, tab)
                    .environment(\.inBeeld, navigatie.tab == tab && fase == .active)
                    .environment(\.naarVandaag, { navigatie.paden[.vandaag] = NavigationPath(); navigatie.tab = .vandaag })
                    .opacity(navigatie.tab == tab ? 1 : 0).allowsHitTesting(navigatie.tab == tab)
                    .accessibilityHidden(navigatie.tab != tab)
                }
            }
            MenuBalk()
        }
        .background(Kleur.bg.ignoresSafeArea())
        .ignoresSafeArea(.keyboard, edges: .bottom)
        .environmentObject(navigatie)
        // Gegevens uit Apple Health meenemen bij het openen en bij terugkeer naar de app (alleen als de klant dat aanzette).
        // Wat zonder verbinding gelogd is, gaat bij het openen eerst mee.
        .task { Wachtrij.gedeeld.koppel(sessie) }
        // De voedingslijst en de oefenlijst alvast op het toestel zetten, voor wie straks geen verbinding heeft.
        .task(priority: .utility) { await Statisch.verwarm() }
        .task { Voedingslijst.laadExtra(sessie) }
        .task { await GezondheidKoppeling.gedeeld.syncAlsAan(sessie) }
        .onChange(of: fase) { if fase == .active { Task { await GezondheidKoppeling.gedeeld.syncAlsAan(sessie) } } }
        // Een nieuwe dag sinds de app laatst in beeld was: elk tabblad terug naar zijn eerste pagina, zodat geen
        // check-in of training van gisteren open blijft staan en ongemerkt op de verkeerde dag bewaard wordt.
        .onChange(of: fase) {
            guard fase == .active else { return }
            let nu = Opmaak.iso(Date())
            if nu != laatsteDag { laatsteDag = nu; for tab in Tab.allCases { navigatie.paden[tab] = NavigationPath() } }
        }
    }

    @ViewBuilder private func wortel(_ tab: Tab) -> some View {
        switch tab {
        case .vandaag: BeginScherm()
        case .training: WorkoutsScherm()
        case .voeding: VoedingScherm()
        case .progressie: ProgressieScherm()
        case .meer: MeerScherm()
        }
    }

    @ViewBuilder private func bestemming(_ route: Route) -> some View {
        switch route {
        case .checkIn: DagboekScherm()
        case .dagboek: DagboekOverzichtScherm()
        case .weekreflectie: WeekreflectieScherm()
        case .metingen: MetingenScherm()
        case .feedback: FeedbackScherm()
        case .chat: ChatScherm()
        case .kompas: KompasScherm()
        case .kookboek: KookboekScherm()
        case .maaltijden: MaaltijdenScherm()
        case .account: AccountScherm()
        case .foto: FotoScherm()
        case .gezondheid: GezondheidScherm()
        }
    }
}

/// De merkbalk: het logo met "PERSONAL COACHING", zoals bovenaan elke pagina van de web-app.
struct MerkBalk: View {
    @EnvironmentObject private var navigatie: Navigatie

    var body: some View {
        ZStack {
            Text(Omgeving.isLokaal && !Omgeving.zonderLabel ? "LOKAAL · TESTDATA" : "").font(.tekst(8, .medium)).tracking(1).foregroundStyle(Color(hex: 0x8a7952)).lineLimit(1)
                .frame(maxWidth: .infinity, alignment: .leading)
            Button { navigatie.ga(.vandaag); navigatie.paden[.vandaag] = NavigationPath() } label: {
                HStack(spacing: 10) {
                    Image("LogoBalk").resizable().scaledToFit().frame(height: 40).grayscale(1).brightness(0.25)
                    Text("PERSONAL\nCOACHING").font(.tekst(7, .medium)).tracking(2).foregroundStyle(Kleur.tekst).lineSpacing(2).fixedSize()
                }
            }
            .buttonStyle(.plain).accessibilityLabel("MDK vandaag")
        }
        .padding(.horizontal, 20).frame(height: 58)
        .background(Kleur.bg)
        .overlay(alignment: .bottom) { Rectangle().fill(Color(hex: 0x252119)).frame(height: 1) }
    }
}

/// Het menu onderaan: vijf tabbladen, het actieve in het geel met een lichte gloed.
struct MenuBalk: View {
    @EnvironmentObject private var navigatie: Navigatie

    var body: some View {
        HStack(spacing: 0) {
            ForEach(Tab.allCases) { tab in
                let actief = navigatie.tab == tab
                Button { navigatie.ga(tab) } label: {
                    VStack(spacing: 5) {
                        Text(tab.teken).font(.system(size: 19)).frame(height: 22)
                        Text(tab.label).font(.tekst(11.5, .medium)).lineLimit(1).minimumScaleFactor(0.8)
                    }
                    .foregroundStyle(actief ? Kleur.accent : Color(hex: 0xb9b9b9))
                    .frame(maxWidth: .infinity, minHeight: 56)
                    .background(actief ? Kleur.accent.opacity(0.06) : .clear)
                    .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel(tab.label).accessibilityAddTraits(actief ? .isSelected : [])
            }
        }
        .padding(.horizontal, 12).padding(.top, 8).padding(.bottom, 4)
        .background(Color(hex: 0x0f0f0f, alpha: 0.96).ignoresSafeArea(edges: .bottom))
        .overlay(alignment: .top) { Rectangle().fill(Color(hex: 0x302819)).frame(height: 1) }
    }
}

/// Een pagina die nog niet in de app zit.
struct NogNiet: View {
    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                PaginaKop(titel: "Binnenkort")
                Text("Deze pagina zit nog niet in de app. Gebruik hiervoor nog even de web-app.").font(.tekst(16)).foregroundStyle(Kleur.dim)
            }
            .padding(20)
        }
        .pagina()
    }
}

