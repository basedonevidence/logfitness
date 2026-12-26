// De schil van de app, zoals in de web-app: bovenaan de merkbalk, onderaan het menu met vijf tabbladen
// (Vandaag, Training, Voeding, Progressie, Meer). Elk tabblad heeft zijn eigen stapel pagina's en onthoudt
// waar je was. `Navigatie` laat een scherm naar een ander tabblad springen (een tegel, de kaart met doelen).
// Elk tabblad krijgt `paginaTab` (voor de teruglink van `PaginaKop`) en `inBeeld` mee (Bouwstenen.swift): de vijf
// tabbladen blijven leven met opacity 0, dus een scherm stopt zijn animaties en timers zelf als `inBeeld` false is.
// Naar rechts vegen brengt je op een eerste pagina naar het tabblad waar je vandaan kwam (TerugVegen.swift).
import SwiftUI

enum Tab: String, CaseIterable, Identifiable {
    case vandaag, training, voeding, progressie, meer
    var id: String { rawValue }
    var label: String {
        switch self {
        case .vandaag: return t("Vandaag")
        case .training: return t("Training")
        case .voeding: return t("Voeding")
        case .progressie: return t("Progressie")
        case .meer: return t("Meer")
        }
    }
    /// Het lijnicoontje in het menu, in dezelfde lijnstijl als de tegels van het beginscherm (Assets.xcassets/Menu...).
    var icoon: String {
        switch self {
        case .vandaag: return "MenuVandaag"
        case .training: return "MenuTraining"
        case .voeding: return "MenuVoeding"
        case .progressie: return "MenuProgressie"
        case .meer: return "MenuMeer"
        }
    }
}

/// Een pagina waar een tabblad naartoe kan: elke agent van een scherm voegt hier zijn bestemmingen toe.
enum Route: Hashable {
    case dagboek, checkIn, weekreflectie, metingen, feedback, chat, kompas, kookboek, maaltijden, account, foto, gezondheid
    // De eigen schermen achter de rijen van Meer (nr. 22).
    case hulp, overJou, mdktjeMagZien, wachtwoord, privacy
}

@MainActor
final class Navigatie: ObservableObject {
    @Published var tab: Tab = .vandaag { didSet { if tab != oldValue { onthoud(oldValue) } } }
    @Published var paden: [Tab: NavigationPath] = Dictionary(uniqueKeysWithValues: Tab.allCases.map { ($0, NavigationPath()) })

    /// Naar een tabblad; tik je op het tabblad waar je al bent, dan ga je terug naar zijn eerste pagina.
    func ga(_ nieuw: Tab) {
        if nieuw == tab { paden[nieuw] = NavigationPath() } else { tab = nieuw }
    }
    /// Een pagina openen bovenop het huidige tabblad, zodat terug je weer brengt waar je was.
    func open(_ route: Route) { paden[tab, default: NavigationPath()].append(route) }
    /// Hetzelfde voor een pagina van Progressie of van Metingen.
    func toon<P: Hashable>(_ pagina: P) { paden[tab, default: NavigationPath()].append(pagina) }
    /// "Voedingsdoelen aanpassen" op een andere pagina: naar Voeding, met het blad van je doelen open.
    @Published var doelenVraag = 0
    func naarDoelen() { paden[.voeding] = NavigationPath(); tab = .voeding; doelenVraag += 1 }
    func pad(_ tab: Tab) -> Binding<NavigationPath> {
        Binding(get: { self.paden[tab] ?? NavigationPath() }, set: { self.paden[tab] = $0 })
    }

    /// De tabbladen waar je eerder was, het laatste achteraan. Vandaag is het begin: verder terug kan je niet.
    private var eerder: [Tab] = []
    private func onthoud(_ van: Tab) { eerder = tab == .vandaag ? [] : eerder.filter { $0 != van && $0 != tab } + [van] }
    /// Het tabblad waar je vandaan kwam, of nil op Vandaag.
    var vorige: Tab? { tab == .vandaag ? nil : eerder.last ?? .vandaag }
    func terugNaarVorige() {
        guard let naar = vorige else { return }
        let rest = Array(eerder.dropLast())
        tab = naar
        eerder = naar == .vandaag ? [] : rest
    }
}

