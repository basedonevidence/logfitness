// De hoeveelheid van een voedingsmiddel kiezen of wijzigen (22/12/2026, nrs. 2 en 25). Het portieblad (iets nieuws
// toevoegen) en het wijzigblad (iets wat er al staat) rekenen hiermee en tonen dezelfde kiezer.
//
// De rekenregels zijn die van web (assets/features/client/voeding-portie-model.js): een andere hoeveelheid vertrekt
// altijd van de waarden van voor het typen, nooit van wat er net uit een tussenstap kwam. Wie van 120 naar 150 gaat,
// typt onderweg 1 en 15; reken je telkens verder op de vorige uitkomst, dan is 0,4 g vet bij "1" al nul en blijft het nul.
import SwiftUI

/// Waar elke andere hoeveelheid van vertrekt: het item zoals het nu is, met zijn gewicht of zijn aantal porties.
struct VoedingBasis {
    enum Soort { case gram, portie }
    static let velden = ["kcal", "eiwit", "vet", "kh", "vezels"]
    static let gramMax = 2000.0, portiesMax = 20.0

    let item: JSON
    let soort: Soort
    /// De naam zonder aantal ("Kip wrap (Medium)" bij "Kip wrap (Medium) × 1,5").
    let naam: String
    /// Bij hoeveel gram (of porties) de waarden hieronder horen.
    let hoeveel: Double
    let waarden: [String: Double]
    /// De hoeveelheid waarmee het blad opent.
    let start: Double
    /// Iets nieuws uit de lijst: `edited` zegt dan of de klant van de gewone portie afweek.
    let nieuw: Bool
    /// De gewone portie van een product uit de lijst.
    let gewoon: Double?
    var eenheid = "g"

    /// Een gelogd item.
    init(item: JSON) {
        self.item = item; nieuw = false; gewoon = nil
        let waarden = Dictionary(uniqueKeysWithValues: Self.velden.map { ($0, max(0, item[$0].getal ?? 0)) })
        self.waarden = waarden
        let voluit = item["name"].tekst ?? "?"
        if let gram = item["grams"].getal, gram.isFinite, gram > 0 {
            soort = .gram; naam = voluit; hoeveel = gram; start = gram
        } else {
            let (naam, porties) = Self.portiesUitNaam(voluit)
            soort = .portie; self.naam = naam; hoeveel = porties; start = porties
        }
    }

    /// Een hele maaltijd van eerder: ze verandert als geheel, in porties.
    init(geheel naam: String, items: [JSON]) {
        var som: JSON = ["name": .tekst(naam)]
        for veld in Self.velden { som[veld] = .getal(items.reduce(0) { $0 + max(0, $1[veld].getal ?? 0) }) }
        item = som; soort = .portie; self.naam = naam; hoeveel = 1; start = 1; nieuw = false; gewoon = nil
        waarden = Dictionary(uniqueKeysWithValues: Self.velden.map { ($0, som[$0].getal ?? 0) })
    }

    /// Een product uit de lijst (of een merkproduct): de exacte waarden per 100 gram.
    init(product: Voedingsmiddel, start: Double? = nil) {
        item = ["name": .tekst(product.naam), "grams": 100, "kcal": 0, "eiwit": 0, "vet": 0, "kh": 0, "vezels": 0, "source": .tekst(product.isMerk ? "off" : "mdk"),
                // Een merkproduct is door gebruikers van Open Food Facts ingevuld: minder zeker dan de eigen lijst.
                "confidence": .tekst(product.isMerk ? "medium" : "high"), "edited": false, "sourceId": product.isMerk ? JSON.van(product.bronId) : JSON.null]
        soort = .gram; naam = product.naam; hoeveel = 100; nieuw = true
        let p = product.per100
        waarden = ["kcal": max(0, p.kcal), "eiwit": max(0, p.eiwit), "vet": max(0, p.vet), "kh": max(0, p.kh), "vezels": max(0, p.vezels)]
        gewoon = product.portieGram
        self.start = min(Self.gramMax, start ?? product.portieGram)
        eenheid = product.eenheid
    }

