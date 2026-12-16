// De bouwstenen van het tabblad Voeding, met de maten en kleuren uit de CSS van de web-app (app/voeding.html,
// nutrition.css, kompas.css, meals.css). Alles draagt het voorvoegsel Voeding zodat het niet botst met andere schermen.
import SwiftUI

enum VoedingKleur {
    static let dimmer = Color(hex: 0x8c8c8c)
    static let groen = Color(hex: 0x94dbaa)
    static let groenBalk = Color(hex: 0x7fc98f)
    static let oranje = Color(hex: 0xeac27b)
    static let neutraal = Color(hex: 0x4a4a4a)
    static let spoor = Color.white.opacity(0.07)
    static let rand = Color(hex: 0x2a2a2a)
    static let kookboek = Color(hex: 0xffce2e)
}

enum VoedingTekst {
    /// Een getal zoals JavaScript het schrijft: zonder decimalen als het heel is, anders met een punt.
    static func js(_ waarde: Double) -> String {
        guard waarde.isFinite else { return "0" }
        if waarde == waarde.rounded() { return String(Int64(waarde)) }
        var tekst = String(format: "%.4f", waarde)
        while tekst.hasSuffix("0") { tekst.removeLast() }
        return tekst
    }
    static func rond(_ waarde: Double) -> String { String(Int64(waarde.rounded())) }
    static func rond1(_ waarde: Double) -> String { js(Portie.rond1(waarde)) }
    /// Eén cijfer na de komma, op zijn Nederlands.
    static func komma(_ waarde: Double) -> String { rond1(waarde).replacingOccurrences(of: ".", with: ",") }
    /// Duizendtallen met een punt, zoals in de ring: 1.850.
    static func heel(_ waarde: Double) -> String { Opmaak.getal(waarde.rounded(), decimalen: 0) }

    static func dagLabel(_ iso: String) -> String {
        let nu = Date(), k = Calendar(identifier: .gregorian)
        if iso == Opmaak.iso(nu) { return "Vandaag" }
        if iso == Opmaak.iso(k.date(byAdding: .day, value: -1, to: nu) ?? nu) { return "Gisteren" }
        if iso == VoedingModel.morgen { return "Morgen" }
        guard let d = Opmaak.dag(iso) else { return iso }
        let f = DateFormatter(); f.locale = Opmaak.locale; f.timeZone = TimeZone(identifier: "Europe/Brussels"); f.dateFormat = "EEE d MMM"
        let kort = f.string(from: d).replacingOccurrences(of: ".", with: "")
        return kort.prefix(1).uppercased() + kort.dropFirst()
    }
    /// dd/mm, zoals in de dagkiezer van "Mijn voeding-data".
    static func ddmm(_ iso: String) -> String {
        let delen = iso.prefix(10).split(separator: "-")
        return delen.count == 3 ? "\(delen[2])/\(delen[1])" : iso
    }

    static let bronnen = ["mdk": "MDK-voedingsdatabase", "off": "Open Food Facts", "manual": "Zelf ingevuld", "openai": "Fotoschatting", "saved": "Mijn maaltijden",
                          "claude": "Fotoschatting", "scherm": "Schermafbeelding", "kookboek": "MDK-kookboek"]

    /// Het pictogram naast een item, dezelfde keuze als de web-app (icoonVoor in pagina-voeding.js).
    static func icoon(_ naam: String) -> String {
        let n = naam.lowercased()
        func heeft(_ patroon: String) -> Bool { n.range(of: patroon, options: .regularExpression) != nil }
        if heeft("kip|chicken|kalkoen") { return "🍗" }
        if heeft("zalm|vis|tonijn|kabeljauw|forel|haring|sardien|makreel|garna|scampi") { return "🐟" }
        if heeft("rijst|risotto|quinoa|couscous|bulgur") { return "🍚" }
        if heeft("brood|toast|panini|wrap|pita|beschuit|crack") { return "🍞" }
        if heeft("pasta|spaghetti|macaroni|carbonara|bolognese|noedel|penne") { return "🍝" }
        if heeft("pizza") { return "🍕" }
        if heeft("burger|hamburger") { return "🍔" }
        if heeft("salade|sla|rucola") { return "🥗" }
        if heeft("melk|yoghurt|skyr|kwark|kaas") { return "🥛" }
        if heeft("whey|prote|shake") { return "🥤" }
        if heeft("koffie|espresso|cappucc|thee") { return "☕" }
        if heeft("bier|wijn|spritz|cocktail") { return "🍷" }
        if heeft("banaan|appel|peer|kiwi|fruit|mango|aardbei|bes|druif|sinaas") { return "🍌" }
        if heeft("groente|broccoli|spinazie|wortel|courgette|paprika|tomaat|komkommer|champ|kool|boon|erwt") { return "🥦" }
        if heeft("\\bei\\b|eieren|omelet|roerei") { return "🍳" }
        if heeft("noten|amandel|cashew|pinda|walnoot") { return "🥜" }
        if heeft("choc|praline|koek|cake|snoep|wafel") { return "🍫" }
        if heeft("aardappel|friet|patat|puree") { return "🥔" }
        if heeft("haver|muesli|granola|cornflakes") { return "🥣" }
        return "🍽️"
    }
}