struct Schil: View {
    @EnvironmentObject private var sessie: Sessie
    @StateObject private var navigatie = Navigatie()
    @ObservedObject private var taal = Taal.nu
    @Environment(\.scenePhase) private var fase
    @State private var laatsteDag = Opmaak.iso(Date())

    var body: some View {
        VStack(spacing: 0) {
            MerkBalk()
            VerbindingBalk()
            Tabbladen(appActief: fase == .active)
            MenuBalk()
        }
        // Een andere taal tekent alle schermen opnieuw. Waar je was blijft staan (`navigatie`), en wat je typte staat als
        // concept op het toestel.
        .id(taal.code)
        .background(Kleur.bg.ignoresSafeArea())
        .ignoresSafeArea(.keyboard, edges: .bottom)
        .environmentObject(navigatie)
        .onAppear { TabVeeg.gedeeld.navigatie = navigatie }
        // Gegevens uit Apple Health meenemen bij het openen en bij terugkeer naar de app (alleen als de klant dat aanzette).
        // Wat zonder verbinding gelogd is, gaat bij het openen eerst mee.
        .task { Wachtrij.gedeeld.koppel(sessie) }
        // De voedingslijst en de oefenlijst alvast op het toestel zetten, voor wie straks geen verbinding heeft.
        .task(priority: .utility) { await Statisch.verwarm() }
        .task { Voedingslijst.laadExtra(sessie) }
        // De taal van het account geldt op elk toestel van de klant (nr. 34); de Engelse namen van de voedingslijst enkel
        // voor wie Engels koos.
        .task { await TaalKeuze.volgAccount(sessie) }
        .task(id: taal.code) { await VoedingTaal.laad() }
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
}

/// De vijf tabbladen, op elkaar gelegd. De gegevens van Progressie horen bij alle vijf: "Mijn training-data" opent bovenop
/// Training en "Mijn voeding-data" bovenop Voeding, zodat terugvegen je weer brengt waar je was.
private struct Tabbladen: View {
    @EnvironmentObject private var navigatie: Navigatie
    @StateObject private var progressie = ProgressieBron()
    let appActief: Bool

    var body: some View {
        ZStack {
            ForEach(Tab.allCases) { tab in
                let actief = navigatie.tab == tab
                NavigationStack(path: navigatie.pad(tab)) {
                    wortel(tab)
                        .navigationDestination(for: Route.self) { bestemming($0) }
                        .navigationDestination(for: ProgressiePagina.self) { ProgressieDeelScherm(pagina: $0, bron: progressie) }
                        .navigationDestination(for: MetingenPagina.self) { pagina in
                            switch pagina {
                            case .dag(let dag, let van): MetingenScherm(dag: dag, terug: van.naam)
                            case .alle(let van): MetingenLijst(terug: van.naam)
                            }
                        }
                }
                .environment(\.paginaTab, tab)
                .environment(\.inBeeld, actief && appActief)
                .environment(\.naarVandaag, { navigatie.paden[.vandaag] = NavigationPath(); navigatie.tab = .vandaag })
                .accessibilityHidden(!actief)
                .modifier(TabLaag(tab: tab, actief: actief))
            }
        }
    }

    @ViewBuilder private func wortel(_ tab: Tab) -> some View {
        switch tab {
        case .vandaag: BeginScherm()
        case .training: WorkoutsScherm()
        case .voeding: VoedingScherm()
        case .progressie: ProgressieScherm(bron: progressie)
        case .meer: MeerScherm()
        }
    }

    @ViewBuilder private func bestemming(_ route: Route) -> some View {
        switch route {
        case .checkIn: DagboekScherm()
        // De weekreflectie is een deel van het dagboek geworden (nr. 24): wie er nog heen gaat, komt bij zijn eerdere dagen.
        case .dagboek, .weekreflectie: DagboekOverzichtScherm()
        case .metingen: MetingenScherm()
        case .feedback: FeedbackScherm()
        case .chat: ChatScherm()
        case .kompas: KompasScherm()
        case .kookboek: KookboekScherm()
        case .maaltijden: MaaltijdenScherm()
        case .account: AccountScherm()
        case .foto: FotoScherm()
        case .gezondheid: GezondheidScherm()
        case .hulp: HulpScherm()
        case .overJou: MeerOverJouScherm()
        case .mdktjeMagZien: MeerMagZienScherm()
        case .wachtwoord: AccountWachtwoordScherm()
        case .privacy: MeerPrivacyScherm()
        }
    }
}

/// De merkbalk: het logo met "PERSONAL COACHING" en rechts de taalkeuze, zoals bovenaan elke pagina van de web-app.
/// De twee woorden horen bij het logo: ze houden hun vaste maat, en de schermlezer krijgt de naam van de knop.
struct MerkBalk: View {
    @EnvironmentObject private var navigatie: Navigatie

