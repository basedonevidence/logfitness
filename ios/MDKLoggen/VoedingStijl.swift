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
    /// De dunne rand van een ronde knop en van een knop in het blad (schetsen van 22/12/2026).
    static let knopRand = Color(hex: 0x4d4d4d)
    static let blad = Color(hex: 0x171717)
    /// Een tweede keuze in tekst, zoals "Verwijderen" onder de hoofdknop.
    static let link = Color(hex: 0xcfcfcf)
}

enum VoedingTekst {
    /// Een getal met hoogstens één cijfer na de komma: "71,3", "120", "2.300".
    static func komma(_ waarde: Double) -> String { waarde.isFinite ? Opmaak.getal(Portie.rond1(waarde)) : "0" }
    static func js(_ waarde: Double) -> String { komma(waarde) }
    static func rond1(_ waarde: Double) -> String { komma(waarde) }
    /// Een heel getal, duizendtallen met een punt: "1.850".
    static func heel(_ waarde: Double) -> String { Opmaak.getal(waarde.isFinite ? waarde.rounded() : 0, decimalen: 0) }
    static func rond(_ waarde: Double) -> String { heel(waarde) }

    /// "105 kcal"
    static func kcal(_ waarde: Double) -> String { t("{kcal} kcal", ["kcal": heel(waarde)]) }
    /// "1,3 g eiwit, 27 g koolhydraten, 0,4 g vet, 3,1 g vezels"; zonder vezels als de bron ze niet kent (een recept).
    static func macros(_ m: Macro, vezels: Bool = true) -> String {
        let vul = ["eiwit": komma(m.eiwit), "kh": komma(m.kh), "vet": komma(m.vet), "vezels": komma(m.vezels)]
        return vezels ? t("{eiwit} g eiwit, {kh} g koolhydraten, {vet} g vet, {vezels} g vezels", vul) : t("{eiwit} g eiwit, {kh} g koolhydraten, {vet} g vet", vul)
    }

    /// De dag bovenaan de pagina: "Vandaag", "Gisteren", "Morgen", anders voluit ("20 december").
    static func dagLabel(_ iso: String) -> String {
        let nu = Date(), k = Calendar(identifier: .gregorian)
        if iso == Opmaak.iso(nu) { return t("Vandaag") }
        if iso == Opmaak.iso(k.date(byAdding: .day, value: -1, to: nu) ?? nu) { return t("Gisteren") }
        if iso == VoedingModel.morgen { return t("Morgen") }
        guard let d = Opmaak.dag(iso) else { return iso }
        let f = DateFormatter(); f.locale = Taal.nu.locale; f.timeZone = TimeZone(identifier: "Europe/Brussels")
        f.dateFormat = iso.prefix(4) == Opmaak.iso(nu).prefix(4) ? "d MMMM" : "d MMMM yyyy"
        return f.string(from: d)
    }
    /// dd/mm, zoals in de dagkiezer van "Mijn voeding-data".
    static func ddmm(_ iso: String) -> String {
        let delen = iso.prefix(10).split(separator: "-")
        return delen.count == 3 ? "\(delen[2])/\(delen[1])" : iso
    }
}

// MARK: knoppen

/// De tweede knop naast of onder de hoofdknop: doorzichtig met een dunne rand.
struct VoedingStilKnop: ButtonStyle {
    @Environment(\.isEnabled) private var aan
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.tekst(17, .semibold)).foregroundStyle(Color(hex: 0xececec)).multilineTextAlignment(.center)
            .padding(.horizontal, 12).padding(.vertical, 8).frame(maxWidth: .infinity, minHeight: 52)
            .background(Color.white.opacity(configuration.isPressed ? 0.07 : 0))
            .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).stroke(Color(hex: 0x4a4a4a), lineWidth: 1))
            .contentShape(Rectangle()).opacity(aan ? 1 : 0.5)
    }
}