// MARK: knoppen

/// De tweede knop van de web-app (.knop--stil): zelfde letter als de hoofdknop, met een rand in plaats van een vlak.
struct VoedingStilKnop: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.kop(20)).foregroundStyle(Kleur.tekst).multilineTextAlignment(.center)
            .frame(maxWidth: .infinity, minHeight: 50).padding(.horizontal, 12)
            .background(Color.white.opacity(configuration.isPressed ? 0.06 : 0))
            .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 8, style: .continuous).stroke(Kleur.lijn, lineWidth: 1))
    }
}

/// De grijze knop met stippellijn (.knop-eigen): "+ Eigen maaltijd toevoegen".
struct VoedingGrijsKnop: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.tekst(11.5, .medium)).tracking(1.4).textCase(.uppercase).multilineTextAlignment(.center)
            .foregroundStyle(configuration.isPressed ? Kleur.accent : Kleur.dim)
            .frame(maxWidth: .infinity, minHeight: 48).padding(.horizontal, 12)
            .background(Kleur.veld).clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 10, style: .continuous).stroke(configuration.isPressed ? Kleur.accent : Kleur.lijn, style: StrokeStyle(lineWidth: 1, dash: [4, 3])))
    }
}

/// De knop met een dunne rand (.knop-merk): "Zoek ... bij merkproducten".
struct VoedingRandKnop: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.tekst(14)).foregroundStyle(configuration.isPressed ? Kleur.accent : Kleur.tekst).multilineTextAlignment(.center)
            .frame(maxWidth: .infinity, minHeight: 48).padding(.horizontal, 12)
            .overlay(RoundedRectangle(cornerRadius: 10, style: .continuous).stroke(configuration.isPressed ? Kleur.accent : Kleur.lijn, lineWidth: 1))
            .contentShape(Rectangle())
    }
}

/// De gele randknop van de datapanelen (.mdk-dp-btn): "Doelen aanpassen", "AI-advies".
struct VoedingPaneelKnop: ButtonStyle {
    @Environment(\.isEnabled) private var aan
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.tekst(12, .semibold)).tracking(0.5).foregroundStyle(Kleur.accent)
            .padding(.horizontal, 14).frame(minHeight: 44)
            .background(Kleur.accent.opacity(configuration.isPressed ? 0.22 : 0.12))
            .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).stroke(Kleur.accent, lineWidth: 1))
            .opacity(aan ? 1 : 0.55)
    }
}

/// Een keuzepil (.pill): de maaltijd, de portie van een recept.
struct VoedingPillen<Waarde: Hashable>: View {
    let keuzes: [(Waarde, String)]
    @Binding var gekozen: Waarde
    var naam = "Maaltijd"

    var body: some View {
        VoedingVloei(spacing: 8) {
            ForEach(Array(keuzes.enumerated()), id: \.offset) { _, keuze in
                let actief = keuze.0 == gekozen
                Button { gekozen = keuze.0 } label: {
                    Text(keuze.1).font(.tekst(14)).foregroundStyle(actief ? Kleur.accent : Kleur.dim)
                        .padding(.horizontal, 14).frame(minHeight: 44)
                        .background(actief ? Kleur.accent.opacity(0.08) : .clear).clipShape(Capsule())
                        .overlay(Capsule().stroke(actief ? Kleur.accent : VoedingKleur.rand, lineWidth: 1))
                }
                .buttonStyle(.plain).accessibilityAddTraits(actief ? .isSelected : [])
            }
        }
        .accessibilityElement(children: .contain).accessibilityLabel(naam)
    }
}