    /// Iets zonder gewicht (een recept, een eigen maaltijd zonder gram) telt in porties. Het aantal staat in de naam,
    /// "Kip wrap (Medium) × 1,5", zoals bij het toevoegen uit Mijn maaltijden: zo ziet ook de coach het.
    static func portiesUitNaam(_ naam: String) -> (naam: String, porties: Double) {
        guard let plek = naam.range(of: #"\s*×\s*\d+(?:[.,]\d+)?\s*$"#, options: .regularExpression) else { return (naam, 1) }
        let cijfers = naam[plek].filter { $0.isNumber || $0 == "." || $0 == "," }.replacingOccurrences(of: ",", with: ".")
        guard let n = Double(cijfers), n > 0, n <= 1000 else { return (naam, 1) }
        return (String(naam[..<plek.lowerBound]), n)
    }

    /// Vanaf 1 gram, of minder als het zelf minder weegt (een capsule van 0,5 g).
    func binnenGrenzen(_ n: Double) -> Double { soort == .gram ? min(Self.gramMax, max(min(1, start), n)) : min(Self.portiesMax, max(0.5, n)) }

    /// Een waarde na het omrekenen. Vanaf 10: kcal zonder decimaal en grammen op één decimaal, zoals overal in de app.
    /// Daaronder blijft er meer van over: 0,2 g vet per 100 g is bij 5 g 0,01 g. Zou daar 0 bewaard worden, dan is het
    /// bij een volgende wijziging voorgoed weg. Op het scherm wordt nog altijd gewoon afgerond.
    static func rondWaarde(_ w: Double, _ veld: String) -> Double {
        guard w.isFinite, w > 0 else { return 0 }
        if w >= 10 { return veld == "kcal" ? w.rounded() : (w * 10).rounded() / 10 }
        if w >= 1 { return (w * 10).rounded() / 10 }
        return max(0.001, (w * 1000).rounded() / 1000)
    }

    /// Het item bij een andere hoeveelheid. Zelfde hoeveelheid als het vertrekpunt: exact dezelfde waarden terug, ook al
    /// waren die ooit anders afgerond. Al de rest van het item (bron, zekerheid, code) blijft staan.
    func item(_ n: Double) -> JSON {
        let factor = n / hoeveel, zelfde = abs(factor - 1) < 1e-9
        var uit = item
        for veld in Self.velden {
            let w = waarden[veld] ?? 0
            // Dezelfde volgorde van rekenen als op web: dan komt een half ook hier naar dezelfde kant uit.
            uit[veld] = .getal(nieuw ? Self.rondWaarde(w * n / hoeveel, veld) : zelfde ? w : Self.rondWaarde(w * factor, veld))
        }
        if soort == .gram { uit["grams"] = .getal(Portie.rond1(n)) }
        // De naam die bewaard wordt, blijft Nederlands geschreven: ze verandert niet met de taal van het scherm.
        else { uit["name"] = .tekst(n == 1 ? naam : String("\(naam) × \(Getal.veld(Portie.rond1(n)))".prefix(200))) }
        if nieuw { uit["edited"] = .bool(abs(n - (gewoon ?? n)) > 1e-9) } else if !zelfde { uit["edited"] = true }
        return uit
    }
    func macro(_ n: Double) -> Macro { Macro(item(n)) }
}

/// Wat de klant toevoegt of wijzigt: één product, een hele maaltijd van eerder, of een uit Mijn maaltijden.
struct VoedingKeuze {
    /// De titel van het blad: de naam zonder de maat erin.
    let naam: String
    /// Wat de kiezer verzet.
    let basis: VoedingBasis
    let maat: VoedingMaat?
    /// De naam van de maaltijd zoals ze bewaard wordt; leeg voor één product.
    var maaltijdNaam: String?
    /// Een merkproduct: de bron hoort erbij (Open Food Facts).
    var merk = false
    private let maak: (Double) -> [JSON]

    /// Een zoekresultaat: het blad opent met de portie van vorige keer, of met de gewone portie.
    @MainActor init(product: Voedingsmiddel, vorige: JSON? = nil) {
        let basis = VoedingBasis(product: product, start: VoedingMaten.gedeeld.startGram(product, vorige: vorige))
        self.basis = basis
        maat = VoedingMaten.gedeeld.maat(voor: product)
        naam = VoedingMaten.naamZonderMaat(product.naam, maat)
        merk = product.isMerk
        maak = { [basis.item($0)] }
    }

    /// Iets wat al gelogd is.
    @MainActor init(item: JSON) {
        var basis = VoedingBasis(item: item)
        basis.eenheid = Voedingslijst.eenheid(basis.naam)
        self.basis = basis
        maat = basis.soort == .gram ? VoedingMaten.gedeeld.maat(basis.naam) : nil
        naam = VoedingMaten.naamZonderMaat(basis.naam, maat)
        maak = { [basis] in [basis.item($0)] }
    }

