// De stijl van Loggen 2: donker, geel accent, smalle koppen. Per doel een eigen kleur, dezelfde als op de
// pagina Progressie van de web-app.
import SwiftUI

extension Color {
    init(hex: UInt32, alpha: Double = 1) {
        self.init(.sRGB, red: Double((hex >> 16) & 0xff) / 255, green: Double((hex >> 8) & 0xff) / 255, blue: Double(hex & 0xff) / 255, opacity: alpha)
    }
}

enum Kleur {
    static let bg = Color(hex: 0x0f0f0f)
    static let kaart = Color(hex: 0x161616)
    static let veld = Color(hex: 0x2b2b2b)
    static let accent = Color(hex: 0xf9d441)
    static let tekst = Color.white
    static let dim = Color(hex: 0xa6a6a6)
    static let lijn = Color.white.opacity(0.18)
    static let fout = Color(hex: 0xff989a)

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
    static func kop(_ maat: CGFloat) -> Font { .custom("BebasNeue-Regular", size: maat) }
    /// De gewone tekst van de web-app (Hanken Grotesk). Het gewicht kies je zoals bij een systeemlettertype.
    static func tekst(_ maat: CGFloat, _ gewicht: Font.Weight = .regular) -> Font { .custom("Hanken Grotesk", size: maat).weight(gewicht) }
}

struct Kaart: ViewModifier {
    func body(content: Content) -> some View {
        content
            .background(Kleur.kaart)
            .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 18, style: .continuous).stroke(Kleur.lijn, lineWidth: 1))
    }
}

extension View {
    func kaart() -> some View { modifier(Kaart()) }
}

struct HoofdKnop: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.kop(22))
            .foregroundStyle(Color(hex: 0x0f0f0f))
            .frame(maxWidth: .infinity, minHeight: 50)
            .background(Kleur.accent.opacity(configuration.isPressed ? 0.8 : 1))
            .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
    }
}

struct Eyebrow: View {
    let tekst: String
    var body: some View {
        Text(tekst.uppercased()).font(.system(size: 11, weight: .semibold)).tracking(2.2).foregroundStyle(Kleur.dim)
    }
}

/// Getallen en datums zoals in de web-app: komma als decimaalteken, "10 dec" als korte datum.
enum Opmaak {
    static let locale = Locale(identifier: "nl_BE")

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

    static func kortDatum(_ iso: String?) -> String {
        guard let iso, let d = dag(iso) else { return "" }
        let f = DateFormatter()
        f.locale = locale
        f.timeZone = TimeZone(identifier: "Europe/Brussels")
        f.dateFormat = "d MMM"
        return f.string(from: d).replacingOccurrences(of: ".", with: "")
    }
}