extension VoedingPillen where Waarde == Maaltijd {
    init(maaltijd: Binding<Maaltijd>) { self.init(keuzes: Maaltijd.allCases.map { ($0, $0.label) }, gekozen: maaltijd) }
}

/// Zet zijn inhoud naast elkaar en breekt af naar een volgende regel als de breedte op is.
struct VoedingVloei: Layout {
    var spacing: CGFloat = 8

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let breedte = proposal.width ?? .infinity
        var x: CGFloat = 0, y: CGFloat = 0, rij: CGFloat = 0, breedst: CGFloat = 0
        for view in subviews {
            let maat = view.sizeThatFits(.unspecified)
            if x > 0, x + maat.width > breedte { x = 0; y += rij + spacing; rij = 0 }
            x += maat.width + spacing; rij = max(rij, maat.height); breedst = max(breedst, x - spacing)
        }
        return CGSize(width: breedte.isFinite ? breedte : breedst, height: y + rij)
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        var x = bounds.minX, y = bounds.minY, rij: CGFloat = 0
        for view in subviews {
            let maat = view.sizeThatFits(.unspecified)
            if x > bounds.minX, x + maat.width > bounds.maxX { x = bounds.minX; y += rij + spacing; rij = 0 }
            view.place(at: CGPoint(x: x, y: y), proposal: ProposedViewSize(maat))
            x += maat.width + spacing; rij = max(rij, maat.height)
        }
    }
}

// MARK: tekst en velden

/// De kleine regel in hoofdletters boven een titel (.kicker).
struct VoedingKicker: View {
    let tekst: String
    var body: some View {
        Text(tekst.uppercased()).font(.tekst(10, .medium)).tracking(2.2).foregroundStyle(Kleur.dim).frame(maxWidth: .infinity, alignment: .leading)
    }
}

struct VoedingLabel: View {
    let tekst: String
    var body: some View { Text(tekst).font(.tekst(13)).foregroundStyle(Kleur.dim).frame(maxWidth: .infinity, alignment: .leading) }
}

struct VoedingStil: View {
    let tekst: String
    var body: some View { Text(tekst).font(.tekst(13)).foregroundStyle(Kleur.dim).lineSpacing(4).frame(maxWidth: .infinity, alignment: .leading).fixedSize(horizontal: false, vertical: true) }
}

/// De melding van de web-app (.melding): info, gelukt of fout.
struct VoedingMeldingRegel: View {
    let tekst: String?
    var soort: VoedingMelding.Soort = .fout
    private var kleur: Color { soort == .fout ? Kleur.fout : soort == .ok ? VoedingKleur.groen : Kleur.dim }
    var body: some View {
        if let tekst, !tekst.isEmpty {
            Text(tekst).font(.tekst(14)).foregroundStyle(soort == .info ? Kleur.tekst : kleur).lineSpacing(3)
                .frame(maxWidth: .infinity, alignment: .leading).padding(12)
                .background(kleur.opacity(0.08)).clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: 10, style: .continuous).stroke(kleur.opacity(0.45), lineWidth: 1))
                .accessibilityLabel(soort == .fout ? "Fout: \(tekst)" : tekst)
        }
    }
}

extension View {
    /// Een invoerveld zoals in de web-app: donker vlak met een dunne rand, 16 punten groot.
    func voedingVeld() -> some View {
        self.font(.tekst(16)).foregroundStyle(Kleur.tekst).tint(Kleur.accent)
            .padding(.horizontal, 14).frame(minHeight: 48)
            .background(Kleur.veld).clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).stroke(Kleur.lijn, lineWidth: 1))
    }
}

/// Een getalveld dat niet verspringt terwijl je typt: het toont wat je typt zolang je erin staat, en de
/// waarde van buitenaf zodra je het verlaat (of als een schuif ernaast beweegt).
struct VoedingGetalVeld: View {
    let waarde: Double?
    var label: String
    var decimaal = true
    var breedte: CGFloat? = nil
    var kleur: Color = Kleur.tekst
    let wijzig: (Double?) -> Void

