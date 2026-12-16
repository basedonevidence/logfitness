// Het MDK'tje dat beweegt: de speler (zelfde bediening als `mdktjeSpeler` in assets/ui/mdktje.js) en de views die
// hem tonen.
//  MDKtjeSpeler      een figuur dat van stand wisselt: overgang, animatie, overgang terug naar zijn basis, en in
//                    rust af en toe een tussendoortje
//  MDKtjeFiguur      toont een speler (of maakt er zelf een met een basis)
//  MDKtjeStandBeeld  één stand zonder regelaar: voor de kleine figuurtjes bij elk antwoord (`mdktjeHtml`)
// "Verminder beweging": hij staat stil in zijn basisstand, zonder overgangen en zonder lus.
import SwiftUI
import UIKit

/// Welke feestdag een speler volgt.
enum MDKtjeFeestKeuze {
    /// De feestdag van vandaag op dit toestel, als het er een is.
    case vandaag
    case geen
    case dag(MDKtjeFeestdag)
}

@MainActor
final class MDKtjeSpeler: ObservableObject {
    enum Fase { case stand, overgang }

    /// Het beeld dat er nu staat, en sinds wanneer (de animaties van een beeld beginnen als het verschijnt).
    @Published private(set) var beeld: MDKtjeBeeld
    @Published private(set) var sinds = Date()
    /// Minder beweging: alleen het stilstaande beeld van de basis.
    @Published private(set) var stil: Bool

    /// De uitwerking die speelt ("record-stang") en wat er gevraagd werd ("record").
    private(set) var stand: MDKtjeStand
    private(set) var scenario: MDKtjeStand
    private(set) var fase = Fase.stand
    /// De basis waar hij naar terugkeert.
    private(set) var basis: MDKtjeStand
    /// De feestdag die hij vandaag viert, of nil.
    let feest: MDKtjeFeestdag?
    /// false als de app of het scherm niet in beeld is: dan slaat hij een tussendoortje over.
    var zichtbaar = true

    private let tussendoor: Bool
    private let onthoudt: Bool
    private let draagt: MDKtjeDraagt?
    private var basisStand: MDKtjeStand
    private var rustStand: MDKtjeStand?
    private var beurt = 0
    private var gestopt = false
    private var vorige = -1
    private var tellers: [String: Int] = [:]

    /// De uitwerkingen van een scenario komen om de beurt, en dat wordt op het toestel onthouden: wie de app morgen
    /// opent, ziet de volgende. Zelfde sleutel als de web-app.
    static let beurtSleutel = "mdk2-mdktje-beurt"

    /// - Parameters:
    ///   - basis: de stand waarin hij blijft staan (rust, ochtend, laat, denkt, typen ...). Iets anders dan een basis wordt de rust.
    ///   - tussendoor: in rust af en toe een tussendoortje.
    ///   - feest: de feestdag (standaard die van vandaag); `.geen` zet hem uit.
    ///   - stil: minder beweging; standaard de instelling van het toestel.
    ///   - onthoudt: bewaar op het toestel welke uitwerking aan de beurt is.
    init(basis: MDKtjeStand = .rust, tussendoor: Bool = true, feest: MDKtjeFeestKeuze = .vandaag, stil: Bool? = nil, onthoudt: Bool = true) {
        let dag: MDKtjeFeestdag?
        switch feest {
        case .vandaag: dag = MDKtjeFeestdagen.op(MDKtjeFeestdagen.lokaleDag())
        case .geen: dag = nil
        case .dag(let d): dag = d
        }
        self.feest = dag
        draagt = dag?.draagt
        // Op een dag van herdenken geen tussendoortjes.
        self.tussendoor = tussendoor && dag?.rustig != true
        self.onthoudt = onthoudt
        self.stil = stil ?? UIAccessibility.isReduceMotionEnabled
        let naam = MDKtjeStanden.isBasis(basis) ? basis : .rust
        self.basis = naam
        // Voorlopig, tot de uitwerking gekozen is (alle opgeslagen eigenschappen moeten eerst een waarde hebben).
        basisStand = naam; stand = naam; scenario = naam
        beeld = MDKtjeBeeld(stand: naam, draagt: dag?.draagt)
        basisStand = basisStandVan(naam)
        zet(basisStand, naam)
        if !self.stil { rust(beurt) }
    }