    /// Iets uit "Vaak bij je lunch": meestal één product, soms een hele maaltijd.
    @MainActor init(eerder: VoedingVaak.Rij) {
        let items = eerder.items
        if items.count == 1 { self = VoedingKeuze(item: items[0]); return }
        let delen = items.map(VoedingBasis.init(item:))
        basis = VoedingBasis(geheel: eerder.naam, items: items)
        maat = nil; naam = VoedingTaal.maaltijd(eerder.naam)
        maaltijdNaam = eerder.data["name"].tekst
        maak = { porties in delen.map { $0.item($0.hoeveel * porties) } }
    }

    /// Een maaltijd uit Mijn maaltijden, in porties.
    init(bewaard: MaaltijdenBewaard) {
        basis = VoedingBasis(geheel: bewaard.naam, items: bewaard.items)
        maat = nil; naam = bewaard.opScherm; maaltijdNaam = bewaard.naam
        maak = { bewaard.itemsVoorDag($0) }
    }

    func items(_ hoeveel: Double) -> [JSON] { maak(hoeveel) }
    func macro(_ hoeveel: Double) -> Macro {
        items(hoeveel).map { Macro($0) }.reduce(Macro()) { Macro(kcal: $0.kcal + $1.kcal, eiwit: $0.eiwit + $1.eiwit, vet: $0.vet + $1.vet, kh: $0.kh + $1.kh, vezels: $0.vezels + $1.vezels) }
    }
}

/// De kiezer uit de schets: − 1 stuk +, met het gewicht eronder en "Liever in gram".
struct VoedingHoeveelheidKiezer: View {
    @EnvironmentObject private var sessie: Sessie
    @ObservedObject private var maten = VoedingMaten.gedeeld
    let basis: VoedingBasis
    /// De maat bij dit product, als er een is.
    let maat: VoedingMaat?
    /// De hoeveelheid: gram, of porties voor iets zonder gewicht.
    @Binding var hoeveel: Double
    /// De klant wisselde in dit blad zelf; tot dan toont een gewicht dat niet op een halve maat uitkomt zich in gram.
    @State private var gewisseld = false

    private var inMaat: Bool {
        guard basis.soort == .gram, let maat, !maten.inGram else { return false }
        return gewisseld || maat.halven(basis.start) != nil
    }

    var body: some View {
        VStack(spacing: 4) {
            HStack(spacing: 14) {
                stap(-1, "minus", t("Minder"))
                midden.frame(minWidth: 130)
                stap(1, "plus", t("Meer"))
            }
            .frame(maxWidth: .infinity)
            onder
        }
        .accessibilityElement(children: .contain)
    }

    // MARK: het midden

    @ViewBuilder private var midden: some View {
        if basis.soort == .portie {
            groot(VoedingMaten.portiesTekst(hoeveel))
        } else if inMaat, let maat {
            groot(maat.tekst(aantal(hoeveel, maat)))
        } else {
            VoedingGramVeld(waarde: hoeveel, eenheid: basis.eenheid) { hoeveel = basis.binnenGrenzen($0) }
        }
    }

    private func groot(_ tekst: String) -> some View {
        Text(tekst).font(.tekst(30, .bold)).foregroundStyle(Kleur.tekst).multilineTextAlignment(.center).lineLimit(2).minimumScaleFactor(0.6)
            .contentTransition(.numericText())
            .accessibilityLabel(t("Hoeveelheid")).accessibilityValue(tekst)
            .accessibilityAdjustableAction { richting in
                switch richting { case .increment: hoeveel = volgende(1); case .decrement: hoeveel = volgende(-1); @unknown default: break }
            }
    }

    private func stap(_ richting: Int, _ teken: String, _ naam: String) -> some View {
        // Aan de grens gaat de knop uit; een − maakt nooit méér (minder dan een halve maat blijft staan).
        let volgend = volgende(richting), kan = richting > 0 ? volgend > hoeveel + 1e-9 : volgend < hoeveel - 1e-9
        return Button { hoeveel = volgend; UIAccessibility.post(notification: .announcement, argument: leesTekst(volgend)) } label: {
            Image(systemName: teken).font(.system(size: 22, weight: .regular)).foregroundStyle(Kleur.accent).frame(width: 56, height: 56)
                .overlay(Circle().stroke(VoedingKleur.knopRand, lineWidth: 1)).contentShape(Circle())
        }
        .buttonStyle(.plain).disabled(!kan).opacity(kan ? 1 : 0.35)
        .accessibilityLabel(naam)
    }

