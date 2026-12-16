// Kleine bouwstenen die elk scherm gebruikt. Wie het ontwerp aanpast, doet dat hier en in Stijl.swift:
// de schermen zelf bevatten zo weinig mogelijk eigen maten en kleuren.
import SwiftUI

extension View {
    /// Een invoerveld: donker vlak, minstens 16 punten groot (kleiner laat iOS inzoomen), 44 punten hoog.
    func invoer() -> some View {
        self.font(.system(size: 17)).foregroundStyle(Kleur.tekst).tint(Kleur.accent)
            .padding(.horizontal, 12).frame(minHeight: 46)
            .background(Kleur.veld).clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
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
    func pagina() -> some View {
        self.background(Achtergrond().ignoresSafeArea()).toolbar(.hidden, for: .navigationBar)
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

/// De kop van een pagina zoals in de web-app: klein de weg terug, groot de titel in het smalle lettertype.
/// Zonder `terug` kiest de kop zelf: op een pagina die bovenop een tabblad geopend is, de naam van dat tabblad
/// (Vandaag heet "Portal", zoals in de web-app); op de eerste pagina van een tabblad "Portal", en dan gaat de link
/// naar Vandaag. `terug: nil` toont geen link; een eigen tekst blijft zoals ze is.
struct PaginaKop<Rechts: View>: View {
    @Environment(\.dismiss) private var terugActie
    @Environment(\.isPresented) private var getoond
    @Environment(\.paginaTab) private var tab
    @Environment(\.naarVandaag) private var naarVandaag
    let titel: String
    var terug: String? = PaginaTerug.vanzelf
    var maat: CGFloat = 54
    @ViewBuilder var rechts: () -> Rechts

    private var vanzelf: Bool { terug == PaginaTerug.vanzelf }
    private var tekst: String? {
        guard vanzelf else { return terug }
        if getoond, let tab { return tab == .vandaag ? "Portal" : tab.label }
        return "Portal"
    }
    private func ga() {
        if vanzelf && !getoond, let naarVandaag { naarVandaag() } else { terugActie() }
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            if let terug = tekst {
                Button { ga() } label: {
                    HStack(spacing: 8) { Image(systemName: "arrow.left").font(.system(size: 11, weight: .semibold)); Text(terug.uppercased()).font(.tekst(11, .medium)).tracking(2.6) }
                        .foregroundStyle(Kleur.dim).frame(minHeight: 44, alignment: .leading).contentShape(Rectangle())
                }
                .buttonStyle(.plain).accessibilityLabel("Terug naar \(terug)")
            }
            HStack(alignment: .center, spacing: 10) {
                Text(titel.uppercased()).font(.kop(maat)).lineLimit(2).minimumScaleFactor(0.5)
                    .foregroundStyle(LinearGradient(colors: [.white, Color(hex: 0xaaaaaa), Color(hex: 0x777777)], startPoint: .top, endPoint: .bottom))
                    .frame(maxWidth: .infinity, alignment: .leading)
                rechts()
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}
extension PaginaKop where Rechts == EmptyView {
    init(titel: String, terug: String? = PaginaTerug.vanzelf, maat: CGFloat = 54) { self.init(titel: titel, terug: terug, maat: maat, rechts: { EmptyView() }) }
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
    /// Naar de eerste pagina van Vandaag (de "Portal" van de web-app).
    var naarVandaag: (() -> Void)? { get { self[NaarVandaagSleutel.self] } set { self[NaarVandaagSleutel.self] = newValue } }
}

struct TweedeKnop: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.system(size: 16, weight: .semibold)).foregroundStyle(Kleur.accent)
            .frame(maxWidth: .infinity, minHeight: 46)
            .background(Kleur.accent.opacity(configuration.isPressed ? 0.2 : 0.1))
            .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 8, style: .continuous).stroke(Kleur.accent.opacity(0.5), lineWidth: 1))
    }
}

struct FoutRegel: View {
    let tekst: String?
    var body: some View {
        if let tekst, !tekst.isEmpty {
            Text(tekst).font(.system(size: 15)).foregroundStyle(Kleur.fout).frame(maxWidth: .infinity, alignment: .leading)
                .accessibilityLabel("Fout: \(tekst)")
        }
    }
}

struct Kop: View {
    let tekst: String
    var maat: CGFloat = 26
    var body: some View { Text(tekst.uppercased()).font(.kop(maat)).foregroundStyle(Kleur.tekst).frame(maxWidth: .infinity, alignment: .leading) }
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

    private var tekst: String {
        let iso = Opmaak.iso(datum)
        if iso == Opmaak.iso(Date()) { return "Vandaag" }
        if iso == Opmaak.iso(Date().addingTimeInterval(-86_400)) { return "Gisteren" }
        let f = DateFormatter(); f.locale = Opmaak.locale; f.timeZone = TimeZone(identifier: "Europe/Brussels"); f.dateFormat = "EEEE d MMMM"
        return f.string(from: datum).capitalized(with: Opmaak.locale)
    }

    var body: some View {
        HStack {
            Button { stap(-1) } label: { Image(systemName: "chevron.left").frame(width: 44, height: 44) }.accessibilityLabel("Vorige dag")
            Spacer()
            Text(tekst).font(.system(size: 17, weight: .semibold)).foregroundStyle(Kleur.tekst)
            Spacer()
            Button { stap(1) } label: { Image(systemName: "chevron.right").frame(width: 44, height: 44) }
                .disabled(Opmaak.iso(datum) >= Opmaak.iso(Date())).accessibilityLabel("Volgende dag")
        }
        .foregroundStyle(Kleur.accent)
    }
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