/// Een knop in het blad (schets eten, kolom 1): "Beschrijf het", "Foto", "Streepjescode", "Mijn maaltijden".
struct VoedingRandKnop: ButtonStyle {
    @Environment(\.isEnabled) private var aan
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.tekst(15, .semibold)).foregroundStyle(configuration.isPressed ? Kleur.accent : Kleur.tekst).multilineTextAlignment(.center)
            .padding(.horizontal, 10).padding(.vertical, 6).frame(maxWidth: .infinity, minHeight: 48)
            .overlay(RoundedRectangle(cornerRadius: 13, style: .continuous).stroke(configuration.isPressed ? Kleur.accent : VoedingKleur.knopRand, lineWidth: 1))
            .contentShape(Rectangle()).opacity(aan ? 1 : 0.5)
    }
}

/// Een tekstknop onder de hoofdknop, 44 hoog: "Verwijderen", "Terug".
struct VoedingLinkKnop: ButtonStyle {
    var kleur: Color = VoedingKleur.link
    var midden = true
    @Environment(\.isEnabled) private var aan
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.tekst(16, .medium)).foregroundStyle(kleur).multilineTextAlignment(midden ? .center : .leading)
            .frame(maxWidth: midden ? .infinity : nil, minHeight: 44).contentShape(Rectangle()).opacity(configuration.isPressed || !aan ? 0.5 : 1)
    }
}

/// De ronde plus (44 groot) die meteen iets toevoegt. Na het toevoegen staat er even een vinkje.
struct VoedingPlus: View {
    let naam: String
    var bezig = false
    var klaar = false
    let actie: () -> Void
    var body: some View {
        Button(action: actie) {
            ZStack {
                if bezig { ProgressView().tint(Kleur.accent) }
                else { Image(systemName: klaar ? "checkmark" : "plus").font(.system(size: 18, weight: .medium)).foregroundStyle(Kleur.accent) }
            }
            .frame(width: 44, height: 44).overlay(Circle().stroke(klaar ? Kleur.accent : VoedingKleur.knopRand, lineWidth: 1)).contentShape(Circle())
        }
        .buttonStyle(.plain).disabled(bezig).accessibilityLabel(naam)
    }
}

/// De gele randknop van de datapanelen (.mdk-dp-btn): "Doelen aanpassen", "AI-advies".
struct VoedingPaneelKnop: ButtonStyle {
    @Environment(\.isEnabled) private var aan
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.tekst(15, .semibold)).foregroundStyle(Kleur.accent)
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
    var naam = t("Maaltijd")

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

/// De kleine regel boven een titel.
struct VoedingKicker: View {
    let tekst: String
    var body: some View {
        Text(tekst).font(.tekst(14, .semibold)).foregroundStyle(Kleur.dim).frame(maxWidth: .infinity, alignment: .leading)
    }
}

/// Een tussenkop in een blad: "Zelfde als gisteren", "Vaak bij je lunch".
struct VoedingTussenkop: View {
    let tekst: String
    var body: some View {
        Text(tekst).font(.tekst(16, .semibold)).foregroundStyle(Kleur.tekst).fixedSize(horizontal: false, vertical: true)
            .frame(maxWidth: .infinity, alignment: .leading).accessibilityAddTraits(.isHeader)
    }
}

struct VoedingLabel: View {
    let tekst: String
    var body: some View { Text(tekst).font(.tekst(15)).foregroundStyle(Kleur.dim).fixedSize(horizontal: false, vertical: true).frame(maxWidth: .infinity, alignment: .leading) }
}

struct VoedingStil: View {
    let tekst: String
    var body: some View { Text(tekst).font(.tekst(15)).foregroundStyle(Kleur.dim).lineSpacing(3).frame(maxWidth: .infinity, alignment: .leading).fixedSize(horizontal: false, vertical: true) }
}

