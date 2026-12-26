// De stijl van Loggen 2: donker, geel accent, smalle koppen. Per doel een eigen kleur, dezelfde als op de
// pagina Progressie van de web-app.
// Letters (22/12/2026, nr. 11 van de werklijst): nergens onder 13 punten, en alles groeit mee met de letterinstelling
// van de telefoon. Gebruik daarom altijd `.kop(...)` of `.tekst(...)`: `.system(size:)` groeit niet mee.
import SwiftUI

extension Color {
    init(hex: UInt32, alpha: Double = 1) {
        self.init(.sRGB, red: Double((hex >> 16) & 0xff) / 255, green: Double((hex >> 8) & 0xff) / 255, blue: Double(hex & 0xff) / 255, opacity: alpha)
    }
}

enum Kleur {
    static let bg = Color(hex: 0x0f0f0f)
    static let kaart = Color(hex: 0x181818)
    static let veld = Color(hex: 0x2b2b2b)
    static let accent = Color(hex: 0xf9d441)
    static let tekst = Color.white
    static let dim = Color(hex: 0xb0b0b0)
    static let lijn = Color.white.opacity(0.18)
    static let fout = Color(hex: 0xff989a)
    /// De rand van een kaart en de lijn tussen twee rijen in een kaart.
    static let kaartRand = Color(hex: 0x2e2e2e)
    /// Tekst op geel.
    static let opGeel = Color(hex: 0x131313)

    static let voeding = Color(hex: 0xff8fb1)
    static let onderhoud = Color(hex: 0xc9c9c9)

    static func doel(_ soort: String) -> Color {
        switch soort {
        case "gewicht": return Color(hex: 0xf9d441)
        case "vet": return Color(hex: 0xff9f6b)
        case "spier": return Color(hex: 0x5fd4c0)
        case "oefening": return Color(hex: 0xb79cff)
        case "workouts": return Color(hex: 0x6fb3ff)
        case "stappen": return Color(hex: 0x8fe08a)
        default: return accent
        }
    }
}

extension Font {
    /// De smalle kop van de web-app (Bebas Neue).
    static func kop(_ maat: CGFloat) -> Font { .custom("BebasNeue-Regular", size: maat, relativeTo: groei(maat)) }
    /// De gewone tekst van de web-app (Hanken Grotesk). Het gewicht kies je zoals bij een systeemlettertype.
    static func tekst(_ maat: CGFloat, _ gewicht: Font.Weight = .regular) -> Font { .custom("Hanken Grotesk", size: maat, relativeTo: groei(maat)).weight(gewicht) }
    /// Hoe hard een maat meegroeit met de letterinstelling van de telefoon: gewone tekst volledig, een grote kop
    /// minder (ze is al groot), zoals iOS het zelf doet.
    private static func groei(_ maat: CGFloat) -> Font.TextStyle { maat >= 28 ? .largeTitle : maat >= 20 ? .title2 : .body }
}

/// De verloopkleur van de grote titels: wit bovenaan, grijs onderaan.
extension LinearGradient {
    static let titel = LinearGradient(stops: [.init(color: .white, location: 0.1), .init(color: Color(hex: 0xb4b4b4), location: 0.85)], startPoint: .top, endPoint: .bottom)
}

struct Kaart: ViewModifier {
    func body(content: Content) -> some View {
        content
            .background(Kleur.kaart)
            .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 16, style: .continuous).stroke(Kleur.kaartRand, lineWidth: 1))
    }
}

extension View {
    func kaart() -> some View { modifier(Kaart()) }
}

/// De hoofdknop: geel, 56 hoog, vette gewone letters. Hoogstens één per scherm (schetsen van 22/12/2026).
/// Schrijf de tekst gewoon ("Bewaren"), niet in hoofdletters.
struct HoofdKnop: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.tekst(18, .bold)).multilineTextAlignment(.center)
            .foregroundStyle(Kleur.opGeel)
            .padding(.horizontal, 14).padding(.vertical, 8)
            .frame(maxWidth: .infinity, minHeight: 56)
            .background(Kleur.accent.opacity(configuration.isPressed ? 0.8 : 1))
            .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
            .contentShape(Rectangle())
    }
}

