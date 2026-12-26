// Kleine bouwstenen die elk scherm gebruikt. Wie het ontwerp aanpast, doet dat hier en in Stijl.swift:
// de schermen zelf bevatten zo weinig mogelijk eigen maten en kleuren.
import SwiftUI

extension View {
    /// Een invoerveld: donker vlak, minstens 16 punten groot (kleiner laat iOS inzoomen), 44 punten hoog.
    func invoer() -> some View {
        self.font(.tekst(17)).foregroundStyle(Kleur.tekst).tint(Kleur.accent)
            .padding(.horizontal, 14).frame(minHeight: 48)
            .background(Kleur.veld).clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
    }

    /// De vaste achtergrond en titelbalk van een scherm.
    func scherm(_ titel: String) -> some View {
        self.background(Kleur.bg.ignoresSafeArea())
            .navigationTitle(titel).navigationBarTitleDisplayMode(.inline)
            .toolbarBackground(Kleur.bg, for: .navigationBar).toolbarColorScheme(.dark, for: .navigationBar)
    }
}

extension View {
    /// Een pagina in de schil: de merkbalk en het menu staan er al, de titelbalk van iOS blijft weg.
    /// Zet bovenaan de inhoud een `PaginaKop`. Voor een blad (sheet) met een eigen titelbalk: gebruik `scherm`.
    func pagina(eerst: (() -> Bool)? = nil) -> some View {
        self.background(Achtergrond().ignoresSafeArea()).terugVegen(eerst: eerst).toolbar(.hidden, for: .navigationBar)
    }
}

/// De achtergrond van de web-app: bijna zwart met een warme gloed links.
struct Achtergrond: View {
    var body: some View {
        ZStack {
            Kleur.bg
            RadialGradient(colors: [Color(hex: 0xbd8e30, alpha: 0.13), .clear], center: UnitPoint(x: 0.05, y: 0.7), startRadius: 0, endRadius: 420)
        }
    }
}

/// De weg terug, bovenaan een pagina: "‹ Progressie". 44 hoog en 16 punten, zodat je ze makkelijk raakt (nr. 11).
struct PaginaTerugKnop: View {
    let naar: String
    let actie: () -> Void
    var body: some View {
        Button(action: actie) {
            HStack(spacing: 8) {
                Image(systemName: "chevron.left").font(.tekst(14, .semibold)).accessibilityHidden(true)
                Text(naar).font(.tekst(16)).lineLimit(2).multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true)
            }
            .foregroundStyle(Color(hex: 0xcfcfcf)).frame(minWidth: 44, minHeight: 44, alignment: .leading).contentShape(Rectangle())
        }
        .buttonStyle(.plain).accessibilityLabel(t("Terug naar {naar}", ["naar": naar]))
    }
}

/// De kop van een pagina: de weg terug en daaronder groot de titel in het smalle lettertype.
/// Zonder `terug` staat er de naam van het tabblad waar de pagina bovenop ligt ("‹ Meer"). De eerste pagina van een
/// tabblad geeft `terug: nil`: daar staat geen link, want het menu onderaan brengt je overal. Een eigen tekst blijft zoals
/// ze is. (Niet laten afhangen van `isPresented`: die waarde klopt niet meer na een veeg die terugveert.)
struct PaginaKop<Rechts: View>: View {
    @Environment(\.dismiss) private var terugActie
    @Environment(\.paginaTab) private var tab
    let titel: String
    var terug: String? = PaginaTerug.vanzelf
    var maat: CGFloat = 52
    @ViewBuilder var rechts: () -> Rechts

    private var tekst: String? { terug == PaginaTerug.vanzelf ? tab?.label ?? t("Terug") : terug }

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            if let terug = tekst { PaginaTerugKnop(naar: terug) { terugActie() } }
            HStack(alignment: .center, spacing: 10) {
                Text(titel.uppercased()).font(.kop(maat)).lineLimit(2).minimumScaleFactor(0.5)
                    .foregroundStyle(LinearGradient.titel)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .accessibilityLabel(titel).accessibilityAddTraits(.isHeader)
                rechts()
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}
extension PaginaKop where Rechts == EmptyView {
    init(titel: String, terug: String? = PaginaTerug.vanzelf, maat: CGFloat = 52) { self.init(titel: titel, terug: terug, maat: maat, rechts: { EmptyView() }) }
}

/// De standaardwaarde van `PaginaKop(terug:)`: de kop kiest zelf de tekst. Geen tekst die een klant ooit ziet.
enum PaginaTerug { static let vanzelf = "\u{1}vanzelf" }

// MARK: wat de schil aan elk tabblad meegeeft (Schil.swift)

private struct PaginaTabSleutel: EnvironmentKey { static let defaultValue: Tab? = nil }
private struct InBeeldSleutel: EnvironmentKey { static let defaultValue = true }
private struct NaarVandaagSleutel: EnvironmentKey { static let defaultValue: (() -> Void)? = nil }

extension EnvironmentValues {
    /// Het tabblad waarop deze pagina staat (nil buiten de schil).
    var paginaTab: Tab? { get { self[PaginaTabSleutel.self] } set { self[PaginaTabSleutel.self] = newValue } }
    /// Of het tabblad van deze pagina nu in beeld is en de app actief. De vijf tabbladen blijven leven als ze niet
    /// in beeld zijn: stop animaties en timers als dit false is (`.onChange(of: inBeeld)`, of `if inBeeld { ... }`).
    var inBeeld: Bool { get { self[InBeeldSleutel.self] } set { self[InBeeldSleutel.self] = newValue } }
    /// Naar de eerste pagina van Vandaag.
    var naarVandaag: (() -> Void)? { get { self[NaarVandaagSleutel.self] } set { self[NaarVandaagSleutel.self] = newValue } }
}

/// De stille knop naast of onder de hoofdknop: doorzichtig met een dunne rand (schetsen van 22/12/2026).
struct TweedeKnop: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.tekst(18, .semibold)).multilineTextAlignment(.center).foregroundStyle(Color(hex: 0xececec))
            .padding(.horizontal, 14).padding(.vertical, 8)
            .frame(maxWidth: .infinity, minHeight: 56)
            .background(Color.white.opacity(configuration.isPressed ? 0.07 : 0))
            .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).stroke(Color(hex: 0x4a4a4a), lineWidth: 1))
            .contentShape(Rectangle())
    }
}