/// De melding van de web-app (.melding): info, gelukt of fout.
struct VoedingMeldingRegel: View {
    let tekst: String?
    var soort: VoedingMelding.Soort = .fout
    private var kleur: Color { soort == .fout ? Kleur.fout : soort == .ok ? VoedingKleur.groen : Kleur.dim }
    var body: some View {
        if let tekst, !tekst.isEmpty {
            Text(tekst).font(.tekst(15)).foregroundStyle(soort == .info ? Kleur.tekst : kleur).lineSpacing(3).fixedSize(horizontal: false, vertical: true)
                .frame(maxWidth: .infinity, alignment: .leading).padding(12)
                .background(kleur.opacity(0.08)).clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: 10, style: .continuous).stroke(kleur.opacity(0.45), lineWidth: 1))
                .accessibilityLabel(soort == .fout ? t("Fout: {tekst}", ["tekst": tekst]) : tekst)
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
                    Button(action: sluit) { Image(systemName: "xmark").font(.system(size: 15, weight: .medium)).foregroundStyle(Kleur.dim).frame(width: 44, height: 44).contentShape(Rectangle()) }
                        .buttonStyle(.plain).accessibilityLabel(t("Sluiten"))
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

/// Een blad met een grote titel (schets eten): het grijpstreepje van iOS, de titel, een kruisje, de inhoud.
struct VoedingVenster<Inhoud: View>: View {
    @Environment(\.stapTerug) private var stapTerug
    let titel: String
    var onder: String? = nil
    /// Hoe hoog de inhoud is, voor een laag blad dat precies past (`presentationDetents`).
    var hoogte: Binding<CGFloat>? = nil
    /// Er wordt iets bewaard: tot dat klaar is, gaat deze stap niet terug. Het kruisje werkt wel.
    var bezig = false
    var sluit: () -> Void
    @ViewBuilder var inhoud: () -> Inhoud

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 0) {
                if let stapTerug {
                    HStack(alignment: .top, spacing: 8) { PaginaTerugKnop(naar: stapTerug.naam, actie: stapTerug.actie).disabled(bezig); Spacer(minLength: 0); kruis }
                    VoedingTitel(tekst: titel).padding(.top, 2)
                } else {
                    HStack(alignment: .top, spacing: 8) { VoedingTitel(tekst: titel).padding(.top, 4); kruis }
                }
                if let onder { Text(onder).font(.tekst(16)).foregroundStyle(Kleur.dim).fixedSize(horizontal: false, vertical: true).contentTransition(.numericText()).padding(.top, 2) }
                inhoud()
            }
            .padding(.horizontal, 18).padding(.top, 18).padding(.bottom, 22).frame(maxWidth: .infinity, alignment: .leading)
            .onGeometryChange(for: CGFloat.self, of: { $0.size.height }) { hoogte?.wrappedValue = $0 }
        }
        .scrollBounceBehavior(.basedOnSize).scrollDismissesKeyboard(.interactively)
        .background(VoedingKleur.blad.ignoresSafeArea())
        .terugVegen(eerst: bezig ? { false } : nil)
        .preferredColorScheme(.dark)
    }

    private var kruis: some View {
        Button(action: sluit) { Image(systemName: "xmark").font(.system(size: 17, weight: .medium)).foregroundStyle(Kleur.dim).frame(width: 44, height: 44).contentShape(Rectangle()) }
            .buttonStyle(.plain).accessibilityLabel(t("Sluiten"))
    }
}

/// De knop "‹ Lunch" boven een stap in een blad: hoe het vorige scherm heet, en hoe je er komt.
struct StapTerug { let naam: String; let actie: () -> Void }
private struct StapTerugSleutel: EnvironmentKey { static let defaultValue: StapTerug? = nil }
extension EnvironmentValues { var stapTerug: StapTerug? { get { self[StapTerugSleutel.self] } set { self[StapTerugSleutel.self] = newValue } } }

/// De grote titel in het smalle lettertype, met het verloop van wit naar grijs.
struct VoedingTitel: View {
    let tekst: String
    var maat: CGFloat = 42
    var body: some View {
        Text(tekst.uppercased()).font(.kop(maat)).lineLimit(3).minimumScaleFactor(0.6)
            .foregroundStyle(LinearGradient(colors: [.white, Color(hex: 0xb4b4b4)], startPoint: UnitPoint(x: 0.5, y: 0.1), endPoint: UnitPoint(x: 0.5, y: 0.85)))
            .fixedSize(horizontal: false, vertical: true).frame(maxWidth: .infinity, alignment: .leading)
            .accessibilityLabel(tekst).accessibilityAddTraits(.isHeader)
    }
}