    @State private var tekst = ""
    @FocusState private var focus: Bool

    var body: some View {
        TextField("", text: $tekst)
            .keyboardType(decimaal ? .decimalPad : .numberPad).multilineTextAlignment(breedte == nil ? .leading : .center)
            .focused($focus).voedingVeld().foregroundStyle(kleur).frame(width: breedte)
            .accessibilityLabel(label)
            .onAppear { tekst = Getal.veld(waarde) }
            .onChange(of: waarde) { if !focus { tekst = Getal.veld(waarde) } }
            .onChange(of: tekst) { if focus { wijzig(Getal.lees(tekst)) } }
            .onChange(of: focus) { if !focus { tekst = Getal.veld(waarde) } }
    }
}

// MARK: het blad

/// Een blad dat van onder opkomt, zoals de vensters van de web-app: een kleine kop, een kruisje, de inhoud.
struct VoedingBlad<Inhoud: View>: View {
    let kicker: String?
    var sluit: () -> Void
    @ViewBuilder var inhoud: () -> Inhoud

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 12) {
                HStack(alignment: .center) {
                    if let kicker { VoedingKicker(tekst: kicker) } else { Spacer() }
                    Button(action: sluit) { Image(systemName: "xmark").font(.system(size: 15, weight: .medium)).foregroundStyle(Kleur.dim).frame(width: 44, height: 44) }
                        .buttonStyle(.plain).accessibilityLabel("Sluiten")
                }
                inhoud()
            }
            .padding(.horizontal, 20).padding(.top, 10).padding(.bottom, 28)
        }
        .scrollDismissesKeyboard(.interactively)
        .background(Kleur.kaart.ignoresSafeArea())
        .preferredColorScheme(.dark)
    }
}

/// De kop van een portievenster: de naam links, de kcal rechts in het geel.
struct VoedingPortieKop: View {
    let naam: String
    let kcal: String
    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 12) {
            Text(naam).font(.tekst(17, .semibold)).foregroundStyle(Kleur.tekst).frame(maxWidth: .infinity, alignment: .leading).fixedSize(horizontal: false, vertical: true)
            Text(kcal).font(.tekst(21, .bold)).foregroundStyle(Kleur.accent).fixedSize()
        }
    }
}

/// Het merkje met de herkomst van een item (.bron-badge).
struct VoedingBronMerk: View {
    let tekst: String
    var geel = false
    var body: some View {
        Text(tekst.uppercased()).font(.tekst(10)).tracking(0.6).foregroundStyle(geel ? Kleur.accent : Kleur.dim).lineLimit(1)
            .padding(.horizontal, 5).padding(.vertical, 1)
            .overlay(RoundedRectangle(cornerRadius: 6).stroke(geel ? Kleur.accent : VoedingKleur.rand, lineWidth: 1))
    }
}

struct VoedingIcoon: View {
    let naam: String
    var body: some View {
        Text(VoedingTekst.icoon(naam)).font(.system(size: 18)).frame(width: 38, height: 38)
            .background(Kleur.veld).clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous)).accessibilityHidden(true)
    }
}

// MARK: verzoeken die de gedeelde laag niet kent

@MainActor
enum VoedingNet {
    /// Rijen verwijderen die aan de filters voldoen (de gedeelde `Rest` kent geen DELETE). Geeft het aantal terug.
    static func verwijder(_ tabel: String, _ vraag: [String: String], _ sessie: Sessie) async throws -> Int {
        let config = try await RuntimeConfig.haal()
        guard var delen = URLComponents(string: config.supabaseUrl + "/rest/v1/" + tabel) else { throw AppFout("De app kan de server niet bereiken. Probeer opnieuw.") }
        delen.queryItems = vraag.sorted { $0.key < $1.key }.map { URLQueryItem(name: $0.key, value: $0.value) }
        func stuur(_ token: String) async throws -> (Data, Int) {
            var verzoek = URLRequest(url: delen.url!)
            verzoek.httpMethod = "DELETE"; verzoek.timeoutInterval = 20
            verzoek.setValue(config.supabasePublishableKey, forHTTPHeaderField: "apikey")
            verzoek.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
            verzoek.setValue("return=representation", forHTTPHeaderField: "Prefer")
            do { let (data, antwoord) = try await URLSession.shared.data(for: verzoek); return (data, (antwoord as? HTTPURLResponse)?.statusCode ?? 0) }
            catch { throw AppFout("Geen verbinding. Kijk je internet na en probeer opnieuw.") }
        }
        var (data, status) = try await stuur(sessie.geldigToken())
        if status == 401 { (data, status) = try await stuur(sessie.vernieuw().access) }
        guard (200...299).contains(status) else { throw AppFout("Verwijderen is niet bevestigd. Probeer opnieuw.", status: status) }
        return ((try? JSONDecoder().decode([JSON].self, from: data)) ?? []).count
    }