/// Een gele tekstlink onder een blok, 44 hoog.
struct PaginaLink: View {
    let tekst: String
    let actie: () -> Void
    var body: some View {
        Button(action: actie) {
            Text(tekst).font(.tekst(16, .semibold)).foregroundStyle(Kleur.accent).multilineTextAlignment(.leading)
                .frame(minHeight: 44, alignment: .leading).contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }
}

struct FoutRegel: View {
    let tekst: String?
    var body: some View {
        if let tekst, !tekst.isEmpty {
            Text(tekst).font(.tekst(15)).foregroundStyle(Kleur.fout).fixedSize(horizontal: false, vertical: true)
                .frame(maxWidth: .infinity, alignment: .leading)
                .accessibilityLabel(t("Fout: {tekst}", ["tekst": tekst]))
        }
    }
}

/// Iets laden is mislukt: wat er scheelt, en meteen een knop om het opnieuw te proberen (nr. 5).
struct PaginaFout: View {
    let tekst: String
    var bezig = false
    let opnieuw: () -> Void
    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            Text(tekst).font(.tekst(16)).foregroundStyle(Kleur.tekst).fixedSize(horizontal: false, vertical: true)
                .frame(maxWidth: .infinity, alignment: .leading)
            Button(bezig ? t("Bezig…") : t("Opnieuw proberen"), action: opnieuw).buttonStyle(TweedeKnop()).disabled(bezig)
        }
        .padding(16).kaart()
    }
}

struct Kop: View {
    let tekst: String
    var maat: CGFloat = 26
    var body: some View {
        Text(tekst.uppercased()).font(.kop(maat)).foregroundStyle(Kleur.tekst).frame(maxWidth: .infinity, alignment: .leading)
            .accessibilityLabel(tekst).accessibilityAddTraits(.isHeader)
    }
}

/// Een balk die toont hoe ver iets staat tegenover een doel.
struct Balk: View {
    let deel: Double
    var kleur: Color = Kleur.accent
    var body: some View {
        GeometryReader { g in
            ZStack(alignment: .leading) {
                Capsule().fill(Kleur.veld)
                Capsule().fill(kleur).frame(width: max(0, min(1, deel)) * g.size.width)
            }
        }
        .frame(height: 6)
    }
}

/// Vorige dag, de datum, volgende dag. Verder dan vandaag kan niet.
struct DagKiezer: View {
    let datum: Date
    let stap: (Int) -> Void

    var body: some View {
        HStack {
            Button { stap(-1) } label: { Image(systemName: "chevron.left").frame(width: 44, height: 44) }.accessibilityLabel(t("Vorige dag"))
            Spacer()
            Text(Opmaak.dagNaam(Opmaak.iso(datum))).font(.tekst(17, .semibold)).foregroundStyle(Kleur.tekst)
            Spacer()
            Button { stap(1) } label: { Image(systemName: "chevron.right").frame(width: 44, height: 44) }
                .disabled(Opmaak.iso(datum) >= Opmaak.iso(Date())).accessibilityLabel(t("Volgende dag"))
        }
        .foregroundStyle(Kleur.accent)
    }
}

extension String {
    /// Bij grote letters past een lang woord niet altijd op één regel. Met een onzichtbaar afbreekteken breekt het tussen
    /// twee delen, met een streepje, en niet midden in een lettergreep. Enkel om te tonen, nooit om te bewaren.
    var afbreekbaar: String { Self.langeWoorden.reduce(self) { $0.replacingOccurrences(of: $1.joined(), with: $1.joined(separator: "\u{AD}")) } }
    private static let langeWoorden = [["ezondheids", "gegevens"], ["cherm", "af", "beel", "ding"], ["eerstands", "banden"], ["ichaams", "gewicht"],
                                       ["elzijns", "gegevens"], ["omputer", "onder", "steuning"], ["andachts", "punten"], ["epseudo", "nimiseerde"], ["ysteem", "verbetering"]]
}

enum Getal {
    /// Leest wat iemand typte: komma of punt als decimaalteken. Leeg of onzin geeft niets terug.
    static func lees(_ tekst: String) -> Double? {
        let schoon = tekst.trimmingCharacters(in: .whitespaces).replacingOccurrences(of: ",", with: ".")
        guard !schoon.isEmpty, let d = Double(schoon), d.isFinite else { return nil }
        return d
    }
    /// Een getal voor in een invoerveld: zonder duizendtallen, met een komma.
    static func veld(_ waarde: Double?) -> String {
        guard let waarde else { return "" }
        return waarde == waarde.rounded() ? String(Int(waarde)) : String(waarde).replacingOccurrences(of: ".", with: ",")
    }
}