// MARK: verzoeken die de gedeelde laag niet kent

@MainActor
enum VoedingNet {
    /// Rijen verwijderen die aan de filters voldoen (de gedeelde `Rest` kent geen DELETE). Geeft het aantal terug.
    static func verwijder(_ tabel: String, _ vraag: [String: String], _ sessie: Sessie) async throws -> Int {
        let config = try await RuntimeConfig.haal()
        guard var delen = URLComponents(string: config.supabaseUrl + "/rest/v1/" + tabel) else { throw AppFout(t("De app kan de server niet bereiken. Probeer opnieuw.")) }
        delen.queryItems = vraag.sorted { $0.key < $1.key }.map { URLQueryItem(name: $0.key, value: $0.value) }
        func stuur(_ token: String) async throws -> (Data, Int) {
            var verzoek = URLRequest(url: delen.url!)
            verzoek.httpMethod = "DELETE"; verzoek.timeoutInterval = 20
            verzoek.setValue(config.supabasePublishableKey, forHTTPHeaderField: "apikey")
            verzoek.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
            verzoek.setValue("return=representation", forHTTPHeaderField: "Prefer")
            do { let (data, antwoord) = try await URLSession.shared.data(for: verzoek); return (data, (antwoord as? HTTPURLResponse)?.statusCode ?? 0) }
            catch { throw AppFout(t("Geen verbinding. Kijk je internet na en probeer opnieuw.")) }
        }
        var (data, status) = try await stuur(sessie.geldigToken())
        if status == 401 { (data, status) = try await stuur(sessie.vernieuw().access) }
        guard (200...299).contains(status) else { throw AppFout(t("Verwijderen is niet bevestigd. Probeer opnieuw."), status: status) }
        return ((try? JSONDecoder().decode([JSON].self, from: data)) ?? []).count
    }

    /// Een maaltijd bewaren in Mijn maaltijden (rpc `save_personal_meal`), in de vorm die de databank verwacht.
    static func bewaarMaaltijd(naam: String?, items: [JSON], _ sessie: Sessie) async throws {
        let data = try VoedingMaaltijdVorm.normaal(naam: naam, items: items)
        do { _ = try await Rest(sessie: sessie).roep("save_personal_meal", ["p_data": data]) }
        catch let fout as AppFout where fout.status == 401 || fout.status == nil { throw fout }
        catch { throw AppFout(t("Je maaltijd kon niet in je bibliotheek worden bewaard. Probeer opnieuw.")) }
    }
}

/// `normalizeMeal` uit assets/services/meal-model.js: een naam en 1 tot 30 ingrediënten met een naam en zes getallen
/// (of niets waar een getal ontbreekt).
enum VoedingMaaltijdVorm {
    static let velden = ["grams", "kcal", "eiwit", "vet", "kh", "vezels"]

    static func normaal(naam: String?, items: [JSON]) throws -> JSON {
        guard (1...30).contains(items.count) else { throw AppFout(t("Deze maaltijd bevat geen geldige ingrediënten.")) }
        let schoon = try items.map { item -> JSON in
            let n = (item["name"].tekst ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
            guard !n.isEmpty, n.count <= 200 else { throw AppFout(t("Geef elk ingrediënt een naam van maximaal 200 tekens.")) }
            var uit: JSON = ["name": .tekst(n)]
            for veld in velden {
                switch item[veld] {
                case .null: uit[veld] = .null
                case .getal(let d) where d.isFinite && d >= 0 && d <= 50_000: uit[veld] = .getal(d)
                default: throw AppFout(t("Controleer de portie en voedingswaarden."))
                }
            }
            return uit
        }
        let titel = (naam?.trimmingCharacters(in: .whitespacesAndNewlines)).flatMap { $0.isEmpty ? nil : $0 } ?? (schoon[0]["name"].tekst ?? "")
        guard !titel.isEmpty, titel.count <= 200 else { throw AppFout(t("Geef de maaltijd een naam van maximaal 200 tekens.")) }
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