    /// Heeft de klant de AI-herkenning van maaltijden aangezet (pagina Meer)? Zonder keuze staat ze uit. Lukt het
    /// lezen niet, dan laat de app door en beslist de server.
    static func eisMaaltijdAi(_ sessie: Sessie) async throws {
        guard let wie = sessie.tokens?.userId,
              let rijen = try? await Rest(sessie: sessie).lees("consents", ["select": "data,created_at", "user_id": "eq.\(wie)", "order": "created_at.desc", "limit": "200"]) else { return }
        let rij = rijen.first { ["ja", "nee"].contains($0["data"]["ai_maaltijd"].tekst ?? "") && ($0["data"]["versie"].tekst ?? "") >= "2026-11-26-anthropic" }
        if rij?["data"]["ai_maaltijd"].tekst != "ja" { throw AppFout("AI-herkenning van maaltijden staat uit. Zet ze aan op de pagina Meer.") }
    }

    /// Een maaltijd bewaren in Mijn maaltijden (rpc `save_personal_meal`), in de vorm die de databank verwacht.
    static func bewaarMaaltijd(naam: String?, items: [JSON], _ sessie: Sessie) async throws {
        let data = try VoedingMaaltijdVorm.normaal(naam: naam, items: items)
        do { _ = try await Rest(sessie: sessie).roep("save_personal_meal", ["p_data": data]) }
        catch let fout as AppFout where fout.status == 401 || fout.status == nil { throw fout }
        catch { throw AppFout("Je maaltijd kon niet in je bibliotheek worden bewaard. Probeer opnieuw.") }
    }
}

/// `normalizeMeal` uit assets/services/meal-model.js: een naam en 1 tot 30 ingrediënten met een naam en zes getallen
/// (of niets waar een getal ontbreekt).
enum VoedingMaaltijdVorm {
    static let velden = ["grams", "kcal", "eiwit", "vet", "kh", "vezels"]

    static func normaal(naam: String?, items: [JSON]) throws -> JSON {
        guard (1...30).contains(items.count) else { throw AppFout("Deze maaltijd bevat geen geldige ingrediënten.") }
        let schoon = try items.map { item -> JSON in
            let n = (item["name"].tekst ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
            guard !n.isEmpty, n.count <= 200 else { throw AppFout("Geef elk ingrediënt een naam van maximaal 200 tekens.") }
            var uit: JSON = ["name": .tekst(n)]
            for veld in velden {
                switch item[veld] {
                case .null: uit[veld] = .null
                case .getal(let d) where d.isFinite && d >= 0 && d <= 50_000: uit[veld] = .getal(d)
                default: throw AppFout("Controleer de portie en voedingswaarden.")
                }
            }
            return uit
        }
        let titel = (naam?.trimmingCharacters(in: .whitespacesAndNewlines)).flatMap { $0.isEmpty ? nil : $0 } ?? (schoon[0]["name"].tekst ?? "")
        guard !titel.isEmpty, titel.count <= 200 else { throw AppFout("Geef de maaltijd een naam van maximaal 200 tekens.") }
        return ["name": .tekst(titel), "items": .lijst(schoon)]
    }

    /// De totalen van een maaltijd; een waarde ontbreekt zodra ze bij één ingrediënt ontbreekt.
    static func totalen(_ items: [JSON]) -> [String: Double?] {
        Dictionary(uniqueKeysWithValues: velden.map { veld -> (String, Double?) in
            if items.contains(where: { $0[veld].getal == nil }) { return (veld, nil) }
            return (veld, Portie.rond1(items.reduce(0) { $0 + ($1[veld].getal ?? 0) }))
        })
    }
}