    // MARK: Bediening

    /// Eén animatie spelen en daarna terug naar de basis. Met `basis` wisselt de basis mee, zonder er eerst naartoe
    /// te gaan: van nadenken rechtstreeks naar het antwoord, en dan naar de rust.
    func speel(_ naam: MDKtjeStand, basis nieuw: MDKtjeStand? = nil) {
        if gestopt { return }
        if let nieuw, MDKtjeStanden.isBasis(nieuw), nieuw != basis {
            if stil { zetBasis(nieuw); return }
            wisselBasis(nieuw)
        }
        if stil { return }
        beurt += 1
        let mijn = beurt, uitwerking = standVan(naam)
        ga(uitwerking, naam, mijn) { s in
            s.na(MDKtjeStanden.duur(uitwerking), mijn) { s in
                s.ga(s.basisStand, s.basis, mijn) { $0.rust(mijn) }
            }
        }
    }

    /// De basis wisselen (bijvoorbeeld: hij denkt na zolang een antwoord onderweg is). Een andere basis breekt af
    /// wat er speelt; dezelfde basis nog eens zetten doet niets, zodat een lopende animatie mag uitspelen.
    func zetBasis(_ naam: MDKtjeStand) {
        let nieuw = MDKtjeStanden.isBasis(naam) ? naam : .rust
        if gestopt || nieuw == basis { return }
        wisselBasis(nieuw)
        if stil { zet(basisStand, basis); return }
        beurt += 1
        rust(beurt)
    }

    /// Stoppen: hij blijft staan zoals hij staat en doet niets meer.
    func stop() { gestopt = true; beurt += 1 }

    /// Minder beweging aan of uit (volgt de instelling van het toestel).
    func zetStil(_ nieuw: Bool) {
        guard nieuw != stil, !gestopt else { return }
        stil = nieuw
        beurt += 1
        if nieuw { zet(basisStand, basis) } else { rust(beurt) }
    }

    // MARK: De volgorde (maakVolgorde in mdktje.js)

    private func omDeBeurt(_ naam: MDKtjeStand, _ lijst: [MDKtjeStand]) -> MDKtjeStand {
        guard onthoudt else {
            let index = ((tellers[naam.rawValue] ?? -1) + 1) % lijst.count
            tellers[naam.rawValue] = index
            return lijst[index]
        }
        var beurten: [String: Int] = [:]
        if let tekst = UserDefaults.standard.string(forKey: Self.beurtSleutel), let gelezen = try? JSONDecoder().decode([String: Int].self, from: Data(tekst.utf8)) { beurten = gelezen }
        let vorig = beurten[naam.rawValue], index = vorig.map { $0 >= 0 ? ($0 + 1) % lijst.count : 0 } ?? 0
        beurten[naam.rawValue] = index
        if let data = try? JSONEncoder().encode(beurten), let tekst = String(data: data, encoding: .utf8) { UserDefaults.standard.set(tekst, forKey: Self.beurtSleutel) }
        return lijst[index]
    }
    private func standVan(_ naam: MDKtjeStand) -> MDKtjeStand {
        let lijst = MDKtjeStanden.varianten(van: naam)
        if lijst.count < 2 { return lijst.first ?? naam }
        return omDeBeurt(naam, lijst)
    }
    /// De rust heeft twee uitwerkingen. Een figuur kiest er één, de eerste keer dat het in rust gaat, en houdt die
    /// vast: zo verandert zijn rust niet midden in een bezoek, maar wel van het ene bezoek op het andere.
    private func basisStandVan(_ naam: MDKtjeStand) -> MDKtjeStand {
        guard naam == .rust else { return standVan(naam) }
        if let rustStand { return rustStand }
        let keuze = standVan(.rust)
        rustStand = keuze
        return keuze
    }
    private func wisselBasis(_ naam: MDKtjeStand) { basis = naam; basisStand = basisStandVan(naam) }