    private func volgende(_ richting: Int) -> Double {
        if basis.soort == .portie { return basis.binnenGrenzen(VoedingMaat.volgendeHalve(hoeveel, richting)) }
        if inMaat, let maat {
            // Voorbij de grens blijft de hoeveelheid staan (de knop gaat uit) in plaats van op een scheve maat te landen.
            let volgend = maat.gram(VoedingMaat.volgendeHalve(maat.aantal(hoeveel), richting))
            return volgend > VoedingBasis.gramMax || volgend < 1 ? hoeveel : volgend
        }
        return VoedingMaat.volgendGewicht(hoeveel, richting)
    }

    private func leesTekst(_ n: Double) -> String {
        if basis.soort == .portie { return VoedingMaten.portiesTekst(n) }
        if inMaat, let maat { return maat.tekst(aantal(n, maat)) }
        return VoedingMaten.gramTekst(n, basis.eenheid)
    }

    /// "1½" als het gewicht op een halve maat uitkomt, anders het echte aantal ("1,2 stuk"): nooit stil afronden.
    private func aantal(_ n: Double, _ maat: VoedingMaat) -> Double { maat.halven(n) ?? max(0.1, Portie.rond1(maat.aantal(n))) }

    // MARK: eronder

    @ViewBuilder private var onder: some View {
        if basis.soort == .gram, let maat {
            if inMaat {
                ViewThatFits(in: .horizontal) {
                    HStack(spacing: 12) { gewicht; naarGram }
                    VStack(spacing: 0) { gewicht; naarGram }
                }
            } else {
                HStack(spacing: 12) {
                    if let n = maat.halven(hoeveel) { stil(maat.tekst(n)) }
                    wissel(t("Liever in {maat}", ["maat": maat.meervoud])) { gewisseld = true; maten.kies(inGram: false, sessie) }
                }
            }
        }
    }

    private var gewicht: some View { stil(VoedingMaten.gramTekst(hoeveel, basis.eenheid)) }
    private func stil(_ tekst: String) -> some View { Text(tekst).font(.tekst(16)).foregroundStyle(Kleur.dim).frame(minHeight: 44) }
    private var naarGram: some View { wissel(basis.eenheid == "ml" ? t("Liever in milliliter") : t("Liever in gram")) { gewisseld = false; maten.kies(inGram: true, sessie) } }

    private func wissel(_ tekst: String, _ actie: @escaping () -> Void) -> some View {
        Button(tekst, action: actie).buttonStyle(.plain).font(.tekst(16, .medium)).foregroundStyle(Kleur.accent).frame(minHeight: 44).contentShape(Rectangle())
    }
}

/// Het gewicht in het groot, dat de klant ook kan intypen. Zolang hij erin staat, toont het wat hij typt.
struct VoedingGramVeld: View {
    let waarde: Double
    let eenheid: String
    let wijzig: (Double) -> Void
    @State private var tekst = ""
    @FocusState private var focus: Bool

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 6) {
            TextField("", text: $tekst).keyboardType(.decimalPad).multilineTextAlignment(.trailing).focused($focus)
                .font(.tekst(30, .bold)).foregroundStyle(Kleur.tekst).tint(Kleur.accent).fixedSize().frame(minWidth: 44, minHeight: 44, alignment: .trailing)
                .accessibilityLabel(eenheid == "ml" ? t("Hoeveelheid in milliliter") : t("Gewicht in gram"))
            Text(eenheid).font(.tekst(20, .semibold)).foregroundStyle(Kleur.dim).accessibilityHidden(true)
        }
        .overlay(alignment: .bottom) { Rectangle().fill(focus ? Kleur.accent : VoedingKleur.knopRand).frame(height: 1).offset(y: -2) }
        .contentShape(Rectangle()).onTapGesture { focus = true }
        .onAppear { tekst = Getal.veld(waarde) }
        .onChange(of: waarde) { if !focus { tekst = Getal.veld(waarde) } }
        .onChange(of: tekst) { if focus, let n = Getal.lees(tekst), n > 0 { wijzig(n) } }
        .onChange(of: focus) { if !focus { tekst = Getal.veld(waarde) } }
    }
}