/// Een kleine regel boven een blok.
struct Eyebrow: View {
    let tekst: String
    var body: some View {
        Text(tekst).font(.tekst(14, .semibold)).foregroundStyle(Kleur.dim)
    }
}

/// Getallen en datums zoals in de web-app: komma als decimaalteken, datums voluit ("22 december").
enum Opmaak {
    static var locale: Locale { Taal.nu.locale }

    static func getal(_ waarde: Double, decimalen: Int = 1) -> String {
        let f = NumberFormatter()
        f.locale = locale
        f.numberStyle = .decimal
        f.maximumFractionDigits = decimalen
        return f.string(from: NSNumber(value: waarde)) ?? "\(waarde)"
    }

    static func waarde(_ waarde: Double?, _ eenheid: String?) -> String {
        guard let waarde else { return "–" }
        let e = (eenheid ?? "").isEmpty ? "" : " \(eenheid!)"
        return getal(waarde) + e
    }

    static func dag(_ iso: String) -> Date? {
        let f = DateFormatter()
        f.calendar = Calendar(identifier: .gregorian)
        f.locale = Locale(identifier: "en_US_POSIX")
        f.timeZone = TimeZone(identifier: "Europe/Brussels")
        f.dateFormat = "yyyy-MM-dd"
        return f.date(from: iso)
    }

    static func iso(_ datum: Date) -> String {
        let f = DateFormatter()
        f.calendar = Calendar(identifier: .gregorian)
        f.locale = Locale(identifier: "en_US_POSIX")
        f.timeZone = TimeZone(identifier: "Europe/Brussels")
        f.dateFormat = "yyyy-MM-dd"
        return f.string(from: datum)
    }

    /// "22 december". Zelfde als `datum`: datums staan overal voluit (nr. 5).
    static func kortDatum(_ iso: String?) -> String { datum(iso) }

    /// "22 december"; in een ander jaar "22 december 2025". Leeg zonder geldige dag.
    static func datum(_ iso: String?) -> String {
        guard let iso, let d = dag(String(iso.prefix(10))) else { return "" }
        let ditJaar = iso.prefix(4) == Opmaak.iso(Date()).prefix(4)
        return schrijf(d, ditJaar ? "d MMMM" : "d MMMM yyyy")
    }

    /// Voor midden in een zin: "vandaag", "gisteren" of "22 december".
    static func datumInZin(_ iso: String?) -> String {
        guard let iso, dag(String(iso.prefix(10))) != nil else { return "" }
        let deDag = String(iso.prefix(10))
        if deDag == Opmaak.iso(Date()) { return t("vandaag") }
        if deDag == gisteren() { return t("gisteren") }
        return datum(deDag)
    }

    /// Als titel of kop: "Vandaag", "Gisteren" of "Dinsdag 22 december".
    static func dagNaam(_ iso: String) -> String {
        if iso == Opmaak.iso(Date()) { return t("Vandaag") }
        if iso == gisteren() { return t("Gisteren") }
        guard let d = dag(iso) else { return "" }
        let tekst = schrijf(d, "EEEE d MMMM")
        return tekst.prefix(1).uppercased() + tekst.dropFirst()
    }

    private static func gisteren() -> String {
        var kalender = Calendar(identifier: .gregorian)
        kalender.timeZone = TimeZone(identifier: "Europe/Brussels") ?? .current
        return iso(kalender.date(byAdding: .day, value: -1, to: Date()) ?? Date().addingTimeInterval(-86_400))
    }

    private static func schrijf(_ datum: Date, _ patroon: String) -> String {
        let f = DateFormatter()
        f.locale = locale
        f.timeZone = TimeZone(identifier: "Europe/Brussels")
        f.dateFormat = patroon
        return f.string(from: datum)
    }
}