    private func toon(_ svg: String, _ naam: MDKtjeStand, _ nieuweFase: Fase, _ gevraagd: MDKtjeStand) {
        stand = naam; fase = nieuweFase; scenario = gevraagd
        beeld = MDKtjeBeeld(svg: svg)
        sinds = Date()
    }
    private func zet(_ naam: MDKtjeStand, _ gevraagd: MDKtjeStand) { toon(MDKtjeTekening.standSvg(naam, draagt: draagt), naam, .stand, gevraagd) }

    /// Na `ms` verder, als er intussen niets anders gevraagd is. Houdt de speler niet in leven: verdwijnt hij, dan stopt de lus.
    private func na(_ ms: Double, _ mijn: Int, _ dan: @escaping @MainActor (MDKtjeSpeler) -> Void) {
        Task { @MainActor [weak self] in
            try? await Task.sleep(nanoseconds: UInt64(max(0, ms) * 1_000_000))
            guard let self, self.beurt == mijn, !self.gestopt else { return }
            dan(self)
        }
    }
    /// Van wat er nu staat naar een andere stand, met een overgang van ongeveer een halve seconde.
    private func ga(_ naam: MDKtjeStand, _ gevraagd: MDKtjeStand, _ mijn: Int, _ dan: @escaping @MainActor (MDKtjeSpeler) -> Void) {
        if stand == naam {
            if fase != .stand { zet(naam, gevraagd) }
            dan(self); return
        }
        let van = stand
        toon(MDKtjeTekening.overgangSvg(van, naam, draagt: draagt), naam, .overgang, gevraagd)
        na(MDKtjeStanden.overgangMs, mijn) { s in s.zet(naam, gevraagd); dan(s) }
    }
    /// Terug naar de basis. Is dat de rust, dan volgt om de paar seconden een willekeurig tussendoortje.
    private func rust(_ mijn: Int) { ga(basisStand, basis, mijn) { $0.rustLus(mijn) } }
    private func rustLus(_ mijn: Int) {
        guard mijn == beurt, !gestopt, tussendoor, basis == .rust else { return }
        na(MDKtjeStanden.tussenWachtMin + Double.random(in: 0..<1) * MDKtjeStanden.tussenWachtExtra, mijn) { s in
            guard s.zichtbaar else { s.rustLus(mijn); return }
            // Nooit twee keer hetzelfde na elkaar: valt het lot op het vorige, dan neemt hij het volgende.
            let lijst = MDKtjeStanden.tussendoor
            var i = Int.random(in: 0..<lijst.count)
            if i == s.vorige { i = (i + 1) % lijst.count }
            s.vorige = i
            let naam = lijst[i]
            s.ga(naam, naam, mijn) { s in
                s.na(MDKtjeStanden.duur(naam), mijn) { s in
                    s.ga(s.basisStand, s.basis, mijn) { $0.rustLus(mijn) }
                }
            }
        }
    }
}

/// Het figuurtje op het scherm. De tekening is 64 op 64 eenheden groot, geschaald naar `grootte`; een hoed, een
/// opgestoken arm of confetti mag buiten dat vak komen (zoals `overflow:visible` in de web-app).
struct MDKtjeFiguur: View {
    private let grootte: CGFloat
    private let speler: MDKtjeSpeler?
    private let basis: MDKtjeStand

    /// Toont een speler die het scherm zelf bijhoudt (om `speel` en `zetBasis` te kunnen roepen).
    init(grootte: CGFloat, speler: MDKtjeSpeler) { self.grootte = grootte; self.speler = speler; basis = .rust }
    /// De eenvoudige vorm: een figuur met een eigen speler dat in `basis` blijft staan.
    init(grootte: CGFloat, basis: MDKtjeStand = .rust) { self.grootte = grootte; speler = nil; self.basis = basis }