    var body: some View {
        ZStack {
            // Enkel op de testserver van deze Mac: zo verwar je een testversie nooit met de echte app.
            if Omgeving.isLokaal && !Omgeving.zonderLabel {
                Text("Test").font(.tekst(13, .medium)).foregroundStyle(Color(hex: 0xb39c63)).lineLimit(1)
                    .frame(maxWidth: .infinity, alignment: .leading)
            }
            Button { navigatie.ga(.vandaag); navigatie.paden[.vandaag] = NavigationPath() } label: {
                HStack(spacing: 10) {
                    Image("LogoBalk").resizable().scaledToFit().frame(height: 40).grayscale(1).brightness(0.25)
                    Text(verbatim: "PERSONAL\nCOACHING").font(.custom("Hanken Grotesk", fixedSize: 8).weight(.semibold)).tracking(1.6)
                        .foregroundStyle(Color(hex: 0xcfcfcf)).lineSpacing(2).fixedSize()
                }
                .frame(minWidth: 44, minHeight: 44).contentShape(Rectangle())
            }
            .buttonStyle(.plain).accessibilityLabel(t("MDK Personal Coaching, naar Vandaag"))
            TaalKnoppen().frame(maxWidth: .infinity, alignment: .trailing).padding(.trailing, -12)
        }
        .padding(.horizontal, 20).frame(maxWidth: .infinity).frame(height: 58)
        .background(Kleur.bg)
        .overlay(alignment: .bottom) { Rectangle().fill(Color(hex: 0x252119)).frame(height: 1) }
        .dynamicTypeSize(...DynamicTypeSize.xLarge)
    }
}

/// Het menu onderaan: vijf tabbladen met een lijnicoontje, het actieve in het geel met een lichte gloed.
/// Het menu groeit een beetje mee met de letterinstelling; bij heel grote letters toont iOS de naam groot op het
/// scherm zolang je een tabblad ingedrukt houdt, zoals in de eigen apps van Apple.
struct MenuBalk: View {
    @EnvironmentObject private var navigatie: Navigatie
    @ObservedObject private var veeg = TabVeeg.gedeeld

    var body: some View {
        // Laat je een veeg los, dan licht het vorige tabblad meteen op.
        let nu = veeg.stand.flatMap { $0.landt ? $0.onder : nil } ?? navigatie.tab
        HStack(spacing: 0) {
            ForEach(Tab.allCases) { tab in
                let actief = nu == tab
                Button { navigatie.ga(tab) } label: {
                    VStack(spacing: 4) {
                        Image(tab.icoon).renderingMode(.template).resizable().scaledToFit().frame(width: 24, height: 24).accessibilityHidden(true)
                        Text(tab.label).font(.tekst(13, .medium)).lineLimit(1).minimumScaleFactor(0.85)
                    }
                    .foregroundStyle(actief ? Kleur.accent : Color(hex: 0xcfcfcf))
                    .frame(maxWidth: .infinity, minHeight: 58)
                    .background(actief ? Kleur.accent.opacity(0.06) : .clear)
                    .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel(tab.label).accessibilityAddTraits(actief ? .isSelected : [])
                .accessibilityShowsLargeContentViewer { Label { Text(tab.label) } icon: { Image(tab.icoon).renderingMode(.template) } }
            }
        }
        .padding(.horizontal, 6).padding(.top, 6).padding(.bottom, 2)
        .dynamicTypeSize(...DynamicTypeSize.xxLarge)
        .background(Color(hex: 0x121212).ignoresSafeArea(edges: .bottom))
        .overlay(alignment: .top) { Rectangle().fill(Color(hex: 0x272727)).frame(height: 1) }
    }
}