    var body: some View {
        if let speler { MDKtjeDoek(grootte: grootte, speler: speler) } else { MDKtjeEigen(grootte: grootte, basis: basis) }
    }
}

private struct MDKtjeEigen: View {
    let grootte: CGFloat
    let basis: MDKtjeStand
    @StateObject private var speler: MDKtjeSpeler

    init(grootte: CGFloat, basis: MDKtjeStand) {
        self.grootte = grootte; self.basis = basis
        _speler = StateObject(wrappedValue: MDKtjeSpeler(basis: basis))
    }
    var body: some View {
        MDKtjeDoek(grootte: grootte, speler: speler).onChange(of: basis) { speler.zetBasis(basis) }
    }
}

private struct MDKtjeDoek: View {
    let grootte: CGFloat
    @ObservedObject var speler: MDKtjeSpeler
    @Environment(\.accessibilityReduceMotion) private var minderBeweging
    @Environment(\.scenePhase) private var schermFase
    @State private var inBeeld = false

    var body: some View {
        MDKtjeTekenvlak(grootte: grootte, beeld: speler.beeld, sinds: speler.sinds, stil: speler.stil || minderBeweging)
            .onAppear { inBeeld = true; speler.zetStil(minderBeweging); speler.zichtbaar = schermFase == .active }
            .onDisappear { inBeeld = false; speler.zichtbaar = false }
            .onChange(of: minderBeweging) { speler.zetStil(minderBeweging) }
            .onChange(of: schermFase) { speler.zichtbaar = inBeeld && schermFase == .active }
    }
}

/// Eén stand zonder regelaar: hij blijft in die stand bewegen (ademen, knipperen). Voor de kleine figuurtjes bij
/// een antwoord; welke stand, zegt `MDKtjeStanden.kleinStand("kalm" of "wipt", nr:)`.
struct MDKtjeStandBeeld: View {
    let grootte: CGFloat
    let stand: MDKtjeStand
    var draagt: MDKtjeDraagt?
    @Environment(\.accessibilityReduceMotion) private var minderBeweging
    @State private var beeld: MDKtjeBeeld?
    @State private var sinds = Date()

    init(grootte: CGFloat, stand: MDKtjeStand = .kalm, draagt: MDKtjeDraagt? = nil) { self.grootte = grootte; self.stand = stand; self.draagt = draagt }

    var body: some View {
        Group {
            if let beeld { MDKtjeTekenvlak(grootte: grootte, beeld: beeld, sinds: sinds, stil: minderBeweging) }
            else { Color.clear.frame(width: grootte, height: grootte) }
        }
        .task(id: "\(stand.rawValue)|\(draagt?.op.joined(separator: ",") ?? "")|\(draagt?.los.joined(separator: ",") ?? "")") {
            beeld = MDKtjeBeeld(stand: stand, draagt: draagt); sinds = Date()
        }
    }
}

/// Het tekenvlak: groter dan het vak van het figuur, zodat wat erbuiten komt niet afgesneden wordt. In de opmaak
/// telt alleen het vak (`grootte` op `grootte`). Het figuurtje is versiering: schermlezers slaan het over.
private struct MDKtjeTekenvlak: View {
    let grootte: CGFloat
    let beeld: MDKtjeBeeld
    let sinds: Date
    let stil: Bool
    /// Ruimte rond het vak, als deel van de grootte (confetti en een stang komen het verst).
    private static let rand: CGFloat = 0.7

    var body: some View {
        let g = max(8, grootte), marge = g * Self.rand
        TimelineView(.animation(paused: stil)) { tijd in
            Canvas { context, _ in
                context.withCGContext { c in
                    c.translateBy(x: marge, y: marge)
                    beeld.teken(in: c, grootte: g, t: max(0, tijd.date.timeIntervalSince(sinds)), stil: stil)
                }
            }
        }
        .frame(width: g + 2 * marge, height: g + 2 * marge)
        .frame(width: g, height: g)
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }
}
